// "On behalf of" field: contributors offered, blocker messages and disabled entries.
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { messages } from '@/locales/en/messages'
import { Person } from '@/types/Person'
import { OnBehalfOfField } from './OnBehalfOfField'
import type { PersonDepositBlocker } from './halDepositGates'

const contributor = (
  uid: string,
  name: string,
  blockers: PersonDepositBlocker[],
) => ({
  person: new Person(uid, false, null, name, 'First', name),
  blockers,
})

const LOGIN_MESSAGE = /has not yet authenticated with HAL/i
const IDHAL_MESSAGE = 'An idHAL must be added'

const openField = async (
  contributors: ReturnType<typeof contributor>[],
  onChange = jest.fn(),
) => {
  const user = userEvent.setup({ delay: null })
  render(
    <I18nProvider i18n={i18n}>
      <OnBehalfOfField
        contributors={contributors}
        value={null}
        onChange={onChange}
        lang='en'
      />
    </I18nProvider>,
  )
  await user.click(screen.getByRole('combobox', { name: /On behalf of/i }))
  return user
}

beforeAll(() => {
  i18n.load('en', messages)
  i18n.activate('en')
})

describe('OnBehalfOfField', () => {
  it('lets the user pick a contributor the deposit is not blocked for', async () => {
    const onChange = jest.fn()
    const user = await openField([contributor('p-1', 'Ready', [])], onChange)

    await user.click(screen.getByRole('option', { name: 'Ready' }))
    expect(onChange).toHaveBeenCalledWith('p-1')
  })

  it('disables a blocked contributor and shows only the HAL login message when both are missing', async () => {
    await openField([
      contributor('p-1', 'Blocked', ['missing_idhal', 'missing_hal_login']),
    ])

    expect(screen.getByRole('option', { name: /Blocked/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    expect(screen.getByText(LOGIN_MESSAGE)).toBeInTheDocument()
    expect(screen.queryByText(IDHAL_MESSAGE)).toBeNull()
  })

  it('shows the idHAL message when only the idHAL is missing', async () => {
    await openField([contributor('p-1', 'NoIdhal', ['missing_idhal'])])

    expect(screen.getByText(IDHAL_MESSAGE)).toBeInTheDocument()
    expect(screen.queryByText(LOGIN_MESSAGE)).toBeNull()
  })

  it('warns at the top of the options when no contributor can be picked', async () => {
    await openField([
      contributor('p-1', 'NoIdhal', ['missing_idhal']),
      contributor('p-2', 'NoLogin', ['missing_hal_login']),
    ])

    expect(
      screen.getByText(
        /None of these contributors meets the deposit requirements/i,
      ),
    ).toBeInTheDocument()
  })

  it('shows no warning when a contributor can be picked', async () => {
    await openField([
      contributor('p-1', 'Ready', []),
      contributor('p-2', 'NoIdhal', ['missing_idhal']),
    ])

    expect(
      screen.queryByText(
        /None of these contributors meets the deposit requirements/i,
      ),
    ).toBeNull()
  })
})
