import {
  DocumentWithRelations as DbDocument,
  documentLatestHalDepositInclude,
} from '@/prisma-schema/extended-client'
import {
  AuthorityOrganization as DbAuthorityOrganization,
  Concept as DbConcept,
  DocumentState,
  HalDepositStatus,
  OAStatus,
  Person as DbPerson,
  Prisma,
} from '@prisma/client'
import {
  ACTION_REQUIRED_DEPOSIT_STATUSES,
  Document,
  DocumentType,
  IN_MODERATION_DEPOSIT_STATUSES,
} from '@/types/Document'
import { AbstractDAO } from '@/lib/daos/AbstractDAO'
import { PersonDAO } from './PersonDAO'
import { SourcePersonDAO } from '@/lib/daos/SourcePersonDAO'
import {
  BibliographicPlatform,
  getBibliographicPlatformDbValue,
} from '@/types/BibliographicPlatform'
import { ConceptDAO } from '@/lib/daos/ConceptDAO'
import { ConceptJson } from '@/types/Concept'
import { LocRelatorHelper } from '@/types/LocRelator'
import { parseStrArrayEnvVar } from '@/utils/parseStrArrayEnvVar'
import QueryMode = Prisma.QueryMode
import { PublicationIdentifier } from '@/types/PublicationIdentifier'
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library'
import { Literal, LiteralJson } from '@/types/Literal'
import { AuthorityOrganizationDAO } from '@/lib/daos/AuthorityOrganizationDAO'
import {
  halStatusFilterDependsOnDeposits,
  HalStatusFilterValue,
} from '@/types/HalStatusFilter'
import { DashboardDocumentData } from '@/types/DashboardDocumentData'
import { batchPageArgs, fetchInBatches } from '@/lib/daos/fetchInBatches'
import {
  normalizeSearchText,
  tokenizeDocumentSearchQuery,
} from '@/utils/fuzzySearch/fuzzySearch'
import { expandSearchTokens } from '@/lib/daos/search/SearchTermExpander'
import { backfillNormalizedColumn } from '@/lib/daos/search/backfillNormalizedColumn'

type DbColumnFilters =
  | { id: 'date'; value: [string | null, string | null] }
  | { id: 'type'; value: DocumentType[] }
  | { id: 'oaStatus'; value: (OAStatus | 'UNKNOWN')[] }
  | { id: string; value: string | string[] }

interface FetchDocumentsFromDBParams {
  searchTerm: string
  searchLang: string
  page: number
  pageSize: number
  columnFilters: DbColumnFilters[]
  sorting: { id: string; desc: boolean }[]
  contributorUids: string[]
  halCollectionCodes: string[]
  areHalCollectionCodesOmitted: boolean
  // Whether the user may deposit on behalf of the perspective
  showsActionRequiredDeposits?: boolean
}

// Mirrors FetchDocumentsFromDBParams minus paging and sorting.
interface CountDocumentsFromDBParams {
  searchTerm: string
  searchLang: string
  columnFilters: DbColumnFilters[]
  contributorUids: string[]
  halCollectionCodes: string[]
  areHalCollectionCodesOmitted: boolean
  // Whether the user may deposit on behalf of the perspective
  showsActionRequiredDeposits?: boolean
}

/** Column filters matched as free text, like the global search term. */
const TEXT_SEARCH_FILTER_IDS = ['titles', 'contributions', 'publishedIn']

/** Documents whose latest HAL deposit is in moderation or awaits an action. */
type PendingHalDepositDocumentIds = {
  inModeration: number[]
  actionRequired: number[]
}

