// Who a HAL deposit can be made on behalf of, when browsing from a structure
// perspective: SWORD requires an OnBehalfOf person, never a structure.
import type { AppAbility } from '@/types/authz'
import type { Document } from '@/types/Document'
import type { Person } from '@/types/Person'
import type { AuthorizationProperties } from '@/types/authorizable'
import { PermissionAction } from '@/types/Permission'
import { contributionMatchesRoles } from '@/utils/contributionMatchesRoles'
import {
  personDepositBlockers,
  type PersonDepositBlocker,
} from './halDepositGates'

const canDepositFor = (
  ability: AppAbility,
  subject: Person | { authzProperties: AuthorizationProperties },
): boolean =>
  ability.can(PermissionAction.deposit_hal, subject) ||
  ability.can(PermissionAction.deposit_hal_unauthenticated, subject)

/**
 * Whether the user may deposit on behalf of the members of a structure.
 * Structure uids are unique, so the structure is put under every
 * organization scope type rather than resolving its type from its category.
 */
export const canDepositForStructure = (
  ability: AppAbility,
  structureUid: string,
): boolean =>
  canDepositFor(ability, {
    authzProperties: {
      __type: 'Person',
      perimeter: {
        ResearchUnit: [structureUid],
        Team: [structureUid],
        Institution: [structureUid],
        InstitutionDivision: [structureUid],
      },
    },
  })

export type EligibleDepositContributor = {
  person: Person
  /** What would block a deposit on this person's behalf. */
  blockers: PersonDepositBlocker[]
}

/**
 * Contributors the user may deposit on behalf of, restricted to those shown
 * on the publication (publication list roles filter). External people the
 * deposit would be blocked for are left out: they can neither log in to get a
 * HAL login nor have an idHAL added, so the blocker cannot be lifted.
 * Contributors a deposit would not be blocked for come first, then by name.
 */
export const eligibleDepositContributors = (
  document: Document,
  ability: AppAbility,
  rolesFilter: string[],
): EligibleDepositContributor[] => {
  const eligible = new Map<string, EligibleDepositContributor>()
  for (const contribution of document.contributions ?? []) {
    const person = contribution.person
    if (!person || eligible.has(person.uid)) continue
    if (!contributionMatchesRoles(contribution.roles, rolesFilter)) {
      continue
    }
    if (!canDepositFor(ability, person)) continue
    const canDepositUnauthenticated = ability.can(
      PermissionAction.deposit_hal_unauthenticated,
      person,
    )
    const blockers = personDepositBlockers(person, canDepositUnauthenticated)
    if (person.external && blockers.length > 0) continue
    eligible.set(person.uid, { person, blockers })
  }
  return [...eligible.values()].sort(
    (a, b) =>
      Number(a.blockers.length > 0) - Number(b.blockers.length > 0) ||
      a.person.lastName.localeCompare(b.person.lastName) ||
      a.person.firstName.localeCompare(b.person.firstName),
  )
}
