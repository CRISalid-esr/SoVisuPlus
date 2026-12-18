import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { ThemeProvider } from '@mui/material/styles'
import { lightTheme } from '@/app/theme/theme'
import { DocumentState } from '@prisma/client'
import { messages } from '@/locales/en/messages'
import useStore from '@/stores/global_store'
import { DocumentType, Document as DocumentClass } from '@/types/Document'
import { Literal } from '@/types/Literal'
import { Contribution } from '@/types/Contribution'
import { AuthorityOrganization } from '@/types/AuthorityOrganization'
import { AuthorityOrganizationIdentifier } from '@/types/AuthorityOrganizationIdentifier'
import { Person } from '@/types/Person'
import { PersonIdentifier } from '@/types/PersonIdentifier'
import { OrganizationUnit } from '@/types/OrganizationUnit'
import { OrganizationCategory, OrganizationGenericType } from '@prisma/client'
import HalDeposit from './HalDeposit'

jest.mock('@/stores/global_store', () => ({
  __esModule: true,
  default: jest.fn(),
}))
jest.mock('next-auth/react', () => ({ useSession: () => ({ data: null }) }))
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useParams: () => ({ lang: 'en', uid: 'doc' }),
}))
const mockCan = jest.fn()
jest.mock('@/app/auth/ability', () => ({
  abilityFromAuthzContext: () => ({
    can: (...args: unknown[]) => mockCan(...args),
  }),
}))

const createDeposit = jest.fn()

const withIdentifiers = (types: string[]) =>
  new Person(
    'p',
    false,
    null,
    'A B',
    'A',
    'B',
    types.map((type) => new PersonIdentifier(type as never, `v-${type}`)),
  )

/** Holds both HAL identifiers, so every gate is open and the form is what renders. */
const person = withIdentifiers(['idhals', 'hal_login'])

/** Swapped in per test; defaults to the fully-identified person. */
let perspectivePerson: Person | OrganizationUnit = person

const org = new AuthorityOrganization(
  'org',
  ['Lab'],
  null,
  [],
  [new AuthorityOrganizationIdentifier('ror' as never, 'val')],
)

const document = new DocumentClass(
  'doc',
  DocumentType.Article,
  null,
  '2024',
  null,
  null,
  null,
  [new Literal('A title', 'en')],
  [],
  [],
  [new Contribution(person, [], [org], 1)],
  [],
  DocumentState.default,
  { title: 'A journal' } as never,
)

/** Swapped in per test; defaults to the document contributed by `person`. */
let selectedDocument: DocumentClass = document

const renderDeposit = () =>
  render(
    <I18nProvider i18n={i18n}>
      <ThemeProvider theme={lightTheme}>
        <HalDeposit />
      </ThemeProvider>
    </I18nProvider>,
  )

/**
 * Fills the one required field with no default (HAL domains) and opens the review step. The code
 * is typed first: the unfiltered list is ~500 options, which jsdom is too slow to render.
 */
const goToReview = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.type(screen.getByLabelText(/HAL domains/i), 'chim')
  await user.click(screen.getAllByRole('option')[0])
  await user.click(screen.getByRole('button', { name: 'Review' }))
}

/** Opens the review step and accepts HAL's terms of use, so the deposit can be confirmed. */
const goToReviewAndAcceptTerms = async (
  user: ReturnType<typeof userEvent.setup>,
) => {
  await goToReview(user)
  await user.click(screen.getByRole('checkbox', { name: /HAL terms of use/i }))
}

beforeAll(() => {
  i18n.load('en', messages)
  i18n.activate('en')
})

// Rendering the form drives a ~500-option Autocomplete, which is slow in jsdom; the default 5s
// is enough in isolation but not under full-suite parallel load.
jest.setTimeout(30000)

// No roles filter, whatever the local .env says: the contributors' (empty) roles always match
const savedRolesFilter = process.env.NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER
afterAll(() => {
  if (savedRolesFilter !== undefined) {
    process.env.NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER = savedRolesFilter
  }
})

beforeEach(() => {
  process.env.NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER = ''
  jest.clearAllMocks()
  perspectivePerson = person
  selectedDocument = document
  // Permissive by default; the gate tests below narrow it.
  mockCan.mockReturnValue(true)
  ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
    selector({
      document: { selectedDocument },
      user: { currentPerspective: perspectivePerson, ownPerspective: true },
      halDeposit: {
        byDocument: { doc: null },
        loading: {},
        fetchLatestDeposit: jest.fn(),
        createDeposit,
      },
    }),
  )
})

