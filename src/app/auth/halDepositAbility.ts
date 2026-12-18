// Whether the user may make HAL deposits on behalf of a person or a structure's members
import type { AppAbility } from '@/types/authz'
import type { AuthorizationProperties } from '@/types/authorizable'
import { PermissionAction } from '@/types/Permission'
import type { IAgent } from '@/types/IAgent'
import { isPerson } from '@/types/Person'

export const canDepositFor = (
  ability: AppAbility,
  subject: { authzProperties: AuthorizationProperties },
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

/** Whether the user may deposit on behalf of the perspective (a person, or a structure's members). */
export const canDepositForPerspective = (
  ability: AppAbility,
  perspective: IAgent | null | undefined,
): boolean => {
  if (!perspective) return false
  return isPerson(perspective)
    ? canDepositFor(ability, perspective)
    : canDepositForStructure(ability, perspective.uid)
}
