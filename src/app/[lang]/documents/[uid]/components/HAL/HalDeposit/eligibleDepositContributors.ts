// Who a HAL deposit can be made on behalf of, when browsing from a structure
// perspective: SWORD requires an OnBehalfOf person, never a structure.
import type { AppAbility } from '@/types/authz'
import type { Document } from '@/types/Document'
import type { Person } from '@/types/Person'
import type { AuthorizationProperties } from '@/types/authorizable'
import { PermissionAction } from '@/types/Permission'
import { contributionMatchesPerspectiveRoles } from '@/utils/perspectiveRolesFilter'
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
  /** What will block the deposit form once on this person's perspective. */
  blockers: PersonDepositBlocker[]
}

/**
 * Contributors the user may deposit on behalf of, restricted to those whose
 * publication list contains the document (same roles filter as the list).
 * People without a slug are left out: their perspective cannot be opened.
 * Contributors the deposit form won't block come first, then by name.
 */
export const eligibleDepositContributors = (
  document: Document,
  ability: AppAbility,
  rolesFilter: string[],
): EligibleDepositContributor[] => {
  const eligible = new Map<string, EligibleDepositContributor>()
  for (const contribution of document.contributions ?? []) {
    const person = contribution.person
    if (!person?.slug || eligible.has(person.uid)) continue
    if (!contributionMatchesPerspectiveRoles(contribution.roles, rolesFilter)) {
      continue
    }
    if (!canDepositFor(ability, person)) continue
    const canDepositUnauthenticated = ability.can(
      PermissionAction.deposit_hal_unauthenticated,
      person,
    )
    eligible.set(person.uid, {
      person,
      blockers: personDepositBlockers(person, canDepositUnauthenticated),
    })
  }
  return [...eligible.values()].sort(
    (a, b) =>
      Number(a.blockers.length > 0) - Number(b.blockers.length > 0) ||
      a.person.lastName.localeCompare(b.person.lastName) ||
      a.person.firstName.localeCompare(b.person.firstName),
  )
}
