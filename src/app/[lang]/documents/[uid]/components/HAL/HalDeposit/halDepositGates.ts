import { Document } from '@/types/Document'
import type { Person } from '@/types/Person'
import { PersonIdentifierType } from '@/types/PersonIdentifier'

/** A person-level reason the deposit form would be blocked. */
export type PersonDepositBlocker = 'missing_idhal' | 'missing_hal_login'

/**
 * Person-level gates of the deposit form: an idHAL is required, and a HAL login
 * too unless the user holds `deposit_hal_unauthenticated` on that person.
 */
export const personDepositBlockers = (
  person: Person,
  canDepositUnauthenticated: boolean,
): PersonDepositBlocker[] => {
  const blockers: PersonDepositBlocker[] = []
  if (
    !person.hasIdentifier(PersonIdentifierType.idhals) &&
    !person.hasIdentifier(PersonIdentifierType.idhali)
  ) {
    blockers.push('missing_idhal')
  }
  if (
    !canDepositUnauthenticated &&
    !person.hasIdentifier(PersonIdentifierType.hal_login)
  ) {
    blockers.push('missing_hal_login')
  }
  return blockers
}

/** Org identifier types HAL recognises for an affiliation (RNSR/ROR/ISNI/IdRef). */
const HAL_RECOGNISED = new Set(['nns', 'ror', 'isni', 'idref'])

/** True when at least one author has an affiliation carrying a HAL-recognised identifier. */
export const hasHalRecognisedAffiliation = (document: Document): boolean =>
  (document.contributions ?? []).some((contribution) =>
    contribution.affiliations.some((org) =>
      org.identifiers.some(
        (id) => HAL_RECOGNISED.has(id.type) && !!id.value?.trim(),
      ),
    ),
  )
