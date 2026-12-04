import {
  AuthorityOrganizationType,
  Concept as DbConcept,
  Document as DbDocument,
  DocumentRecord as DbDocumentRecord,
  DocumentState,
  Journal as DbJournal,
  OAStatus,
  Prisma,
  PrismaClient,
  PublicationIdentifierType,
  PublicationIdentifierType as DbPublicationIdentifierType,
} from '@prisma/client'
import { AuthorityOrganizationWithRelations as DbAuthorityOrganization } from '@/prisma-schema/extended-client'
import { Document, DocumentType } from '@/types/Document'
import { DocumentDAO } from './DocumentDAO'
import { PersonDAO } from './PersonDAO'
import { Person } from '@/types/Person'
import { Literal } from '@/types/Literal'
import { LocRelator } from '@/types/LocRelator'
import { Contribution } from '@/types/Contribution'
import { Concept } from '@/types/Concept'
import { AgentType } from '@/types/IAgent'
import { DocumentRecord } from '@/types/DocumentRecord'
import {
  BibliographicPlatform,
  isValidBibliographicPlatformName,
} from '@/types/BibliographicPlatform'
import { Journal } from '@/types/Journal'
import { JournalIdentifier } from '@/types/JournalIdentifier'
import { SourceContribution } from '@/types/SourceContribution'
import { SourcePerson } from '@/types/SourcePerson'
import { SourceJournal } from '@/types/SourceJournal'
import { PublicationIdentifier } from '@/types/PublicationIdentifier'
import { PersonWithRelations as DbPerson } from '@/prisma-schema/extended-client'
import { AuthorityOrganization } from '@/types/AuthorityOrganization'
import { AuthorityOrganizationIdentifier } from '@/types/AuthorityOrganizationIdentifier'
import { ConceptDAO } from '@/lib/daos/ConceptDAO'
import { AuthorityOrganizationDAO } from '@/lib/daos/AuthorityOrganizationDAO'
import { expandSearchTokens } from '@/lib/daos/search/SearchTermExpander'

jest.mock('@/lib/daos/search/SearchTermExpander', () => ({
  // "sample" has a (mocked) typo variant, other words expand to themselves
  expandSearchTokens: jest.fn(
    async (_prisma: unknown, tokens: string[]) =>
      new Map(
        tokens.map((token) => [
          token,
          token === 'sample' ? ['sample', 'simple'] : [token],
        ]),
      ),
  ),
}))

