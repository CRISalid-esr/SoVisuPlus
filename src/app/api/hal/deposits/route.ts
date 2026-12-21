import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { getAuthenticatedSession } from '@/app/auth/requireSession'
import { DocumentService } from '@/lib/services/DocumentService'
import { abilityFromAuthzContext } from '@/app/auth/ability'
import { PermissionAction } from '@/types/Permission'
import { validateDepositEligibility } from '@/lib/services/hal/validateDepositEligibility'
import { parseStrArrayEnvVar } from '@/utils/parseStrArrayEnvVar'
import type { HalDepositFailureReason } from '@/lib/services/hal/halDepositFailure'
import {
  isHalDocumentType,
  requiresMainFile,
  validateConditionalFields,
} from '@/lib/services/hal/halDepositFormConfig'
import { halFilesDir } from '@/lib/services/hal/halUploadsRoot'
import { HalDepositFileInput } from '@/lib/daos/HalDepositDAO'

/**
 * Multipart manifest. `payload` is a JSON field; each described file is uploaded under its own
 * `field` name in the same form. The deposit is made on behalf of `personUid` (the perspective
 * person), which the server re-checks for the `deposit_hal` permission.
 */
interface DepositFileMeta {
  field: string
  isMain: boolean
  fileSource: string
  fileType: string
  visibility: string
  license: string | null
}
interface DepositPayload {
  documentUid: string
  personUid: string
  halDocumentType: string
  halDomains: string[]
  language: string
  files: DepositFileMeta[]
  // Per-type conditional metadata (validated below against halDepositFormConfig).
  conferenceTitle?: string | null
  conferenceCity?: string | null
  conferenceStartDate?: string | null
  conferenceCountry?: string | null
  institution?: string | null
  bookTitle?: string | null
  supervisor?: string | null
  // The depositor's acceptance of HAL's terms of use; absent means not accepted.
  termsAccepted?: boolean
}

const bad = (error: string, reason?: HalDepositFailureReason, status = 400) =>
  NextResponse.json({ error, ...(reason ? { reason } : {}) }, { status })

/** Latest deposit for a document (for the status panel). Returns `null` when there is none. */
export const GET = async (request: Request) => {
  const session = await getAuthenticatedSession()
  if (!session) {
    return bad('User is not authenticated', 'not_authenticated', 401)
  }

  const documentUid = new URL(request.url).searchParams.get('documentUid')
  if (!documentUid) return bad('Missing documentUid')

  const deposit = await new DocumentService().getLatestDepositForDocument(
    documentUid,
  )
  return NextResponse.json(deposit ? deposit.toJson() : null, { status: 200 })
}

