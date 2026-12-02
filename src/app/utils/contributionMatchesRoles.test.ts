// Matching of a contribution's roles against a roles filter.
import { contributionMatchesRoles } from '@/utils/contributionMatchesRoles'

describe('contributionMatchesRoles', () => {
  it('matches every contribution when the filter is empty', () => {
    expect(contributionMatchesRoles(['funder'], [])).toBe(true)
  })

  it('matches a contribution having one of the filter roles', () => {
    expect(contributionMatchesRoles(['funder', 'author '], ['author'])).toBe(
      true,
    )
  })

  it('rejects a contribution having none of the filter roles', () => {
    expect(contributionMatchesRoles(['funder'], ['author'])).toBe(false)
  })

  it('rejects a contribution without role when the filter is set', () => {
    expect(contributionMatchesRoles([], ['author'])).toBe(false)
  })
})
