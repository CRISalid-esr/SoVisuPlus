import useStore from '@/stores/global_store'
import { render, screen, act, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import HalStatusCellBadge, {
  HalStatusCellBadgeProps,
  HalStatusCellType,
} from '@/app/[lang]/documents/components/HalStatusCellBadge'
import AttachFileIcon from '@mui/icons-material/AttachFile'
import AttachFileOffIcon from '@/app/theme/icons/AttachFileOffIcon'
import { HalDepositStatus } from '@prisma/client'

jest.mock('@/stores/global_store', () => ({
  __esModule: true,
  default: jest.fn(),
}))

const mockRouter = {
  push: jest.fn(),
}

jest.mock('next/navigation', () => ({
  useRouter: () => mockRouter,
  useSearchParams: jest.fn(),
  usePathname: () => '',
}))

const mockState = (ownPerspective: boolean) => {
  return {
    user: {
      ownPerspective: ownPerspective,
    },
  }
}

const renderComponent = (props: HalStatusCellBadgeProps) => {
  render(
    <I18nProvider i18n={i18n}>
      <HalStatusCellBadge {...props} />
    </I18nProvider>,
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

describe('HalStatusCellBadge type OutsideHalMissingId Component', () => {
  it('opens no card without the account edition right', async () => {
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector(mockState(false)),
    )

    renderComponent({ type: HalStatusCellType.OutsideHalMissingId })

    expect(screen.queryByTestId('AttachFileIcon')).not.toBeInTheDocument()
    expect(screen.queryByTestId('AttachFileOffIcon')).not.toBeInTheDocument()
    const chip = screen.getByText(
      i18n.t('documents_page_hal_status_outside_hal'),
    )
    expect(chip).toBeInTheDocument()
    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_missing_id_hal_tooltip_card_info_box_header',
      ),
    ).not.toBeInTheDocument()
    fireEvent.click(chip)
    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_missing_id_hal_tooltip_card_info_box_header',
      ),
    ).not.toBeInTheDocument()
  })

  it('opens the card with the account edition right', async () => {
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector(mockState(true)),
    )

    renderComponent({
      type: HalStatusCellType.OutsideHalMissingId,
      rights: { canDeposit: false, canEditIdentifiers: true },
    })

    expect(screen.queryByTestId('AttachFileIcon')).not.toBeInTheDocument()
    expect(screen.queryByTestId('AttachFileOffIcon')).not.toBeInTheDocument()
    const chip = screen.getByText(
      i18n.t('documents_page_hal_status_outside_hal'),
    )
    expect(chip).toBeInTheDocument()
    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_missing_id_hal_tooltip_card_info_box_header',
      ),
    ).not.toBeInTheDocument()
    fireEvent.click(chip)
    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_missing_id_hal_tooltip_card_info_box_header',
      ),
    ).toBeInTheDocument()
  })
})

describe('HalStatusCellBadge type OutsideHal Component', () => {
  it('opens no card without any right', async () => {
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector(mockState(false)),
    )

    renderComponent({ type: HalStatusCellType.OutsideHal, documentUid: 'doc1' })

    expect(screen.queryByTestId('AttachFileIcon')).not.toBeInTheDocument()
    expect(screen.queryByTestId('AttachFileOffIcon')).not.toBeInTheDocument()
    const chip = screen.getByText(
      i18n.t('documents_page_hal_status_outside_hal'),
    )
    expect(chip).toBeInTheDocument()
    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_not_in_hal_tooltip_card_info_box_header',
      ),
    ).not.toBeInTheDocument()
    fireEvent.click(chip)
    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_not_in_hal_tooltip_card_info_box_header',
      ),
    ).not.toBeInTheDocument()
  })

  it('opens the card with the deposit right', async () => {
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector(mockState(true)),
    )

    renderComponent({
      type: HalStatusCellType.OutsideHal,
      documentUid: 'doc1',
      rights: { canDeposit: true, canEditIdentifiers: false },
    })

    expect(screen.queryByTestId('AttachFileIcon')).not.toBeInTheDocument()
    expect(screen.queryByTestId('AttachFileOffIcon')).not.toBeInTheDocument()
    const chip = screen.getByText(
      i18n.t('documents_page_hal_status_outside_hal'),
    )
    expect(chip).toBeInTheDocument()
    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_not_in_hal_tooltip_card_info_box_header',
      ),
    ).not.toBeInTheDocument()
    fireEvent.click(chip)
    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_not_in_hal_tooltip_card_info_box_header',
      ),
    ).toBeInTheDocument()
  })
})

