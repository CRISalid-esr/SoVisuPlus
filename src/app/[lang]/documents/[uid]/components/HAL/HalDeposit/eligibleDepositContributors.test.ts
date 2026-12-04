// Contributors a HAL deposit can be made on behalf of from a structure perspective.
import {
  DocumentState,
  EntityType,
  OrganizationCategory,
  OrganizationGenericType,
} from '@prisma/client'
import { abilityFromAuthzContext } from '@/app/auth/ability'
import { makeAssignment, makeAuthzContext } from '@/app/auth/context'
import { Contribution } from '@/types/Contribution'
import { Document, DocumentType } from '@/types/Document'
import { Literal } from '@/types/Literal'
import { LocRelator } from '@/types/LocRelator'
import { OrganizationUnit } from '@/types/OrganizationUnit'
import { PermissionAction, PermissionSubject } from '@/types/Permission'
import { Person } from '@/types/Person'
import { PersonMembership } from '@/types/PersonMembership'
import { PersonIdentifier } from '@/types/PersonIdentifier'
import { eligibleDepositContributors } from './eligibleDepositContributors'
import { canDepositForStructure } from '@/app/auth/halDepositAbility'

const unit = new OrganizationUnit(
  'unit-1',
  'U1',
  [new Literal('Unit 1', 'en')],
  [],
  OrganizationCategory.research_unit,
  OrganizationGenericType.unit,
)

const person = (
  uid: string,
  lastName: string,
  inUnit = false,
  slug: string | null = `person:${uid}`,
  identifierTypes: string[] = [],
  external = false,
) =>
  new Person(
    uid,
    external,
    null,
    null,
    'First',
    lastName,
    identifierTypes.map(
      (type) => new PersonIdentifier(type as never, `v-${type}`),
    ),
    inUnit ? [new PersonMembership(unit)] : [],
    'person',
    slug,
  )