jest.mock('@prisma/client', () => {
  const actualPrismaClient = jest.requireActual('@prisma/client')

  const mockPrismaClient: Record<string, unknown> = {
    // Interactive-transaction mock: run the callback against the same client
    $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn(mockPrismaClient),
    ),
    $queryRaw: jest.fn(),
    document: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      updateMany: jest.fn(),
      aggregate: jest.fn(),
    },
    documentTitle: {
      upsert: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    documentAbstract: {
      upsert: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    contribution: {
      upsert: jest.fn(),
      update: jest.fn(),
    },
    documentRecord: {
      upsert: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
    sourcePerson: {
      upsert: jest.fn().mockResolvedValue({ id: 1 }),
      update: jest.fn(),
    },
    publicationIdentifier: {
      createManyAndReturn: jest.fn(),
      findMany: jest.fn(),
    },
    journal: {
      upsert: jest.fn(),
      create: jest.fn(),
    },
    journalIdentifier: {
      upsert: jest.fn(),
      deleteMany: jest.fn(),
      create: jest.fn(),
    },
  }

  return {
    ...actualPrismaClient,
    PrismaClient: jest.fn(() => mockPrismaClient),
  }
})

const mockPrisma = new PrismaClient()

// Minimal document row returned by the publications list query
const mockDbDocumentForDeposit = {
  id: 1,
  uid: 'doc-deposit',
  documentType: DocumentType.Document,
  oaStatus: null,
  titles: [],
  abstracts: [],
  subjects: [],
  contributions: [],
  records: [],
  state: 'default',
  publicationDate: null,
  publicationDateStart: null,
  publicationDateEnd: null,
  upwOAStatus: null,
  journalId: null,
  journal: null,
  volume: null,
  issue: null,
  pages: null,
}

describe('DocumentDAO', () => {
  let documentDAO: DocumentDAO
  beforeEach(() => {
    process.env.NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER =
      '["editor","reviewer"]'
    process.env.PERSPECTIVE_ROLES_FILTER = '["author","co-author"]'
    process.env.NEXT_PUBLIC_SUPPORTED_LOCALES = 'en,fr'
    jest.clearAllMocks()
    ;(mockPrisma.$queryRaw as jest.Mock).mockResolvedValue([])
    documentDAO = new DocumentDAO()
  })

  afterAll(() => {
    process.env.NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER = ''
    process.env.PERSPECTIVE_ROLES_FILTER = ''
    process.env.NEXT_PUBLIC_SUPPORTED_LOCALES = ''
  })

  const document: Document = new Document(
    'doc-123',
    DocumentType.Document,
    OAStatus.GREEN,
    '2022',
    new Date('2022-01-01T00:00:00.000Z'),
    new Date('2022-12-31T23:59:59.000Z'),
    OAStatus.DIAMOND,
    [
      new Literal('Sample Document Title', 'en'),
      new Literal('Sample Second Title', 'fr'),
    ],
    [new Literal('Sample Abstract', 'fr')],
    [
      new Concept(
        'concept-123',
        [
          Literal.fromObject({
            value: 'Concept preferred label',
            language: 'en',
          }),
        ],
        [Literal.fromObject({ value: 'Concept alt label', language: 'en' })],
        'http://example.com/concept/123',
      ),
    ],
    [
      new Contribution(
        new Person(
          'person-1',
          false,
          'john@example.com',
          'John Doe',
          'John',
          'Doe',
          [],
        ),
        [LocRelator.AUTHOR_OF_INTRODUCTION__ETC_],
        [
          new AuthorityOrganization(
            'organization-1',
            ['Some Organization'],
            AuthorityOrganizationType.laboratory,
            [
              {
                latitude: 53,
                longitude: 34,
              },
              { latitude: 24, longitude: 13 },
            ],
            [new AuthorityOrganizationIdentifier('hal', 'organization-1')],
          ),
        ],
      ),
    ],
  )

  it('should create or update a document', async () => {
    const mockDbDocument = {
      id: 1,
      uid: 'doc-123',
      documentType: DocumentType.Document,
      oaStatus: OAStatus.GREEN,
      titles: [],
      abstracts: [],
      subjects: [
        {
          id: 1,
          uid: 'concept-123',
          uri: 'http://example.com/concept/123',
          labels: [
            {
              id: 1,
              value: 'Concept preferred label',
              language: 'en',
              type: 'PREF',
            },
            { id: 2, value: 'Concept alt label', language: 'en', type: 'ALT' },
          ],
        },
      ],
      title_locale_0: '',
      title_locale_1: '',
      title_locale_2: '',
      publicationDate: '2022',
      publicationDateStart: new Date('2022-01-01T00:00:00.000Z'),
      publicationDateEnd: new Date('2022-12-31T23:59:59.000Z'),
      upwOAStatus: OAStatus.DIAMOND,
      contributions: [
        {
          person: {
            id: 1,
            uid: 'person-1',
            email: 'john@example.com',
            displayName: 'John Doe',
            firstName: 'John',
            lastName: 'Doe',
            external: false,
          },
          roles: ['author of introduction, etc.'],
          affiliations: [
            {
              id: 1,
              uid: 'organization-1',
              displayNames: ['Some Organization'],
              places: [
                {
                  latitude: 53,
                  longitude: 34,
                },
                { latitude: 24, longitude: 13 },
              ],
              identifiers: [
                {
                  id: 1,
                  type: 'hal',
                  value: 'organization-1',
                },
              ],
            },
          ],
        },
      ],
      records: [],
      state: 'default',
      journalId: null,
      volume: null,
      issue: null,
      pages: null,
    } as DbDocument

    ;(mockPrisma.document.findUnique as jest.Mock).mockResolvedValue(null)
    ;(mockPrisma.document.create as jest.Mock).mockResolvedValue(mockDbDocument)
    ;(mockPrisma.documentTitle.upsert as jest.Mock).mockResolvedValue(null)
    ;(mockPrisma.documentAbstract.upsert as jest.Mock).mockResolvedValue(null)

    const mockPerson = {
      id: 1,
      displayName: 'John Doe',
    } as DbPerson

    jest
      .spyOn(PersonDAO.prototype, 'createOrUpdatePerson')
      .mockResolvedValue(mockPerson)

    const mockConcept = {
      id: 1,
      uid: 'concept-123',
      uri: 'http://example.com/concept/123',
    } as DbConcept

    jest
      .spyOn(ConceptDAO.prototype, 'createOrUpdateConcept')
      .mockResolvedValue(mockConcept)

    const mockAuthorityOrganization = {
      id: 1,
      uid: 'organization-1',
      displayNames: ['Some Organization'],
      type: AuthorityOrganizationType.laboratory,
      places: [
        {
          latitude: 53,
          longitude: 34,
        },
        { latitude: 24, longitude: 13 },
      ],
      identifiers: [
        {
          id: 1,
          type: 'hal',
          value: 'organization-1',
        },
      ],
    } as DbAuthorityOrganization

    jest
      .spyOn(
        AuthorityOrganizationDAO.prototype,
        'createOrUpdateAuthorityOrganization',
      )
      .mockResolvedValue(mockAuthorityOrganization)

    const dbDocument = await documentDAO.createOrUpdateDocument(document)

    expect(dbDocument.uid).toEqual('doc-123')
    expect(mockPrisma.document.create).toHaveBeenCalledWith({
      data: {
        uid: 'doc-123',
        documentType: 'Document',
        oaStatus: 'GREEN',
        title_locale_0: 'Sample Document Title',
        title_locale_1: 'Sample Second Title',
        title_locale_2: '',
        publicationDate: '2022',
        publicationDateStart: '2022-01-01T00:00:00.000Z',
        publicationDateEnd: '2022-12-31T23:59:59.000Z',
        upwOAStatus: 'DIAMOND',
      },
      select: { id: true, uid: true },
    })

    // Languages absent from the incoming payload are pruned before the upserts
    expect(mockPrisma.documentTitle.deleteMany).toHaveBeenCalledWith({
      where: {
        documentId: 1,
        NOT: { language: { in: ['en', 'fr'] } },
      },
    })
    expect(mockPrisma.documentAbstract.deleteMany).toHaveBeenCalledWith({
      where: {
        documentId: 1,
        NOT: { language: { in: ['fr'] } },
      },
    })

    expect(mockPrisma.documentTitle.upsert).toHaveBeenCalledTimes(2)
    expect(mockPrisma.documentTitle.upsert).toHaveBeenCalledWith({
      where: {
        documentId_language: {
          documentId: 1,
          language: 'en',
        },
      },
      update: {
        value: 'Sample Document Title',
        normalizedValue: 'sample document title',
      },
      create: {
        documentId: 1,
        language: 'en',
        value: 'Sample Document Title',
        normalizedValue: 'sample document title',
      },
    })
    expect(mockPrisma.documentTitle.upsert).toHaveBeenCalledWith({
      where: {
        documentId_language: {
          documentId: 1,
          language: 'fr',
        },
      },
      update: {
        value: 'Sample Second Title',
        normalizedValue: 'sample second title',
      },
      create: {
        documentId: 1,
        language: 'fr',
        value: 'Sample Second Title',
        normalizedValue: 'sample second title',
      },
    })
    expect(mockPrisma.documentAbstract.upsert).toHaveBeenCalledTimes(1)
    expect(mockPrisma.documentAbstract.upsert).toHaveBeenCalledWith({
      where: {
        documentId_language: {
          documentId: 1,
          language: 'fr',
        },
      },
      update: {
        value: 'Sample Abstract',
      },
      create: {
        documentId: 1,
        language: 'fr',
        value: 'Sample Abstract',
      },
    })

    // Subjects must reuse the shared Prisma singleton, not open a new client
    expect(PrismaClient).not.toHaveBeenCalled()
    expect(ConceptDAO.prototype.createOrUpdateConcept).toHaveBeenCalledTimes(1)
    expect(ConceptDAO.prototype.createOrUpdateConcept).toHaveBeenCalledWith(
      new Concept(
        'concept-123',
        [
          Literal.fromObject({
            value: 'Concept preferred label',
            language: 'en',
          }),
        ],
        [Literal.fromObject({ value: 'Concept alt label', language: 'en' })],
        'http://example.com/concept/123',
      ),
    )
    expect(mockPrisma.document.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { subjects: { connect: { id: 1 } } },
    })
    expect(PersonDAO.prototype.createOrUpdatePerson).toHaveBeenCalledTimes(1)
    expect(PersonDAO.prototype.createOrUpdatePerson).toHaveBeenCalledWith(
      new Person(
        'person-1',
        false,
        'john@example.com',
        'John Doe',
        'John',
        'Doe',
        [],
      ),
    )
    expect(mockPrisma.contribution.upsert).toHaveBeenCalledWith({
      create: {
        documentId: 1,
        personId: 1,
        roles: {
          set: ['author of introduction, etc.'],
        },
      },
      update: {
        roles: {
          set: ['author of introduction, etc.'],
        },
        affiliations: {
          set: [],
        },
      },
      where: {
        personId_documentId: {
          documentId: 1,
          personId: 1,
        },
      },
    })
    expect(
      AuthorityOrganizationDAO.prototype.createOrUpdateAuthorityOrganization,
    ).toHaveBeenCalledTimes(1)
    expect(
      AuthorityOrganizationDAO.prototype.createOrUpdateAuthorityOrganization,
    ).toHaveBeenCalledWith(
      new AuthorityOrganization(
        'organization-1',
        ['Some Organization'],
        AuthorityOrganizationType.laboratory,
        [
          {
            latitude: 53,
            longitude: 34,
          },
          { latitude: 24, longitude: 13 },
        ],
        [new AuthorityOrganizationIdentifier('hal', 'organization-1')],
      ),
    )
    expect(mockPrisma.contribution.update).toHaveBeenCalledWith({
      where: {
        personId_documentId: {
          personId: 1,
          documentId: 1,
        },
      },
      data: {
        affiliations: {
          connect: { id: 1 },
        },
      },
    })
  })

  it('should remove a concept from a document if missing in the updated data', async () => {
    const mockDbDocument = {
      id: 1,
      uid: 'doc-123',
      subjects: [{ uid: 'concept-abc' }, { uid: 'concept-def' }],
      contributions: [],
    } as unknown as DbDocument

    const updatedDocument = new Document(
      'doc-123',
      DocumentType.Document,
      OAStatus.GREEN,
      '2022',
      new Date('2022-01-01T00:00:00.000Z'),
      new Date('2022-12-31T23:59:59.000Z'),
      OAStatus.DIAMOND,
      [new Literal('Sample Title', 'en')],
      [],
      [
        new Concept(
          'concept-abc',
          [new Literal('Preferred', 'en')],
          [],
          'http://example.com/concept/abc',
        ), // only concept-abc remains
      ],
    )

    ;(mockPrisma.document.findUnique as jest.Mock).mockResolvedValue(
      mockDbDocument,
    )
    ;(mockPrisma.document.update as jest.Mock).mockResolvedValue({
      ...mockDbDocument,
      subjects: [{ uid: 'concept-abc' }],
    })

    const dao = new DocumentDAO()
    await dao.createOrUpdateDocument(updatedDocument)

    expect(mockPrisma.document.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: {
        subjects: {
          disconnect: [{ uid: 'concept-def' }], // <-- we expect disconnect of removed concept
        },
      },
    })
  })

  it('should create or update a document with HAL custom fields', async () => {
    const documentWithHal = new Document(
      'doc-hal',
      DocumentType.Document,
      OAStatus.GREEN,
      '2022',
      new Date('2022-01-01T00:00:00.000Z'),
      new Date('2022-12-31T23:59:59.000Z'),
      OAStatus.DIAMOND,
      [new Literal('HAL Record Title', 'fr')],
      [],
      [],
      [],
      [
        new DocumentRecord(
          'hal-123',
          'hal0001',
          [
            new PublicationIdentifier(
              PublicationIdentifierType.hal,
              'hal-0001',
            ),
          ],
          [
            new SourceContribution(
              LocRelator.AUTHOR,
              new SourcePerson(
                'hal-001-uid',
                'Matthieu Dupond',
                'hal',
                'hal-001-uid',
              ),
            ),
            new SourceContribution(
              LocRelator.TEACHER,
              new SourcePerson(
                'hal-002-uid',
                'Laura Dupuis',
                'hal',
                'hal-002-uid',
              ),
            ),
          ],
          ['Document', 'Book'],
          new Date('2022-01-01T00:00:00.000Z'),
          isValidBibliographicPlatformName('hal') as BibliographicPlatform,
          [new Literal('HAL Record Title', 'fr')],
          'https://hal.science/hal-123',
          ['UNIV-NANTES', 'CNRS'],
          'notice',
          new SourceJournal(
            'uid-journal-0001',
            'ScanR',
            'scanr-0001',
            ['Journal du savoir'],
            'Les Grandes Editions',
          ),
        ),
      ],
    )

    const mockDbDocument = {
      id: 42,
      uid: 'doc-hal',
    } as DbDocument

    const mockDbDocumentRecord = {
      id: 89,
      uid: 'hal-record',
    } as DbDocumentRecord

    const mockPublicationIdentifier = {
      id: 77,
      type: DbPublicationIdentifierType.hal,
      value: 'hal-0001',
    }

    ;(mockPrisma.document.findUnique as jest.Mock).mockResolvedValue(null)
    ;(mockPrisma.document.create as jest.Mock).mockResolvedValue(mockDbDocument)
    ;(mockPrisma.documentRecord.upsert as jest.Mock).mockResolvedValue(
      mockDbDocumentRecord,
    )
    ;(mockPrisma.documentTitle.upsert as jest.Mock).mockResolvedValue(null)
    ;(mockPrisma.documentAbstract.upsert as jest.Mock).mockResolvedValue(null)
    ;(
      mockPrisma.publicationIdentifier.createManyAndReturn as jest.Mock
    ).mockResolvedValue(mockPublicationIdentifier)

    const dbDocument = await documentDAO.createOrUpdateDocument(documentWithHal)
    expect(mockPrisma.documentRecord.upsert).toHaveBeenCalledWith({
      where: { uid: 'hal-123' },
      update: {
        contributions: {
          deleteMany: {},
          create: [
            {
              person: {
                connect: { uid: 'hal-001-uid' },
              },
              role: 'author',
            },
            {
              person: {
                connect: { uid: 'hal-002-uid' },
              },
              role: 'teacher',
            },
          ],
        },
        sourceIdentifier: 'hal0001',
        documentTypes: ['Document', 'Book'],
        publicationDate: new Date('2022-01-01T00:00:00.000Z'),
        document: { connect: { id: 42 } },
        platform: { set: 'hal' },
        titles: [{ value: 'HAL Record Title', language: 'fr' }],
        url: 'https://hal.science/hal-123',
        halCollectionCodes: ['UNIV-NANTES', 'CNRS'],
        halSubmitType: 'notice',
        identifiers: {
          set: [],
        },
        journal: {
          connectOrCreate: {
            create: {
              publisher: 'Les Grandes Editions',
              source: 'ScanR',
              sourceId: 'scanr-0001',
              titles: ['Journal du savoir'],
              uid: 'uid-journal-0001',
            },
            where: {
              uid: 'uid-journal-0001',
            },
          },
        },
      },
      create: {
        uid: 'hal-123',
        contributions: {
          create: [
            {
              person: {
                connect: { uid: 'hal-001-uid' },
              },
              role: 'author',
            },
            {
              person: {
                connect: { uid: 'hal-002-uid' },
              },
              role: 'teacher',
            },
          ],
        },
        sourceIdentifier: 'hal0001',
        documentTypes: ['Document', 'Book'],
        publicationDate: new Date('2022-01-01T00:00:00.000Z'),
        platform: 'hal',
        titles: [{ value: 'HAL Record Title', language: 'fr' }],
        url: 'https://hal.science/hal-123',
        halCollectionCodes: ['UNIV-NANTES', 'CNRS'],
        halSubmitType: 'notice',
        document: {
          connect: {
            id: 42,
          },
        },
        journal: {
          connectOrCreate: {
            create: {
              publisher: 'Les Grandes Editions',
              source: 'ScanR',
              sourceId: 'scanr-0001',
              titles: ['Journal du savoir'],
              uid: 'uid-journal-0001',
            },
            where: {
              uid: 'uid-journal-0001',
            },
          },
        },
      },
    })
    expect(mockPrisma.publicationIdentifier.findMany).toHaveBeenCalledWith({
      where: {
        OR: [
          {
            type: DbPublicationIdentifierType.hal,
            value: 'hal-0001',
          },
        ],
      },
    })

    expect(
      mockPrisma.publicationIdentifier.createManyAndReturn,
    ).toHaveBeenCalledWith({
      data: [
        {
          type: DbPublicationIdentifierType.hal,
          value: 'hal-0001',
        },
      ],
    })

    expect(mockPrisma.documentRecord.update).toHaveBeenCalledWith({
      where: { id: 89 },
      data: {
        identifiers: {
          connect: [
            {
              id: 77,
            },
          ],
        },
      },
    })
    expect(dbDocument.uid).toBe('doc-hal')
  })

  it('should handle missing document gracefully and create a new one', async () => {
    const mockDbDocument = {
      id: 1,
      uid: 'doc-123',
      documentType: DocumentType.Document,
      oaStatus: OAStatus.GREEN,
      titles: [],
      abstracts: [],
      subjects: [],
      title_locale_0: '',
      title_locale_1: '',
      title_locale_2: '',
      publicationDate: '2022',
      publicationDateStart: new Date('2022-01-01T00:00:00.000Z'),
      publicationDateEnd: new Date('2022-12-31T23:59:59.000Z'),
      upwOAStatus: OAStatus.DIAMOND,
      contributions: [],
      records: [],
      state: 'default',
      journalId: null,
      volume: null,
      issue: null,
      pages: null,
    } as DbDocument

    ;(mockPrisma.document.findUnique as jest.Mock).mockResolvedValue(null)
    ;(mockPrisma.document.create as jest.Mock).mockResolvedValue(mockDbDocument)

    const dbDocument = await documentDAO.createOrUpdateDocument(document)

    expect(dbDocument.uid).toEqual('doc-123')
    expect(mockPrisma.document.create).toHaveBeenCalled()
  })

  it('should fetch documents from DB with search and filters', async () => {
    const mockDbDocuments = [
      {
        id: 1,
        uid: 'doc-123',
        titles: [{ language: 'en', value: 'Sample Document Title' }],
        abstracts: [{ language: 'en', value: 'Sample Abstract' }],
        subjects: [
          {
            uid: 'concept-123',
            labels: [
              {
                language: 'en',
                value: 'Concept preferred label',
                type: 'PREF',
              },
              {
                language: 'en',
                value: 'Concept alt label',
                type: 'ALT',
              },
            ],
            url: 'http://example.com/concept/123',
          },
        ],
        oaStatus: 'GREEN',
        publicationDate: '2022',
        publicationDateStart: new Date('2022-01-01T00:00:00.000Z'),
        publicationDateEnd: new Date('2022-12-31T23:59:59.000Z'),
        upwOAStatus: 'DIAMOND',
        contributions: [],
        records: [
          {
            uid: '123456',
            sourceIdentifier: 'hal-0001',
            identifiers: [],
            contributions: [],
            documentTypes: [],
            platform: 'hal',
            titles: [
              {
                value: 'Test',
                language: 'en',
              },
            ],
            halCollectionCodes: ['ABC'],
            halSubmitType: 'file',
          },
        ],
      },
    ] as unknown as DbDocument[]

    ;(mockPrisma.document.findMany as jest.Mock).mockResolvedValue(
      mockDbDocuments,
    )
    ;(mockPrisma.document.count as jest.Mock).mockResolvedValue(1)

    const fetchParams = {
      searchTerm: 'Sample',
      searchLang: 'en',
      page: 1,
      pageSize: 10,
      columnFilters: [
        { id: 'titles', value: 'Sample Document Title' },
        { id: 'halStatus', value: ['in_collection'] },
      ],
      sorting: [{ id: 'titles', desc: false }],
      contributorUids: ['local-123'],
      contributorType: 'person' as AgentType,
      halCollectionCodes: ['ABC', 'DEF'],
      areHalCollectionCodesOmitted: false,
    }

    const result = await documentDAO.fetchDocuments(fetchParams)

    expect(result.documents).toHaveLength(1)
    expect(result.totalItems).toBe(1)
    expect(mockPrisma.document.findMany).toHaveBeenCalledWith({
      where: {
        contributions: {
          every: {
            roles: {
              hasSome: ['editor', 'reviewer'],
            },
          },
        },
        AND: [
          {
            OR: [
              {
                titles: {
                  some: {
                    OR: [
                      { normalizedValue: { contains: 'sample' } },
                      { normalizedValue: { contains: 'simple' } },
                    ],
                  },
                },
              },
              {
                contributions: {
                  some: {
                    person: {
                      OR: [
                        { normalizedName: { contains: 'sample' } },
                        { normalizedName: { contains: 'simple' } },
                      ],
                    },
                  },
                },
              },
              {
                publicationDate: {
                  contains: 'sample',
                  mode: Prisma.QueryMode.insensitive,
                },
              },
              {
                journal: {
                  OR: [
                    { normalizedTitle: { contains: 'sample' } },
                    { normalizedTitle: { contains: 'simple' } },
                  ],
                },
              },
            ],
          },
          {
            OR: [
              {
                records: {
                  some: {
                    platform: 'hal',
                    halCollectionCodes: {
                      hasSome: ['ABC', 'DEF'],
                    },
                  },
                },
              },
            ],
          },
          {
            contributions: {
              some: {
                person: {
                  uid: {
                    in: ['local-123'],
                  },
                },
                roles: {
                  hasSome: ['author', 'co-author'],
                },
              },
            },
          },
        ],
        // every word of the column filter must match the same title
        titles: {
          some: {
            AND: [
              {
                OR: [
                  { normalizedValue: { contains: 'sample' } },
                  { normalizedValue: { contains: 'simple' } },
                ],
              },
              { OR: [{ normalizedValue: { contains: 'document' } }] },
              { OR: [{ normalizedValue: { contains: 'title' } }] },
            ],
          },
        },
      },
      skip: 0,
      take: 10,
      orderBy: [
        {
          title_locale_0: 'asc',
        },
      ],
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
        deposits: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: { status: true },
        },
      },
    })
  })

  it('should filter by out_of_collection HAL status type', async () => {
    const fetchParams = {
      searchTerm: '',
      searchLang: 'en',
      page: 1,
      pageSize: 10,
      columnFilters: [{ id: 'halStatus', value: ['out_of_collection'] }],
      sorting: [{ id: 'titles', desc: false }],
      contributorUids: ['local-123'],
      contributorType: 'person' as AgentType,
      halCollectionCodes: ['ABC', 'DEF'],
      areHalCollectionCodesOmitted: false,
    }

    await documentDAO.fetchDocuments(fetchParams)

    expect(mockPrisma.document.findMany).toHaveBeenCalledWith({
      where: {
        contributions: {
          every: {
            roles: {
              hasSome: ['editor', 'reviewer'],
            },
          },
        },
        AND: [
          {
            OR: [
              {
                records: {
                  some: {
                    platform: 'hal',
                  },
                  none: {
                    halCollectionCodes: {
                      hasSome: ['ABC', 'DEF'],
                    },
                  },
                },
              },
            ],
          },
          {
            contributions: {
              some: {
                person: {
                  uid: {
                    in: ['local-123'],
                  },
                },
                roles: {
                  hasSome: ['author', 'co-author'],
                },
              },
            },
          },
        ],
      },
      skip: 0,
      take: 10,
      orderBy: [
        {
          title_locale_0: 'asc',
        },
      ],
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
        deposits: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: { status: true },
        },
      },
    })
  })

  it('should filter by outside_hal HAL status type', async () => {
    const fetchParams = {
      searchTerm: '',
      searchLang: 'en',
      page: 1,
      pageSize: 10,
      columnFilters: [{ id: 'halStatus', value: ['outside_hal'] }],
      sorting: [{ id: 'titles', desc: false }],
      contributorUids: ['local-123'],
      contributorType: 'person' as AgentType,
      halCollectionCodes: ['ABC', 'DEF'],
      areHalCollectionCodesOmitted: false,
    }

    await documentDAO.fetchDocuments(fetchParams)

    expect(mockPrisma.document.findMany).toHaveBeenCalledWith({
      where: {
        contributions: {
          every: {
            roles: {
              hasSome: ['editor', 'reviewer'],
            },
          },
        },
        AND: [
          {
            OR: [
              {
                records: {
                  none: {
                    platform: 'hal',
                  },
                },
                id: { notIn: [] },
              },
            ],
          },
          {
            contributions: {
              some: {
                person: {
                  uid: {
                    in: ['local-123'],
                  },
                },
                roles: {
                  hasSome: ['author', 'co-author'],
                },
              },
            },
          },
        ],
      },
      skip: 0,
      take: 10,
      orderBy: [
        {
          title_locale_0: 'asc',
        },
      ],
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
        deposits: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: { status: true },
        },
      },
    })
  })

  it.each([
    ['in_moderation', true, { in: [1, 3] }],
    ['action_required', true, { in: [2, 4] }],
    ['outside_hal', true, { notIn: [1, 3, 2, 4] }],
    ['in_moderation', false, { in: [1, 3] }],
    ['action_required', false, { in: [] }],
    ['outside_hal', false, { notIn: [1, 3] }],
  ])(
    'should filter by %s HAL status type from the latest deposits (depositor: %s)',
    async (halStatus, showsActionRequiredDeposits, idFilter) => {
      ;(mockPrisma.$queryRaw as jest.Mock).mockResolvedValue([
        { documentId: 1, status: 'verify' },
        { documentId: 2, status: 'update' },
        { documentId: 3, status: 'accept' },
        { documentId: 4, status: 'error' },
        { documentId: 5, status: 'pending' },
      ])

      await documentDAO.fetchDocuments({
        searchTerm: '',
        searchLang: 'en',
        page: 1,
        pageSize: 10,
        columnFilters: [{ id: 'halStatus', value: [halStatus] }],
        sorting: [],
        contributorUids: ['local-123'],
        halCollectionCodes: ['ABC'],
        areHalCollectionCodesOmitted: false,
        showsActionRequiredDeposits,
      })

      const [{ where }] = (mockPrisma.document.findMany as jest.Mock).mock
        .calls[0]
      expect(where.AND).toContainEqual({
        OR: [{ records: { none: { platform: 'hal' } }, id: idFilter }],
      })
    },
  )

  it('should expose the latest deposit status of each document', async () => {
    ;(mockPrisma.document.findMany as jest.Mock).mockResolvedValue([
      { ...mockDbDocumentForDeposit, deposits: [{ status: 'update' }] },
    ])

    const { documents } = await documentDAO.fetchDocuments({
      searchTerm: '',
      searchLang: 'en',
      page: 1,
      pageSize: 10,
      columnFilters: [],
      sorting: [],
      contributorUids: ['local-123'],
      halCollectionCodes: [],
      areHalCollectionCodesOmitted: false,
    })

    expect(documents[0].halDepositStatus).toBe('update')
  })

  it('should not query the latest deposits without a deposit-related halStatus filter', async () => {
    await documentDAO.fetchDocuments({
      searchTerm: '',
      searchLang: 'en',
      page: 1,
      pageSize: 10,
      columnFilters: [{ id: 'halStatus', value: ['in_collection'] }],
      sorting: [],
      contributorUids: ['local-123'],
      halCollectionCodes: ['ABC'],
      areHalCollectionCodesOmitted: false,
    })

    expect(mockPrisma.$queryRaw).not.toHaveBeenCalled()
  })

  it('should filter valid HAL records in incomplete HAL deposit tab', async () => {
    const fetchParams = {
      searchTerm: '',
      searchLang: 'en',
      page: 1,
      pageSize: 10,
      columnFilters: [],
      sorting: [{ id: 'titles', desc: false }],
      contributorUids: ['local-123'],
      contributorType: 'person' as AgentType,
      halCollectionCodes: ['ABC', 'DEF'],
      areHalCollectionCodesOmitted: true,
    }

    await documentDAO.fetchDocuments(fetchParams)

    expect(mockPrisma.document.findMany).toHaveBeenCalledWith({
      where: {
        contributions: {
          every: {
            roles: {
              hasSome: ['editor', 'reviewer'],
            },
          },
        },
        AND: [
          {
            contributions: {
              some: {
                person: {
                  uid: {
                    in: ['local-123'],
                  },
                },
                roles: {
                  hasSome: ['author', 'co-author'],
                },
              },
            },
          },
        ],
        records: {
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
              hasSome: ['ABC', 'DEF'],
            },
          },
        },
      },
      skip: 0,
      take: 10,
      orderBy: [
        {
          title_locale_0: 'asc',
        },
      ],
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
        deposits: {
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: { status: true },
        },
      },
    })
  })

  describe('dashboard queries', () => {
    const dashboardWhere = {
      publicationDateStart: { not: null },
      contributions: {
        some: {
          person: { uid: { in: ['local-123'] } },
          roles: { hasSome: ['author', 'co-author'] },
        },
      },
    }

    const dbDocument = (
      id: number,
      publicationDate: string,
      publicationDateStart: string,
    ) => ({
      id,
      uid: `doc-${id}`,
      oaStatus: 'GREEN',
      publicationDate,
      publicationDateStart: new Date(publicationDateStart),
      upwOAStatus: 'DIAMOND',
      contributions: [
        {
          person: { uid: 'local-123' },
          affiliations: [
            {
              uid: 'org1234',
              displayNames: ['Some Organization'],
              places: [
                { latitude: 42, longitude: 13 },
                { latitude: 24, longitude: 31 },
              ],
            },
          ],
        },
      ],
    })

    it('fetches the documents of the year range with the minimal select', async () => {
      ;(mockPrisma.document.findMany as jest.Mock).mockResolvedValue([
        dbDocument(1, '2022', '2022-01-01T00:00:00.000Z'),
      ])

      const result = await documentDAO.fetchOAYearDocuments(
        ['local-123'],
        2020,
        2024,
      )

      expect(result.documents).toEqual([
        {
          year: 2022,
          uid: 'doc-1',
          oaStatus: 'GREEN',
          publicationDate: '2022',
          upwOAStatus: 'DIAMOND',
          contributions: [
            {
              person: { uid: 'local-123' },
              affiliations: [
                {
                  uid: 'org1234',
                  displayNames: ['Some Organization'],
                  places: [
                    { latitude: 42, longitude: 13 },
                    { latitude: 24, longitude: 31 },
                  ],
                },
              ],
            },
          ],
        },
      ])
      expect(mockPrisma.document.findMany).toHaveBeenCalledWith({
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
                select: { uid: true, displayNames: true, places: true },
              },
            },
          },
        },
        where: {
          ...dashboardWhere,
          publicationDateStart: {
            gte: new Date('2020-01-01T00:00:00.000Z'),
            lt: new Date('2025-01-01T00:00:00.000Z'),
          },
        },
        orderBy: { id: 'asc' },
        take: 1000,
      })
    })

    it('loads documents in batches and sorts them by publication date start desc', async () => {
      const firstBatch = Array.from({ length: 1000 }, (_, i) =>
        dbDocument(i + 1, '2021', '2021-01-01T00:00:00.000Z'),
      )
      ;(mockPrisma.document.findMany as jest.Mock)
        .mockResolvedValueOnce(firstBatch)
        .mockResolvedValueOnce([
          dbDocument(1001, '2023-05', '2023-05-01T00:00:00.000Z'),
        ])

      const result = await documentDAO.fetchOAYearDocuments(
        ['local-123'],
        2020,
        2024,
      )

      expect(mockPrisma.document.findMany).toHaveBeenCalledTimes(2)
      expect(mockPrisma.document.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ cursor: { id: 1000 }, skip: 1, take: 1000 }),
      )
      expect(result.documents).toHaveLength(1001)
      expect(result.documents[0].uid).toBe('doc-1001')
      expect(result.documents[0].year).toBe(2023)
    })

    it('does not query when the perimeter is empty', async () => {
      await expect(
        documentDAO.fetchOAYearDocuments([], 2020, 2024),
      ).resolves.toEqual({ documents: [] })
      await expect(
        documentDAO.fetchOldestPublicationYear([]),
      ).resolves.toBeNull()
      expect(mockPrisma.document.findMany).not.toHaveBeenCalled()
      expect(mockPrisma.document.aggregate).not.toHaveBeenCalled()
    })

    it('returns the oldest publication year of the perimeter', async () => {
      ;(mockPrisma.document.aggregate as jest.Mock).mockResolvedValue({
        _min: { publicationDateStart: new Date('2009-11-01T00:00:00.000Z') },
      })

      await expect(
        documentDAO.fetchOldestPublicationYear(['local-123']),
      ).resolves.toBe(2009)
      expect(mockPrisma.document.aggregate).toHaveBeenCalledWith({
        _min: { publicationDateStart: true },
        where: dashboardWhere,
      })
    })

    it('returns null when the perimeter has no dated document', async () => {
      ;(mockPrisma.document.aggregate as jest.Mock).mockResolvedValue({
        _min: { publicationDateStart: null },
      })

      await expect(
        documentDAO.fetchOldestPublicationYear(['local-123']),
      ).resolves.toBeNull()
    })
  })

  describe('fuzzy text search', () => {
    const baseParams = {
      searchTerm: '',
      searchLang: 'en',
      columnFilters: [],
      contributorUids: [],
      halCollectionCodes: [],
      areHalCollectionCodesOmitted: false,
    }

    it('requires every meaningful word, ignoring short ones', () => {
      const where = documentDAO.createFetchDocumentsWhere({
        ...baseParams,
        searchTerm: 'Économie de la Santé 2020',
      })
      const words = (where.AND as Prisma.DocumentWhereInput[]).map(
        (condition) =>
          (condition.OR as Prisma.DocumentWhereInput[])[2].publicationDate,
      )
      expect(words).toEqual([
        { contains: 'economie', mode: Prisma.QueryMode.insensitive },
        { contains: 'sante', mode: Prisma.QueryMode.insensitive },
        { contains: '2020', mode: Prisma.QueryMode.insensitive },
      ])
    })

    it('keeps short words when there is nothing else', () => {
      const where = documentDAO.createFetchDocumentsWhere({
        ...baseParams,
        searchTerm: 'Li',
      })
      expect(where.AND).toHaveLength(1)
    })

    it('matches substrings only without variants', () => {
      const where = documentDAO.createFetchDocumentsWhere({
        ...baseParams,
        columnFilters: [{ id: 'publishedIn', value: 'Revue économique' }],
      })
      expect(where.journal).toEqual({
        AND: [
          { OR: [{ normalizedTitle: { contains: 'revue' } }] },
          { OR: [{ normalizedTitle: { contains: 'economique' } }] },
        ],
      })
    })

    it('ignores text filters without any word', () => {
      const where = documentDAO.createFetchDocumentsWhere({
        ...baseParams,
        searchTerm: ' - ',
        columnFilters: [
          { id: 'titles', value: '--' },
          { id: 'contributions', value: ' ' },
        ],
      })
      expect(where).toEqual({
        contributions: {
          every: { roles: { hasSome: ['editor', 'reviewer'] } },
        },
      })
    })

    it('expands the words of the search term and text filters only', async () => {
      ;(mockPrisma.document.count as jest.Mock).mockResolvedValue(0)
      ;(expandSearchTokens as jest.Mock).mockClear()

      await documentDAO.countDocuments({
        ...baseParams,
        searchTerm: 'climat',
        columnFilters: [
          { id: 'contributions', value: 'Dupont' },
          { id: 'publishedIn', value: 'Nature' },
          { id: 'type', value: ['Book'] },
        ],
      })

      expect(expandSearchTokens).toHaveBeenCalledWith(mockPrisma, [
        'climat',
        'dupont',
        'nature',
      ])
    })
  })

  it('should count documents', async () => {
    ;(mockPrisma.document.count as jest.Mock).mockResolvedValue(1)

    const countParams = {
      searchTerm: 'Sample',
      searchLang: 'en',
      columnFilters: [{ id: 'titles', value: 'Sample Document Title' }],
      contributorUids: ['local-123'],
      halCollectionCodes: ['ABC', 'DEF'],
      areHalCollectionCodesOmitted: false,
    }

    const result = await documentDAO.countDocuments(countParams)

    expect(result).toBe(1)
    // One count for the one filter set it was given, no more.
    expect(mockPrisma.document.count).toHaveBeenCalledTimes(1)
  })

  it('builds the count where clause from the filters it is given', async () => {
    ;(mockPrisma.document.count as jest.Mock).mockResolvedValue(1)

    await documentDAO.countDocuments({
      searchTerm: '',
      searchLang: 'en',
      columnFilters: [{ id: 'halStatus', value: ['outside_hal'] }],
      contributorUids: ['local-123'],
      halCollectionCodes: [],
      areHalCollectionCodesOmitted: false,
    })

    const [{ where }] = (mockPrisma.document.count as jest.Mock).mock.calls[0]

    // Same clause the list query builds for that filter set.
    expect(JSON.stringify(where)).toContain('"platform"')
  })

  it('should fetch a document by UID', async () => {
    const mockDbDocument = {
      id: 1,
      uid: 'doc-123',
      documentType: DocumentType.Document,
      oaStatus: OAStatus.GREEN,
      titles: [],
      abstracts: [],
      subjects: [],
      contributions: [],
      records: [],
      state: 'default',
      title_locale_0: '',
      title_locale_1: '',
      title_locale_2: '',
      publicationDate: '2022',
      publicationDateStart: new Date('2022-01-01T00:00:00.000Z'),
      publicationDateEnd: new Date('2022-12-31T23:59:59.000Z'),
      upwOAStatus: OAStatus.DIAMOND,
      journalId: null,
      volume: null,
      issue: null,
      pages: null,
    } as DbDocument

    // Mock Prisma response
    ;(mockPrisma.document.findUnique as jest.Mock).mockResolvedValue(
      mockDbDocument,
    )

    const fetchedDocument = await documentDAO.fetchDocumentById('doc-123')

    expect(fetchedDocument).not.toBeNull()
    expect(fetchedDocument?.uid).toBe('doc-123')
    expect(mockPrisma.document.findUnique).toHaveBeenCalledWith({
      where: { uid: 'doc-123' },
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
  })

  it('should create or update a document with journal', async () => {
    ;(mockPrisma.document.create as jest.Mock).mockResolvedValue({
      uid: 'doc-uid-001',
      documentType: DocumentType.JournalArticle,
      oaStatus: OAStatus.GREEN,
      publicationDate: null,
      publicationDateStart: null,
      publicationDateEnd: null,
      upwOAStatus: OAStatus.DIAMOND,
      titles: [],
      abstracts: [],
      subjects: [],
      contributions: [],
      records: [],
      journalUid: 'journal-uid-001',
      volume: '42',
      issue: '3',
      pages: '55-67',
    } as unknown as DbDocument)
    ;(mockPrisma.journal.upsert as jest.Mock).mockResolvedValue({
      id: 1,
      uid: 'journal-uid-001',
      issnL: '1234-5678',
      publisher: 'Test Publisher',
      title: 'Journal of Testing',
      identifiers: [
        { type: 'issn', value: '1234-5678', format: 'Print' },
        { type: 'issn', value: '8765-4321', format: 'Online' },
      ],
    } as unknown as DbJournal)
    ;(mockPrisma.document.findUnique as jest.Mock).mockResolvedValue(null)

    document.journal = new Journal(
      'Journal of Testing',
      '1234-5678',
      'Test Publisher',
      [
        new JournalIdentifier('issn', '1234-5678', 'Print'),
        new JournalIdentifier('issn', '8765-4321', 'Online'),
      ],
    )
    document.volume = '42'
    document.issue = '3'
    document.pages = '55-67'

    // Act
    await documentDAO.createOrUpdateDocument(document)

    // Assert: check document creation with journal connection
    expect(mockPrisma.document.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          issue: '3',
          pages: '55-67',
          volume: '42',
          journal: { connect: { id: 1 } },
        }),
        select: { id: true, uid: true },
      }),
    )

    // Assert: check Prisma was called to upsert journal
    expect(mockPrisma.journal.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          issnL: '1234-5678',
          publisher: 'Test Publisher',
          title: 'Journal of Testing',
        }),
        update: expect.objectContaining({
          publisher: 'Test Publisher',
          title: 'Journal of Testing',
        }),
        where: expect.objectContaining({ issnL: '1234-5678' }),
      }),
    )
    // Assert: check journal identifiers were handled
    expect(mockPrisma.journalIdentifier.create).toHaveBeenCalledTimes(2)
  })

  it('should delete specified concepts from a document', async () => {
    const mockDocId = 42

    ;(mockPrisma.document.findUnique as jest.Mock).mockResolvedValue({
      id: mockDocId,
    })
    ;(mockPrisma.document.update as jest.Mock).mockResolvedValue({})

    const documentUid = 'doc-uid-to-delete'
    const conceptUids = ['concept-1', 'concept-2']

    await documentDAO.deleteConceptsFromDocument(documentUid, conceptUids)

    expect(mockPrisma.document.findUnique).toHaveBeenCalledWith({
      where: { uid: documentUid },
      select: { id: true },
    })

    expect(mockPrisma.document.update).toHaveBeenCalledWith({
      where: { id: mockDocId },
      data: {
        subjects: {
          disconnect: [{ uid: 'concept-1' }, { uid: 'concept-2' }],
        },
      },
    })
  })

  it('should add specified concepts to a document', async () => {
    const mockDocId = 42

    ;(mockPrisma.document.findUnique as jest.Mock).mockResolvedValue({
      id: mockDocId,
    })
    ;(mockPrisma.document.update as jest.Mock).mockResolvedValue({})

    const documentUid = 'doc-uid-to-add'
    const concepts = [
      {
        uid: 'concept-1',
        prefLabels: [],
        altLabels: [],
        uri: null,
      },
      {
        uid: 'concept-2',
        prefLabels: [],
        altLabels: [],
        uri: null,
      },
    ]

    await documentDAO.addConceptsToDocument(documentUid, concepts)

    expect(mockPrisma.document.findUnique).toHaveBeenCalledWith({
      where: { uid: documentUid },
      select: { id: true },
    })

    expect(mockPrisma.document.update).toHaveBeenCalledWith({
      where: { id: mockDocId },
      data: {
        subjects: {
          connect: [{ uid: 'concept-1' }, { uid: 'concept-2' }],
        },
      },
    })
  })

  it('should throw an error if document is not found when deleting concepts', async () => {
    ;(mockPrisma.document.findUnique as jest.Mock).mockResolvedValue(null)

    const documentUid = 'missing-doc'
    const conceptUids = ['concept-1', 'concept-2']

    await expect(
      documentDAO.deleteConceptsFromDocument(documentUid, conceptUids),
    ).rejects.toThrow(`Document with UID ${documentUid} not found`)

    expect(mockPrisma.document.update).not.toHaveBeenCalled()
  })

  it('should remove old titles and add new ones to a document', async () => {
    const mockDocId = 42

    ;(mockPrisma.document.findUnique as jest.Mock).mockResolvedValue({
      id: mockDocId,
      titles: [{ language: 'en', value: 'The old title' }],
    })
    ;(mockPrisma.documentTitle.deleteMany as jest.Mock).mockResolvedValue({})
    ;(mockPrisma.document.update as jest.Mock).mockResolvedValue({})

    const documentUid = 'doc-uid-to-add'
    const titles = [
      new Literal('El nuevo titulo', 'es'),
      new Literal('Le nouveau titre', 'fr'),
    ]

    const replaced = await documentDAO.modifyTitles(documentUid, titles)

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1)
    expect(mockPrisma.document.findUnique).toHaveBeenCalledWith({
      where: { uid: documentUid },
      select: {
        id: true,
        titles: {
          select: { language: true, value: true },
          orderBy: { id: 'asc' },
        },
      },
    })

    expect(mockPrisma.documentTitle.deleteMany).toHaveBeenCalledWith({
      where: { documentId: mockDocId },
    })

    expect(mockPrisma.document.update).toHaveBeenCalledWith({
      where: { id: mockDocId },
      data: {
        titles: {
          createMany: {
            data: [
              {
                language: 'es',
                value: 'El nuevo titulo',
                normalizedValue: 'el nuevo titulo',
              },
              {
                language: 'fr',
                value: 'Le nouveau titre',
                normalizedValue: 'le nouveau titre',
              },
            ],
          },
        },
      },
    })
    // The replaced titles are returned
    expect(replaced).toEqual([new Literal('The old title', 'en')])
  })

  it('should throw an error if document is not found when modifying titles', async () => {
    ;(mockPrisma.document.findUnique as jest.Mock).mockResolvedValue(null)

    const documentUid = 'missing-doc'
    const titles = [
      new Literal('El nuevo titulo', 'es'),
      new Literal('Le nouveau titre', 'fr'),
    ]

    await expect(documentDAO.modifyTitles(documentUid, titles)).rejects.toThrow(
      `Document with UID ${documentUid} not found`,
    )

    expect(mockPrisma.document.update).not.toHaveBeenCalled()
  })

  it('should remove old abstracts and add new ones to a document', async () => {
    const mockDocId = 42

    ;(mockPrisma.document.findUnique as jest.Mock).mockResolvedValue({
      id: mockDocId,
      abstracts: [{ language: 'en', value: 'The old abstract' }],
    })
    ;(mockPrisma.documentAbstract.deleteMany as jest.Mock).mockResolvedValue({})
    ;(mockPrisma.document.update as jest.Mock).mockResolvedValue({})

    const documentUid = 'doc-uid-to-add'
    const abstracts = [
      new Literal('El nuevo abstract', 'es'),
      new Literal('Le nouveau abstract', 'fr'),
    ]

    const replaced = await documentDAO.modifyAbstracts(documentUid, abstracts)

    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1)
    expect(mockPrisma.document.findUnique).toHaveBeenCalledWith({
      where: { uid: documentUid },
      select: {
        id: true,
        abstracts: {
          select: { language: true, value: true },
          orderBy: { id: 'asc' },
        },
      },
    })

    expect(mockPrisma.documentAbstract.deleteMany).toHaveBeenCalledWith({
      where: { documentId: mockDocId },
    })

    expect(mockPrisma.document.update).toHaveBeenCalledWith({
      where: { id: mockDocId },
      data: {
        abstracts: {
          createMany: {
            data: [
              {
                language: 'es',
                value: 'El nuevo abstract',
              },
              {
                language: 'fr',
                value: 'Le nouveau abstract',
              },
            ],
          },
        },
      },
    })
    // The replaced abstracts are returned
    expect(replaced).toEqual([new Literal('The old abstract', 'en')])
  })

  it('should throw an error if document is not found when modifying abstracts', async () => {
    ;(mockPrisma.document.findUnique as jest.Mock).mockResolvedValue(null)

    const documentUid = 'missing-doc'
    const abstracts = [
      new Literal('El nuevo abstract', 'es'),
      new Literal('Le nouveau abstract', 'fr'),
    ]

    await expect(
      documentDAO.modifyAbstracts(documentUid, abstracts),
    ).rejects.toThrow(`Document with UID ${documentUid} not found`)

    expect(mockPrisma.document.update).not.toHaveBeenCalled()
  })

  it('updates the state to waiting_for_update and returns updated rows', async () => {
    const uids = ['doc-1', 'doc-2']
    ;(mockPrisma.document.updateMany as jest.Mock).mockResolvedValue({
      count: 2,
    })
    ;(mockPrisma.document.findMany as jest.Mock).mockResolvedValue([
      { uid: 'doc-1', state: DocumentState.waiting_for_update },
      { uid: 'doc-2', state: DocumentState.waiting_for_update },
    ])

    const dao = new DocumentDAO()
    const result = await dao.markDocumentsWaitingForUpdate(uids)

    expect(mockPrisma.document.updateMany).toHaveBeenCalledWith({
      where: { uid: { in: uids } },
      data: { state: DocumentState.waiting_for_update },
    })
    expect(mockPrisma.document.findMany).toHaveBeenCalledWith({
      where: { uid: { in: uids } },
      select: { uid: true, state: true },
    })
    expect(result).toEqual([
      { uid: 'doc-1', state: DocumentState.waiting_for_update },
      { uid: 'doc-2', state: DocumentState.waiting_for_update },
    ])
  })

  it('handles empty input by no-op update and returning an empty list', async () => {
    const uids: string[] = []
    ;(mockPrisma.document.updateMany as jest.Mock).mockResolvedValue({
      count: 0,
    })
    ;(mockPrisma.document.findMany as jest.Mock).mockResolvedValue([])

    const dao = new DocumentDAO()
    const result = await dao.markDocumentsWaitingForUpdate(uids)

    expect(mockPrisma.document.updateMany).toHaveBeenCalledWith({
      where: { uid: { in: [] } },
      data: { state: DocumentState.waiting_for_update },
    })
    expect(mockPrisma.document.findMany).toHaveBeenCalledWith({
      where: { uid: { in: [] } },
      select: { uid: true, state: true },
    })
    expect(result).toEqual([])
  })

  it('resets waiting_for_update state back to default', async () => {
    const uids = ['doc-1']
    ;(mockPrisma.document.updateMany as jest.Mock).mockResolvedValue({
      count: 1,
    })
    ;(mockPrisma.document.findMany as jest.Mock).mockResolvedValue([
      { uid: 'doc-1', state: DocumentState.default },
    ])

    const dao = new DocumentDAO()
    const result = await dao.resetDocumentsWaitingForUpdate(uids)

    expect(mockPrisma.document.updateMany).toHaveBeenCalledWith({
      where: { uid: { in: uids }, state: DocumentState.waiting_for_update },
      data: { state: DocumentState.default },
    })
    expect(result).toEqual([{ uid: 'doc-1', state: DocumentState.default }])
  })

  it('returns document titles as labels keyed by language', async () => {
    ;(mockPrisma.document.findUnique as jest.Mock).mockResolvedValue({
      id: 1,
      uid: 'doc-1',
      titles: [
        { id: 1, documentId: 1, language: 'en', value: 'A title' },
        { id: 2, documentId: 1, language: 'fr', value: 'Un titre' },
      ],
    })

    const dao = new DocumentDAO()
    const labels = await dao.getDocumentLabelsByUid('doc-1')

    expect(mockPrisma.document.findUnique).toHaveBeenCalledWith({
      where: { uid: 'doc-1' },
      include: { titles: true },
    })
    expect(labels).toEqual({ en: 'A title', fr: 'Un titre' })
  })

  it('returns empty labels when the document is unknown', async () => {
    ;(mockPrisma.document.findUnique as jest.Mock).mockResolvedValue(null)

    const dao = new DocumentDAO()
    const labels = await dao.getDocumentLabelsByUid('missing-doc')

    expect(labels).toEqual({})
  })

  it('updates document type by uid', async () => {
    ;(mockPrisma.document.findUnique as jest.Mock).mockResolvedValue({
      id: 99,
    })
    ;(mockPrisma.document.update as jest.Mock).mockResolvedValue({})

    const dao = new DocumentDAO()
    await dao.updateDocumentTypeByUid('doc-99', DocumentType.JournalArticle)

    expect(mockPrisma.document.findUnique).toHaveBeenCalledWith({
      where: { uid: 'doc-99' },
      select: { id: true },
    })
    expect(mockPrisma.document.update).toHaveBeenCalledWith({
      where: { id: 99 },
      data: {
        documentType: DocumentType.JournalArticle,
      },
    })
  })

  it('throws if document not found when updating document type', async () => {
    ;(mockPrisma.document.findUnique as jest.Mock).mockResolvedValue(null)

    const dao = new DocumentDAO()
    await expect(
      dao.updateDocumentTypeByUid('missing-doc', DocumentType.Book),
    ).rejects.toThrow('Document with UID missing-doc not found')

    expect(mockPrisma.document.update).not.toHaveBeenCalled()
  })
})