describe('HalStatusCellBadge type OutOfCollection Component', () => {
  it('opens no card, whatever the rights', async () => {
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector(mockState(true)),
    )

    renderComponent({
      type: HalStatusCellType.OutOfCollection,
      icon: <AttachFileIcon />,
      acronyms: ['ABC'],
      halSubmitType: 'file',
      rights: { canDeposit: true, canEditIdentifiers: true },
    })

    expect(screen.queryByTestId('AttachFileIcon')).toBeInTheDocument()
    const chip = screen.getByText(
      i18n.t('documents_page_hal_status_in_hal_out_of_collection'),
    )
    fireEvent.click(chip)
    expect(screen.queryByTestId('CloseIcon')).not.toBeInTheDocument()
  })
})

describe('HalStatusCellBadge colors', () => {
  it.each([
    [
      HalStatusCellType.InCollection,
      'documents_page_hal_status_in_hal_in_collection',
      'MuiChip-colorSuccess',
    ],
    [
      HalStatusCellType.OutOfCollection,
      'documents_page_hal_status_in_hal_out_of_collection',
      'MuiChip-colorInfo',
    ],
  ] as const)('colors the %s badge', (type, label, colorClass) => {
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector(mockState(false)),
    )

    renderComponent({ type, acronyms: ['ABC'], halSubmitType: 'file' })

    expect(screen.getByText(label).closest('.MuiChip-root')).toHaveClass(
      colorClass,
    )
  })
})

describe('HalStatusCellBadge out of collection label', () => {
  it.each([
    [false, 'documents_page_hal_status_in_hal_out_of_collection'],
    [true, 'documents_page_hal_status_in_hal_out_of_collection_filter'],
  ])(
    'uses the short label in the table and the long one in the filter (filter: %s)',
    (isSingleLine, label) => {
      ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
        selector(mockState(false)),
      )

      renderComponent({
        type: HalStatusCellType.OutOfCollection,
        acronyms: [],
        halSubmitType: 'file',
        isSingleLine,
      })

      expect(screen.getByText(label)).toBeInTheDocument()
    },
  )
})

describe('HalStatusCellBadge type InCollection Component', () => {
  it('opens no card, whatever the rights', async () => {
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector(mockState(true)),
    )

    renderComponent({
      type: HalStatusCellType.InCollection,
      icon: <AttachFileOffIcon />,
      acronyms: ['ABC'],
      halSubmitType: 'notice',
      rights: { canDeposit: true, canEditIdentifiers: true },
    })

    expect(screen.queryByTestId('AttachFileOffIcon')).toBeInTheDocument()
    const chip = screen.getByText(
      i18n.t('documents_page_hal_status_in_hal_in_collection'),
    )
    fireEvent.click(chip)
    expect(screen.queryByTestId('CloseIcon')).not.toBeInTheDocument()
  })
})

describe.each<
  [
    HalStatusCellType.InModeration | HalStatusCellType.ActionRequired,
    string,
    string,
  ]
>([
  [
    HalStatusCellType.InModeration,
    'documents_page_hal_status_in_moderation',
    'documents_page_hal_status_hint_in_moderation',
  ],
  [
    HalStatusCellType.ActionRequired,
    'documents_page_hal_status_action_required',
    'documents_page_hal_status_hint_action_required',
  ],
])('HalStatusCellBadge type %s Component', (type, label, hint) => {
  it('opens no card without the deposit right', async () => {
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector(mockState(false)),
    )

    renderComponent({ type, documentUid: 'doc1' })

    fireEvent.click(screen.getByText(label))
    expect(
      screen.queryByText(
        'documents_page_hal_status_badge_deposit_tooltip_card_see_deposit_button',
      ),
    ).not.toBeInTheDocument()
  })

  it('opens a card linking to the deposit with the deposit right', async () => {
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector(mockState(true)),
    )

    renderComponent({
      type,
      documentUid: 'doc1',
      rights: { canDeposit: true, canEditIdentifiers: false },
    })

    fireEvent.click(screen.getByText(label))
    expect(screen.getByText(hint)).toBeInTheDocument()
    fireEvent.click(
      screen.getByText(
        'documents_page_hal_status_badge_deposit_tooltip_card_see_deposit_button',
      ),
    )
    expect(mockRouter.push).toHaveBeenCalledWith(
      expect.stringContaining('/documents/doc1?tab=add_in_hal'),
    )
  })
})