export class DocumentDAO extends AbstractDAO {
  /**
   * Create or update a Document record in the database
   * @param document - The Document object to create or update
   * @returns The created or updated Document record
   */
  public async createOrUpdateDocument(
    document: Document,
  ): Promise<Pick<DbDocument, 'id' | 'uid'>> {
    const {
      uid,
      titles,
      abstracts,
      subjects,
      contributions,
      records,
      journal,
      volume,
      issue,
      pages,
    } = document

    try {
      // Only the fields used by the obsolete-contribution/subject diffing below are read
      // off the existing row; everything else is (re)written by the upserts that follow.
      const existing = await this.prismaClient.document.findUnique({
        where: { uid: uid },
        select: {
          id: true,
          contributions: { select: { person: { select: { uid: true } } } },
          subjects: { select: { uid: true } },
        },
      })

      // The created/updated row is only used for its id (write loops below) and its uid
      // (returned to callers, which merely truthiness-check it) — no relations are read.
      let dbDocument: Pick<DbDocument, 'id' | 'uid'>

      let journalId: number | null = null

      if (journal) {
        if (!journal.issnL) {
          throw new Error('Journal is missing issnL')
        }
        const dbJournal = await this.prismaClient.journal.upsert({
          where: { issnL: journal.issnL },
          update: {
            publisher: journal.publisher,
            title: journal.title,
            normalizedTitle: normalizeSearchText(journal.title),
          },
          create: {
            issnL: journal.issnL,
            publisher: journal.publisher,
            title: journal.title,
            normalizedTitle: normalizeSearchText(journal.title),
          },
        })

        journalId = dbJournal.id

        await this.prismaClient.journalIdentifier.deleteMany({
          where: { journalId: journalId },
        })

        for (const identifier of journal.identifiers) {
          await this.prismaClient.journalIdentifier.create({
            data: {
              type: identifier.type,
              value: identifier.value,
              format: identifier.format,
              journalId: journalId,
            },
          })
        }
      }

      if (!existing) {
        dbDocument = await this.prismaClient.document.create({
          data: {
            uid: uid,
            documentType: document.documentType,
            oaStatus: document.oaStatus,
            title_locale_0: document.getTitleInLocale(0),
            title_locale_1: document.getTitleInLocale(1),
            title_locale_2: document.getTitleInLocale(2),
            publicationDate: document.publicationDate,
            publicationDateStart: document.publicationDateStart
              ? document.publicationDateStart.toISOString()
              : null,
            publicationDateEnd: document.publicationDateEnd
              ? document.publicationDateEnd.toISOString()
              : null,
            upwOAStatus: document.upwOAStatus,
            journal: journalId ? { connect: { id: journalId } } : undefined,
            volume,
            issue,
            pages,
          },
          select: { id: true, uid: true },
        })
      } else {
        // Remove obsolete contributions
        const existingContributors = new Set(
          existing.contributions.map((c) => c.person.uid),
        )
        const newContributors = new Set(contributions.map((c) => c.person.uid))
        const contributorsToRemove = [...existingContributors].filter(
          (uid) => !newContributors.has(uid),
        )

        if (contributorsToRemove.length > 0) {
          await this.prismaClient.contribution.deleteMany({
            where: {
              documentId: existing.id,
              person: {
                uid: { in: contributorsToRemove },
              },
            },
          })
        }

        // Remove obsolete subjects
        const existingSubjects = new Set(existing.subjects.map((s) => s.uid))
        const newSubjects = new Set(subjects.map((s) => s.uid))
        const subjectsToRemove = [...existingSubjects].filter(
          (uid) => !newSubjects.has(uid),
        )

        if (subjectsToRemove.length > 0) {
          await this.prismaClient.document.update({
            where: { id: existing.id },
            data: {
              subjects: {
                disconnect: subjectsToRemove.map((uid) => ({ uid })),
              },
            },
          })
        }

        dbDocument = await this.prismaClient.document.update({
          where: { uid },
          data: {
            documentType: document.documentType,
            oaStatus: document.oaStatus,
            title_locale_0: document.getTitleInLocale(0),
            title_locale_1: document.getTitleInLocale(1),
            title_locale_2: document.getTitleInLocale(2),
            publicationDate: document.publicationDate,
            publicationDateStart: document.publicationDateStart
              ? document.publicationDateStart.toISOString()
              : null,
            publicationDateEnd: document.publicationDateEnd
              ? document.publicationDateEnd.toISOString()
              : null,
            upwOAStatus: document.upwOAStatus,
            journal: journalId ? { connect: { id: journalId } } : undefined,
            state: DocumentState.default, // reset state to default on update
            volume,
            issue,
            pages,
          },
          select: { id: true, uid: true },
        })
      }

      // Incoming data is authoritative: literals absent from it are removed.
      // The graph rebuilds its title/abstract set from a single winning source
      // record on every recomputation, so a language can disappear entirely.
      await this.prismaClient.documentTitle.deleteMany({
        where: {
          documentId: dbDocument.id,
          NOT: { language: { in: titles.map((title) => title.language) } },
        },
      })
      await this.prismaClient.documentAbstract.deleteMany({
        where: {
          documentId: dbDocument.id,
          NOT: {
            language: { in: abstracts.map((abstract) => abstract.language) },
          },
        },
      })

      for (const title of titles) {
        await this.prismaClient.documentTitle.upsert({
          where: {
            documentId_language: {
              documentId: dbDocument.id,
              language: title.language ?? null,
            },
          },
          update: {
            value: title.value,
            normalizedValue: normalizeSearchText(title.value),
          },
          create: {
            documentId: dbDocument.id,
            language: title.language ?? null,
            value: title.value,
            normalizedValue: normalizeSearchText(title.value),
          },
        })
      }
      for (const abstract of abstracts) {
        await this.prismaClient.documentAbstract.upsert({
          where: {
            documentId_language: {
              documentId: dbDocument.id,
              language: abstract.language ?? null,
            },
          },
          update: {
            value: abstract.value,
          },
          create: {
            documentId: dbDocument.id,
            language: abstract.language ?? null,
            value: abstract.value,
          },
        })
      }

      const conceptDAO = new ConceptDAO(this.prismaClient)
      for (const subject of subjects) {
        let concept: DbConcept
        try {
          concept = await conceptDAO.createOrUpdateConcept(subject)
        } catch (error) {
          console.error(
            `Failed to create or update concept for subject: ${subject}`,
            error,
          )
          continue
        }
        const { id: conceptId } = concept
        const { id: documentId } = dbDocument
        try {
          await this.prismaClient.document.update({
            where: { id: documentId },
            data: { subjects: { connect: { id: conceptId } } },
          })
        } catch (error) {
          console.error(
            `Failed to upsert document subject for concept ID: ${conceptId} and document ID: ${documentId}`,
            error,
          )
        }
      }

      const personDAO = new PersonDAO(this.prismaClient)
      const authorityOrganizationDAO = new AuthorityOrganizationDAO(
        this.prismaClient,
      )
      for (const contribution of contributions) {
        let person: DbPerson
        try {
          person = await personDAO.createOrUpdatePerson(contribution.person)
        } catch (error) {
          console.error(
            `Failed to create or update person for contribution: ${contribution}`,
            error,
          )
          continue
        }

        const { id: personId } = person
        const { id: documentId } = dbDocument

        try {
          await this.prismaClient.contribution.upsert({
            where: {
              personId_documentId: {
                personId,
                documentId,
              },
            },
            update: {
              roles: { set: contribution.getRoleLabels() },
              affiliations: { set: [] },
            },
            create: {
              personId,
              documentId,
              roles: { set: contribution.getRoleLabels() },
            },
          })
        } catch (error) {
          console.error(
            `Failed to upsert contribution for person ID: ${personId} and document ID: ${documentId}`,
            error,
          )
        }

        for (const affiliation of contribution.affiliations) {
          let authorityOrganization: DbAuthorityOrganization
          try {
            authorityOrganization =
              await authorityOrganizationDAO.createOrUpdateAuthorityOrganization(
                affiliation,
              )
            const { id: authorityId } = authorityOrganization
            try {
              await this.prismaClient.contribution.update({
                where: {
                  personId_documentId: {
                    personId,
                    documentId,
                  },
                },
                data: {
                  affiliations: {
                    connect: { id: authorityId },
                  },
                },
              })
            } catch (error) {
              console.error(
                `Failed to upsert contribution affiliation for authority organization ID: ${authorityId} and contribution document ID: ${documentId} and person ID: ${personId}`,
                error,
              )
            }
          } catch (error) {
            console.error(
              `Failed to create or update authority organization for contribution: ${contribution}`,
              error,
            )
          }
        }
      }

      const incomingUids = new Set(records.map((r) => r.uid))

      // Remove records no longer present
      await this.prismaClient.documentRecord.deleteMany({
        where: {
          documentId: dbDocument.id,
          uid: { notIn: Array.from(incomingUids) },
        },
      })

      const sourcePersonDAO = new SourcePersonDAO(this.prismaClient)

      for (const record of records) {
        try {
          // Ensure each source contributor exists with its identifiers before
          // connecting it to the document record's contributions.
          for (const contribution of record.contributions) {
            await sourcePersonDAO.createOrUpdateSourcePerson(
              contribution.person,
            )
          }

          const documentRecord = await this.prismaClient.documentRecord.upsert({
            where: {
              uid: record.uid,
            },
            update: {
              url: record.url,
              sourceIdentifier: record.sourceIdentifier,
              documentTypes: record.documentTypes,
              publicationDate: record.publicationDate,
              titles: record.titles.map((title) => title.toJson()),
              halCollectionCodes: record.halCollectionCodes || [],
              halSubmitType: record.halSubmitType,
              journal: record.journal && {
                connectOrCreate: {
                  where: { uid: record.journal.uid },
                  create: {
                    uid: record.journal.uid,
                    source: record.journal.source,
                    sourceId: record.journal.sourceId,
                    publisher: record.journal.publisher,
                    titles: record.journal.titles,
                  },
                },
              },
              contributions: {
                deleteMany: {},
                create: record.contributions.map((contribution) => ({
                  role: LocRelatorHelper.toLabel(contribution.role),
                  person: {
                    connect: { uid: contribution.person.uid },
                  },
                })),
              },
              identifiers: {
                set: [],
              },
              document: { connect: { id: dbDocument.id } },
              platform: {
                set: getBibliographicPlatformDbValue(record.platform),
              },
            },
            create: {
              uid: record.uid,
              url: record.url,
              sourceIdentifier: record.sourceIdentifier,
              documentTypes: record.documentTypes,
              publicationDate: record.publicationDate,
              titles: record.titles.map((title) => title.toJson()),
              platform: getBibliographicPlatformDbValue(record.platform),
              halCollectionCodes: record.halCollectionCodes || [],
              halSubmitType: record.halSubmitType,
              journal: record.journal && {
                connectOrCreate: {
                  where: { uid: record.journal.uid },
                  create: {
                    uid: record.journal.uid,
                    source: record.journal.source,
                    sourceId: record.journal.sourceId,
                    publisher: record.journal.publisher,
                    titles: record.journal.titles,
                  },
                },
              },
              contributions: {
                create: record.contributions.map((contribution) => ({
                  role: LocRelatorHelper.toLabel(contribution.role),
                  person: {
                    connect: { uid: contribution.person.uid },
                  },
                })),
              },
              document: { connect: { id: dbDocument.id } },
            },
          })

          await this.upsertIdentifiers(record.identifiers, documentRecord.id)
        } catch (error) {
          console.error(
            `Failed to upsert document record: ${record.uid}`,
            error,
          )
        }
      }

      return dbDocument
    } catch (error) {
      console.error('Error during document creation or update:', error as Error)
      throw new Error(
        `Failed to create or update document: ${(error as Error).message}`,
      )
    }
  }

