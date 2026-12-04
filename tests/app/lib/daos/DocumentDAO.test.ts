import { DocumentDAO } from '@/lib/daos/DocumentDAO'
import { PersonDAO } from '@/lib/daos/PersonDAO'
import { Document } from '@/types/Document'
import { Person } from '@/types/Person'
import prisma from '@/lib/daos/prisma'
import { Literal } from '@/types/Literal'
import { LocRelator, LocRelatorHelper } from '@/types/LocRelator'
import { Contribution } from '@/types/Contribution'
import { Concept } from '@/types/Concept'
import { DocumentRecord } from '@/types/DocumentRecord'
import { BibliographicPlatform } from '@/types/BibliographicPlatform'
import { SourceContribution } from '@/types/SourceContribution'
import { SourcePerson } from '@/types/SourcePerson'
import { SourceJournal } from '@/types/SourceJournal'
import {
  AuthorityOrganizationIdentifierType,
  AuthorityOrganizationType,
  HalDepositStatus,
  OAStatus,
  OrganizationCategory,
  OrganizationGenericType,
  PublicationIdentifierType,
} from '@prisma/client'
import { PublicationIdentifier } from '@/types/PublicationIdentifier'
import { AuthorityOrganizationDAO } from '@/lib/daos/AuthorityOrganizationDAO'
import { AuthorityOrganization } from '@/types/AuthorityOrganization'
import { OrganizationUnitDAO } from '@/lib/daos/OrganizationUnitDAO'
import { OrganizationUnit } from '@/types/OrganizationUnit'
import { PersonMembership } from '@/types/PersonMembership'
import { PersonEmployment } from '@/types/PersonEmployment'
import { Journal } from '@/types/Journal'
import { clearSearchTokenExpansionCache } from '@/lib/daos/search/SearchTermExpander'

