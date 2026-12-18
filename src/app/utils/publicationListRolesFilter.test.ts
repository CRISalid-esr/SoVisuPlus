// Client-side reading of the publication list roles filter.
import { publicationListRolesFilter } from '@/utils/publicationListRolesFilter'

describe('publicationListRolesFilter', () => {
  const savedProcessEnv = process.env.NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER
  const savedWindowEnv = window.env

  beforeEach(() => {
    // In the browser the variable is not bundled, only injected at runtime
    delete (process.env as Partial<NodeJS.ProcessEnv>)
      .NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER
  })

  afterEach(() => {
    if (savedProcessEnv !== undefined) {
      process.env.NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER = savedProcessEnv
    }
    window.env = savedWindowEnv
  })

  it('reads the filter injected in window.env, trimming the roles', () => {
    window.env = {
      NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER: '["author ","editor "]',
    }
    expect(publicationListRolesFilter()).toEqual(['author', 'editor'])
  })

  it('returns an empty filter when the variable is not injected', () => {
    window.env = {}
    expect(publicationListRolesFilter()).toEqual([])
  })
})
