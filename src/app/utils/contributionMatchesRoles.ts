/**
 * Whether a contribution with these roles matches a roles filter (an empty
 * filter matches every contribution). Pure, usable on the server and in the
 * browser.
 */
export const contributionMatchesRoles = (
  roles: string[],
  filter: string[],
): boolean =>
  filter.length === 0 || roles.some((role) => filter.includes(role.trim()))
