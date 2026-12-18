// Whether the user may deposit on behalf of the current perspective.
import {
  EntityType,
  OrganizationCategory,
  OrganizationGenericType,
} from '@prisma/client'
import { abilityFromAuthzContext } from '@/app/auth/ability'
import { makeAssignment, makeAuthzContext } from '@/app/auth/context'
import { canDepositForPerspective } from '@/app/auth/halDepositAbility'
import { Literal } from '@/types/Literal'
import { OrganizationUnit } from '@/types/OrganizationUnit'
import { PermissionAction, PermissionSubject } from '@/types/Permission'
import { Person } from '@/types/Person'
import { PersonMembership } from '@/types/PersonMembership'

const unit = new OrganizationUnit(
  'unit-1',
  'U1',
  [new Literal('Unit 1', 'en')],
  [],
  OrganizationCategory.research_unit,
  OrganizationGenericType.unit,
)

const person = (uid: string, inUnit = false) =>
  new Person(
    uid,
    false,
    null,
    null,
    'First',
    'Last',
    [],
    inUnit ? [new PersonMembership(unit)] : [],
    'person',
    `person:${uid}`,
  )

const abilityWithScopes = (
  scopes: { entityType: EntityType; entityUid: string }[],
  action: PermissionAction = PermissionAction.deposit_hal,
) =>
  abilityFromAuthzContext(
    makeAuthzContext({
      personUid: 'me',
      roleAssignments: [
        makeAssignment(
          'document_depositor',
          [{ action, subject: PermissionSubject.Person }],
          scopes,
        ),
      ],
    }),
  )

const selfScope = { entityType: EntityType.Person, entityUid: 'me' }
const unitScope = { entityType: EntityType.ResearchUnit, entityUid: 'unit-1' }

describe('canDepositForPerspective', () => {
  it('rejects a missing perspective', () => {
    expect(canDepositForPerspective(abilityWithScopes([]), null)).toBe(false)
  })

  it('accepts the own person perspective with a self-scoped right', () => {
    expect(
      canDepositForPerspective(abilityWithScopes([selfScope]), person('me')),
    ).toBe(true)
  })

  it('rejects another person without a right on them', () => {
    expect(
      canDepositForPerspective(abilityWithScopes([selfScope]), person('other')),
    ).toBe(false)
  })

  it('accepts a member of a structure the right is scoped on', () => {
    expect(
      canDepositForPerspective(
        abilityWithScopes([unitScope]),
        person('other', true),
      ),
    ).toBe(true)
  })

  it('accepts the unauthenticated deposit right', () => {
    expect(
      canDepositForPerspective(
        abilityWithScopes(
          [selfScope],
          PermissionAction.deposit_hal_unauthenticated,
        ),
        person('me'),
      ),
    ).toBe(true)
  })

  it('accepts a structure perspective the right is scoped on', () => {
    expect(canDepositForPerspective(abilityWithScopes([unitScope]), unit)).toBe(
      true,
    )
  })

  it('rejects a structure perspective with a self-scoped right only', () => {
    expect(canDepositForPerspective(abilityWithScopes([selfScope]), unit)).toBe(
      false,
    )
  })
})
