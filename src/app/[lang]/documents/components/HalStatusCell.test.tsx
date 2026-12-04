import useStore from '@/stores/global_store'
import { render, screen, act } from '@testing-library/react'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import {
  HalDepositStatus,
  HalSubmitType as DbHalSubmitType,
  OAStatus,
} from '@prisma/client'
import { Document, DocumentType } from '@/types/Document'
import { Literal } from '@/types/Literal'
import { DocumentRecord } from '@/types/DocumentRecord'
import { BibliographicPlatform } from '@/types/BibliographicPlatform'
import HalStatusCell from './HalStatusCell'
import HalStatusCellBadge, {
  HalStatusCellType,
} from '@/app/[lang]/documents/components/HalStatusCellBadge'

jest.mock('@/stores/global_store', () => ({
  __esModule: true,
  default: jest.fn(),
}))

jest.mock('./HalStatusCellBadge', () => {
  const actual = jest.requireActual('./HalStatusCellBadge')
  return {
    __esModule: true,
    ...actual,
    default: jest.fn(actual.default),
  }
})

const mockedHalStatusCellBadge = HalStatusCellBadge as jest.Mock

const mockState = {
  user: {
    currentPerspective: {
      id: '1',
      firstName: 'John',
      lastName: 'Doe',
      type: 'person',
      slug: 'person:john-doe',
      memberships: [
        {
          id: 1,
          personId: 1,
          organizationUnitId: 1,
          startDate: null,
          endDate: null,
          positionCode: null,
          organizationUnit: {
            id: 1,
            uid: '12345',
            acronym: 'ABC',
            halCollection: 'ABC-COLL',
            external: false,
            slug: 'org:abc',
          },
        },
        {
          id: 2,
          personId: 1,
          organizationUnitId: 2,
          startDate: null,
          endDate: null,
          positionCode: null,
          organizationUnit: {
            id: 2,
            uid: '67890',
            acronym: 'DEF',
            halCollection: 'DEF-COLL',
            external: false,
            slug: 'org:def',
          },
        },
      ],
      membershipAcronyms: ['ABC', 'DEF'],
      currentHalCollectionUnits: [
        { acronym: 'ABC', halCollection: 'ABC-COLL' },
        { acronym: 'DEF', halCollection: 'DEF-COLL' },
      ],
      hasIdentifier: () => true,
    },
  },
}

const createDocument = (
  hasHalRecord: boolean,
  halCollectionCodes: string[] = [],
  halSubmitType: DbHalSubmitType | null = null,
  halDepositStatus: HalDepositStatus | null = null,
) =>
  new Document(
    'doc1',
    DocumentType.JournalArticle,
    OAStatus.CLOSED,
    '2024-01-01',
    new Date('2024-01-01'),
    new Date('2024-01-01'),
    OAStatus.CLOSED,
    [new Literal('Test Title', 'en')],
    [new Literal('Test Abstract', 'en')],
    [],
    [],
    [
      ...(hasHalRecord
        ? [
            new DocumentRecord(
              'rec1',
              'hal-001',
              [],
              [],
              [],
              new Date('2024-01-01'),
              BibliographicPlatform.HAL,
              [new Literal('Record Title 1', 'en')],
              'https://url-to-record-1',
              halCollectionCodes,
              halSubmitType,
              undefined,
            ),
          ]
        : []),
      new DocumentRecord(
        'rec2',
        'hal-002',
        [],
        [],
        [],
        new Date('2024-01-01'),
        BibliographicPlatform.OPENALEX,
        [new Literal('Record Title 2', 'fr')],
        'https://url-to-record-2',
        undefined,
      ),
    ],
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    halDepositStatus,
  )

beforeEach(() => {
  ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
    selector(mockState),
  )

  act(() => {
    i18n.activate('en')
  })
})

afterEach(() => {
  jest.clearAllMocks()
})