export const POST = async (request: Request) => {
  const session = await getAuthenticatedSession()
  if (!session) {
    return bad('User is not authenticated', 'not_authenticated', 401)
  }

  const service = new DocumentService()

  let uploadDir: string | null = null
  try {
    const form = await request.formData()
    const raw = form.get('payload')
    if (typeof raw !== 'string')
      return bad('Missing payload', 'missing_payload')

    const payload = JSON.parse(raw) as DepositPayload
    if (
      !payload.documentUid ||
      !payload.personUid ||
      !payload.halDocumentType ||
      !payload.language ||
      !Array.isArray(payload.halDomains) ||
      payload.halDomains.length === 0
    ) {
      return bad('Invalid deposit payload', 'invalid_payload')
    }

    // HAL's terms of use must be explicitly accepted: any caller omitting the flag is refused
    const { termsAccepted = false } = payload
    if (termsAccepted !== true) {
      return bad('HAL terms of use not accepted', 'terms_not_accepted')
    }

    // Authorization: deposit_hal — or deposit_hal_unauthenticated, which additionally waives the
    // perspective person's hal_login requirement — on the perspective person.
    const person = await service.getPersonByUid(payload.personUid)
    if (!person) return bad('Person not found', 'person_not_found', 404)

    const ability = abilityFromAuthzContext(session.user.authz)
    const canUnauthenticated = ability.can(
      PermissionAction.deposit_hal_unauthenticated,
      person,
    )
    if (
      !ability.can(PermissionAction.deposit_hal, person) &&
      !canUnauthenticated
    ) {
      return bad(
        'Not allowed to deposit on behalf of this person',
        'forbidden',
        403,
      )
    }

    const document = await service.fetchDocumentById(payload.documentUid)
    if (!document) return bad('Document not found', 'document_not_found', 404)

    // Eligibility gates (shared with the client form).
    const eligibility = validateDepositEligibility(
      document,
      person,
      payload.halDocumentType,
      {
        allowUnauthenticated: canUnauthenticated,
        contributorRolesFilter: parseStrArrayEnvVar(
          process.env.NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER,
        ),
      },
    )
    if (!eligibility.ok)
      return bad('Document is not eligible', eligibility.reason)

    // Per-type conditional metadata (shared config with the client form).
    const conditionalValues = {
      conferenceTitle: payload.conferenceTitle,
      conferenceCity: payload.conferenceCity,
      conferenceStartDate: payload.conferenceStartDate,
      conferenceCountry: payload.conferenceCountry,
      institution: payload.institution,
      bookTitle: payload.bookTitle,
      supervisor: payload.supervisor,
    }
    if (isHalDocumentType(payload.halDocumentType)) {
      const missing = validateConditionalFields(
        payload.halDocumentType,
        conditionalValues,
      )
      if (missing.length > 0) {
        return bad('Missing required field', `missing_field:${missing[0]}`)
      }
    }

    // File-metadata invariants: at most one main file; a main file requires a license.
    const files = payload.files ?? []
    const mains = files.filter((f) => f.isMain)
    if (mains.length > 1)
      return bad('At most one main file is allowed', 'multiple_main_files')
    if (mains.length === 1 && !mains[0].license) {
      return bad(
        'The main file requires a license',
        'main_file_license_required',
      )
    }

    // THESE/HDR always require a main file (moderated ZIP deposit).
    if (
      isHalDocumentType(payload.halDocumentType) &&
      requiresMainFile(payload.halDocumentType) &&
      mains.length === 0
    ) {
      return bad('A main file is required', 'missing_main_file')
    }

    // Every announced file must be in the upload, before anything is written
    const uploads: { meta: DepositFileMeta; file: File }[] = []
    for (const meta of files) {
      const file = form.get(meta.field)
      if (!(file instanceof File))
        return bad(`Missing file for ${meta.field}`, 'file_missing_from_upload')
      uploads.push({ meta, file })
    }

    // Files are written before the transaction (no I/O inside it), in a
    // directory keyed independently of the deposit id
    const fileInputs: HalDepositFileInput[] = []
    if (uploads.length > 0) {
      uploadDir = halFilesDir(randomUUID())
      await fs.promises.mkdir(uploadDir, { recursive: true })
      for (const { meta, file } of uploads) {
        const fileName = path.basename(file.name)
        const filePath = path.join(
          /*turbopackIgnore: true*/ uploadDir,
          fileName,
        )
        await fs.promises.writeFile(
          filePath,
          Buffer.from(await file.arrayBuffer()),
        )
        fileInputs.push({
          filePath,
          fileName,
          isMain: meta.isMain,
          mimeType: file.type || 'application/octet-stream',
          fileSource: meta.fileSource,
          fileType: meta.fileType,
          visibility: meta.visibility,
          license: meta.license,
        })
      }
    }

    const created = await service.createHalDepositWithFiles(
      {
        documentUid: payload.documentUid,
        personUid: payload.personUid,
        halDocumentType: payload.halDocumentType,
        halDomains: payload.halDomains,
        language: payload.language,
        conferenceTitle: payload.conferenceTitle ?? null,
        conferenceCity: payload.conferenceCity ?? null,
        conferenceStartDate: payload.conferenceStartDate ?? null,
        conferenceCountry: payload.conferenceCountry ?? null,
        institution: payload.institution ?? null,
        bookTitle: payload.bookTitle ?? null,
        supervisor: payload.supervisor ?? null,
      },
      fileInputs,
    )
    return NextResponse.json(created.toJson(), { status: 201 })
  } catch (error) {
    console.error('❌ Error creating HAL deposit:', error)
    // The transaction rolled the deposit back; remove the files written for it
    // (orphan files are acceptable, orphan rows are not)
    if (uploadDir) {
      await fs.promises
        .rm(uploadDir, { recursive: true, force: true })
        .catch(() => undefined)
    }
    return bad('Internal Server Error', 'internal_error', 500)
  }
}