describe('DocumentDAO Integration Tests', () => {
  let documentDAO: DocumentDAO
  let personDAO: PersonDAO
  let authorityOrganizationDAO: AuthorityOrganizationDAO

  beforeAll(() => {
    documentDAO = new DocumentDAO()
    personDAO = new PersonDAO()
    authorityOrganizationDAO = new AuthorityOrganizationDAO()
  })

  afterEach(async () => {
    await prisma.contribution.deleteMany()
    await prisma.document.deleteMany()
    await prisma.person.deleteMany()
    await prisma.authorityOrganization.deleteMany()
  })

  test('should remove contributions', async () => {
    // Step 1: Create persons
    const person1Data = new Person(
      'local-p1',
      false,
      null,
      'Alice',
      'Smith',
      'Alice Smith',
      [],
    )
    const person2Data = new Person(
      'local-p2',
      false,
      null,
      'Bob',
      'Johnson',
      'Bob Johnson',
      [],
    )
    const person1 = await personDAO.createOrUpdatePerson(person1Data)
    await personDAO.createOrUpdatePerson(person2Data)

    const org1Data = new AuthorityOrganization(
      'org-123',
      ['Some Organization'],
      AuthorityOrganizationType.laboratory,
      [{ latitude: 10, longitude: 42 }],
      [{ type: AuthorityOrganizationIdentifierType.hal, value: 'org1' }],
    )
    const org2Data = new AuthorityOrganization(
      'org-234',
      ['Other Organization'],
      AuthorityOrganizationType.research_team,
      [
        { latitude: 43, longitude: 52 },
        { latitude: 17, longitude: 13 },
      ],
      [{ type: AuthorityOrganizationIdentifierType.idref, value: 'org2' }],
    )
    await authorityOrganizationDAO.createOrUpdateAuthorityOrganization(org1Data)
    const org2 =
      await authorityOrganizationDAO.createOrUpdateAuthorityOrganization(
        org2Data,
      )

    // Step 2: Create a document with both contributors
    const documentData = new Document(
      'doc-1',
      Document.documentTypeFromString('JournalArticle'),
      OAStatus.GREEN,
      '2023-01-01',
      new Date('2023-01-01T00:00:00.000Z'),
      new Date('2023-01-01T23:59:59.000Z'),
      OAStatus.DIAMOND,
      [new Literal('Test Document', 'en')],
      [], // No abstracts
      [], // No subjects
      [
        new Contribution(
          person1Data,
          [LocRelatorHelper.fromLabel('author') as LocRelator],
          [org1Data],
        ),
        new Contribution(person2Data, [
          LocRelatorHelper.fromLabel('editor') as LocRelator,
        ]),
      ],
      [],
    )

    const createdDocument =
      await documentDAO.createOrUpdateDocument(documentData)

    // Verify both contributions exist
    let contributions = await prisma.contribution.findMany({
      where: { documentId: createdDocument.id },
      include: {
        affiliations: true,
      },
    })

    expect(contributions).toHaveLength(2)

    // Step 3: Update the document with only one contributor (removing person2)
    const updatedDocumentData = new Document(
      'doc-1',
      Document.documentTypeFromString('JournalArticle'),
      OAStatus.GREEN,
      '2023-01-01',
      new Date('2023-01-01T00:00:00.000Z'),
      new Date('2023-01-01T23:59:59.000Z'),
      OAStatus.DIAMOND,
      [new Literal('Test Document', 'en')],
      [], // No abstracts
      [], // No subjects
      [new Contribution(person1Data, [], [org2Data])],
      [],
    )

    await documentDAO.createOrUpdateDocument(updatedDocumentData)

    // Verify that only person1 remains and person2's contribution was removed
    contributions = await prisma.contribution.findMany({
      where: { documentId: createdDocument.id },
      include: {
        affiliations: true,
      },
    })

    expect(contributions).toHaveLength(1)
    expect(contributions[0].personId).toBe(person1.id)
    expect(contributions[0].affiliations).toEqual([org2])
  })

  test('should handle document subjects', async () => {
    // Step 1: Create a subject concept
    const subject1 = new Concept(
      'concept-1',
      [new Literal('Pref Label', 'en')],
      [new Literal('Alt Label', 'en')],
      'http://example.com/concept-1',
    )

    // Step 2: Create a document with a subject
    const documentData = new Document(
      'doc-2',
      Document.documentTypeFromString('JournalArticle'),
      OAStatus.GREEN,
      '2023-02-01',
      new Date('2023-02-01T00:00:00.000Z'),
      new Date('2023-02-01T23:59:59.000Z'),
      OAStatus.DIAMOND,
      [new Literal('Subject Test Document', 'en')],
      [], // No abstracts
      [subject1], // subjects
      [], // No contributions
      [], // No records
    )

    const createdDocument =
      await documentDAO.createOrUpdateDocument(documentData)

    // Verify that the concept exists in the database
    const dbConcept = await prisma.concept.findUnique({
      where: { uid: subject1.uid },
    })
    expect(dbConcept).toBeDefined()

    // Verify that the document is linked to the subject
    const dbDocument = await prisma.document.findUnique({
      where: { uid: createdDocument.uid },
      include: { subjects: true },
    })
    expect(dbDocument).toBeDefined()
    expect(dbDocument?.subjects).toHaveLength(1)
    expect(dbDocument?.subjects[0].uid).toBe(subject1.uid)

    // Step 3: Update the document by adding a second subject
    const subject2 = new Concept(
      'concept-2',
      [new Literal('Pref Label 2', 'en')],
      [new Literal('Alt Label 2', 'en')],
      'http://example.com/concept-2',
    )

    const updatedDocumentData = new Document(
      'doc-2',
      Document.documentTypeFromString('JournalArticle'),
      OAStatus.GREEN,
      '2023-02-01',
      new Date('2023-02-01T00:00:00.000Z'),
      new Date('2023-02-01T23:59:59.000Z'),
      OAStatus.DIAMOND,
      [new Literal('Subject Test Document', 'en')],
      [], // No abstracts
      [subject1, subject2], // both subjects
      [], // No contributions
      [],
    )

    await documentDAO.createOrUpdateDocument(updatedDocumentData)

    // Verify that the second subject exists and is linked correctly
    const dbConcept2 = await prisma.concept.findUnique({
      where: { uid: subject2.uid },
    })
    expect(dbConcept2).toBeDefined()

    const updatedDbDocument = await prisma.document.findUnique({
      where: { uid: createdDocument.uid },
      include: { subjects: true },
    })
    expect(updatedDbDocument).toBeDefined()
    expect(updatedDbDocument?.subjects).toHaveLength(2)
    expect(updatedDbDocument?.subjects[0].uid).toBe(subject1.uid)
    expect(updatedDbDocument?.subjects[1].uid).toBe(subject2.uid)

    // now lets remove the first subject
    const updatedDocumentData2 = new Document(
      'doc-2',
      Document.documentTypeFromString('JournalArticle'),
      OAStatus.GREEN,
      '2023-02-01',
      new Date('2023-02-01T00:00:00.000Z'),
      new Date('2023-02-01T23:59:59.000Z'),
      OAStatus.DIAMOND,
      [new Literal('Subject Test Document', 'en')],
      [], // No abstracts
      [subject2], // only the second subject
      [], // No contributions
      [],
    )

    await documentDAO.createOrUpdateDocument(updatedDocumentData2)

    const updatedDbDocument2 = await prisma.document.findUnique({
      where: { uid: createdDocument.uid },
      include: { subjects: true },
    })
    expect(updatedDbDocument2).toBeDefined()
    expect(updatedDbDocument2?.subjects).toHaveLength(1)
    expect(updatedDbDocument2?.subjects[0].uid).toBe(subject2.uid)
  })
  test('should remove titles and abstracts whose language is no longer sent by the graph', async () => {
    const buildDocument = (titles: Literal[], abstracts: Literal[]) =>
      new Document(
        'doc-languages',
        Document.documentTypeFromString('JournalArticle'),
        OAStatus.GREEN,
        '2023-03-01',
        new Date('2023-03-01T00:00:00.000Z'),
        new Date('2023-03-01T23:59:59.000Z'),
        OAStatus.DIAMOND,
        titles,
        abstracts,
        [], // No subjects
        [], // No contributions
        [], // No records
      )

    // The graph first reports titles and abstracts in two languages
    await documentDAO.createOrUpdateDocument(
      buildDocument(
        [
          new Literal('Titre en français', 'fr'),
          new Literal('English title', 'en'),
        ],
        [
          new Literal('Résumé en français', 'fr'),
          new Literal('English abstract', 'en'),
        ],
      ),
    )

    let dbDocument = await prisma.document.findUnique({
      where: { uid: 'doc-languages' },
      include: { titles: true, abstracts: true },
    })
    expect(dbDocument?.titles).toHaveLength(2)
    expect(dbDocument?.abstracts).toHaveLength(2)

    // A richer source record wins the merge: the graph now sends English only
    await documentDAO.createOrUpdateDocument(
      buildDocument(
        [new Literal('Better English title', 'en')],
        [new Literal('Better English abstract', 'en')],
      ),
    )

    dbDocument = await prisma.document.findUnique({
      where: { uid: 'doc-languages' },
      include: { titles: true, abstracts: true },
    })

    expect(dbDocument?.titles).toHaveLength(1)
    expect(dbDocument?.titles[0].language).toBe('en')
    expect(dbDocument?.titles[0].value).toBe('Better English title')
    expect(dbDocument?.abstracts).toHaveLength(1)
    expect(dbDocument?.abstracts[0].language).toBe('en')
    expect(dbDocument?.abstracts[0].value).toBe('Better English abstract')
  })

  test('should not erase a contributor affiliations or source links', async () => {
    // A person arrives through the authoritative person flow with a
    // membership, an employment and a linked source person
    const organizationUnitDAO = new OrganizationUnitDAO()
    const unit = new OrganizationUnit(
      'contrib-unit',
      'CU',
      [new Literal('Contributor Unit', 'en')],
      [],
      OrganizationCategory.research_unit,
      OrganizationGenericType.unit,
    )
    await organizationUnitDAO.createOrUpdateOrganizationUnit(unit)

    const syncedPerson = new Person(
      'contrib-person',
      false,
      'contrib@example.com',
      'Jane Roe',
      'Jane',
      'Roe',
      [],
      [new PersonMembership(unit)],
    )
    syncedPerson.employments = [new PersonEmployment(unit, null, null, 'PR')]
    syncedPerson.records = [
      new SourcePerson('contrib-src', 'J. Roe', 'hal', 'jroe'),
    ]
    const dbPerson = await personDAO.createOrUpdatePerson(syncedPerson, {
      authoritative: true,
    })

    // A document message then names them as a contributor, with none of that data
    const bareContributor = new Person(
      'contrib-person',
      false,
      'contrib@example.com',
      'Jane Roe',
      'Jane',
      'Roe',
      [],
    )
    await documentDAO.createOrUpdateDocument(
      new Document(
        'doc-contrib',
        Document.documentTypeFromString('JournalArticle'),
        OAStatus.GREEN,
        '2023-01-01',
        new Date('2023-01-01T00:00:00.000Z'),
        new Date('2023-01-01T23:59:59.000Z'),
        OAStatus.DIAMOND,
        [new Literal('Contributor Test', 'en')],
        [],
        [],
        [
          new Contribution(bareContributor, [
            LocRelatorHelper.fromLabel('author') as LocRelator,
          ]),
        ],
        [],
      ),
    )

    expect(
      await prisma.membership.findMany({ where: { personId: dbPerson.id } }),
    ).toHaveLength(1)
    expect(
      await prisma.employment.findMany({ where: { personId: dbPerson.id } }),
    ).toHaveLength(1)
    expect(
      await prisma.sourcePerson.findMany({ where: { personId: dbPerson.id } }),
    ).toHaveLength(1)
  })

  test('should persist document with HAL source record and custom fields', async () => {
    const halRecord = new DocumentRecord(
      'hal-doc-001',
      'hal0001',
      [new PublicationIdentifier(PublicationIdentifierType.hal, 'hal-0001')],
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
      ],
      ['Document', 'Book'],
      new Date('2022-01-01T00:00:00.000Z'),
      BibliographicPlatform.HAL,
      [new Literal('HAL Document Title', 'fr')],
      'https://hal.science/hal-doc-001',
      ['CNRS', 'UNIV-NANTES'],
      'notice',
      new SourceJournal(
        'uid-journal-0001',
        'ScanR',
        'scanr-0001',
        ['Journal du savoir'],
        'Les Grandes Editions',
      ),
    )

    const doc = new Document(
      'doc-hal-int',
      Document.documentTypeFromString('Book'),
      OAStatus.GREEN,
      '2019',
      new Date('2019-01-01T00:00:00.000Z'),
      new Date('2019-12-31T23:59:59.000Z'),
      OAStatus.DIAMOND,
      [new Literal('HAL Document Title', 'fr')],
      [],
      [],
      [],
      [halRecord],
    )

    await documentDAO.createOrUpdateDocument(doc)

    const documentFromDB = await prisma.document.findUnique({
      where: { uid: 'doc-hal-int' },
      include: {
        records: {
          include: {
            identifiers: true,
            contributions: {
              include: {
                person: true,
              },
            },
            journal: true,
          },
        },
      },
    })

    expect(documentFromDB).toBeDefined()
    expect(documentFromDB?.records).toHaveLength(1)
    const record = documentFromDB!.records[0]
    expect(record.uid).toBe('hal-doc-001')
    expect(record.sourceIdentifier).toBe('hal0001')
    expect(record.identifiers).toHaveLength(1)
    expect(record.identifiers[0].type).toBe('hal')
    expect(record.identifiers[0].value).toBe('hal-0001')
    expect(record.contributions).toHaveLength(1)
    expect(record.contributions[0].role).toBe('author')
    expect(record.contributions[0].person.uid).toBe('hal-001-uid')
    expect(record.documentTypes).toEqual(
      expect.arrayContaining(['Document', 'Book']),
    )
    expect(record.publicationDate?.toString()).toBe(
      new Date('2022-01-01T00:00:00.000Z').toString(),
    )
    expect(record.platform).toBe('hal')
    expect(record.url).toBe('https://hal.science/hal-doc-001')
    expect(record.halSubmitType).toBe('notice')
    expect(record.halCollectionCodes).toEqual(
      expect.arrayContaining(['CNRS', 'UNIV-NANTES']),
    )
    expect(record.journal?.uid).toBe('uid-journal-0001')
  })

  test('should delete specific concepts from a document', async () => {
    // Create two concepts
    const concept1 = await prisma.concept.create({
      data: {
        uid: 'concept-delete-1',
        uri: 'http://example.com/concept-delete-1',
      },
    })
    const concept2 = await prisma.concept.create({
      data: {
        uid: 'concept-delete-2',
        uri: 'http://example.com/concept-delete-2',
      },
    })

    // Create a document and link both concepts
    await prisma.document.create({
      data: {
        uid: 'doc-with-concepts',
        documentType: 'JournalArticle',
        publicationDate: '2022',
        publicationDateStart: new Date('2022-01-01'),
        publicationDateEnd: new Date('2022-12-31'),
        subjects: {
          connect: [{ id: concept1.id }, { id: concept2.id }],
        },
      },
    })

    // Ensure both subjects are linked
    let subjects = await prisma.document.findUnique({
      where: { uid: 'doc-with-concepts' },
      include: { subjects: true },
    })
    expect(subjects?.subjects).toHaveLength(2)

    // Delete concept1 from the document
    const dao = new DocumentDAO()
    await dao.deleteConceptsFromDocument('doc-with-concepts', [
      'concept-delete-1',
    ])

    // Verify only concept2 remains
    subjects = await prisma.document.findUnique({
      where: { uid: 'doc-with-concepts' },
      include: { subjects: true },
    })
    expect(subjects?.subjects).toHaveLength(1)
    expect(subjects?.subjects[0].uid).toBe('concept-delete-2')
  })

  test('should modify titles from a document', async () => {
    // Create a document and create titles
    await prisma.document.create({
      data: {
        uid: 'doc-with-titles',
        documentType: 'JournalArticle',
        publicationDate: '2022',
        publicationDateStart: new Date('2022-01-01'),
        publicationDateEnd: new Date('2022-12-31'),
        titles: {
          createMany: {
            data: [
              {
                language: 'en',
                value: 'Sample Document Title',
              },
              {
                language: 'fr',
                value: 'Sample Second Title',
              },
            ],
          },
        },
      },
    })

    // Ensure both titles are created and linked
    let titles = await prisma.document.findUnique({
      where: { uid: 'doc-with-titles' },
      include: { titles: true },
    })
    expect(titles?.titles).toHaveLength(2)

    // Modify titles of the document
    const dao = new DocumentDAO()
    const replaced = await dao.modifyTitles('doc-with-titles', [
      new Literal('El nuevo titulo', 'es'),
      new Literal('Le nouveau titre', 'fr'),
    ])
    expect(replaced.map((title) => title.value).sort()).toEqual([
      'Sample Document Title',
      'Sample Second Title',
    ])

    // Verify that old titles have been deleted and new ones have been added
    titles = await prisma.document.findUnique({
      where: { uid: 'doc-with-titles' },
      include: { titles: true },
    })
    expect(titles?.titles).toHaveLength(2)
    expect(titles?.titles.map((title) => title.value)).not.toContain(
      'Sample Document Title',
    )
    expect(titles?.titles.map((title) => title.value)).not.toContain(
      'Sample Second Title',
    )
    expect(titles?.titles.map((title) => title.value)).toContain(
      'El nuevo titulo',
    )
    expect(titles?.titles.map((title) => title.value)).toContain(
      'Le nouveau titre',
    )
  })

  test('modifyTitles keeps the old titles when the new ones cannot be written', async () => {
    await prisma.document.create({
      data: {
        uid: 'doc-titles-rollback',
        documentType: 'JournalArticle',
        titles: { create: [{ language: 'fr', value: 'Titre conservé' }] },
      },
    })

    // Two titles in the same language violate the (documentId, language) unique key
    await expect(
      new DocumentDAO().modifyTitles('doc-titles-rollback', [
        new Literal('Premier', 'fr'),
        new Literal('Second', 'fr'),
      ]),
    ).rejects.toThrow()

    const stored = await prisma.documentTitle.findMany({
      where: { document: { uid: 'doc-titles-rollback' } },
    })
    expect(stored.map((title) => title.value)).toEqual(['Titre conservé'])
  })

  test('modifyAbstracts keeps the old abstracts when the new ones cannot be written', async () => {
    await prisma.document.create({
      data: {
        uid: 'doc-abstracts-rollback',
        documentType: 'JournalArticle',
        abstracts: { create: [{ language: 'fr', value: 'Résumé conservé' }] },
      },
    })

    await expect(
      new DocumentDAO().modifyAbstracts('doc-abstracts-rollback', [
        new Literal('Premier', 'fr'),
        new Literal('Second', 'fr'),
      ]),
    ).rejects.toThrow()

    const stored = await prisma.documentAbstract.findMany({
      where: { document: { uid: 'doc-abstracts-rollback' } },
    })
    expect(stored.map((abstract) => abstract.value)).toEqual([
      'Résumé conservé',
    ])
  })

  test('should modify abstracts from a document', async () => {
    // Create a document and create abstracts
    await prisma.document.create({
      data: {
        uid: 'doc-with-abstracts',
        documentType: 'JournalArticle',
        publicationDate: '2022',
        publicationDateStart: new Date('2022-01-01'),
        publicationDateEnd: new Date('2022-12-31'),
        abstracts: {
          createMany: {
            data: [
              {
                language: 'fr',
                value: 'Sample Abstract',
              },
            ],
          },
        },
      },
    })

    // Ensure both titles are created and linked
    let abstracts = await prisma.document.findUnique({
      where: { uid: 'doc-with-abstracts' },
      include: { abstracts: true },
    })
    expect(abstracts?.abstracts).toHaveLength(1)

    // Modify titles of the document
    const dao = new DocumentDAO()
    const replaced = await dao.modifyAbstracts('doc-with-abstracts', [
      new Literal('El nuevo abstract', 'es'),
      new Literal('Le nouveau abstract', 'fr'),
    ])
    expect(replaced.map((abstract) => abstract.value)).toEqual([
      'Sample Abstract',
    ])

    // Verify that old titles have been deleted and new ones have been added
    abstracts = await prisma.document.findUnique({
      where: { uid: 'doc-with-abstracts' },
      include: { abstracts: true },
    })
    expect(abstracts?.abstracts).toHaveLength(2)
    expect(abstracts?.abstracts.map((title) => title.value)).not.toContain(
      'Sample Abstract',
    )
    expect(abstracts?.abstracts.map((title) => title.value)).toContain(
      'El nuevo abstract',
    )
    expect(abstracts?.abstracts.map((title) => title.value)).toContain(
      'Le nouveau abstract',
    )
  })

  describe('normalized search columns', () => {
    afterEach(async () => {
      await prisma.journal.deleteMany({ where: { issnL: '1234-5678' } })
    })

    test('are set when a document is created or its literals modified', async () => {
      const document = new Document(
        'doc-normalized',
        Document.documentTypeFromString('JournalArticle'),
        null,
        null,
        null,
        null,
        null,
        [new Literal('Économie Générale', 'fr')],
        [],
        [],
        [],
        [],
        undefined,
        new Journal('Revue d’Économie', '1234-5678', 'Éditeur', []),
      )
      await documentDAO.createOrUpdateDocument(document)

      const dbDocument = await prisma.document.findUnique({
        where: { uid: 'doc-normalized' },
        include: { titles: true, journal: true },
      })
      expect(dbDocument!.titles[0].normalizedValue).toBe('economie generale')
      expect(dbDocument!.journal!.normalizedTitle).toBe('revue d’economie')

      await documentDAO.modifyTitles('doc-normalized', [
        new Literal('Nouveau Titre Modifié', 'fr'),
      ])
      const modified = await prisma.document.findUnique({
        where: { uid: 'doc-normalized' },
        include: { titles: true },
      })
      expect(modified!.titles[0].normalizedValue).toBe('nouveau titre modifie')
    })

    test('are backfilled for rows written without them', async () => {
      await prisma.document.create({
        data: {
          uid: 'doc-legacy',
          titles: { create: [{ language: 'fr', value: 'Économie' }] },
          journal: {
            create: { issnL: '1234-5678', publisher: 'P', title: 'Revue É' },
          },
        },
      })

      expect(await documentDAO.backfillNormalizedSearchColumns(1)).toBe(2)
      // idempotent
      expect(await documentDAO.backfillNormalizedSearchColumns(1)).toBe(0)

      const dbDocument = await prisma.document.findUnique({
        where: { uid: 'doc-legacy' },
        include: { titles: true, journal: true },
      })
      expect(dbDocument!.titles[0].normalizedValue).toBe('economie')
      expect(dbDocument!.journal!.normalizedTitle).toBe('revue e')
    })
  })

  describe('fetchDocuments fuzzy text search', () => {
    const savedEnv = {
      publicationList: process.env.NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER,
      perspective: process.env.PERSPECTIVE_ROLES_FILTER,
    }
    const jean = new Person(
      'p-dupont',
      false,
      null,
      'Jean Dupont',
      'Jean',
      'Dupont',
      [],
    )
    const marie = new Person(
      'p-curie',
      false,
      null,
      'Marie Curie',
      'Marie',
      'Curie',
      [],
    )
    const author = [LocRelatorHelper.fromLabel('author') as LocRelator]

    const makeDocument = (
      uid: string,
      title: string,
      contributor: Person,
      options: {
        abstract?: string
        journal?: Journal
        date?: string
        period?: [Date, Date]
        subjects?: Concept[]
      } = {},
    ) =>
      new Document(
        uid,
        Document.documentTypeFromString('JournalArticle'),
        null,
        options.date ?? null,
        options.period?.[0] ?? null,
        options.period?.[1] ?? null,
        null,
        [new Literal(title, 'fr')],
        options.abstract ? [new Literal(options.abstract, 'en')] : [],
        options.subjects ?? [],
        [new Contribution(contributor, author)],
        [],
        undefined,
        options.journal,
      )

    const search = async (
      searchTerm: string,
      columnFilters: { id: string; value: string | string[] }[] = [],
      contributorUids = ['p-dupont', 'p-curie'],
      showsActionRequiredDeposits = false,
    ) => {
      const params = {
        searchTerm,
        searchLang: 'en',
        columnFilters,
        contributorUids,
        halCollectionCodes: [],
        areHalCollectionCodesOmitted: false,
        showsActionRequiredDeposits,
      }
      const { documents, totalItems } = await documentDAO.fetchDocuments({
        ...params,
        page: 1,
        pageSize: 10,
        sorting: [],
      })
      expect(await documentDAO.countDocuments(params)).toBe(totalItems)
      return documents.map((document) => document.uid).sort()
    }

    beforeAll(() => {
      process.env.NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER = ''
      process.env.PERSPECTIVE_ROLES_FILTER = ''
    })

    afterAll(() => {
      process.env.NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER =
        savedEnv.publicationList
      process.env.PERSPECTIVE_ROLES_FILTER = savedEnv.perspective
    })

    beforeEach(async () => {
      clearSearchTokenExpansionCache()
      await personDAO.createOrUpdatePerson(jean)
      await personDAO.createOrUpdatePerson(marie)
      await documentDAO.createOrUpdateDocument(
        makeDocument('doc-learning', 'Deep Learning pour l’Économie', jean, {
          journal: new Journal(
            'Revue d’Économie Politique',
            '1111-1111',
            'P',
            [],
          ),
        }),
      )
      await documentDAO.createOrUpdateDocument(
        makeDocument('doc-climate', 'Changement climatique et villes', marie, {
          abstract: 'Zebra migrations',
        }),
      )
      await documentDAO.createOrUpdateDocument(
        makeDocument('doc-history', 'Histoire urbaine', jean, { date: '2020' }),
      )
    })

    afterEach(async () => {
      await prisma.journal.deleteMany({ where: { issnL: '1111-1111' } })
    })

    test('tolerates typos in titles', async () => {
      expect(await search('learnng')).toEqual(['doc-learning'])
    })

    test('ignores accents, case and word order', async () => {
      expect(await search('ECONOMIE deep')).toEqual(['doc-learning'])
    })

    test('tolerates typos in contributor names', async () => {
      expect(await search('dupond')).toEqual(['doc-history', 'doc-learning'])
    })

    test('matches words across fields', async () => {
      expect(await search('dupont histoire')).toEqual(['doc-history'])
      expect(await search('politique learning')).toEqual(['doc-learning'])
      expect(await search('histoire 2020')).toEqual(['doc-history'])
    })

    test('no longer searches abstracts', async () => {
      expect(await search('zebra')).toEqual([])
    })

    test('requires every word of a title filter in the same title', async () => {
      expect(
        await search('', [{ id: 'titles', value: 'climatique villes' }]),
      ).toEqual(['doc-climate'])
      expect(
        await search('', [{ id: 'titles', value: 'histoire climatique' }]),
      ).toEqual([])
    })

    test('filters contributors and journals with typos', async () => {
      expect(
        await search('', [{ id: 'contributions', value: 'marie curi' }]),
      ).toEqual(['doc-climate'])
      expect(
        await search('', [{ id: 'publishedIn', value: 'revue politque' }]),
      ).toEqual(['doc-learning'])
    })

    test('filters on any of the given concepts', async () => {
      const concept = (uid: string) =>
        new Concept(
          uid,
          [new Literal('Urbanisme', 'fr')],
          [],
          `http://example.com/${uid}`,
        )
      try {
        await documentDAO.createOrUpdateDocument(
          makeDocument('doc-urban-a', 'Villes moyennes', jean, {
            date: '2020',
            period: [
              new Date('2020-01-01T00:00:00.000Z'),
              new Date('2020-12-31T23:59:59.999Z'),
            ],
            subjects: [concept('c-urban-a')],
          }),
        )
        await documentDAO.createOrUpdateDocument(
          makeDocument('doc-urban-b', 'Villes nouvelles', marie, {
            date: '2023',
            period: [
              new Date('2023-01-01T00:00:00.000Z'),
              new Date('2023-12-31T23:59:59.999Z'),
            ],
            subjects: [concept('c-urban-b')],
          }),
        )
        expect(
          await search('', [
            { id: 'concepts', value: ['c-urban-a', 'c-urban-b'] },
          ]),
        ).toEqual(['doc-urban-a', 'doc-urban-b'])
        expect(
          await search('', [{ id: 'concepts', value: ['c-urban-b'] }]),
        ).toEqual(['doc-urban-b'])
        expect(
          await search('', [
            { id: 'concepts', value: ['c-urban-a', 'c-urban-b'] },
            {
              id: 'date',
              value: ['2019-01-01T00:00:00.000Z', '2021-12-31T23:59:59.999Z'],
            },
          ]),
        ).toEqual(['doc-urban-a'])
        expect(await search('', [{ id: 'concepts', value: [] }])).toHaveLength(
          5,
        )
      } finally {
        await prisma.concept.deleteMany({
          where: { uid: { in: ['c-urban-a', 'c-urban-b'] } },
        })
      }
    })

    test('stays within the contributor perimeter', async () => {
      expect(await search('dupond', [], ['p-curie'])).toEqual([])
    })

    test('uses the words of a pasted title beyond the sixth', async () => {
      await documentDAO.createOrUpdateDocument(
        makeDocument(
          'doc-long-a',
          'Une étude comparative des politiques publiques locales en Bretagne',
          marie,
        ),
      )
      await documentDAO.createOrUpdateDocument(
        makeDocument(
          'doc-long-b',
          'Une étude comparative des politiques publiques locales en Normandie',
          marie,
        ),
      )
      expect(
        await search(
          'Une étude comparative des politiques publiques locales en Normandie',
        ),
      ).toEqual(['doc-long-b'])
    })

    describe('halStatus filter on HAL deposits', () => {
      // Only the latest deposit (by createdAt) counts, whatever its status:
      // doc-learning: update then verify, doc-climate: verify then update,
      // doc-history: verify then pending, doc-accepted: error then accept,
      // doc-failed: verify then error, doc-in-hal: verify with a HAL record.
      // Action-required deposits (update, error) are hidden from non-depositors.
      beforeEach(async () => {
        await documentDAO.createOrUpdateDocument(
          makeDocument('doc-accepted', 'Dépôt accepté', jean),
        )
        await documentDAO.createOrUpdateDocument(
          makeDocument('doc-failed', 'Dépôt échoué', jean),
        )
        await documentDAO.createOrUpdateDocument(
          makeDocument('doc-in-hal', 'Déjà dans HAL', jean),
        )
        const inHal = await prisma.document.findUniqueOrThrow({
          where: { uid: 'doc-in-hal' },
        })
        await prisma.documentRecord.create({
          data: {
            uid: 'hal-record-in-hal',
            sourceIdentifier: 'hal-123',
            platform: 'hal',
            titles: [],
            halCollectionCodes: [],
            documentId: inHal.id,
          },
        })

        const deposit = async (
          documentUid: string,
          status: HalDepositStatus,
          createdAt: string,
        ) => {
          const document = await prisma.document.findUniqueOrThrow({
            where: { uid: documentUid },
          })
          const person = await prisma.person.findUniqueOrThrow({
            where: { uid: 'p-dupont' },
          })
          await prisma.halDeposit.create({
            data: {
              documentId: document.id,
              personId: person.id,
              status,
              halDocumentType: 'ART',
              language: 'fr',
              createdAt: new Date(createdAt),
            },
          })
        }
        await deposit('doc-learning', HalDepositStatus.update, '2026-01-01')
        await deposit('doc-learning', HalDepositStatus.verify, '2026-02-01')
        await deposit('doc-climate', HalDepositStatus.verify, '2026-01-01')
        await deposit('doc-climate', HalDepositStatus.update, '2026-02-01')
        await deposit('doc-history', HalDepositStatus.verify, '2026-01-01')
        await deposit('doc-history', HalDepositStatus.pending, '2026-02-01')
        await deposit('doc-accepted', HalDepositStatus.error, '2026-01-01')
        await deposit('doc-accepted', HalDepositStatus.accept, '2026-02-01')
        await deposit('doc-failed', HalDepositStatus.verify, '2026-01-01')
        await deposit('doc-failed', HalDepositStatus.error, '2026-02-01')
        await deposit('doc-in-hal', HalDepositStatus.verify, '2026-01-01')
      })

      afterEach(async () => {
        await prisma.halDeposit.deleteMany()
      })

      test.each([
        ['in_moderation', true, ['doc-accepted', 'doc-learning']],
        ['action_required', true, ['doc-climate', 'doc-failed']],
        ['outside_hal', true, ['doc-history']],
        ['in_moderation', false, ['doc-accepted', 'doc-learning']],
        ['action_required', false, []],
        ['outside_hal', false, ['doc-climate', 'doc-failed', 'doc-history']],
      ])(
        'keeps %s documents only (depositor: %s)',
        async (halStatus, showsActionRequiredDeposits, expected) => {
          expect(
            await search(
              '',
              [{ id: 'halStatus', value: [halStatus] }],
              undefined,
              showsActionRequiredDeposits,
            ),
          ).toEqual(expected)
        },
      )

      test('exposes the latest deposit status on fetched documents', async () => {
        const { documents } = await documentDAO.fetchDocuments({
          searchTerm: '',
          searchLang: 'en',
          columnFilters: [],
          contributorUids: ['p-dupont', 'p-curie'],
          halCollectionCodes: [],
          areHalCollectionCodesOmitted: false,
          page: 1,
          pageSize: 10,
          sorting: [],
          showsActionRequiredDeposits: true,
        })
        expect(
          Object.fromEntries(
            documents.map((document) => [
              document.uid,
              document.halDepositStatus,
            ]),
          ),
        ).toEqual({
          'doc-learning': HalDepositStatus.verify,
          'doc-climate': HalDepositStatus.update,
          'doc-history': HalDepositStatus.pending,
          'doc-accepted': HalDepositStatus.accept,
          'doc-failed': HalDepositStatus.error,
          'doc-in-hal': HalDepositStatus.verify,
        })
      })
    })
  })
})
