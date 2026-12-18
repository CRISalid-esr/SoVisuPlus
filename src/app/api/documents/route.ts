import { NextRequest, NextResponse } from 'next/server'
import { DocumentService } from '@/lib/services/DocumentService'
import { AgentType, agentTypeFromString } from '@/types/IAgent'
import { documentSearchQueryLengthError } from '@/utils/fuzzySearch/searchQueryLength'
import { requireSession } from '@/app/auth/requireSession'
import { abilityFromAuthzContext } from '@/app/auth/ability'
import { isHiddenPerspective } from '@/app/auth/structureVisibility'

export const GET = async (req: NextRequest) => {
  const { session, error: authError } = await requireSession()
  if (authError) return authError

  try {
    const urlParams = req.nextUrl.searchParams
    const searchTerm = urlParams.get('searchTerm') || ''
    const searchlang =
      urlParams.get('searchLang') ||
      process.env.NEXT_PUBLIC_SUPPORTED_LOCALES?.split(',')[0] ||
      ''
    const page = parseInt(urlParams.get('page') || '1', 10)
    const pageSize = parseInt(urlParams.get('pageSize') || '10', 10)
    const columnFilters = JSON.parse(urlParams.get('columnFilters') || '[]')
    const sorting = JSON.parse(urlParams.get('sorting') || '[]')
    const contributorUid = urlParams.get('contributorUid') || ''
    const contributorType: AgentType | null = agentTypeFromString(
      urlParams.get('contributorType'),
    )
    const halCollectionCodes = JSON.parse(
      urlParams.get('halCollectionCodes') || '[]',
    )
    const areHalCollectionCodesOmitted =
      urlParams.get('areHalCollectionCodesOmitted') === 'true'

    if (!contributorType) {
      return NextResponse.json(
        { error: 'Invalid contributorType' },
        { status: 400 },
      )
    }
    if (await isHiddenPerspective(contributorUid, contributorType)) {
      return NextResponse.json(
        { error: `Structure ${contributorUid} not found` },
        { status: 404 },
      )
    }

    const searchLengthError = documentSearchQueryLengthError(
      searchTerm,
      columnFilters,
    )
    if (searchLengthError) {
      return NextResponse.json({ error: searchLengthError }, { status: 400 })
    }
    const documentService = new DocumentService()
    const { documents, totalItems } = await documentService.fetchDocuments({
      searchTerm,
      searchLang: searchlang,
      page,
      pageSize,
      columnFilters,
      sorting,
      contributorUid,
      contributorType,
      halCollectionCodes,
      areHalCollectionCodesOmitted,
      // Deposits awaiting an action are only revealed to depositors
      ability: abilityFromAuthzContext(session.user.authz),
    })

    return NextResponse.json({
      documents,
      totalItems,
      page,
      limit: pageSize,
    })
  } catch (error) {
    console.error('Error fetching documents:', error)
    return NextResponse.json(
      { error: 'Error fetching documents' },
      { status: 500 },
    )
  }
}
