import { DocumentService } from '@/lib/services/DocumentService'
import { DocumentDAO } from '@/lib/daos/DocumentDAO'
import { AgentType } from '@/types/IAgent'
import { DocumentType } from '@/types/Document'
import { UserDAO } from '@/lib/daos/UserDAO'
import { ActionDAO } from '@/lib/daos/ActionDAO'
import { ConceptDAO } from '@/lib/daos/ConceptDAO'
import { Concept } from '@/types/Concept'
import { Literal } from '@/types/Literal'
import { HalDepositDAO } from '@/lib/daos/HalDepositDAO'
import { PersonDAO } from '@/lib/daos/PersonDAO'
import { Person } from '@/types/Person'
import { abilityFromAuthzContext } from '@/app/auth/ability'
import { makeAssignment, makeAuthzContext } from '@/app/auth/context'
import { PermissionAction, PermissionSubject } from '@/types/Permission'
import { EntityType } from '@prisma/client'

jest.mock('@/lib/daos/DocumentDAO')
jest.mock('@/lib/daos/UserDAO')
jest.mock('@/lib/daos/ActionDAO')
jest.mock('@/lib/daos/ConceptDAO')
jest.mock('@/lib/daos/HalDepositDAO')
// Stand-in transaction client, to tell the DAOs built in a transaction from
// the service's own
const mockTx = { transactionClient: true }
jest.mock('@/lib/daos/transaction', () => ({
  runInTransaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
    fn(mockTx),
  ),
}))

/** Every call of `method` went through a DAO built with the transaction client */
const expectCalledInTransaction = (method: jest.Mock) => {
  expect(method).toHaveBeenCalled()
  for (const dao of method.mock.contexts) {
    expect((dao as { client: unknown }).client).toBe(mockTx)
  }
}