  computeExistingAnd(where: Prisma.DocumentWhereInput) {
    return where.AND ? (Array.isArray(where.AND) ? where.AND : [where.AND]) : []
  }

  /**
   * Text search (global search term and the titles / contributions /
   * publishedIn column filters) is fuzzy: every word must match, in any
   * order, case- and diacritics-insensitively, against the normalized search
   * columns. A word also matches its typo variants when `searchVariants`
   * provides them (see expandSearchTokens); without it, words match as
   * substrings only.
   */
  createFetchDocumentsWhere(
    {
      searchTerm,
      columnFilters,
      halCollectionCodes,
      areHalCollectionCodesOmitted,
      contributorUids,
    }: {
      searchTerm: string
      searchLang: string
      columnFilters: DbColumnFilters[]
      contributorUids: string[]
      halCollectionCodes: string[]
      areHalCollectionCodesOmitted: boolean
    },
    searchVariants: Map<string, string[]> = new Map(),
    pendingHalDeposits: PendingHalDepositDocumentIds = {
      inModeration: [],
      actionRequired: [],
    },
  ): Prisma.DocumentWhereInput {
    const variantsOf = (token: string) => searchVariants.get(token) ?? [token]
    const containsAnyVariant = <Field extends string>(
      field: Field,
      token: string,
    ) => ({
      OR: variantsOf(token).map(
        (variant) =>
          ({ [field]: { contains: variant } }) as Record<
            Field,
            { contains: string }
          >,
      ),
    })
    // All the words of a column filter must match the same title / person /
    // journal
    const everyTokenMatches = <Field extends string>(
      field: Field,
      value: string,
    ) => ({
      AND: tokenizeDocumentSearchQuery(value).map((token) =>
        containsAnyVariant(field, token),
      ),
    })

    const publicationListRolesFilter = parseStrArrayEnvVar(
      process.env.NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER,
    )

    const perspectiveRolesFilter: string[] = parseStrArrayEnvVar(
      process.env.PERSPECTIVE_ROLES_FILTER,
    )

    let where: Prisma.DocumentWhereInput = {}
    const contributionFilters: Prisma.DocumentWhereInput[] = []

    if (publicationListRolesFilter.length > 0) {
      where = {
        ...where,
        contributions: {
          every: {
            roles: {
              hasSome: publicationListRolesFilter,
            },
          },
        },
      }
    }

    const searchTokens = tokenizeDocumentSearchQuery(searchTerm)
    if (searchTokens.length > 0) {
      where = {
        ...where,
        AND: [
          ...this.computeExistingAnd(where),
          ...searchTokens.map((token): Prisma.DocumentWhereInput => ({
            OR: [
              {
                titles: {
                  some: containsAnyVariant('normalizedValue', token),
                },
              },
              {
                contributions: {
                  some: {
                    person: containsAnyVariant('normalizedName', token),
                  },
                },
              },
              {
                publicationDate: {
                  contains: token,
                  mode: QueryMode.insensitive,
                },
              },
              { journal: containsAnyVariant('normalizedTitle', token) },
            ],
          })),
        ],
      }
    }

    columnFilters.forEach((filter) => {
      if (
        filter.id === 'titles' &&
        typeof filter.value === 'string' &&
        tokenizeDocumentSearchQuery(filter.value).length > 0
      ) {
        where = {
          ...where,
          titles: {
            some: everyTokenMatches('normalizedValue', filter.value),
          },
        }
      }

      if (
        filter.id === 'contributions' &&
        typeof filter.value === 'string' &&
        tokenizeDocumentSearchQuery(filter.value).length > 0
      ) {
        const nameFilter: Prisma.DocumentWhereInput = {
          contributions: {
            some: {
              person: everyTokenMatches('normalizedName', filter.value),
            },
          },
        }
        contributionFilters.push(nameFilter)
      }

      if (
        filter.id === 'structures' &&
        Array.isArray(filter.value) &&
        filter.value.length > 0
      ) {
        const structuresFilter: Prisma.DocumentWhereInput = {
          contributions: {
            some: {
              person: {
                uid: {
                  notIn: contributorUids,
                },
              },
              affiliations: {
                some: {
                  uid: {
                    in: filter.value,
                  },
                },
              },
            },
          },
        }
        contributionFilters.push(structuresFilter)
      }

      if (filter.id === 'date' && Array.isArray(filter.value)) {
        const startDate = filter.value[0] || null // Full ISO string date
        const endDate = filter.value[1] || null // Full ISO string date

        const dateConditions: Prisma.DocumentWhereInput[] = []

        if (startDate && endDate) {
          dateConditions.push({
            AND: [
              { publicationDateEnd: { gte: startDate } }, // Document ends after or on startDate
              { publicationDateStart: { lte: endDate } }, // Document starts before or on endDate
            ],
          })
        } else if (startDate) {
          dateConditions.push({
            publicationDateEnd: { gte: startDate }, // Only filter by start date
          })
        } else if (endDate) {
          dateConditions.push({
            publicationDateStart: { lte: endDate }, // Only filter by end date
          })
        }

        if (dateConditions.length > 0) {
          where = {
            ...where,
            AND: [...this.computeExistingAnd(where), ...dateConditions],
          }
        }
      }
      if (
        filter.id === 'concepts' &&
        Array.isArray(filter.value) &&
        filter.value.length > 0
      ) {
        where = {
          ...where,
          AND: [
            ...this.computeExistingAnd(where),
            { subjects: { some: { uid: { in: filter.value } } } },
          ],
        }
      }
      if (filter.id === 'type' && Array.isArray(filter.value)) {
        where = {
          ...where,
          documentType: {
            in: filter.value as DocumentType[],
          },
        }
      }
      if (filter.id === 'oaStatus' && Array.isArray(filter.value)) {
        const hasUnknown = filter.value.includes('UNKNOWN')
        const knownValues = filter.value.filter((v) => v !== 'UNKNOWN')
        where = {
          ...where,
          OR: [
            {
              oaStatus: {
                not: null,
                in: knownValues as OAStatus[],
              },
            },
            {
              upwOAStatus: {
                not: null,
                in: knownValues as OAStatus[],
              },
            },
            ...(hasUnknown
              ? [
                  {
                    oaStatus: null,
                    upwOAStatus: null,
                  },
                ]
              : []),
          ],
        }
      }

      if (filter.id === 'source' && Array.isArray(filter.value)) {
        where = {
          ...where,
          records: {
            some: {
              platform: {
                in: filter.value as BibliographicPlatform[],
              },
            },
          },
        }
      }

      if (
        filter.id === 'publishedIn' &&
        typeof filter.value === 'string' &&
        tokenizeDocumentSearchQuery(filter.value).length > 0
      ) {
        where = {
          ...where,
          journal: everyTokenMatches('normalizedTitle', filter.value),
        }
      }

      if (filter.id === 'halStatus' && Array.isArray(filter.value)) {
        const halStatusOr: Prisma.DocumentWhereInput[] = []
        const halPlatform = getBibliographicPlatformDbValue(
          BibliographicPlatform.HAL,
        )

        filter.value.forEach((type) => {
          if (type === HalStatusFilterValue.InCollection) {
            halStatusOr.push({
              records: {
                some: {
                  platform: halPlatform,
                  halCollectionCodes: {
                    hasSome: halCollectionCodes,
                  },
                },
              },
            })
          }

          if (type === HalStatusFilterValue.OutOfCollection) {
            halStatusOr.push({
              records: {
                some: {
                  platform: halPlatform,
                },
                none: {
                  halCollectionCodes: {
                    hasSome: halCollectionCodes,
                  },
                },
              },
            })
          }

          // Without HAL record, the badge follows the latest deposit's status
          if (type === HalStatusFilterValue.ActionRequired) {
            halStatusOr.push({
              records: { none: { platform: halPlatform } },
              id: { in: pendingHalDeposits.actionRequired },
            })
          }

          if (type === HalStatusFilterValue.InModeration) {
            halStatusOr.push({
              records: { none: { platform: halPlatform } },
              id: { in: pendingHalDeposits.inModeration },
            })
          }

          if (type === HalStatusFilterValue.OutsideHal) {
            halStatusOr.push({
              records: {
                none: {
                  platform: halPlatform,
                },
              },
              id: {
                notIn: [
                  ...pendingHalDeposits.inModeration,
                  ...pendingHalDeposits.actionRequired,
                ],
              },
            })
          }
        })

        where = {
          ...where,
          AND: [
            ...this.computeExistingAnd(where),
            {
              OR: halStatusOr,
            },
          ],
        }
      }
    })

    if (areHalCollectionCodesOmitted) {
      where = {
        ...where,
        records: {
          ...where.records,
          none: {
            OR: [
              {
                halSubmitType: 'file',
              },
              {
                halSubmitType: 'annex',
              },
            ],
            halCollectionCodes: {
              hasSome: halCollectionCodes,
            },
          },
        },
      }
    }

    if (contributorUids && contributorUids.length > 0) {
      const rolesAndUidFilter: Prisma.DocumentWhereInput = {
        contributions: {
          some: {
            person: {
              uid: { in: contributorUids },
            },
            ...(perspectiveRolesFilter.length > 0 && {
              roles: { hasSome: perspectiveRolesFilter },
            }),
          },
        },
      }
      contributionFilters.push(rolesAndUidFilter)
    }

    if (contributionFilters.length > 0) {
      where = {
        ...where,
        AND: [...this.computeExistingAnd(where), ...contributionFilters],
      }
    }

    return where
  }

