// Client-side reading of the perspective roles filter and role matching.
import {
  contributionMatchesPerspectiveRoles,
  perspectiveRolesFilter,
} from '@/utils/perspectiveRolesFilter'

describe('perspectiveRolesFilter (client)', () => {
  const savedProcessEnv = process.env.NEXT_PUBLIC_PERSPECTIVE_ROLES_FILTER
  const savedWindowEnv = window.env

  beforeEach(() => {
    // In the browser the variable is not bundled, only injected at runtime
    delete (process.env as Partial<NodeJS.ProcessEnv>)
      .NEXT_PUBLIC_PERSPECTIVE_ROLES_FILTER
  })

  afterEach(() => {
    if (savedProcessEnv !== undefined) {
      process.env.NEXT_PUBLIC_PERSPECTIVE_ROLES_FILTER = savedProcessEnv
    }
    window.env = savedWindowEnv
  })

  it('reads the filter injected in window.env, trimming the roles', () => {
    window.env = {
      NEXT_PUBLIC_PERSPECTIVE_ROLES_FILTER: '["author ","editor "]',
    }
    expect(perspectiveRolesFilter()).toEqual(['author', 'editor'])
  })

  it('returns an empty filter when the variable is not injected', () => {
    window.env = {}
    expect(perspectiveRolesFilter()).toEqual([])
  })
})

describe('contributionMatchesPerspectiveRoles', () => {
  it('matches every contribution when the filter is empty', () => {
    expect(contributionMatchesPerspectiveRoles(['thesis advisor'], [])).toBe(
      true,
    )
  })

  it('matches a contribution having one of the filter roles', () => {
    expect(
      contributionMatchesPerspectiveRoles(
        ['thesis advisor', 'author '],
        ['author'],
      ),
    ).toBe(true)
  })

  it('rejects a contribution having none of the filter roles', () => {
    expect(
      contributionMatchesPerspectiveRoles(['thesis advisor'], ['author']),
    ).toBe(false)
  })
})