describe.each([
  [
    HalStatusCellType.InModeration,
    HalDepositStatus.verify,
    'documents_page_hal_status_hint_in_moderation',
  ],
  [
    HalStatusCellType.InModeration,
    HalDepositStatus.accept,
    'documents_page_hal_status_hint_in_moderation',
  ],
  [
    HalStatusCellType.ActionRequired,
    HalDepositStatus.update,
    'documents_page_hal_status_hint_action_required',
  ],
  [
    HalStatusCellType.ActionRequired,
    HalDepositStatus.error,
    'documents_page_hal_status_hint_deposit_error',
  ],
] as [
  HalStatusCellType.InModeration | HalStatusCellType.ActionRequired,
  HalDepositStatus,
  string,
][])('HalStatusCellBadge %s with a %s deposit', (type, status, hint) => {
  it('explains the deposit status on hover', async () => {
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector(mockState(false)),
    )

    renderComponent({ type, halDepositStatus: status, documentUid: 'doc1' })

    fireEvent.mouseOver(
      screen.getByText(
        type === HalStatusCellType.InModeration
          ? 'documents_page_hal_status_in_moderation'
          : 'documents_page_hal_status_action_required',
      ),
    )
    expect(await screen.findByText(hint)).toBeInTheDocument()
  })
})

describe('HalStatusCellBadge hover hint', () => {
  it('shows the hint on hover whatever the perspective', async () => {
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector(mockState(false)),
    )

    renderComponent({ type: HalStatusCellType.OutsideHal, documentUid: 'doc1' })

    fireEvent.mouseOver(
      screen.getByText(i18n.t('documents_page_hal_status_outside_hal')),
    )
    expect(
      await screen.findByText('documents_page_hal_status_hint_outside_hal'),
    ).toBeInTheDocument()
  })

  it('shows the collection hint of an out of collection document', async () => {
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector(mockState(false)),
    )

    renderComponent({
      type: HalStatusCellType.OutOfCollection,
      acronyms: ['ABC'],
      halSubmitType: 'file',
    })

    fireEvent.mouseOver(
      screen.getByText(
        i18n.t('documents_page_hal_status_in_hal_out_of_collection'),
      ),
    )
    expect(
      await screen.findByText(
        'documents_page_hal_status_hint_out_of_collection',
      ),
    ).toBeInTheDocument()
  })

  it('shows the unknown collection hint when the perspective has no collection', async () => {
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector(mockState(false)),
    )

    renderComponent({
      type: HalStatusCellType.OutOfCollection,
      acronyms: [],
      halSubmitType: 'file',
    })

    fireEvent.mouseOver(
      screen.getByText(
        i18n.t('documents_page_hal_status_in_hal_out_of_collection'),
      ),
    )
    expect(
      await screen.findByText(
        'documents_page_hal_status_hint_unknown_collection',
      ),
    ).toBeInTheDocument()
  })

  it('replaces the hint with the card on click, without MUI warning', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation()
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector(mockState(false)),
    )

    renderComponent({
      type: HalStatusCellType.InModeration,
      documentUid: 'doc1',
      rights: { canDeposit: true, canEditIdentifiers: false },
    })

    const chip = screen.getByText('documents_page_hal_status_in_moderation')
    fireEvent.mouseOver(chip)
    expect(
      await screen.findByText('documents_page_hal_status_hint_in_moderation'),
    ).toBeInTheDocument()

    fireEvent.click(chip)
    expect(
      screen.getByText(
        'documents_page_hal_status_badge_deposit_tooltip_card_see_deposit_button',
      ),
    ).toBeInTheDocument()
    // The hint only remains inside the card, not as a separate tooltip
    expect(
      screen.getAllByText('documents_page_hal_status_hint_in_moderation'),
    ).toHaveLength(1)
    expect(consoleError.mock.calls.flat().join(' ')).not.toContain(
      'provided a `title` prop to the child of <Tooltip />',
    )
    consoleError.mockRestore()
  })

  it('shows the hint when the badge is reached by keyboard', async () => {
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector(mockState(false)),
    )

    renderComponent({
      type: HalStatusCellType.InCollection,
      acronyms: ['ABC'],
      halSubmitType: 'file',
    })

    await userEvent.tab()
    expect(
      screen
        .getByText('documents_page_hal_status_in_hal_in_collection')
        .closest('.MuiChip-root'),
    ).toHaveFocus()
    expect(
      await screen.findByText('documents_page_hal_status_hint_in_collection'),
    ).toBeInTheDocument()
  })

  it('shows no hint in the filter dropdown', async () => {
    ;(useStore as unknown as jest.Mock).mockImplementation((selector) =>
      selector(mockState(true)),
    )

    renderComponent({
      type: HalStatusCellType.InModeration,
      documentUid: '',
      isSingleLine: true,
    })

    fireEvent.mouseOver(
      screen.getByText('documents_page_hal_status_in_moderation'),
    )
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(
      screen.queryByText('documents_page_hal_status_hint_in_moderation'),
    ).not.toBeInTheDocument()
  })
})