  createFetchDocumentsOrderBy({
    searchLang,
    sorting,
  }: FetchDocumentsFromDBParams): Prisma.DocumentOrderByWithRelationInput[] {
    const searchLangIndex =
      process.env.NEXT_PUBLIC_SUPPORTED_LOCALES?.split(',').indexOf(
        searchLang,
      ) || 0
    const sortingTitleFieldName = `title_locale_${searchLangIndex}`

    return sorting.map((sort) => {
      if (sort.id === 'titles') {
        return {
          [sortingTitleFieldName]: sort.desc ? 'desc' : 'asc',
        }
      }

      if (sort.id === 'date') {
        return {
          publicationDateStart: {
            sort: sort.desc ? 'desc' : 'asc',
            nulls: 'last',
          },
        }
      }

      if (sort.id === 'publishedIn') {
        return {
          journal: {
            title: sort.desc ? 'desc' : 'asc',
          },
        }
      }

      return { [sort.id]: sort.desc ? 'desc' : 'asc' }
    })
  }

  public async fetchDocuments(params: FetchDocumentsFromDBParams): Promise<{
    documents: Document[]
    totalItems: number
  }> {
    const { page, pageSize } = params

    const skip = (page - 1) * pageSize

    const where = this.createFetchDocumentsWhere(
      params,
      await this.expandTextSearch(params),
      await this.fetchPendingHalDepositDocumentIds(params),
    )
    const orderBy = this.createFetchDocumentsOrderBy(params)

    const dbDocuments = await this.prismaClient.document.findMany({
      where,
      skip,
      take: pageSize,
      orderBy,
      include: {
        titles: true,
        abstracts: true,
        subjects: {
          include: {
            labels: true,
          },
        },
        contributions: {
          include: {
            affiliations: {
              include: {
                identifiers: true,
              },
            },
            person: {
              include: {
                identifiers: true,
                memberships: {
                  include: {
                    organizationUnit: {
                      include: {
                        labels: true,
                        parents: { include: { parent: true } },
                        identifiers: true,
                        descriptions: true,
                      },
                    },
                  },
                },
                records: {
                  include: {
                    identifiers: true,
                  },
                },
              },
            },
          },
        },
        records: {
          include: {
            identifiers: true,
            contributions: {
              include: {
                person: { include: { identifiers: true } },
              },
            },
            journal: true,
          },
        },
        journal: {
          include: {
            identifiers: true,
          },
        },
        ...documentLatestHalDepositInclude,
      },
    })

    const totalItems = await this.prismaClient.document.count({ where })

    return {
      documents: dbDocuments?.map((dbDocument) => {
        return Document.fromDbDocument(dbDocument)
      }),
      totalItems,
    }
  }

