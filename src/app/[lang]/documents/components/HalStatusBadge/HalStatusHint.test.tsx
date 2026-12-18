// Hover hint of the HAL status badges, rendered with the real French translations.
import fs from 'fs'
import path from 'path'
import { act, render } from '@testing-library/react'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { compileMessage } from '@lingui/message-utils/compileMessage'
import HalStatusHint, {
  HalStatusHintProps,
} from '@/app/[lang]/documents/components/HalStatusBadge/HalStatusHint'

// msgid -> msgstr of the French catalog, for the keys the hint uses
const frenchMessages = (): Record<string, string> => {
  const po = fs.readFileSync(
    path.join(process.cwd(), 'src/locales/fr/messages.po'),
    'utf8',
  )
  const messages: Record<string, string> = {}
  for (const [, id, message] of po.matchAll(
    /^msgid "((?:documents_page_hal_status_hint|list_conjunction)_[a-z_]+)"\nmsgstr "(.*)"$/gm,
  )) {
    messages[id] = message
  }
  return messages
}

const renderHint = (props: HalStatusHintProps) =>
  render(
    <I18nProvider i18n={i18n}>
      <HalStatusHint {...props} />
    </I18nProvider>,
  ).container.textContent

beforeAll(() => {
  i18n.setMessagesCompiler(compileMessage)
  act(() => {
    i18n.load('fr', frenchMessages())
    i18n.activate('fr')
  })
})

describe('HalStatusHint', () => {
  it.each([
    ['outside_hal', "Cette publication n'est pas encore présente sur HAL"],
    ['in_moderation', 'Le dépôt sur HAL est actuellement en modération'],
    [
      'action_required',
      'Le modérateur HAL demande des modifications sur ce dépôt',
    ],
    ['deposit_error', 'Le dépôt sur HAL a échoué'],
  ] as const)('explains the %s status', (kind, expected) => {
    expect(renderHint({ kind })).toBe(expected)
  })

  it('names the single matching collection', () => {
    expect(
      renderHint({
        kind: 'in_collection',
        halSubmitType: 'file',
        acronyms: ['ABC'],
      }),
    ).toBe(
      'Cette publication est un fichier déposé sur HAL dans la collection du ABC',
    )
  })

  it('lists several collections the publication is outside of', () => {
    expect(
      renderHint({
        kind: 'out_of_collection',
        halSubmitType: 'notice',
        acronyms: ['ABC', 'DEF'],
      }),
    ).toMatch(
      /^Cette publication est une notice déposée sur HAL mais en dehors des collections de ABC .+ DEF$/,
    )
  })

  it('says the collection is unknown when the perspective has none', () => {
    expect(
      renderHint({
        kind: 'out_of_collection',
        halSubmitType: 'annex',
        acronyms: [],
      }),
    ).toBe(
      'Cette publication est une annexe déposée sur HAL mais dont la collection est inconnue',
    )
  })

  it('falls back to a neutral wording without submit type', () => {
    expect(
      renderHint({
        kind: 'in_collection',
        halSubmitType: null,
        acronyms: ['ABC'],
      }),
    ).toBe('Cette publication est déposée sur HAL dans la collection du ABC')
  })
})
