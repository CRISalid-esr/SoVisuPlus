import DateProvider from '@/components/DateProvider'
import useStore from '@/stores/global_store'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { createTheme, ThemeOptions, ThemeProvider } from '@mui/material/styles'
import '@testing-library/jest-dom'
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { Document, DocumentState, DocumentType } from '@/types/Document'
import { Journal } from '@/types/Journal'
import { JournalIdentifier } from '@/types/JournalIdentifier'
import DocumentsPage from './page'
import { Literal } from '@/types/Literal'
import { InternalPerson } from '@/types/InternalPerson'
import { DocumentRecord } from '@/types/DocumentRecord'
import { BibliographicPlatform } from '@/types/BibliographicPlatform'
import { Contribution } from '@/types/Contribution'
import { LocRelator } from '@/types/LocRelator'
import { SessionProvider } from 'next-auth/react'
import { makeMockSession } from '@/app/auth/makeMockSession'
import { makeAssignment, makeAuthzContext } from '@/app/auth/context'
import { PermissionAction, PermissionSubject } from '@/types/Permission'
import { OAStatus } from '@prisma/client'
import React from 'react'
import { UrlObject } from 'node:url'

jest.mock('@/stores/global_store', () => ({
  __esModule: true,
  default: jest.fn(),
}))

const pushMock = jest.fn()

jest.mock('next/navigation', () => ({
  useSearchParams: jest.fn(
    () => new URLSearchParams('?perspective=person:john-doe'),
  ),
  usePathname: jest.fn(),
  useRouter: jest.fn(() => ({
    push: pushMock,
    replace: jest.fn(),
    prefetch: jest.fn(),
    back: jest.fn(),
  })),
}))

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({
    href,
    children,
    ...rest
  }: {
    href: UrlObject
    children: React.ReactNode
  }) => {
    const query = href.query || {}
    const params = new URLSearchParams(
      Object.entries(query as Record<string, string>).map(([k, v]) => [
        k,
        String(v),
      ]),
    ).toString()
    return (
      <a href={`${href.pathname}?${params}`} {...rest}>
        {children}
      </a>
    )
  },
}))

const mockFetchDocuments = jest.fn()
const mockCountDocuments = jest.fn()
const mockFetchDocumentById = jest.fn()
const mockState = {
  document: {
    fetchDocuments: mockFetchDocuments,
    countDocuments: mockCountDocuments,
    fetchDocumentById: mockFetchDocumentById,
    loading: false,
    documents: [
      new Document(
        'doc1',
        DocumentType.JournalArticle,
        OAStatus.GREEN,
        '2024-01-01',
        new Date('2024-01-01'),
        new Date('2024-01-01'),
        OAStatus.DIAMOND,
        [new Literal('Test Title', 'en')],
        [new Literal('Test Abstract', 'en')],
        [],
        [
          new Contribution(
            new InternalPerson('person-1', null, 'John Doe', 'John', 'Doe', []),
            [LocRelator.AUTHOR],
          ),
        ],
        [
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
            [],
            null,
            undefined,
          ),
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
            [],
            null,
            undefined,
          ),
        ],
        DocumentState.default,
        new Journal('Test journal', '0123-4567', 'Test publisher', [
          new JournalIdentifier('issn', '0123-4567', 'Online'),
        ]),
      ),
    ],
    totalItems: 1,
    count: {
      byTab: {},
      latestRequestIdByTab: {},
    },
  },
  user: {
    currentPerspective: {
      type: 'person',
      getDisplayName: () => 'John Doe',
      hasIdentifier: () => true,
      memberships: [],
      membershipAcronyms: ['ABC', 'DEF'],
      currentHalCollectionUnits: [
        { acronym: 'ABC', halCollection: 'ABC-COLL' },
        { acronym: 'DEF', halCollection: 'DEF-COLL' },
      ],
    },
    ownPerspective: true,
  },
  harvesting: {
    harvestings: [],
    initializeHarvesting: jest.fn(),
  },
}
beforeEach(() => {
  ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
    selector(mockState),
  )

  // Ensure the mock fetchDocuments returns a Promise (resolved or rejected)
  mockFetchDocuments.mockResolvedValue({
    data: [],
    totalItems: 0,
  })

  mockCountDocuments.mockResolvedValue({ totalItems: 0 })
})

const theme = createTheme({
  typography: {
    fontWeightRegular: 400,
    lineHeight: { lineHeight24px: '24px' },
  },
  palette: {
    white: '#ffffff',
    primary: { main: '#1976d2' },
    background: { paper: '#ffffff' },
  },
  utils: {
    pxToRem: (value: number) => `${value / 16}rem`,
  },
} as ThemeOptions)