describe('HalStatusCell Component', () => {
  it('displays the outside Hal status when currentPerspective is person with IdHal', async () => {
    const document = createDocument(false)

    render(
      <I18nProvider i18n={i18n}>
        <HalStatusCell row={{ original: document }} />
      </I18nProvider>,
    )

    expect(screen.queryByTestId('AttachFileIcon')).not.toBeInTheDocument()
    expect(
      screen.getByText(i18n.t('documents_page_hal_status_outside_hal')),
    ).toBeInTheDocument()
    expect(mockedHalStatusCellBadge).toHaveBeenCalledWith(
      expect.objectContaining({
        type: HalStatusCellType.OutsideHal,
        documentUid: 'doc1',
      }),
      undefined,
    )
  })

  it('displays the outside Hal missing id status when currentPerspective is person without IdHal', async () => {
    const document = createDocument(false)
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector({
        ...mockState,
        user: {
          ...mockState.user,
          currentPerspective: {
            ...mockState.user.currentPerspective,
            hasIdentifier: () => false,
          },
        },
      }),
    )

    render(
      <I18nProvider i18n={i18n}>
        <HalStatusCell row={{ original: document }} />
      </I18nProvider>,
    )

    expect(screen.queryByTestId('AttachFileIcon')).not.toBeInTheDocument()
    expect(
      screen.getByText(i18n.t('documents_page_hal_status_outside_hal')),
    ).toBeInTheDocument()
    expect(mockedHalStatusCellBadge).toHaveBeenCalledWith(
      expect.objectContaining({
        type: HalStatusCellType.OutsideHalMissingId,
      }),
      undefined,
    )
  })

  it('displays the outside Hal status when currentPerspective is research unit with IdHal', async () => {
    const document = createDocument(false)
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector({
        ...mockState,
        user: {
          ...mockState.user,
          currentPerspective: {
            id: '1',
            uid: '12345',
            acronym: 'ABC',
            external: false,
            slug: 'org:abc',
            type: 'research_unit',
            names: [],
            hasIdentifier: () => true,
            hasIdHAL: () => true,
          },
        },
      }),
    )

    render(
      <I18nProvider i18n={i18n}>
        <HalStatusCell row={{ original: document }} />
      </I18nProvider>,
    )

    expect(screen.queryByTestId('AttachFileIcon')).not.toBeInTheDocument()
    expect(
      screen.getByText(i18n.t('documents_page_hal_status_outside_hal')),
    ).toBeInTheDocument()
    expect(mockedHalStatusCellBadge).toHaveBeenCalledWith(
      expect.objectContaining({
        type: HalStatusCellType.OutsideHal,
        documentUid: 'doc1',
      }),
      undefined,
    )
  })

  it('displays the outside Hal missing id status when currentPerspective is research unit without IdHal', async () => {
    const document = createDocument(false)
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector({
        ...mockState,
        user: {
          ...mockState.user,
          currentPerspective: {
            id: '1',
            uid: '12345',
            acronym: 'ABC',
            external: false,
            slug: 'org:abc',
            type: 'research_unit',
            names: [],
            hasIdentifier: () => false,
            hasIdHAL: () => false,
          },
        },
      }),
    )

    render(
      <I18nProvider i18n={i18n}>
        <HalStatusCell row={{ original: document }} />
      </I18nProvider>,
    )

    expect(screen.queryByTestId('AttachFileIcon')).not.toBeInTheDocument()
    expect(
      screen.getByText(i18n.t('documents_page_hal_status_outside_hal')),
    ).toBeInTheDocument()
    expect(mockedHalStatusCellBadge).toHaveBeenCalledWith(
      expect.objectContaining({
        type: HalStatusCellType.OutsideHalMissingId,
      }),
      undefined,
    )
  })

  it('displays the outside Hal status when currentPerspective is not a research unit or person', async () => {
    const document = createDocument(false)
    jest.mock('@/types/Person', () => {
      const actual = jest.requireActual('@/types/Person')
      return {
        __esModule: true,
        ...actual,
        isPerson: () => false,
      }
    })
    jest.mock('@/types/OrganizationUnit', () => {
      const actual = jest.requireActual('@/types/OrganizationUnit')
      return {
        __esModule: true,
        ...actual,
        isResearchUnit: () => false,
      }
    })

    render(
      <I18nProvider i18n={i18n}>
        <HalStatusCell row={{ original: document }} />
      </I18nProvider>,
    )

    expect(screen.queryByTestId('AttachFileIcon')).not.toBeInTheDocument()
    expect(
      screen.getByText(i18n.t('documents_page_hal_status_outside_hal')),
    ).toBeInTheDocument()
    expect(mockedHalStatusCellBadge).toHaveBeenCalledWith(
      expect.objectContaining({
        type: HalStatusCellType.OutsideHal,
        documentUid: 'doc1',
      }),
      undefined,
    )
  })

  it.each([
    [HalDepositStatus.verify, HalStatusCellType.InModeration],
    [HalDepositStatus.accept, HalStatusCellType.InModeration],
    [HalDepositStatus.update, HalStatusCellType.ActionRequired],
    [HalDepositStatus.error, HalStatusCellType.ActionRequired],
  ])(
    'displays the deposit status %s when the document has no hal record',
    async (depositStatus, expectedType) => {
      const document = createDocument(false, [], null, depositStatus)

      render(
        <I18nProvider i18n={i18n}>
          <HalStatusCell row={{ original: document }} />
        </I18nProvider>,
      )

      expect(mockedHalStatusCellBadge).toHaveBeenCalledWith(
        expect.objectContaining({
          type: expectedType,
          halDepositStatus: depositStatus,
          documentUid: 'doc1',
        }),
        undefined,
      )
    },
  )

  it.each([HalDepositStatus.pending, HalDepositStatus.running])(
    'displays the outside Hal status when the latest deposit is %s',
    async (depositStatus) => {
      const document = createDocument(false, [], null, depositStatus)

      render(
        <I18nProvider i18n={i18n}>
          <HalStatusCell row={{ original: document }} />
        </I18nProvider>,
      )

      expect(mockedHalStatusCellBadge).toHaveBeenCalledWith(
        expect.objectContaining({ type: HalStatusCellType.OutsideHal }),
        undefined,
      )
    },
  )

  it('forwards the action rights to the badge', async () => {
    const rights = { canDeposit: true, canEditIdentifiers: false }

    render(
      <I18nProvider i18n={i18n}>
        <HalStatusCell
          row={{ original: createDocument(false) }}
          rights={rights}
        />
      </I18nProvider>,
    )

    expect(mockedHalStatusCellBadge).toHaveBeenCalledWith(
      expect.objectContaining({ rights }),
      undefined,
    )
  })

  it('ignores the deposit status once the document has a hal record', async () => {
    const document = createDocument(
      true,
      ['SOME_OTHER_CODE'],
      'file',
      HalDepositStatus.verify,
    )

    render(
      <I18nProvider i18n={i18n}>
        <HalStatusCell row={{ original: document }} />
      </I18nProvider>,
    )

    expect(mockedHalStatusCellBadge).toHaveBeenCalledWith(
      expect.objectContaining({
        type: HalStatusCellType.OutOfCollection,
      }),
      undefined,
    )
  })

  it('displays the in collection status when hal record in collection', async () => {
    const document = createDocument(
      true,
      [
        mockState.user.currentPerspective.memberships[0].organizationUnit
          .halCollection,
      ],
      'file',
    )

    render(
      <I18nProvider i18n={i18n}>
        <HalStatusCell row={{ original: document }} />
      </I18nProvider>,
    )

    expect(screen.getByTestId('AttachFileIcon')).toBeInTheDocument()
    expect(screen.queryByTestId('AttachFileOffIcon')).not.toBeInTheDocument()
    expect(
      screen.getByText(
        i18n.t('documents_page_hal_status_in_hal_in_collection'),
      ),
    ).toBeInTheDocument()
    expect(mockedHalStatusCellBadge).toHaveBeenCalledWith(
      expect.objectContaining({
        type: HalStatusCellType.InCollection,
        halSubmitType: 'file',
        acronyms: ['ABC'],
      }),
      undefined,
    )
  })

  it("displays the out of collection status if hal record isn't in collection", async () => {
    const document = createDocument(true, ['SOME_OTHER_CODE'], 'file')

    render(
      <I18nProvider i18n={i18n}>
        <HalStatusCell row={{ original: document }} />
      </I18nProvider>,
    )

    expect(screen.getByTestId('AttachFileIcon')).toBeInTheDocument()
    expect(screen.queryByTestId('AttachFileOffIcon')).not.toBeInTheDocument()
    expect(
      screen.getByText(
        i18n.t('documents_page_hal_status_in_hal_out_of_collection'),
      ),
    ).toBeInTheDocument()
    expect(mockedHalStatusCellBadge).toHaveBeenCalledWith(
      expect.objectContaining({
        type: HalStatusCellType.OutOfCollection,
        acronyms: ['ABC', 'DEF'],
        halSubmitType: 'file',
      }),
      undefined,
    )
  })

  // Changes made in SoVisu+ will get their own badge once hasBeenUpdated is implemented
  it('ignores SoVisu+ changes for now', async () => {
    jest.spyOn(Document.prototype, 'hasBeenUpdated').mockReturnValue(true)
    const document = createDocument(
      true,
      [
        mockState.user.currentPerspective.memberships[0].organizationUnit
          .halCollection,
      ],
      'file',
    )

    render(
      <I18nProvider i18n={i18n}>
        <HalStatusCell row={{ original: document }} />
      </I18nProvider>,
    )

    expect(mockedHalStatusCellBadge).toHaveBeenCalledWith(
      expect.objectContaining({ type: HalStatusCellType.InCollection }),
      undefined,
    )
  })

  it('displays the alternate icon', async () => {
    const document = createDocument(
      true,
      [
        mockState.user.currentPerspective.memberships[0].organizationUnit
          .halCollection,
      ],
      'notice',
    )

    render(
      <I18nProvider i18n={i18n}>
        <HalStatusCell row={{ original: document }} />
      </I18nProvider>,
    )

    expect(screen.getByTestId('AttachFileOffIcon')).toBeInTheDocument()
    expect(
      screen.getByText(
        i18n.t('documents_page_hal_status_in_hal_in_collection'),
      ),
    ).toBeInTheDocument()
  })
})
