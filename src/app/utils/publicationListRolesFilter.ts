import { parseStrArrayEnvVar } from '@/utils/parseStrArrayEnvVar'
import { getRuntimeEnv } from '@/utils/runtimeEnv'

/**
 * Client-side only: contribution roles a contributor must hold to be shown on
 * a publication (NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER). The variable is
 * not bundled, so it falls back to the value injected at runtime by
 * EnvInjector. Empty means no filtering. Server code reads process.env
 * directly.
 */
export const publicationListRolesFilter = (): string[] =>
  parseStrArrayEnvVar(
    process.env.NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER ??
      getRuntimeEnv().NEXT_PUBLIC_PUBLICATION_LIST_ROLES_FILTER,
  )
