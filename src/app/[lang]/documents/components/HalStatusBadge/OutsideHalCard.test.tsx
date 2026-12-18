import { act, fireEvent, render, screen } from '@testing-library/react'
import { I18nProvider } from '@lingui/react'
import { i18n } from '@lingui/core'
import { createTheme, ThemeProvider } from '@mui/material/styles'
import AttachFileIcon from '@mui/icons-material/AttachFile'
import { t } from '@lingui/core/macro'
import OutsideHalCard, {
  OutsideHalCardProps,
} from '@/app/[lang]/documents/components/HalStatusBadge/OutsideHalCard'

const mockRouter = {
  push: jest.fn(),
}

jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: jest.fn(() => new URLSearchParams('perspective=person:me')),
  usePathname: () => '/en/documents/',
}))

const theme = createTheme({
  spacing: (factor: number) => `${factor * 8}px`,
})

global.open = jest.fn()

// Own perspective with every right by default
const renderComponent = (
  props: Pick<OutsideHalCardProps, 'onClose' | 'documentUid'> &
    Partial<OutsideHalCardProps>,
) => {
  const fullProps = {
    ownPerspective: true,
    canDeposit: true,
    canEditIdentifiers: true,
    ...props,
  } as OutsideHalCardProps
  render(
    <ThemeProvider theme={theme}>
      <I18nProvider i18n={i18n}>
        <OutsideHalCard {...fullProps} />
      </I18nProvider>
    </ThemeProvider>,
  )
}

beforeEach(() => {
  act(() => {
    i18n.activate('en')
  })
})

afterEach(() => {
  jest.clearAllMocks()
})

describe('OutsideHalCard Component', () => {
  const mockClose = jest.fn()

  it('displays elements correctly', async () => {
    renderComponent({ onClose: mockClose, documentUid: 'doc1' })

    expect(screen.queryByTestId('AttachFileIcon')).not.toBeInTheDocument()
    expect(
      screen.queryByText('documents_page_hal_status_outside_hal'),
    ).toBeInTheDocument()
    const closeButton = screen.queryByTestId('CloseIcon')
    expect(closeButton).toBeInTheDocument()
    if (closeButton) fireEvent.click(closeButton)
    expect(mockClose).toHaveBeenCalled()
    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_not_in_hal_tooltip_card_info_box_header',
      ),
    ).toBeInTheDocument()
    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_tooltip_card_not_in_hal_label',
      ),
    ).toBeInTheDocument()
    const addInHALButton = screen.queryByText(
      'documents_page_hal_status_badge_not_in_hal_tooltip_card_download_button',
    )
    expect(addInHALButton).toBeInTheDocument()
    if (addInHALButton) fireEvent.click(addInHALButton)
    expect(mockRouter.push).toHaveBeenCalledTimes(1)
    let pushedUrl = (mockRouter.push as jest.Mock).mock.calls[0][0] as string
    expect(pushedUrl).toContain('/en/documents/doc1')
    expect(pushedUrl).toContain('tab=add_in_hal')
    expect(pushedUrl).toContain('perspective=person%3Ame')
    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_tooltip_card_not_in_hal_go_to_profile_label',
        { exact: false },
      ),
    ).toBeInTheDocument()
    const link = screen.queryByText(
      'documents_page_hal_status_badge_tooltip_card_not_in_hal_go_to_profile_link',
      { exact: false },
    )
    expect(link).toBeInTheDocument()
    if (link) fireEvent.click(link)
    expect(mockRouter.push).toHaveBeenCalledTimes(2)
    pushedUrl = (mockRouter.push as jest.Mock).mock.calls[1][0] as string
    expect(pushedUrl).toContain('/en/account')
  })

  it('hides the deposit button without the deposit right', () => {
    renderComponent({
      onClose: mockClose,
      documentUid: 'doc1',
      canDeposit: false,
    })

    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_not_in_hal_tooltip_card_download_button',
      ),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_tooltip_card_not_in_hal_go_to_profile_link',
      ),
    ).toBeInTheDocument()
  })

  it('hides the account link without the account edition right', () => {
    renderComponent({
      onClose: mockClose,
      documentUid: 'doc1',
      canEditIdentifiers: false,
    })

    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_tooltip_card_not_in_hal_go_to_profile_link',
      ),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_not_in_hal_tooltip_card_download_button',
      ),
    ).toBeInTheDocument()
  })

  it('uses neutral texts on another perspective', () => {
    renderComponent({
      onClose: mockClose,
      documentUid: 'doc1',
      ownPerspective: false,
    })

    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_not_in_hal_tooltip_card_info_box_header_other',
      ),
    ).toBeInTheDocument()
    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_tooltip_card_not_in_hal_label_other',
      ),
    ).toBeInTheDocument()
    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_tooltip_card_not_in_hal_go_to_profile_link_other',
      ),
    ).toBeInTheDocument()
  })
})