  /**
   * Per-document facts needed by the research-structures directory KPIs:
   * contributor person ids, OA statuses and HAL-record presence of every
   * document whose publication period ends on or after the cutoff, as the
   * date filter of the publications list does.
   */
  public async fetchDocumentStatsSince(cutoff: Date): Promise<
    {
      id: number
      oaStatus: OAStatus | null
      upwOAStatus: OAStatus | null
      hasHalRecord: boolean
      personIds: number[]
    }[]
  > {
    const documents = await this.prismaClient.document.findMany({
      where: { publicationDateEnd: { gte: cutoff } },
      select: {
        id: true,
        oaStatus: true,
        upwOAStatus: true,
        records: { select: { platform: true } },
        contributions: { select: { personId: true } },
      },
    })
    return documents.map((document) => ({
      id: document.id,
      oaStatus: document.oaStatus,
      upwOAStatus: document.upwOAStatus,
      hasHalRecord: document.records.some(
        (record) => record.platform === 'hal',
      ),
      personIds: document.contributions.map(
        (contribution) => contribution.personId,
      ),
    }))
  }

  /**
   * Documents of the perimeter, with a publication date, contributed with one
   * of the perspective roles. Shared by the dashboard queries.
   */
  private dashboardDocumentsWhere(
    contributorUids: string[],
  ): Prisma.DocumentWhereInput {
    const perspectiveRolesFilter: string[] = parseStrArrayEnvVar(
      process.env.PERSPECTIVE_ROLES_FILTER,
    )
    return {
      publicationDateStart: { not: null },
      contributions: {
        some: {
          person: {
            uid: { in: contributorUids },
          },
          ...(perspectiveRolesFilter.length > 0 && {
            roles: { hasSome: perspectiveRolesFilter },
          }),
        },
      },
    }
  }