describe('DocumentService', () => {
  let documentService: DocumentService
  let mockFetchDocuments: jest.Mock
  let mockFetchOAYearDocuments: jest.Mock
  let mockfetchDocumentById: jest.Mock
  let mockCountDocuments: jest.Mock
  let mockDeleteConceptsFromDocument: jest.Mock
  let mockAddConceptsToDocument: jest.Mock
  let mockModifyTitles: jest.Mock
  let mockModifyAbstracts: jest.Mock
  let mockCreateAction: jest.Mock
  let mockFetchOldestPublicationYear: jest.Mock
  let mockCreateOrUpdateConcept: jest.Mock
  let mockMarkDocumentsWaitingForUpdate: jest.Mock
  let mockUpdateDocumentTypeByUid: jest.Mock
  let mockUpdatePublicationDateByUid: jest.Mock
  let mockCreateDeposit: jest.Mock
  let mockAddFiles: jest.Mock

  beforeEach(() => {
    mockFetchDocuments = jest.fn()
    mockFetchOAYearDocuments = jest.fn()
    mockFetchOldestPublicationYear = jest.fn()
    mockfetchDocumentById = jest.fn()
    mockCountDocuments = jest.fn()
    mockDeleteConceptsFromDocument = jest.fn()
    mockAddConceptsToDocument = jest.fn()
    mockModifyTitles = jest.fn()
    mockModifyAbstracts = jest.fn()
    mockCreateAction = jest.fn()
    mockCreateOrUpdateConcept = jest.fn()
    mockMarkDocumentsWaitingForUpdate = jest.fn()
    mockUpdateDocumentTypeByUid = jest.fn()
    mockUpdatePublicationDateByUid = jest.fn()
    mockCreateDeposit = jest.fn()
    mockAddFiles = jest.fn()
    ;(DocumentDAO as jest.Mock).mockImplementation((client) => ({
      client,
      fetchDocuments: mockFetchDocuments,
      fetchOAYearDocuments: mockFetchOAYearDocuments,
      fetchOldestPublicationYear: mockFetchOldestPublicationYear,
      fetchDocumentById: mockfetchDocumentById,
      deleteConceptsFromDocument: mockDeleteConceptsFromDocument,
      addConceptsToDocument: mockAddConceptsToDocument,
      modifyTitles: mockModifyTitles,
      modifyAbstracts: mockModifyAbstracts,
      countDocuments: mockCountDocuments,
      markDocumentsWaitingForUpdate: mockMarkDocumentsWaitingForUpdate,
      updateDocumentTypeByUid: mockUpdateDocumentTypeByUid,
      updatePublicationDateByUid: mockUpdatePublicationDateByUid,
    }))
    ;(UserDAO as jest.Mock).mockImplementation(() => ({
      getUserByIdentifier: jest.fn().mockResolvedValue({
        person: { uid: 'local-123' },
      }),
    }))
    ;(ActionDAO as jest.Mock).mockImplementation((client) => ({
      client,
      createAction: mockCreateAction,
      async createActions(
        this: { createAction: jest.Mock },
        actions: unknown[],
      ) {
        for (const action of actions) await this.createAction(action)
      },
    }))
    ;(ConceptDAO as jest.Mock).mockImplementation((client) => ({
      client,
      createOrUpdateConcept: mockCreateOrUpdateConcept,
    }))
    ;(HalDepositDAO as jest.Mock).mockImplementation((client) => ({
      client,
      createDeposit: mockCreateDeposit,
      addFiles: mockAddFiles,
    }))

    documentService = new DocumentService()
  })

  it('should return a document when fetchDocumentById succeeds', async () => {
    const mockDocument = { id: '123', name: 'Test Document' }
    mockfetchDocumentById.mockResolvedValue(mockDocument)

    await expect(documentService.fetchDocumentById('123')).resolves.toEqual(
      mockDocument,
    )

    expect(mockfetchDocumentById).toHaveBeenCalledWith('123')
  })

  it('should throw an error when fetchDocumentById fails', async () => {
    mockfetchDocumentById.mockRejectedValue(new Error('DB error'))

    await expect(documentService.fetchDocumentById('123')).rejects.toThrow(
      'Error fetching document from service',
    )

    expect(mockfetchDocumentById).toHaveBeenCalledWith('123')
  })

  it('should return document count when countDocuments succeeds', async () => {
    mockCountDocuments.mockResolvedValue(7)

    const params = {
      searchTerm: 'test',
      searchLang: 'en',
      columnFilters: [{ id: 'category', value: 'reports' }],
      contributorUid: 'local-124',
      contributorType: 'person' as AgentType,
      halCollectionCodes: ['ABC', 'DEF'],
      areHalCollectionCodesOmitted: false,
    }

    await expect(documentService.countDocuments(params)).resolves.toBe(7)

    // Replace contributorUid with contributorUids
    const dbParams = {
      ...params,
      contributorUids: [params.contributorUid],
      showsActionRequiredDeposits: false,
    }
    delete (dbParams as Partial<typeof dbParams>).contributorUid
    delete (dbParams as Partial<typeof dbParams>).contributorType

    expect(mockCountDocuments).toHaveBeenCalledWith(dbParams)
  })

  it('should throw an error when countDocuments fails', async () => {
    mockCountDocuments.mockRejectedValue(new Error('DB error'))

    const params = {
      searchTerm: 'test',
      searchLang: 'en',
      columnFilters: [{ id: 'category', value: 'reports' }],
      contributorUid: 'local-124',
      contributorType: 'person' as AgentType,
      halCollectionCodes: ['ABC', 'DEF'],
      areHalCollectionCodesOmitted: false,
    }

    await expect(documentService.countDocuments(params)).rejects.toThrow(
      'Error counting documents from service',
    )

    const dbParams = {
      ...params,
      contributorUids: [params.contributorUid],
      showsActionRequiredDeposits: false,
    }
    delete (dbParams as Partial<typeof dbParams>).contributorUid
    delete (dbParams as Partial<typeof dbParams>).contributorType

    expect(mockCountDocuments).toHaveBeenCalledWith(dbParams)
  })

  it('should return documents and totalItems when fetchDocuments succeeds', async () => {
    const mockResponse = {
      documents: [{ id: 1, name: 'Test Document' }],
      totalItems: 1,
    }

    mockFetchDocuments.mockResolvedValue(mockResponse)

    const params = {
      searchTerm: 'test',
      searchLang: 'en',
      page: 1,
      pageSize: 10,
      columnFilters: [{ id: 'category', value: 'reports' }],
      sorting: [{ id: 'name', desc: false }],
      contributorUid: 'local-124',
      contributorType: 'person' as AgentType,
      halCollectionCodes: ['ABC', 'DEF'],
      areHalCollectionCodesOmitted: false,
    }

    await expect(documentService.fetchDocuments(params)).resolves.toEqual(
      mockResponse,
    )

    // Replace contributorUid with contributorUids
    const dbParams = {
      ...params,
      contributorUids: [params.contributorUid],
      showsActionRequiredDeposits: false,
    }
    delete (dbParams as Partial<typeof dbParams>).contributorUid
    delete (dbParams as Partial<typeof dbParams>).contributorType

    expect(mockFetchDocuments).toHaveBeenCalledWith(dbParams)
  })

  describe('deposits awaiting an action', () => {
    const ability = abilityFromAuthzContext(undefined)
    const listParams = (columnFilters: { id: string; value: string[] }[]) => ({
      searchTerm: '',
      searchLang: 'en',
      page: 1,
      pageSize: 10,
      columnFilters,
      sorting: [],
      contributorUid: 'local-124',
      contributorType: 'person' as AgentType,
      halCollectionCodes: [],
      areHalCollectionCodesOmitted: false,
      ability,
    })

    it.each([
      [true, 'update'],
      [false, null],
    ])(
      'reveals an action-required status only to depositors (depositor: %s)',
      async (canDeposit, expectedUpdate) => {
        jest
          .spyOn(documentService, 'canDepositForPerspective')
          .mockResolvedValue(canDeposit)
        mockFetchDocuments.mockResolvedValue({
          documents: [
            { uid: 'doc-update', halDepositStatus: 'update' },
            { uid: 'doc-verify', halDepositStatus: 'verify' },
          ],
          totalItems: 2,
        })

        const { documents } = await documentService.fetchDocuments(
          listParams([]),
        )

        expect(documents.map((document) => document.halDepositStatus)).toEqual([
          expectedUpdate,
          'verify',
        ])
      },
    )

    it('does not ask for action-required deposits when the filter does not depend on the right', async () => {
      jest
        .spyOn(documentService, 'canDepositForPerspective')
        .mockResolvedValue(true)
      mockFetchDocuments.mockResolvedValue({
        documents: [{ uid: 'doc-verify', halDepositStatus: 'verify' }],
        totalItems: 1,
      })

      await documentService.fetchDocuments(
        listParams([{ id: 'halStatus', value: ['in_moderation'] }]),
      )

      expect(mockFetchDocuments).toHaveBeenCalledWith(
        expect.objectContaining({ showsActionRequiredDeposits: false }),
      )
    })

    it('checks the right once for a filter that depends on it', async () => {
      const check = jest
        .spyOn(documentService, 'canDepositForPerspective')
        .mockResolvedValue(true)
      mockFetchDocuments.mockResolvedValue({
        documents: [{ uid: 'doc-update', halDepositStatus: 'update' }],
        totalItems: 1,
      })

      await documentService.fetchDocuments(
        listParams([{ id: 'halStatus', value: ['action_required'] }]),
      )

      expect(check).toHaveBeenCalledTimes(1)
      expect(check).toHaveBeenCalledWith(ability, 'local-124', 'person')
      expect(mockFetchDocuments).toHaveBeenCalledWith(
        expect.objectContaining({ showsActionRequiredDeposits: true }),
      )
    })

    it.each([
      [['outside_hal'], true, 1],
      [['in_collection'], false, 0],
    ])(
      'checks the right for a count only when the filter depends on it (%s)',
      async (value, expectedShows, expectedChecks) => {
        const check = jest
          .spyOn(documentService, 'canDepositForPerspective')
          .mockResolvedValue(true)
        mockCountDocuments.mockResolvedValue(1)

        await documentService.countDocuments({
          searchTerm: '',
          searchLang: 'en',
          columnFilters: [{ id: 'halStatus', value }],
          contributorUid: 'local-124',
          contributorType: 'person' as AgentType,
          halCollectionCodes: [],
          areHalCollectionCodesOmitted: false,
          ability,
        })

        expect(check).toHaveBeenCalledTimes(expectedChecks)
        expect(mockCountDocuments).toHaveBeenCalledWith(
          expect.objectContaining({
            showsActionRequiredDeposits: expectedShows,
          }),
        )
      },
    )
  })

  it('should throw an error when fetchDocumentsFromDB fails', async () => {
    mockFetchDocuments.mockRejectedValue(new Error('DB error'))

    const params = {
      searchTerm: 'test',
      searchLang: 'en',
      page: 1,
      pageSize: 10,
      columnFilters: [],
      sorting: [],
      contributorUid: 'local-124',
      contributorType: 'person' as AgentType,
      halCollectionCodes: ['ABC', 'DEF'],
      areHalCollectionCodesOmitted: false,
    }

    await expect(documentService.fetchDocuments(params)).rejects.toThrow(
      'Error fetching documents from service',
    )

    const dbParams = {
      ...params,
      contributorUids: [params.contributorUid],
      showsActionRequiredDeposits: false,
    }
    delete (dbParams as Partial<typeof dbParams>).contributorUid
    delete (dbParams as Partial<typeof dbParams>).contributorType

    expect(mockFetchDocuments).toHaveBeenCalledWith(dbParams)
  })

  it('should return documents when documentsPerYear succeeds', async () => {
    const mockResponse = {
      documents: [
        {
          year: 2022,
          uid: 'doc-123',
          oaStatus: 'GREEN',
          publicationDate: '2022',
          upwOAStatus: 'DIAMOND',
          contributions: [
            {
              person: {
                uid: 'local-124',
              },
              affiliations: [
                {
                  uid: 'organization-1',
                  displayNames: ['Some Organization'],
                  places: [
                    {
                      latitude: 14,
                      longitude: 53,
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    }

    const returnValue = {
      publicationsPerYear: {
        '2022': [
          {
            uid: 'doc-123',
            oaStatus: 'GREEN',
            publicationDate: '2022',
            upwOAStatus: 'DIAMOND',
            contributions: [
              {
                person: {
                  uid: 'local-124',
                },
                affiliations: [
                  {
                    uid: 'organization-1',
                    displayNames: ['Some Organization'],
                    places: [
                      {
                        latitude: 14,
                        longitude: 53,
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      perimeterUids: ['local-124'],
    }

    mockFetchOAYearDocuments.mockResolvedValue(mockResponse)

    const contributorUid = 'local-124'
    const contributorType = 'person' as AgentType

    await expect(
      documentService.documentsPerYear(
        contributorUid,
        contributorType,
        2020,
        2024,
      ),
    ).resolves.toEqual(returnValue)

    const contributorUids = [contributorUid]
    expect(mockFetchOAYearDocuments).toHaveBeenCalledWith(
      contributorUids,
      2020,
      2024,
    )
  })

  it('groups documents by the year computed from publicationDateStart', async () => {
    const doc = {
      uid: 'doc-1',
      oaStatus: null,
      // Display string disagrees with the start year: the start year wins.
      publicationDate: '2021-12',
      upwOAStatus: null,
      contributions: [],
    }
    mockFetchOAYearDocuments.mockResolvedValue({
      documents: [{ ...doc, year: 2022 }],
    })

    const { publicationsPerYear } = await documentService.documentsPerYear(
      'local-124',
      'person',
      2020,
      2024,
    )

    expect(publicationsPerYear).toEqual({ 2022: [doc] })
  })

  it('returns the oldest publication year of the perspective perimeter', async () => {
    mockFetchOldestPublicationYear.mockResolvedValue(2009)

    await expect(
      documentService.oldestPublicationYear('local-124', 'person'),
    ).resolves.toBe(2009)
    expect(mockFetchOldestPublicationYear).toHaveBeenCalledWith(['local-124'])
  })

  it('should throw an error when documentsPerYear fails', async () => {
    mockFetchOAYearDocuments.mockRejectedValue(new Error('DB error'))

    const contributorUid = 'local-124'
    const contributorType = 'person' as AgentType

    await expect(
      documentService.documentsPerYear(
        contributorUid,
        contributorType,
        2020,
        2024,
      ),
    ).rejects.toThrow('Error fetching documents from service')

    const contributorUids = [contributorUid]
    expect(mockFetchOAYearDocuments).toHaveBeenCalledWith(
      contributorUids,
      2020,
      2024,
    )
  })

  it('should call deleteConceptsFromDocument with correct arguments', async () => {
    mockDeleteConceptsFromDocument.mockResolvedValue(undefined)

    await expect(
      documentService.deleteConceptsFromDocument(
        'doc-123',
        ['c1', 'c2'],
        'user-1234',
      ),
    ).resolves.toBeUndefined()

    expect(mockDeleteConceptsFromDocument).toHaveBeenCalledWith('doc-123', [
      'c1',
      'c2',
    ])
  })
  it('should throw an error when deleteConceptsFromDocument fails', async () => {
    mockDeleteConceptsFromDocument.mockRejectedValue(new Error('DB error'))

    await expect(
      documentService.deleteConceptsFromDocument(
        'doc-123',
        ['c1', 'c2'],
        'user-1234',
      ),
    ).rejects.toThrow('Error deleting concepts from document')

    expect(mockDeleteConceptsFromDocument).toHaveBeenCalledWith('doc-123', [
      'c1',
      'c2',
    ])
  })
  it('should create an action corresponding to deleted concept', async () => {
    mockDeleteConceptsFromDocument.mockResolvedValue(undefined)

    await expect(
      documentService.deleteConceptsFromDocument(
        'doc-123',
        ['c1', 'c2'],
        'user-1234',
      ),
    ).resolves.toBeUndefined()

    expect(mockDeleteConceptsFromDocument).toHaveBeenCalledWith('doc-123', [
      'c1',
      'c2',
    ])
    expect(mockCreateAction).toHaveBeenCalledWith({
      actionType: 'REMOVE',
      targetType: 'DOCUMENT',
      targetUid: 'doc-123',
      path: 'subjects',
      parameters: { conceptUids: ['c1', 'c2'] },
      personUid: 'local-123',
    })
  })

  it('should call addConceptsToDocument with correct arguments', async () => {
    mockAddConceptsToDocument.mockResolvedValue(undefined)

    await expect(
      documentService.addConceptsToDocument(
        'doc-123',
        [
          {
            uid: 'c1',
            prefLabels: [],
            altLabels: [],
            uri: null,
          },
          {
            uid: 'c2',
            prefLabels: [],
            altLabels: [],
            uri: null,
          },
        ],
        'user-1234',
      ),
    ).resolves.toBeUndefined()

    expect(mockCreateOrUpdateConcept).toHaveBeenCalledWith(
      new Concept('c1', [], []),
    )

    expect(mockCreateOrUpdateConcept).toHaveBeenCalledWith(
      new Concept('c2', [], []),
    )

    expect(mockAddConceptsToDocument).toHaveBeenCalledWith('doc-123', [
      {
        uid: 'c1',
        prefLabels: [],
        altLabels: [],
        uri: null,
      },
      {
        uid: 'c2',
        prefLabels: [],
        altLabels: [],
        uri: null,
      },
    ])
  })
  it('should throw an error when addConceptsToDocument fails', async () => {
    mockAddConceptsToDocument.mockRejectedValue(new Error('DB error'))

    await expect(
      documentService.addConceptsToDocument(
        'doc-123',
        [
          {
            uid: 'c1',
            prefLabels: [],
            altLabels: [],
            uri: null,
          },
          {
            uid: 'c2',
            prefLabels: [],
            altLabels: [],
            uri: null,
          },
        ],
        'user-1234',
      ),
    ).rejects.toThrow('Error adding concepts to document')

    expect(mockAddConceptsToDocument).toHaveBeenCalledWith('doc-123', [
      {
        uid: 'c1',
        prefLabels: [],
        altLabels: [],
        uri: null,
      },
      {
        uid: 'c2',
        prefLabels: [],
        altLabels: [],
        uri: null,
      },
    ])
  })
  it('should create an action corresponding to added concept', async () => {
    mockAddConceptsToDocument.mockResolvedValue(undefined)

    await expect(
      documentService.addConceptsToDocument(
        'doc-123',
        [
          {
            uid: 'c1',
            prefLabels: [],
            altLabels: [],
            uri: null,
          },
          {
            uid: 'c2',
            prefLabels: [],
            altLabels: [],
            uri: null,
          },
        ],
        'user-1234',
      ),
    ).resolves.toBeUndefined()

    expect(mockAddConceptsToDocument).toHaveBeenCalledWith('doc-123', [
      {
        uid: 'c1',
        prefLabels: [],
        altLabels: [],
        uri: null,
      },
      {
        uid: 'c2',
        prefLabels: [],
        altLabels: [],
        uri: null,
      },
    ])
    expect(mockCreateAction).toHaveBeenCalledWith({
      actionType: 'ADD',
      targetType: 'DOCUMENT',
      targetUid: 'doc-123',
      path: 'subjects',
      parameters: JSON.stringify({
        uid: 'c1',
        prefLabels: [],
        altLabels: [],
        uri: null,
      }),
      personUid: 'local-123',
    })
    expect(mockCreateAction).toHaveBeenCalledWith({
      actionType: 'ADD',
      targetType: 'DOCUMENT',
      targetUid: 'doc-123',
      path: 'subjects',
      parameters: JSON.stringify({
        uid: 'c2',
        prefLabels: [],
        altLabels: [],
        uri: null,
      }),
      personUid: 'local-123',
    })
  })

  it('should call modifyTitles with correct arguments', async () => {
    mockModifyTitles.mockResolvedValue([])

    await expect(
      documentService.modifyTitles(
        'doc-123',
        [
          { language: 'es', value: 'El nuevo titulo' },
          { language: 'fr', value: 'Le nouveau titre' },
        ],
        'user-1234',
      ),
    ).resolves.toBeUndefined()

    expect(mockModifyTitles).toHaveBeenCalledWith('doc-123', [
      new Literal('El nuevo titulo', 'es'),
      new Literal('Le nouveau titre', 'fr'),
    ])
  })

  it('should throw an error when modifyTitles fails', async () => {
    mockModifyTitles.mockRejectedValue(new Error('DB error'))

    await expect(
      documentService.modifyTitles(
        'doc-123',
        [
          { language: 'es', value: 'El nuevo titulo' },
          { language: 'fr', value: 'Le nouveau titre' },
        ],
        'user-1234',
      ),
    ).rejects.toThrow('Error modifying titles of document')

    expect(mockModifyTitles).toHaveBeenCalledWith('doc-123', [
      new Literal('El nuevo titulo', 'es'),
      new Literal('Le nouveau titre', 'fr'),
    ])
  })

  it('should create an action corresponding to deleted and added titles', async () => {
    mockModifyTitles.mockResolvedValue([
      new Literal('Sample Document Title', 'en'),
      new Literal('Sample Second Title', 'fr'),
    ])

    await expect(
      documentService.modifyTitles(
        'doc-123',
        [
          { language: 'es', value: 'El nuevo titulo' },
          { language: 'fr', value: 'Le nouveau titre' },
        ],
        'user-1234',
      ),
    ).resolves.toBeUndefined()

    expect(mockModifyTitles).toHaveBeenCalledWith('doc-123', [
      new Literal('El nuevo titulo', 'es'),
      new Literal('Le nouveau titre', 'fr'),
    ])

    expect(mockCreateAction).toHaveBeenCalledWith({
      actionType: 'REMOVE',
      targetType: 'DOCUMENT',
      targetUid: 'doc-123',
      path: 'titles',
      parameters: JSON.stringify(new Literal('Sample Document Title', 'en')),
      personUid: 'local-123',
    })

    expect(mockCreateAction).toHaveBeenCalledWith({
      actionType: 'REMOVE',
      targetType: 'DOCUMENT',
      targetUid: 'doc-123',
      path: 'titles',
      parameters: JSON.stringify(new Literal('Sample Second Title', 'fr')),
      personUid: 'local-123',
    })

    expect(mockCreateAction).toHaveBeenCalledWith({
      actionType: 'ADD',
      targetType: 'DOCUMENT',
      targetUid: 'doc-123',
      path: 'titles',
      parameters: JSON.stringify(new Literal('El nuevo titulo', 'es')),
      personUid: 'local-123',
    })

    expect(mockCreateAction).toHaveBeenCalledWith({
      actionType: 'ADD',
      targetType: 'DOCUMENT',
      targetUid: 'doc-123',
      path: 'titles',
      parameters: JSON.stringify(new Literal('Le nouveau titre', 'fr')),
      personUid: 'local-123',
    })
  })

  it('builds the REMOVE actions from the titles replaced in the transaction', async () => {
    // Another edit changed the titles after the caller read the document
    mockModifyTitles.mockResolvedValue([new Literal('Concurrent title', 'en')])

    await documentService.modifyTitles(
      'doc-123',
      [{ language: 'es', value: 'El nuevo titulo' }],
      'user-1234',
    )

    const removed = mockCreateAction.mock.calls
      .map(([action]) => action)
      .filter((action) => action.actionType === 'REMOVE')
      .map((action) => action.parameters)
    expect(removed).toEqual([
      JSON.stringify(new Literal('Concurrent title', 'en')),
    ])
  })

  it('should call modifyAbstracts with correct arguments', async () => {
    mockModifyAbstracts.mockResolvedValue([])

    await expect(
      documentService.modifyAbstracts(
        'doc-123',
        [
          { language: 'es', value: 'El nuevo abstract' },
          { language: 'fr', value: 'Le nouveau abstract' },
        ],
        'user-1234',
      ),
    ).resolves.toBeUndefined()

    expect(mockModifyAbstracts).toHaveBeenCalledWith('doc-123', [
      new Literal('El nuevo abstract', 'es'),
      new Literal('Le nouveau abstract', 'fr'),
    ])
  })

  it('should throw an error when modifyTitles fails', async () => {
    mockModifyAbstracts.mockRejectedValue(new Error('DB error'))

    await expect(
      documentService.modifyAbstracts(
        'doc-123',
        [
          { language: 'es', value: 'El nuevo abstract' },
          { language: 'fr', value: 'Le nouveau abstract' },
        ],
        'user-1234',
      ),
    ).rejects.toThrow('Error modifying abstracts of document')

    expect(mockModifyAbstracts).toHaveBeenCalledWith('doc-123', [
      new Literal('El nuevo abstract', 'es'),
      new Literal('Le nouveau abstract', 'fr'),
    ])
  })

  it('should create an action corresponding to deleted and added titles', async () => {
    mockModifyAbstracts.mockResolvedValue([
      new Literal('Sample Abstract', 'fr'),
    ])

    await expect(
      documentService.modifyAbstracts(
        'doc-123',
        [
          { language: 'es', value: 'El nuevo abstract' },
          { language: 'fr', value: 'Le nouveau abstract' },
        ],
        'user-1234',
      ),
    ).resolves.toBeUndefined()

    expect(mockModifyAbstracts).toHaveBeenCalledWith('doc-123', [
      new Literal('El nuevo abstract', 'es'),
      new Literal('Le nouveau abstract', 'fr'),
    ])

    expect(mockCreateAction).toHaveBeenCalledWith({
      actionType: 'REMOVE',
      targetType: 'DOCUMENT',
      targetUid: 'doc-123',
      path: 'abstracts',
      parameters: JSON.stringify(new Literal('Sample Abstract', 'fr')),
      personUid: 'local-123',
    })

    expect(mockCreateAction).toHaveBeenCalledWith({
      actionType: 'ADD',
      targetType: 'DOCUMENT',
      targetUid: 'doc-123',
      path: 'abstracts',
      parameters: JSON.stringify(new Literal('El nuevo abstract', 'es')),
      personUid: 'local-123',
    })

    expect(mockCreateAction).toHaveBeenCalledWith({
      actionType: 'ADD',
      targetType: 'DOCUMENT',
      targetUid: 'doc-123',
      path: 'abstracts',
      parameters: JSON.stringify(new Literal('Le nouveau abstract', 'fr')),
      personUid: 'local-123',
    })
  })

  it('marks docs waiting, then creates MERGE action, and returns {updated}', async () => {
    const updated = [
      { uid: 'd1', state: 'waiting_for_update' },
      { uid: 'd2', state: 'waiting_for_update' },
      { uid: 'd3', state: 'waiting_for_update' },
    ]
    mockMarkDocumentsWaitingForUpdate.mockResolvedValue(updated)

    const result = await documentService.mergeDocuments(
      ['d1', 'd2', 'd3'],
      'user-1234',
    )

    expect(mockMarkDocumentsWaitingForUpdate).toHaveBeenCalledTimes(1)
    expect(mockMarkDocumentsWaitingForUpdate).toHaveBeenCalledWith([
      'd1',
      'd2',
      'd3',
    ])

    expect(mockCreateAction).toHaveBeenCalledTimes(1)
    expect(mockCreateAction).toHaveBeenCalledWith({
      actionType: 'MERGE',
      targetType: 'DOCUMENT',
      targetUid: 'd1',
      path: null,
      parameters: { mergedDocumentUids: ['d2', 'd3'] },
      personUid: 'local-123',
    })

    expect(result).toEqual({ updated })
  })

  it('throws and does not create action if marking waiting state fails', async () => {
    mockMarkDocumentsWaitingForUpdate.mockRejectedValue(
      new Error('DAO mark error'),
    )

    await expect(
      documentService.mergeDocuments(['d1', 'd2'], 'user-1234'),
    ).rejects.toThrow('Error merging documents')

    expect(mockCreateAction).not.toHaveBeenCalled()
  })

  it('throws if fewer than 2 documents are provided to mergeDocuments', async () => {
    await expect(
      documentService.mergeDocuments(['only-one'], 'user-1234'),
    ).rejects.toThrow('At least two documents are required to merge')

    expect(mockCreateAction).not.toHaveBeenCalled()
  })

  it('throws when user submitting merge has no associated person', async () => {
    ;(UserDAO as jest.Mock).mockImplementationOnce(() => ({
      getUserByIdentifier: jest.fn().mockResolvedValue({ person: null }),
    }))
    const svc = new DocumentService()

    await expect(svc.mergeDocuments(['d1', 'd2'], 'user-1234')).rejects.toThrow(
      'Error merging documents',
    )

    // ensure no action is created when user not found
    expect(mockCreateAction).not.toHaveBeenCalled()
  })

  it('throws when action creation fails during mergeDocuments', async () => {
    mockCreateAction.mockRejectedValueOnce(new Error('DAO level error'))

    await expect(
      documentService.mergeDocuments(['d1', 'd2'], 'user-1234'),
    ).rejects.toThrow('Error merging documents')
  })
  it('expands hierarchical types for fetchDocuments (ScholarlyPublication)', async () => {
    const mockResponse = { documents: [], totalItems: 0 }
    mockFetchDocuments.mockResolvedValue(mockResponse)

    const params = {
      searchTerm: '',
      searchLang: 'en',
      page: 1,
      pageSize: 10,
      columnFilters: [
        { id: 'type', value: [DocumentType.ScholarlyPublication] },
      ],
      sorting: [],
      contributorUid: 'local-xyz',
      contributorType: 'person' as AgentType,
      halCollectionCodes: [],
      areHalCollectionCodesOmitted: false,
    }

    await expect(documentService.fetchDocuments(params)).resolves.toEqual(
      mockResponse,
    )

    // Grab the args passed to the DAO
    const calledWith = mockFetchDocuments.mock.calls[0][0]
    const typeFilter = calledWith.columnFilters.find(
      (f: { id: string; value: string }) => f.id === 'type',
    )

    const expected = [
      DocumentType.ScholarlyPublication,
      DocumentType.Presentation,
      DocumentType.JournalArticle,
      DocumentType.ConferenceArticle,
      DocumentType.Book,
      DocumentType.BookChapter,
      DocumentType.Monograph,
      DocumentType.Proceedings,
      DocumentType.BookOfChapters,
      DocumentType.Article,
      DocumentType.ConferenceAbstract,
      DocumentType.Preface,
      DocumentType.Comment,
    ]

    expect(typeFilter.value).toEqual(expect.arrayContaining(expected))
    expect(typeFilter.value.length).toBe(expected.length) // no duplicates
  })

  it('expands hierarchical types for fetchDocuments (Book -> Monograph, Proceedings)', async () => {
    const mockResponse = { documents: [], totalItems: 0 }
    mockFetchDocuments.mockResolvedValue(mockResponse)

    const params = {
      searchTerm: '',
      searchLang: 'en',
      page: 1,
      pageSize: 10,
      columnFilters: [{ id: 'type', value: [DocumentType.Book] }],
      sorting: [],
      contributorUid: 'local-xyz',
      contributorType: 'person' as AgentType,
      halCollectionCodes: [],
      areHalCollectionCodesOmitted: false,
    }

    await documentService.fetchDocuments(params)

    const calledWith = mockFetchDocuments.mock.calls[0][0]
    const typeFilter = calledWith.columnFilters.find(
      (f: { id: string; value: string }) => f.id === 'type',
    )

    const expected = [
      DocumentType.Book,
      DocumentType.BookOfChapters,
      DocumentType.Monograph,
      DocumentType.Proceedings,
    ]

    expect(typeFilter.value).toEqual(expect.arrayContaining(expected))
    expect(typeFilter.value.length).toBe(expected.length)
  })

  it('does not expand a leaf type for fetchDocuments (JournalArticle stays itself)', async () => {
    const mockResponse = { documents: [], totalItems: 0 }
    mockFetchDocuments.mockResolvedValue(mockResponse)

    const params = {
      searchTerm: '',
      searchLang: 'en',
      page: 1,
      pageSize: 10,
      columnFilters: [{ id: 'type', value: [DocumentType.JournalArticle] }],
      sorting: [],
      contributorUid: 'local-xyz',
      contributorType: 'person' as AgentType,
      halCollectionCodes: [],
      areHalCollectionCodesOmitted: false,
    }

    await documentService.fetchDocuments(params)

    const calledWith = mockFetchDocuments.mock.calls[0][0]
    const typeFilter = calledWith.columnFilters.find(
      (f: { id: string; value: string }) => f.id === 'type',
    )

    expect(typeFilter.value).toEqual([DocumentType.JournalArticle])
  })

  // No countDocuments equivalent: the tab badge counts are perspective totals
  // and deliberately ignore the table's column filters, so there is no type
  // filter left to expand.

  it('updates document type and creates UPDATE action', async () => {
    mockUpdateDocumentTypeByUid.mockResolvedValue(undefined)

    await expect(
      documentService.updateDocumentType(
        'doc-1',
        DocumentType.Book,
        'user-1234',
      ),
    ).resolves.toBeUndefined()

    expect(mockUpdateDocumentTypeByUid).toHaveBeenCalledWith(
      'doc-1',
      DocumentType.Book,
    )
    expect(mockCreateAction).toHaveBeenCalledWith({
      actionType: 'UPDATE',
      targetType: 'DOCUMENT',
      targetUid: 'doc-1',
      path: 'documentType',
      parameters: { value: DocumentType.Book },
      personUid: 'local-123',
    })
  })

  it('throws when user has no associated person for updateDocumentType', async () => {
    ;(UserDAO as jest.Mock).mockImplementationOnce(() => ({
      getUserByIdentifier: jest.fn().mockResolvedValue({ person: null }),
    }))
    const svc = new DocumentService()

    await expect(
      svc.updateDocumentType('doc-1', DocumentType.Book, 'user-1234'),
    ).rejects.toThrow('Error updating document type')

    expect(mockUpdateDocumentTypeByUid).not.toHaveBeenCalled()
    expect(mockCreateAction).not.toHaveBeenCalled()
  })

  it('propagates DAO error and does not create action', async () => {
    mockUpdateDocumentTypeByUid.mockRejectedValue(new Error('DAO error'))

    await expect(
      documentService.updateDocumentType(
        'doc-1',
        DocumentType.Book,
        'user-1234',
      ),
    ).rejects.toThrow('Error updating document type')

    expect(mockUpdateDocumentTypeByUid).toHaveBeenCalled()
    expect(mockCreateAction).not.toHaveBeenCalled()
  })

  it('propagates action creation error after DAO success', async () => {
    mockUpdateDocumentTypeByUid.mockResolvedValue(undefined)
    mockCreateAction.mockRejectedValueOnce(new Error('Action DAO error'))

    await expect(
      documentService.updateDocumentType(
        'doc-1',
        DocumentType.Book,
        'user-1234',
      ),
    ).rejects.toThrow('Error updating document type')

    expect(mockUpdateDocumentTypeByUid).toHaveBeenCalledWith(
      'doc-1',
      DocumentType.Book,
    )
    expect(mockCreateAction).toHaveBeenCalled()
  })

  describe('saveContributions', () => {
    const contributions = [
      {
        person: {
          uid: null,
          displayName: 'New One',
          firstName: null,
          lastName: null,
          identifiers: [],
        },
        roles: ['http://id.loc.gov/vocabulary/relators/aut'],
        rank: 1,
        affiliations: [],
      },
      {
        person: {
          uid: 'p1',
          displayName: 'Existing',
          firstName: null,
          lastName: null,
          identifiers: [],
        },
        roles: ['http://id.loc.gov/vocabulary/relators/aut'],
        rank: 2,
        affiliations: [],
      },
    ]

    it('creates a single DOCUMENT/contributions UPDATE action carrying the full state', async () => {
      await documentService.saveContributions(
        'doc-1',
        contributions,
        'user-1234',
      )

      expect(mockCreateAction).toHaveBeenCalledTimes(1)
      expect(mockCreateAction).toHaveBeenCalledWith(
        expect.objectContaining({
          actionType: 'UPDATE',
          targetType: 'DOCUMENT',
          targetUid: 'doc-1',
          path: 'contributions',
          personUid: 'local-123',
          parameters: { contributions },
        }),
      )
    })

    it('does not chain the action with id/nextId fields', async () => {
      await documentService.saveContributions(
        'doc-1',
        contributions,
        'user-1234',
      )

      const { parameters } = mockCreateAction.mock.calls[0][0]
      expect(parameters).not.toHaveProperty('id')
      expect(parameters).not.toHaveProperty('nextId')
    })

    it('flags the document as waiting for the graph round-trip', async () => {
      await documentService.saveContributions(
        'doc-1',
        contributions,
        'user-1234',
      )

      expect(mockMarkDocumentsWaitingForUpdate).toHaveBeenCalledWith(['doc-1'])
    })

    it('throws when the acting user cannot be resolved', async () => {
      ;(UserDAO as jest.Mock).mockImplementation(() => ({
        getUserByIdentifier: jest.fn().mockResolvedValue(null),
      }))
      documentService = new DocumentService()

      await expect(
        documentService.saveContributions('doc-1', contributions, 'ghost'),
      ).rejects.toThrow('Error saving contributions')
    })
  })
  describe('writes go through DAOs built in the transaction', () => {
    it('saveContributions', async () => {
      await documentService.saveContributions('doc-1', [], 'user-1234')
      expectCalledInTransaction(mockCreateAction)
      expectCalledInTransaction(mockMarkDocumentsWaitingForUpdate)
    })

    it('deleteConceptsFromDocument', async () => {
      await documentService.deleteConceptsFromDocument(
        'doc-1',
        ['c1'],
        'user-1234',
      )
      expectCalledInTransaction(mockDeleteConceptsFromDocument)
      expectCalledInTransaction(mockCreateAction)
    })

    it('addConceptsToDocument', async () => {
      await documentService.addConceptsToDocument(
        'doc-1',
        [{ uid: 'c1', uri: null, prefLabels: [], altLabels: [] }],
        'user-1234',
      )
      expectCalledInTransaction(mockCreateOrUpdateConcept)
      expectCalledInTransaction(mockAddConceptsToDocument)
      expectCalledInTransaction(mockCreateAction)
    })

    it('modifyTitles', async () => {
      mockModifyTitles.mockResolvedValue([new Literal('Old', 'en')])
      await documentService.modifyTitles(
        'doc-1',
        [{ language: 'en', value: 'New' }],
        'user-1234',
      )
      expectCalledInTransaction(mockModifyTitles)
      expectCalledInTransaction(mockCreateAction)
    })

    it('modifyAbstracts', async () => {
      mockModifyAbstracts.mockResolvedValue([new Literal('Old', 'en')])
      await documentService.modifyAbstracts(
        'doc-1',
        [{ language: 'en', value: 'New' }],
        'user-1234',
      )
      expectCalledInTransaction(mockModifyAbstracts)
      expectCalledInTransaction(mockCreateAction)
    })

    it('mergeDocuments', async () => {
      mockMarkDocumentsWaitingForUpdate.mockResolvedValue([])
      await documentService.mergeDocuments(['d1', 'd2'], 'user-1234')
      expectCalledInTransaction(mockMarkDocumentsWaitingForUpdate)
      expectCalledInTransaction(mockCreateAction)
    })

    it('updateDocumentType', async () => {
      await documentService.updateDocumentType(
        'doc-1',
        DocumentType.Book,
        'user-1234',
      )
      expectCalledInTransaction(mockUpdateDocumentTypeByUid)
      expectCalledInTransaction(mockCreateAction)
    })

    it('updatePublicationDate', async () => {
      await documentService.updatePublicationDate('doc-1', '2024', 'user-1234')
      expectCalledInTransaction(mockUpdatePublicationDateByUid)
      expectCalledInTransaction(mockCreateAction)
    })

    it('createHalDepositWithFiles', async () => {
      mockCreateDeposit.mockResolvedValue({ id: 1 })
      await documentService.createHalDepositWithFiles(
        {} as Parameters<DocumentService['createHalDepositWithFiles']>[0],
        [],
      )
      expectCalledInTransaction(mockCreateDeposit)
      expectCalledInTransaction(mockAddFiles)
    })
  })
})

describe('DocumentService.canDepositForPerspective', () => {
  const ability = abilityFromAuthzContext(
    makeAuthzContext({
      personUid: 'me',
      roleAssignments: [
        makeAssignment(
          'document_depositor',
          [
            {
              action: PermissionAction.deposit_hal,
              subject: PermissionSubject.Person,
            },
          ],
          [{ entityType: EntityType.Person, entityUid: 'me' }],
        ),
      ],
    }),
  )

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('checks the right on the perspective person', async () => {
    jest
      .spyOn(PersonDAO.prototype, 'fetchPersonByUid')
      .mockImplementation(async (uid: string) =>
        uid === 'unknown'
          ? null
          : new Person(uid, false, null, null, 'F', 'L', [], [], 'person'),
      )
    const service = new DocumentService()

    await expect(
      service.canDepositForPerspective(ability, 'me', 'person'),
    ).resolves.toBe(true)
    await expect(
      service.canDepositForPerspective(ability, 'other', 'person'),
    ).resolves.toBe(false)
    await expect(
      service.canDepositForPerspective(ability, 'unknown', 'person'),
    ).resolves.toBe(false)
  })

  it('denies without ability or perspective, without reading the person', async () => {
    const fetchPerson = jest.spyOn(PersonDAO.prototype, 'fetchPersonByUid')
    const service = new DocumentService()

    await expect(
      service.canDepositForPerspective(undefined, 'me', 'person'),
    ).resolves.toBe(false)
    await expect(
      service.canDepositForPerspective(ability, null, 'person'),
    ).resolves.toBe(false)
    expect(fetchPerson).not.toHaveBeenCalled()
  })

  it('checks the right on a structure perspective', async () => {
    const service = new DocumentService()

    await expect(
      service.canDepositForPerspective(ability, 'unit-1', 'research_unit'),
    ).resolves.toBe(false)
  })
})
