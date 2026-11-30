import { parseStrArrayEnvVar } from '@/utils/parseStrArrayEnvVar'
import { getRuntimeEnv } from '@/utils/runtimeEnv'

/**
 * Contribution roles linking a publication to a perspective
 * (NEXT_PUBLIC_PERSPECTIVE_ROLES_FILTER), readable on the server and in the
 * browser so both apply the same rule. Empty means no filtering.
 * In the browser, the variable is not bundled: it falls back to the value
 * injected at runtime by EnvInjector.
 */
export const perspectiveRolesFilter = (): string[] =>
  parseStrArrayEnvVar(
    process.env.NEXT_PUBLIC_PERSPECTIVE_ROLES_FILTER ??
      getRuntimeEnv().NEXT_PUBLIC_PERSPECTIVE_ROLES_FILTER,
  )

/** Whether a contribution with these roles links its person to the publication. */
export const contributionMatchesPerspectiveRoles = (
  roles: string[],
  filter: string[],
): boolean =>
  filter.length === 0 || roles.some((role) => filter.includes(role.trim()))