const documentWith = (contributions: Contribution[]) =>
  new Document(
    'doc',
    DocumentType.Article,
    null,
    '2024',
    null,
    null,
    null,
    [new Literal('t', 'en')],
    [],
    [],
    contributions,
    [],
    DocumentState.default,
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

const unitScope = { entityType: EntityType.ResearchUnit, entityUid: 'unit-1' }
const author = [LocRelator.AUTHOR]

describe('eligibleDepositContributors', () => {
  it('keeps the unit members the user may deposit for, sorted by name', () => {
    const doc = documentWith([
      new Contribution(person('p-b', 'Bernard', true), author),
      new Contribution(person('p-a', 'Andre', true), author),
      new Contribution(person('p-out', 'Outsider'), author),
    ])
    const result = eligibleDepositContributors(
      doc,
      abilityWithScopes([unitScope]),
      ['author'],
    )
    expect(result.map((c) => c.person.uid)).toEqual(['p-a', 'p-b'])
  })

  it('excludes a contributor whose roles are outside the filter', () => {
    const doc = documentWith([
      new Contribution(person('p-1', 'Advisor', true), [
        LocRelator.THESIS_ADVISOR,
      ]),
    ])
    expect(
      eligibleDepositContributors(doc, abilityWithScopes([unitScope]), [
        'author',
      ]),
    ).toEqual([])
  })

  it('keeps every role when the filter is empty', () => {
    const doc = documentWith([
      new Contribution(person('p-1', 'Advisor', true), [
        LocRelator.THESIS_ADVISOR,
      ]),
    ])
    expect(
      eligibleDepositContributors(doc, abilityWithScopes([unitScope]), []),
    ).toHaveLength(1)
  })

  it('keeps a contributor the user has a direct right on', () => {
    const doc = documentWith([
      new Contribution(person('p-direct', 'Direct'), author),
    ])
    const ability = abilityWithScopes([
      { entityType: EntityType.Person, entityUid: 'p-direct' },
    ])
    expect(
      eligibleDepositContributors(doc, ability, ['author']).map(
        (c) => c.person.uid,
      ),
    ).toEqual(['p-direct'])
  })

  it('accepts the unauthenticated deposit permission', () => {
    const doc = documentWith([
      new Contribution(person('p-1', 'Member', true), author),
    ])
    const ability = abilityWithScopes(
      [unitScope],
      PermissionAction.deposit_hal_unauthenticated,
    )
    expect(eligibleDepositContributors(doc, ability, ['author'])).toHaveLength(
      1,
    )
  })

  it('keeps a contributor without slug', () => {
    const doc = documentWith([
      new Contribution(person('p-1', 'Member', true, null), author),
    ])
    expect(
      eligibleDepositContributors(doc, abilityWithScopes([unitScope]), [
        'author',
      ]).map((c) => c.person.uid),
    ).toEqual(['p-1'])
  })

  it('lists a contributor once even with several contributions', () => {
    const member = person('p-1', 'Member', true)
    const doc = documentWith([
      new Contribution(member, [LocRelator.THESIS_ADVISOR]),
      new Contribution(member, author),
    ])
    expect(
      eligibleDepositContributors(doc, abilityWithScopes([unitScope]), [
        'author',
      ]),
    ).toHaveLength(1)
  })
})

describe('canDepositForStructure', () => {
  it('accepts a right scoped on the structure', () => {
    expect(
      canDepositForStructure(abilityWithScopes([unitScope]), 'unit-1'),
    ).toBe(true)
  })

  it('accepts a global right', () => {
    expect(canDepositForStructure(abilityWithScopes([]), 'unit-1')).toBe(true)
  })

  it('rejects a right scoped on another structure', () => {
    expect(
      canDepositForStructure(abilityWithScopes([unitScope]), 'unit-2'),
    ).toBe(false)
  })

  it('rejects a right scoped on a person only', () => {
    const ability = abilityWithScopes([
      { entityType: EntityType.Person, entityUid: 'me' },
    ])
    expect(canDepositForStructure(ability, 'unit-1')).toBe(false)
  })
})

describe('eligibleDepositContributors blockers', () => {
  const ready = ['idhals', 'hal_login']

  it('lists the contributors the deposit form will not block first', () => {
    const doc = documentWith([
      new Contribution(person('p-a', 'Andre', true), author),
      new Contribution(
        person('p-z', 'Zola', true, 'person:p-z', ready),
        author,
      ),
      new Contribution(
        person('p-b', 'Bernard', true, 'person:p-b', ['idhals']),
        author,
      ),
    ])
    const result = eligibleDepositContributors(
      doc,
      abilityWithScopes([unitScope]),
      ['author'],
    )
    expect(result.map((c) => [c.person.uid, c.blockers])).toEqual([
      ['p-z', []],
      ['p-a', ['missing_idhal', 'missing_hal_login']],
      ['p-b', ['missing_hal_login']],
    ])
  })

  it('waives the HAL login with the unauthenticated deposit permission', () => {
    const doc = documentWith([
      new Contribution(
        person('p-1', 'Member', true, 'person:p-1', ['idhali']),
        author,
      ),
    ])
    const ability = abilityWithScopes(
      [unitScope],
      PermissionAction.deposit_hal_unauthenticated,
    )
    expect(
      eligibleDepositContributors(doc, ability, ['author'])[0].blockers,
    ).toEqual([])
  })
})

describe('eligibleDepositContributors external contributors', () => {
  const external = (identifierTypes: string[]) =>
    person('p-ext', 'External', true, 'person:p-ext', identifierTypes, true)

  it('leaves out an external contributor without idHAL', () => {
    const doc = documentWith([new Contribution(external([]), author)])
    const ability = abilityWithScopes(
      [unitScope],
      PermissionAction.deposit_hal_unauthenticated,
    )
    expect(eligibleDepositContributors(doc, ability, ['author'])).toEqual([])
  })

  it('leaves out an external contributor without HAL login when it is required', () => {
    const doc = documentWith([new Contribution(external(['idhals']), author)])
    expect(
      eligibleDepositContributors(doc, abilityWithScopes([unitScope]), [
        'author',
      ]),
    ).toEqual([])
  })

  it('keeps an external contributor with an idHAL for an unauthenticated deposit', () => {
    const doc = documentWith([new Contribution(external(['idhals']), author)])
    const ability = abilityWithScopes(
      [unitScope],
      PermissionAction.deposit_hal_unauthenticated,
    )
    expect(
      eligibleDepositContributors(doc, ability, ['author']).map((c) => [
        c.person.uid,
        c.blockers,
      ]),
    ).toEqual([['p-ext', []]])
  })

  it('keeps a blocked internal contributor, who can still fix it', () => {
    const doc = documentWith([
      new Contribution(person('p-int', 'Internal', true), author),
    ])
    expect(
      eligibleDepositContributors(doc, abilityWithScopes([unitScope]), [
        'author',
      ]).map((c) => c.person.uid),
    ).toEqual(['p-int'])
  })
})