// The logged-in user has the "document_merger" role scoped to Person:person-1
const authz = makeAuthzContext({
  roleAssignments: [
    makeAssignment(
      'document_merger',
      [{ action: PermissionAction.merge, subject: PermissionSubject.Document }],
      [{ entityType: 'Person', entityUid: 'person-1' }],
    ),
  ],
})

const session = makeMockSession(authz)

const renderComponent = () =>
  render(
    <ThemeProvider theme={theme}>
      <I18nProvider i18n={i18n}>
        <DateProvider>
          <SessionProvider session={session}>
            <DocumentsPage />
          </SessionProvider>
        </DateProvider>
      </I18nProvider>
    </ThemeProvider>,
  )

beforeEach(() => {
  act(() => {
    i18n.activate('en')
  })
})

describe('DocumentsPage Component', () => {
  it('renders DocumentsPage correctly', async () => {
    renderComponent()

    expect(
      screen.getByText((content) =>
        content.startsWith(i18n.t('documents_page_main_title_first_person')),
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText(i18n.t('documents_page_synchronize_button')),
    ).toBeInTheDocument()
  })

  describe('DocumentsPage Component', () => {
    it('renders first-person title when ownPerspective is true', () => {
      ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
        selector({
          ...mockState,
          user: {
            ...mockState.user,
            ownPerspective: true,
          },
        }),
      )

      renderComponent()
      expect(
        screen.getByText((content) =>
          content.startsWith(i18n.t('documents_page_main_title_first_person')),
        ),
      ).toBeInTheDocument()
    })

    it('renders third-person title when ownPerspective is false', () => {
      ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
        selector({
          ...mockState,
          user: {
            ...mockState.user,
            ownPerspective: false,
          },
        }),
      )

      renderComponent()
      expect(
        screen.getByText((content) =>
          content.startsWith(i18n.t('documents_page_main_title')),
        ),
      ).toBeInTheDocument()
    })
  })

  it('fetches documents on mount', async () => {
    renderComponent()

    await waitFor(() => {
      expect(mockFetchDocuments).toHaveBeenCalledWith({
        tab: 'all_documents',
        page: 1,
        pageSize: 10,
        searchTerm: '',
        columnFilters: JSON.stringify([
          { id: 'structures', value: [] },
          { id: 'concepts', value: [] },
        ]),
        sorting: JSON.stringify([
          {
            id: 'date',
            desc: true,
          },
        ]),
        searchLang: 'en',
        contributorType: 'person',
        contributorUid: '',
        requestId: 1,
        halCollectionCodes: JSON.stringify(['ABC-COLL', 'DEF-COLL']),
        areHalCollectionCodesOmitted: false,
      })
    })
  })

  // Only the tab that is NOT on screen is counted — the active tab's badge is
  // fed by the totalItems the list request already returns.
  it('counts only the inactive tab on mount', async () => {
    renderComponent()

    await waitFor(() => {
      expect(mockCountDocuments).toHaveBeenCalledWith({
        tab: 'outside_hal',
        searchTerm: '',
        searchLang: 'en',
        columnFilters: JSON.stringify([
          { id: 'structures', value: [] },
          { id: 'concepts', value: [] },
          {
            id: 'halStatus',
            value: ['in_moderation', 'action_required', 'outside_hal'],
          },
        ]),
        contributorType: 'person',
        contributorUid: '',
        requestId: 1,
        halCollectionCodes: JSON.stringify(['ABC-COLL', 'DEF-COLL']),
        areHalCollectionCodesOmitted: false,
      })
    })

    expect(mockCountDocuments).toHaveBeenCalledTimes(1)
  })

  it('switches tabs when a tab is clicked', async () => {
    renderComponent()

    const tab = screen
      .getByText(i18n.t('documents_page_incomplete_hal_repository_filter'))
      .closest('[role="tab"]')

    expect(tab).toHaveAttribute('aria-selected', 'false')

    fireEvent.click(tab!)

    await waitFor(() =>
      expect(pushMock).toHaveBeenCalledWith(
        expect.stringContaining('tab=outside_hal'),
      ),
    )
  })

  it('renders the document list', async () => {
    renderComponent()

    await waitFor(() => {
      expect(screen.getByText('Test Title')).toBeInTheDocument()
      expect(screen.getByText('John Doe')).toBeInTheDocument()
      expect(screen.getByText('01-01-2024')).toBeInTheDocument()
      expect(screen.getByText('Test journal')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'HAL' })).toHaveAttribute(
        'href',
        'https://url-to-record-1/',
      )
      expect(screen.getByRole('link', { name: 'OpenAlex' })).toHaveAttribute(
        'href',
        'https://url-to-record-2/',
      )
    })
  })

  it('navigate to the document page if the user clicks on the title', async () => {
    renderComponent()

    let link
    await waitFor(() => {
      link = screen.getByText('Test Title').closest('a')
      expect(link).toBeInTheDocument()
    })
    expect(link).toHaveAttribute(
      'href',
      expect.stringContaining(
        '/documents/doc1?perspective=person%3Ajohn-doe&tab=bibliographic_information',
      ),
    )
  })

  it('enables the "Merge selected publications" button only when 2 or more rows are selected', async () => {
    const doc1 = mockState.document.documents[0]
    // person-1 is a contributor to doc1 and doc2 else
    // the user would not have the "document_merger" permission on doc2
    const doc2 = new Document(
      'doc2',
      DocumentType.JournalArticle,
      OAStatus.GREEN,
      '2023-12-31',
      new Date('2023-12-31'),
      new Date('2023-12-31'),
      OAStatus.DIAMOND,
      [new Literal('Another Title', 'en')],
      [],
      [],
      [
        new Contribution(
          new InternalPerson('person-1', null, 'John Doe', 'John', 'Doe', []),
          [LocRelator.AUTHOR],
        ),
      ],
      [],
    )

    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector({
        ...mockState,
        document: {
          ...mockState.document,
          documents: [doc1, doc2],
          totalItems: 2,
        },
      }),
    )

    renderComponent()

    await screen.findByText('Test Title')
    await screen.findByText('Another Title')

    let mergeBtn = screen.queryByRole('button', {
      name: i18n.t('documents_page_merge_selected_documents_button'),
    })
    // default : button is present but not enabled
    expect(mergeBtn).toBeInTheDocument()
    expect(mergeBtn).toBeDisabled()

    const checkboxes = screen.getAllByRole('checkbox')

    // Select first row -> button still disabled
    fireEvent.click(checkboxes[1])
    await waitFor(() => {
      mergeBtn = screen.getByRole('button', {
        name: i18n.t('documents_page_merge_selected_documents_button'),
      })
      expect(mergeBtn).toBeDisabled()
    })

    // Select second row -> button enabled
    fireEvent.click(checkboxes[2])
    await waitFor(() => {
      mergeBtn = screen.getByRole('button', {
        name: i18n.t('documents_page_merge_selected_documents_button'),
      })
      expect(mergeBtn).toBeEnabled()
    })
    // This MRT-heavy render is slow under full-suite parallel load; the default 5s
    // timeout flakes even though it passes in ~2.3s in isolation.
  }, 20000)

  describe('missing identifiers warning', () => {
    const originalEnv = process.env

    beforeEach(() => {
      process.env = {
        ...originalEnv,
        NEXT_PUBLIC_WARN_MISSING_IDENTIFIER_TYPES: 'idhals,orcid',
      }
    })

    afterEach(() => {
      process.env = originalEnv
    })

    it('does not show a warning when all required identifiers are present', () => {
      // default mockState: hasIdentifier: () => true for every type
      renderComponent()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    it('shows a warning when the HAL identifier is missing', () => {
      ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
        selector({
          ...mockState,
          user: {
            ...mockState.user,
            currentPerspective: {
              ...mockState.user.currentPerspective,
              hasIdentifier: (type: string) => type !== 'idhals',
            },
          },
        }),
      )
      renderComponent()
      expect(screen.getByRole('alert')).toBeInTheDocument()
    })

    it('shows a warning when the ORCID identifier is missing', () => {
      ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
        selector({
          ...mockState,
          user: {
            ...mockState.user,
            currentPerspective: {
              ...mockState.user.currentPerspective,
              hasIdentifier: (type: string) => type !== 'orcid',
            },
          },
        }),
      )
      renderComponent()
      expect(screen.getByRole('alert')).toBeInTheDocument()
    })

    it('shows a warning with a link to the account page when identifiers are missing', () => {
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
      renderComponent()
      const alert = screen.getByRole('alert')
      expect(alert).toBeInTheDocument()
      expect(within(alert).getByRole('link')).toBeInTheDocument()
    })

    it("does not show a warning when viewing another person's perspective", () => {
      ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
        selector({
          ...mockState,
          user: {
            ...mockState.user,
            currentPerspective: {
              ...mockState.user.currentPerspective,
              hasIdentifier: () => false,
            },
            ownPerspective: false,
          },
        }),
      )
      renderComponent()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
  })
})