describe('HalDeposit terms of use', () => {
  it('links the HAL terms of use in the acceptance label', async () => {
    const user = userEvent.setup({ delay: null })
    renderDeposit()

    await goToReview(user)

    const link = screen.getByRole('link', { name: /HAL terms of use/i })
    expect(link).toHaveAttribute('href', 'https://hal.science/cgu')
    expect(link).toHaveAttribute('target', '_blank')
  })

  it('keeps the deposit unconfirmable until the terms are accepted', async () => {
    const user = userEvent.setup({ delay: null })
    createDeposit.mockResolvedValue({ success: true })
    renderDeposit()

    await goToReview(user)
    const confirm = screen.getByRole('button', { name: /Confirm deposit/i })
    const checkbox = screen.getByRole('checkbox', { name: /HAL terms of use/i })
    expect(checkbox).not.toBeChecked()
    expect(confirm).toBeDisabled()

    await user.click(checkbox)
    expect(confirm).toBeEnabled()

    await user.click(confirm)
    expect(createDeposit).toHaveBeenCalledTimes(1)
  })

  it('asks for the terms again after going back to the form', async () => {
    const user = userEvent.setup({ delay: null })
    renderDeposit()

    await goToReviewAndAcceptTerms(user)
    await user.click(screen.getByRole('button', { name: /Back/i }))
    await user.click(screen.getByRole('button', { name: 'Review' }))

    expect(
      screen.getByRole('checkbox', { name: /HAL terms of use/i }),
    ).not.toBeChecked()
    expect(
      screen.getByRole('button', { name: /Confirm deposit/i }),
    ).toBeDisabled()
  })
})

describe('HalDeposit submit failure', () => {
  /**
   * Regression: the failure handler used to set the error *and* return to the form step, so the
   * Alert — rendered only under `step === 'review'` — unmounted in the very render that would
   * have shown it, and every deposit failure was silent. The submit now stays on review.
   */
  it('shows the failure message after a rejected submit', async () => {
    const user = userEvent.setup({ delay: null })
    createDeposit.mockResolvedValue({
      success: false,
      error: 'A main file is required',
      reason: 'missing_main_file',
    })
    renderDeposit()

    await goToReviewAndAcceptTerms(user)
    await user.click(screen.getByRole('button', { name: /Confirm deposit/i }))

    await waitFor(() =>
      expect(screen.getByText(/requires a main file/i)).toBeInTheDocument(),
    )
    // Still on review — the Back button is the user's way out, not an automatic redirect.
    expect(screen.getByRole('button', { name: /Back/i })).toBeInTheDocument()
  })

  it('keeps the user on the review step and clears the error on Back', async () => {
    const user = userEvent.setup({ delay: null })
    createDeposit.mockResolvedValue({
      success: false,
      reason: 'internal_error',
    })
    renderDeposit()

    await goToReviewAndAcceptTerms(user)
    await user.click(screen.getByRole('button', { name: /Confirm deposit/i }))
    await waitFor(() =>
      expect(screen.getByText(/unexpected server error/i)).toBeInTheDocument(),
    )

    await user.click(screen.getByRole('button', { name: /Back/i }))

    // Back returns to the form, and the stale failure does not follow the user there or
    // reappear when they open the review again.
    expect(screen.getByLabelText(/HAL domains/i)).toBeInTheDocument()
    expect(screen.queryByText(/unexpected server error/i)).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Review' }))
    expect(screen.queryByText(/unexpected server error/i)).toBeNull()
  })

  it('translates the reason rather than echoing the route English', async () => {
    const user = userEvent.setup({ delay: null })
    createDeposit.mockResolvedValue({
      success: false,
      error: 'Not allowed to deposit on behalf of this person',
      reason: 'forbidden',
    })
    renderDeposit()

    await goToReviewAndAcceptTerms(user)
    await user.click(screen.getByRole('button', { name: /Confirm deposit/i }))

    await waitFor(() =>
      expect(
        screen.getByText(/You are not allowed to deposit on behalf/i),
      ).toBeInTheDocument(),
    )
    expect(
      screen.queryByText('Not allowed to deposit on behalf of this person'),
    ).toBeNull()
  })

  it('falls back to the generic message when the response carries no reason', async () => {
    const user = userEvent.setup({ delay: null })
    createDeposit.mockResolvedValue({ success: false, error: 'Deposit failed' })
    renderDeposit()

    await goToReviewAndAcceptTerms(user)
    await user.click(screen.getByRole('button', { name: /Confirm deposit/i }))

    await waitFor(() =>
      expect(screen.getByText(/could not be sent/i)).toBeInTheDocument(),
    )
    expect(screen.queryByText('Deposit failed')).toBeNull()
  })
})

describe('HalDeposit on a person perspective', () => {
  it('warns when the perspective person is not a contributor', () => {
    perspectivePerson = new Person('other', false, null, 'C D', 'C', 'D', [
      new PersonIdentifier('idhals' as never, 'v-other'),
      new PersonIdentifier('hal_login' as never, 'v-other-login'),
    ])
    renderDeposit()

    expect(
      screen.getByText(/You are not a contributor of this publication/i),
    ).toBeInTheDocument()
    expect(screen.queryByLabelText(/HAL domains/i)).toBeNull()
  })
})

