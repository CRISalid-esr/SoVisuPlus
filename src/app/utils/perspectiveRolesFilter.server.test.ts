/**
 * @jest-environment node
 */
// Server-side reading of the perspective roles filter.
import { perspectiveRolesFilter } from '@/utils/perspectiveRolesFilter'

describe('perspectiveRolesFilter (server)', () => {
  const saved = process.env.NEXT_PUBLIC_PERSPECTIVE_ROLES_FILTER

  afterEach(() => {
    process.env.NEXT_PUBLIC_PERSPECTIVE_ROLES_FILTER = saved
  })

  it('reads the filter from process.env, trimming the roles', () => {
    process.env.NEXT_PUBLIC_PERSPECTIVE_ROLES_FILTER = '["author ","editor "]'
    expect(perspectiveRolesFilter()).toEqual(['author', 'editor'])
  })

  it('returns an empty filter when the variable is unset', () => {
    process.env.NEXT_PUBLIC_PERSPECTIVE_ROLES_FILTER = ''
    expect(perspectiveRolesFilter()).toEqual([])
  })
})
