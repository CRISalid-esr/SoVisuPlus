// Card of a HAL deposit in progress, linking to the deposit follow-up tab.
import { act, fireEvent, render, screen } from '@testing-library/react'
import { I18nProvider } from '@lingui/react'
import { i18n } from '@lingui/core'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import HalDepositInProgressCard from '@/app/[lang]/documents/components/HalStatusBadge/HalDepositInProgressCard'

const mockRouter = {
  push: jest.fn(),
}

jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: jest.fn(() => new URLSearchParams('perspective=person:me')),
  usePathname: () => '/en/documents/',
}))

const theme = createTheme()
const mockClose = jest.fn()

const renderComponent = (documentUid: string | null) =>
  render(
    <ThemeProvider theme={theme}>
      <I18nProvider i18n={i18n}>
        <HalDepositInProgressCard
          title='In moderation'
          titleColor='warning.main'
          message='The deposit is under moderation'
          onClose={mockClose}
          documentUid={documentUid}
        />
      </I18nProvider>
    </ThemeProvider>,
  )

beforeEach(() => {
  act(() => {
    i18n.activate('en')
  })
})

afterEach(() => {
  jest.clearAllMocks()
})

describe('HalDepositInProgressCard', () => {
  it('shows the title and the message', () => {
    renderComponent('doc1')

    expect(screen.getByText('In moderation')).toBeInTheDocument()
    expect(
      screen.getByText('The deposit is under moderation'),
    ).toBeInTheDocument()
  })

  it('opens the deposit tab of the document, keeping the current query', () => {
    renderComponent('doc1')

    fireEvent.click(
      screen.getByText(
        'documents_page_hal_status_badge_deposit_tooltip_card_see_deposit_button',
      ),
    )

    const url = mockRouter.push.mock.calls[0][0] as string
    expect(url).toContain('/en/documents/doc1?')
    expect(url).toContain('tab=add_in_hal')
    expect(url).toContain('perspective=person%3Ame')
  })

  it('does not navigate without document', () => {
    renderComponent(null)

    fireEvent.click(
      screen.getByText(
        'documents_page_hal_status_badge_deposit_tooltip_card_see_deposit_button',
      ),
    )

    expect(mockRouter.push).not.toHaveBeenCalled()
  })

  it('closes on the close button', () => {
    renderComponent('doc1')

    fireEvent.click(screen.getByTestId('CloseIcon'))

    expect(mockClose).toHaveBeenCalled()
  })
})