describe('HalDeposit HAL identifier gates', () => {
  /**
   * The two legs used to share one message ("A HAL login *or* identifier is necessary"), so a
   * person who held an idHAL but no hal_login was told an idHAL was missing.
   */
  beforeEach(() => {
    // Without `deposit_hal_unauthenticated` the hal_login leg is enforced.
    mockCan.mockImplementation(
      (action: string) => action !== 'deposit_hal_unauthenticated',
    )
  })

  it('names the idHAL when that is what is missing', () => {
    perspectivePerson = withIdentifiers(['hal_login'])
    renderDeposit()

    expect(screen.getByText(/A HAL identifier \(idHAL\)/i)).toBeInTheDocument()
    expect(screen.queryByText(/A HAL login is necessary/i)).toBeNull()
  })

  it('names the HAL login when the idHAL is present but the login is not', () => {
    perspectivePerson = withIdentifiers(['idhals'])
    renderDeposit()

    expect(screen.getByText(/A HAL login is necessary/i)).toBeInTheDocument()
    expect(screen.queryByText(/A HAL identifier \(idHAL\)/i)).toBeNull()
  })

  it('waives the login leg for deposit_hal_unauthenticated', () => {
    mockCan.mockReturnValue(true)
    perspectivePerson = withIdentifiers(['idhals'])
    renderDeposit()

    // On a person perspective, the deposit is made on their behalf
    expect(screen.queryByLabelText(/On behalf of/i)).toBeNull()

    expect(screen.queryByText(/A HAL login is necessary/i)).toBeNull()
    expect(screen.getByLabelText(/HAL domains/i)).toBeInTheDocument()
  })
})

describe('HalDeposit on a structure perspective', () => {
  const structure = new OrganizationUnit(
    'unit-1',
    'U1',
    [new Literal('Unit 1', 'en')],
    [],
    OrganizationCategory.research_unit,
    OrganizationGenericType.unit,
  )
  beforeEach(() => {
    perspectivePerson = structure
  })

  it('shows the form with an "on behalf of" field required before review', async () => {
    const user = userEvent.setup({ delay: null })
    createDeposit.mockResolvedValue({ success: true })
    renderDeposit()

    await user.type(screen.getByLabelText(/HAL domains/i), 'chim')
    await user.click(screen.getAllByRole('option')[0])
    expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled()

    await user.click(screen.getByRole('combobox', { name: /On behalf of/i }))
    await user.click(screen.getByRole('option', { name: /A B/ }))
    await user.click(screen.getByRole('button', { name: 'Review' }))
    await user.click(
      screen.getByRole('checkbox', { name: /HAL terms of use/i }),
    )
    await user.click(screen.getByRole('button', { name: /Confirm deposit/i }))

    await waitFor(() => expect(createDeposit).toHaveBeenCalled())
    const form = createDeposit.mock.calls[0][1] as FormData
    expect(JSON.parse(form.get('payload') as string).personUid).toBe('p')
  })

  it('disables a contributor the deposit would be blocked for', async () => {
    const user = userEvent.setup({ delay: null })
    // Without deposit_hal_unauthenticated, the HAL login is required
    mockCan.mockImplementation(
      (action: string) => action !== 'deposit_hal_unauthenticated',
    )
    selectedDocument = new DocumentClass(
      'doc',
      DocumentType.Article,
      null,
      '2024',
      null,
      null,
      null,
      [new Literal('A title', 'en')],
      [],
      [],
      [new Contribution(withIdentifiers(['idhals']), [], [org], 1)],
      [],
      DocumentState.default,
      { title: 'A journal' } as never,
    )
    renderDeposit()

    await user.click(screen.getByRole('combobox', { name: /On behalf of/i }))
    expect(screen.getByRole('option', { name: /A B/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    expect(
      screen.getByText(/has not yet authenticated with HAL/i),
    ).toBeInTheDocument()
  })

  it('resets the "on behalf of" choice when the document changes', async () => {
    const user = userEvent.setup({ delay: null })
    const { rerender } = renderDeposit()

    await user.click(screen.getByRole('combobox', { name: /On behalf of/i }))
    await user.click(screen.getByRole('option', { name: /A B/ }))
    expect(
      screen.getByRole('combobox', { name: /On behalf of/i }),
    ).toHaveTextContent('A B')

    selectedDocument = new DocumentClass(
      'doc-2',
      DocumentType.Article,
      null,
      '2024',
      null,
      null,
      null,
      [new Literal('Another title', 'en')],
      [],
      [],
      [new Contribution(person, [], [org], 1)],
      [],
      DocumentState.default,
      { title: 'A journal' } as never,
    )
    rerender(
      <I18nProvider i18n={i18n}>
        <ThemeProvider theme={lightTheme}>
          <HalDeposit />
        </ThemeProvider>
      </I18nProvider>,
    )

    await waitFor(() =>
      expect(
        screen.getByRole('combobox', { name: /On behalf of/i }),
      ).not.toHaveTextContent('A B'),
    )
  })

  it('explains when no contributor is eligible', () => {
    mockCan.mockReturnValue(false)
    renderDeposit()

    expect(
      screen.getByText(/None of the contributors of this publication/i),
    ).toBeInTheDocument()
  })
})