  /** Oldest publication year of the perimeter, null when it has no document. */
  public async fetchOldestPublicationYear(
    contributorUids: string[],
  ): Promise<number | null> {
    if (contributorUids.length === 0) return null
    const { _min } = await this.prismaClient.document.aggregate({
      _min: { publicationDateStart: true },
      where: this.dashboardDocumentsWhere(contributorUids),
    })
    return _min.publicationDateStart?.getUTCFullYear() ?? null
  }

  /**
   * Dashboard documents published between fromYear and toYear (inclusive),
   * most recent first. Loaded in batches to stay under the bind variables limit.
   */
  public async fetchOAYearDocuments(
    contributorUids: string[],
    fromYear: number,
    toYear: number,
  ): Promise<{ documents: (DashboardDocumentData & { year: number })[] }> {
    if (contributorUids.length === 0) return { documents: [] }
    const where: Prisma.DocumentWhereInput = {
      ...this.dashboardDocumentsWhere(contributorUids),
      publicationDateStart: {
        gte: new Date(Date.UTC(fromYear, 0, 1)),
        lt: new Date(Date.UTC(toYear + 1, 0, 1)),
      },
    }

    const dbDocuments = await fetchInBatches((cursorId, batchSize) =>
      this.prismaClient.document.findMany({
        select: {
          id: true,
          uid: true,
          oaStatus: true,
          publicationDate: true,
          publicationDateStart: true,
          upwOAStatus: true,
          contributions: {
            select: {
              person: { select: { uid: true } },
              affiliations: {
                select: {
                  uid: true,
                  displayNames: true,
                  places: true,
                },
              },
            },
          },
        },
        where,
        ...batchPageArgs(cursorId, batchSize),
      }),
    )

    return {
      documents: dbDocuments
        // Already guaranteed by the where clause; narrows the Prisma type.
        .filter(
          (doc): doc is typeof doc & { publicationDateStart: Date } =>
            doc.publicationDateStart !== null,
        )
        .sort(
          (a, b) =>
            b.publicationDateStart.getTime() - a.publicationDateStart.getTime(),
        )
        .map((doc) => ({
          year: doc.publicationDateStart.getUTCFullYear(),
          uid: doc.uid,
          oaStatus: doc.oaStatus,
          publicationDate: doc.publicationDate,
          upwOAStatus: doc.upwOAStatus,
          contributions: doc.contributions.map((contribution) => ({
            ...contribution,
            affiliations: contribution.affiliations.map((affiliation) => ({
              ...affiliation,
              places: affiliation.places as {
                latitude: number
                longitude: number
              }[],
            })),
          })),
        })),
    }
  }

  /**
   * The count half of {@link fetchDocuments}: same where clause, no paging and
   * no sorting. Used for the badge of a tab the user is not currently on — the
   * active tab's badge comes from the `totalItems` the list query already
   * returns.
   */
  public async countDocuments(
    params: CountDocumentsFromDBParams,
  ): Promise<number> {
    return this.prismaClient.document.count({
      where: this.createFetchDocumentsWhere(
        params,
        await this.expandTextSearch(params),
        await this.fetchPendingHalDepositDocumentIds(params),
      ),
    })
  }

  /**
   * Ids of the documents without HAL record whose latest HAL deposit (by
   * creation date) is in moderation or awaits an action. Prisma cannot express
   * "latest related row" in a where clause, hence the raw query; only run when
   * the halStatus filter needs it. Excluding documents with a HAL record keeps
   * the lists small: they only hold deposits not harvested yet.
   */
  private async fetchPendingHalDepositDocumentIds({
    columnFilters,
    showsActionRequiredDeposits = false,
  }: CountDocumentsFromDBParams): Promise<PendingHalDepositDocumentIds> {
    if (!halStatusFilterDependsOnDeposits(columnFilters)) {
      return { inModeration: [], actionRequired: [] }
    }

    const rows = await this.prismaClient.$queryRaw<
      { documentId: number; status: HalDepositStatus }[]
    >`
      SELECT "documentId", status
      FROM (
        SELECT DISTINCT ON ("documentId") "documentId", status
        FROM "HalDeposit"
        ORDER BY "documentId", "createdAt" DESC, id DESC
      ) latest
      WHERE NOT EXISTS (
        SELECT 1 FROM "DocumentRecord" record
        WHERE record."documentId" = latest."documentId"
          AND record.platform::text = ${getBibliographicPlatformDbValue(BibliographicPlatform.HAL)}
      )
    `
    const idsWith = (statuses: HalDepositStatus[]) =>
      rows
        .filter((row) => statuses.includes(row.status))
        .map((row) => row.documentId)
    return {
      inModeration: idsWith(IN_MODERATION_DEPOSIT_STATUSES),
      // Hidden from non-depositors: these documents then count as outside HAL
      actionRequired: showsActionRequiredDeposits
        ? idsWith(ACTION_REQUIRED_DEPOSIT_STATUSES)
        : [],
    }
  }

  /** Typo variants of the words of the global search and text filters. */
  private async expandTextSearch({
    searchTerm,
    columnFilters,
  }: CountDocumentsFromDBParams): Promise<Map<string, string[]>> {
    const texts = [
      searchTerm,
      ...columnFilters
        .filter((filter) => TEXT_SEARCH_FILTER_IDS.includes(filter.id))
        .map((filter) => filter.value)
        .filter((value): value is string => typeof value === 'string'),
    ]
    const tokens = texts.flatMap(tokenizeDocumentSearchQuery)
    return tokens.length > 0
      ? expandSearchTokens(this.prismaClient, tokens)
      : new Map()
  }

