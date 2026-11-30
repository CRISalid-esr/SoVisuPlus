// Messages shown next to the contributors offered for a HAL deposit.
import { render, screen } from '@testing-library/react'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { messages } from '@/locales/en/messages'
import { Person } from '@/types/Person'
import { HalDepositContributorPicker } from './HalDepositContributorPicker'
import type { PersonDepositBlocker } from './halDepositGates'

const contributor = (blockers: PersonDepositBlocker[]) => ({
  person: new Person('p', false, null, 'A B', 'A', 'B'),
  blockers,
})

const renderPicker = (blockers: PersonDepositBlocker[]) =>
  render(
    <I18nProvider i18n={i18n}>
      <HalDepositContributorPicker
        contributors={[contributor(blockers)]}
        lang='en'
        onSelect={jest.fn()}
      />
    </I18nProvider>,
  )

const LOGIN_MESSAGE = /has not yet authenticated with HAL/i
const IDHAL_MESSAGE = 'An idHAL must be added'

beforeAll(() => {
  i18n.load('en', messages)
  i18n.activate('en')
})

describe('HalDepositContributorPicker blocker message', () => {
  it('shows only the HAL login message when both are missing', () => {
    renderPicker(['missing_idhal', 'missing_hal_login'])

    expect(screen.getByText(LOGIN_MESSAGE)).toBeInTheDocument()
    expect(screen.queryByText(IDHAL_MESSAGE)).toBeNull()
  })

  it('shows the idHAL message when only the idHAL is missing', () => {
    renderPicker(['missing_idhal'])

    expect(screen.getByText(IDHAL_MESSAGE)).toBeInTheDocument()
    expect(screen.queryByText(LOGIN_MESSAGE)).toBeNull()
  })

  it('shows no message when nothing blocks the deposit', () => {
    renderPicker([])

    expect(screen.queryByText(LOGIN_MESSAGE)).toBeNull()
    expect(screen.queryByText(IDHAL_MESSAGE)).toBeNull()
  })
})