  async fetchDocumentById(uid: string): Promise<Document | null> {
    const dbDocument = await this.prismaClient.document.findUnique({
      where: { uid },
      include: {
        titles: true,
        abstracts: true,
        contributions: {
          include: {
            affiliations: {
              include: {
                identifiers: true,
              },
            },
            person: {
              include: {
                identifiers: true,
                memberships: {
                  include: {
                    organizationUnit: {
                      include: {
                        labels: true,
                        parents: { include: { parent: true } },
                        descriptions: true,
                        identifiers: true,
                      },
                    },
                  },
                },
                records: {
                  include: {
                    identifiers: true,
                  },
                },
              },
            },
          },
        },
        records: {
          include: {
            identifiers: true,
            contributions: {
              include: { person: { include: { identifiers: true } } },
            },
            journal: true,
          },
        },
        subjects: {
          include: {
            labels: true,
          },
        },
        journal: {
          include: {
            identifiers: true,
          },
        },
      },
    })

    return dbDocument ? Document.fromDbDocument(dbDocument) : null
  }

  async deleteConceptsFromDocument(
    documentUid: string,
    conceptUids: string[],
  ): Promise<void> {
    const document = await this.prismaClient.document.findUnique({
      where: { uid: documentUid },
      select: { id: true },
    })

    if (!document) {
      throw new Error(`Document with UID ${documentUid} not found`)
    }

    await this.prismaClient.document.update({
      where: { id: document.id },
      data: {
        subjects: {
          disconnect: conceptUids.map((uid) => ({ uid })),
        },
      },
    })
  }

  async addConceptsToDocument(
    documentUid: string,
    concepts: ConceptJson[],
  ): Promise<void> {
    const document = await this.prismaClient.document.findUnique({
      where: { uid: documentUid },
      select: { id: true },
    })

    if (!document) {
      throw new Error(`Document with UID ${documentUid} not found`)
    }

    await this.prismaClient.document.update({
      where: { id: document.id },
      data: {
        subjects: {
          connect: concepts.map((concept) => ({ uid: concept.uid })),
        },
      },
    })
  }

  /**
   * Replace a document's titles in one transaction.
   * @returns the replaced titles, read in the same transaction
   */
  async modifyTitles(
    documentUid: string,
    titles: Literal[],
  ): Promise<Literal[]> {
    return this.transaction(async (tx) => {
      const document = await tx.document.findUnique({
        where: { uid: documentUid },
        select: {
          id: true,
          titles: {
            select: { language: true, value: true },
            orderBy: { id: 'asc' },
          },
        },
      })

      if (!document) {
        throw new Error(`Document with UID ${documentUid} not found`)
      }

      await tx.documentTitle.deleteMany({
        where: { documentId: document.id },
      })

      await tx.document.update({
        where: { id: document.id },
        data: {
          titles: {
            createMany: {
              data: titles.map((title) => ({
                language: title.language,
                value: title.value,
                normalizedValue: normalizeSearchText(title.value),
              })),
            },
          },
        },
      })

      return document.titles.map((title) => Literal.fromDbLiteral(title))
    })
  }

  /**
   * Replace a document's abstracts in one transaction.
   * @returns the replaced abstracts, read in the same transaction
   */
  async modifyAbstracts(
    documentUid: string,
    abstracts: Literal[],
  ): Promise<Literal[]> {
    return this.transaction(async (tx) => {
      const document = await tx.document.findUnique({
        where: { uid: documentUid },
        select: {
          id: true,
          abstracts: {
            select: { language: true, value: true },
            orderBy: { id: 'asc' },
          },
        },
      })

      if (!document) {
        throw new Error(`Document with UID ${documentUid} not found`)
      }

      await tx.documentAbstract.deleteMany({
        where: { documentId: document.id },
      })

      await tx.document.update({
        where: { id: document.id },
        data: {
          abstracts: {
            createMany: {
              data: abstracts.map((abstract) => ({
                language: abstract.language,
                value: abstract.value,
              })),
            },
          },
        },
      })

      return document.abstracts.map((abstract) =>
        Literal.fromDbLiteral(abstract),
      )
    })
  }

  public async deleteDocumentByUid(uid: string): Promise<void> {
    await this.transaction(async (tx) => {
      const doc = await tx.document.findUnique({
        where: { uid },
        select: { id: true },
      })
      if (!doc) return

      await tx.document.update({
        where: { id: doc.id },
        data: { subjects: { set: [] } },
      })

      await tx.documentRecord.deleteMany({ where: { documentId: doc.id } })
      await tx.contribution.deleteMany({ where: { documentId: doc.id } })
      await tx.documentTitle.deleteMany({ where: { documentId: doc.id } })
      await tx.documentAbstract.deleteMany({ where: { documentId: doc.id } })

      await tx.document.delete({ where: { id: doc.id } })
    })
  }

  public async getContributorUidsByDocumentUid(uid: string): Promise<string[]> {
    const document = await this.prismaClient.document.findUnique({
      where: { uid },
      include: {
        contributions: {
          include: {
            person: {
              select: { uid: true },
            },
          },
        },
      },
    })

    if (!document) {
      return []
    }

    return document.contributions.map((contribution) => contribution.person.uid)
  }

  public async markDocumentsWaitingForUpdate(uids: string[]) {
    await this.prismaClient.document.updateMany({
      where: { uid: { in: uids } },
      data: { state: DocumentState.waiting_for_update },
    })

    return this.prismaClient.document.findMany({
      where: { uid: { in: uids } },
      select: { uid: true, state: true },
    })
  }

  /**
   * Unfreeze documents whose graph round-trip failed: no `document_updated`
   * message will re-write them, so their state must be reset here. Only
   * documents currently `waiting_for_update` are touched.
   */
  public async resetDocumentsWaitingForUpdate(uids: string[]) {
    await this.prismaClient.document.updateMany({
      where: { uid: { in: uids }, state: DocumentState.waiting_for_update },
      data: { state: DocumentState.default },
    })

    return this.prismaClient.document.findMany({
      where: { uid: { in: uids } },
      select: { uid: true, state: true },
    })
  }

  public async getDocumentLabelsByUid(
    uid: string,
  ): Promise<Record<string, string>> {
    const document = await this.prismaClient.document.findUnique({
      where: { uid },
      include: { titles: true },
    })

    if (!document) {
      return {}
    }

    const labels: Record<string, string> = {}
    for (const title of document.titles) {
      if (title.value && title.language) {
        labels[title.language] = title.value
      }
    }
    return labels
  }

  public async updateDocumentTypeByUid(
    uid: string,
    documentType: DocumentType,
  ): Promise<void> {
    const doc = await this.prismaClient.document.findUnique({
      where: { uid },
      select: { id: true },
    })

    if (!doc) {
      throw new Error(`Document with UID ${uid} not found`)
    }

    await this.prismaClient.document.update({
      where: { id: doc.id },
      data: {
        documentType,
      },
    })
  }

  public async updatePublicationDateByUid(
    uid: string,
    publicationDate: string | null,
  ): Promise<void> {
    const doc = await this.prismaClient.document.findUnique({
      where: { uid },
      select: { id: true },
    })

    if (!doc) {
      throw new Error(`Document with UID ${uid} not found`)
    }

    await this.prismaClient.document.update({
      where: { id: doc.id },
      data: {
        publicationDate,
      },
    })
  }

  /**
   * Handle potential conflicts with existing PublicationIdentifiers
   * @param identifiers - The list of identifiers to check
   * @param currentDocumentRecordId - The ID of the current document record
   */
  private async handleIdentifierConflicts(
    identifiers: PublicationIdentifier[],
    currentDocumentRecordId: number,
  ): Promise<void> {
    const conflictingIdentifiers =
      (await this.prismaClient.publicationIdentifier.findMany({
        where: {
          OR: identifiers.map((identifier) => ({
            type: PublicationIdentifier.publicationIdentifierTypeFromString(
              identifier.type,
            ),
            value: identifier.value,
            documentRecordId: { not: currentDocumentRecordId },
          })),
        },
      })) ?? []

    if (conflictingIdentifiers.length > 0) {
      throw new Error(
        `Conflicting identifiers found: ${conflictingIdentifiers
          .map((id) => `${id.type}:${id.value}`)
          .join(', ')}`,
      )
    }
  }

  /**
   * Upsert PublicationIdentifier for a given document record
   * @param identifiers - The list of identifiers to upsert
   * @param documentRecordId - The ID of the document record
   * @param retries - The number of retries (to handle conflicts on upsert)
   */
  private async upsertIdentifiers(
    identifiers: PublicationIdentifier[],
    documentRecordId: number,
    retries = 0,
  ): Promise<void> {
    try {
      // Get existing identifiers
      const identifiersWithIds =
        (await this.prismaClient.publicationIdentifier.findMany({
          where: {
            OR: identifiers.map((identifier) => ({
              type: PublicationIdentifier.publicationIdentifierTypeFromString(
                identifier.type,
              ),
              value: identifier.value,
            })),
          },
        })) || []

      //Get unexisting identifiers
      const identifiersToCreate =
        identifiers.filter(
          (identifier) =>
            !identifiersWithIds.find(
              (id) =>
                id.type == identifier.type && id.value == identifier.value,
            ),
        ) || []

      // Insert new identifiers
      const newIdentifiers =
        await this.prismaClient.publicationIdentifier.createManyAndReturn({
          data: identifiersToCreate.map((identifier) => ({
            type: PublicationIdentifier.publicationIdentifierTypeFromString(
              identifier.type,
            ),
            value: identifier.value,
          })),
        })

      const identifiersIds = identifiersWithIds
        .concat(newIdentifiers)
        .map((identifier) => {
          return { id: identifier?.id }
        })

      // Insert new identifiers
      await this.prismaClient.documentRecord.update({
        where: { id: documentRecordId },
        data: {
          identifiers: {
            connect: identifiersIds,
          },
        },
      })
    } catch (error: unknown) {
      console.error('Error during identifier upsert:', error as Error)
      if (
        error instanceof PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        // A retry would run in an already-aborted transaction
        if (this.inTransaction) throw error
        if (retries < 3) {
          console.warn('Retrying identifier upsert...')
          await this.upsertIdentifiers(
            identifiers,
            documentRecordId,
            retries + 1,
          )
        } else {
          console.error('Failed to upsert identifiers after 3 retries')
        }
      } else {
        throw new Error(
          `Failed to upsert identifiers: ${(error as Error).message}`,
        )
      }
    }
  }

  /**
   * Fill the search-only normalized columns of titles and journals
   * written before they existed. Idempotent. Returns the updated row count.
   */
  async backfillNormalizedSearchColumns(batchSize?: number): Promise<number> {
    const titles = await backfillNormalizedColumn(
      this.prismaClient,
      async (take) =>
        (
          await this.prismaClient.documentTitle.findMany({
            where: { normalizedValue: null },
            select: { id: true, value: true },
            take,
          })
        ).map((row) => ({ id: row.id, source: row.value })),
      (id, normalized) =>
        this.prismaClient.documentTitle.update({
          where: { id },
          data: { normalizedValue: normalized },
        }),
      batchSize,
    )
    const journals = await backfillNormalizedColumn(
      this.prismaClient,
      async (take) =>
        (
          await this.prismaClient.journal.findMany({
            where: { normalizedTitle: null },
            select: { id: true, title: true },
            take,
          })
        ).map((row) => ({ id: row.id, source: row.title })),
      (id, normalized) =>
        this.prismaClient.journal.update({
          where: { id },
          data: { normalizedTitle: normalized },
        }),
      batchSize,
    )
    return titles + journals
  }
}
