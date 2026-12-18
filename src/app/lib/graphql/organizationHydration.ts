import { OrganizationCategory, OrganizationGenericType } from '@prisma/client'
import { OrganizationUnit } from '@/types/OrganizationUnit'
import { OrganizationUnitIdentifier } from '@/types/OrganizationUnitIdentifier'
import { organizationIdentifierTypeFromString } from '@/types/OrganizationUnitIdentifier'
import { Literal } from '@/types/Literal'
import { safeWebsiteUrl } from '@/utils/safeWebsiteUrl'

interface GraphLiteral {
  value: string
  language?: string | null
}

interface GraphIdentifier {
  type: string
  value: string
}

/** Shape of an OrganizationUnit node as returned by the graph GraphQL API */
export interface GraphOrganizationUnitNode {
  uid: string
  external?: boolean | null
  generic_type?: string | null
  national_type?: string | null
  hal_collection?: string | null
  website_address?: string[] | null
  types: string[]
  long_labels: GraphLiteral[]
  short_labels: GraphLiteral[]
  local_types?: GraphLiteral[]
  descriptions?: GraphLiteral[]
  identifiers: GraphIdentifier[]
}

/**
 * Concrete category from the Neo4j node labels. The graph does not expose
 * main_mission through GraphQL: the concrete unit type is only carried by
 * the labels (e.g. ["OrganizationUnit", "Unit", "ResearchUnit"]).
 */
const CATEGORY_BY_LABEL: Record<string, OrganizationCategory> = {
  ResearchUnit: OrganizationCategory.research_unit,
  SupportUnit: OrganizationCategory.support_unit,
  AdministrativeUnit: OrganizationCategory.administrative_unit,
  TeachingUnit: OrganizationCategory.teaching_unit,
  Institution: OrganizationCategory.institution,
  InstitutionSubdivision: OrganizationCategory.institution_subdivision,
  DoctoralSchool: OrganizationCategory.doctoral_school,
  UnitSubdivision: OrganizationCategory.unit_subdivision,
  Team: OrganizationCategory.team,
}

/** Fallback when no concrete label matches. A bare "unit" has no category. */
const CATEGORY_BY_GENERIC_TYPE: Record<string, OrganizationCategory> = {
  institution: OrganizationCategory.institution,
  institution_subdivision: OrganizationCategory.institution_subdivision,
  doctoral_school: OrganizationCategory.doctoral_school,
  unit_subdivision: OrganizationCategory.unit_subdivision,
  team: OrganizationCategory.team,
}

/**
 * Derive the concrete organization category of a graph node.
 * @param types - Neo4j labels of the node
 * @param genericType - the node's generic_type property
 * @returns the category, or null when it cannot be determined
 *          (a unit without mission label) — callers must log and skip.
 */
export const categoryFromGraphNode = (
  types: string[] | undefined,
  genericType: string | undefined | null,
): OrganizationCategory | null => {
  for (const label of types ?? []) {
    const category = CATEGORY_BY_LABEL[label]
    if (category) {
      return category
    }
  }
  return CATEGORY_BY_GENERIC_TYPE[genericType ?? ''] ?? null
}

const GENERIC_TYPE_BY_CATEGORY: Record<
  OrganizationCategory,
  OrganizationGenericType
> = {
  institution: OrganizationGenericType.institution,
  institution_subdivision: OrganizationGenericType.institution_subdivision,
  doctoral_school: OrganizationGenericType.doctoral_school,
  research_unit: OrganizationGenericType.unit,
  support_unit: OrganizationGenericType.unit,
  administrative_unit: OrganizationGenericType.unit,
  teaching_unit: OrganizationGenericType.unit,
  unit_subdivision: OrganizationGenericType.unit_subdivision,
  team: OrganizationGenericType.team,
}

export const genericTypeFromCategory = (
  category: OrganizationCategory,
): OrganizationGenericType => GENERIC_TYPE_BY_CATEGORY[category]

/**
 * Extract the HAL collection code from the value stored in the graph.
 * The graph stores the full collection URL (e.g. "https://hal.science/ERC"):
 * the code is its last path segment. A bare code is returned as is.
 * @returns the collection code, or null when the value is blank
 */
export const halCollectionCodeFromUrl = (
  value: string | null | undefined,
): string | null => {
  const trimmed = value?.trim()
  if (!trimmed) {
    return null
  }
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return trimmed
  }
  const segments = url.pathname.split('/').filter(Boolean)
  return segments.length > 0
    ? decodeURIComponent(segments[segments.length - 1])
    : null
}

/**
 * Pick the website kept by SoVisu+ from the graph's address list:
 * the first valid http(s) URL, credentials stripped.
 * @returns the URL, or null when no address is usable
 */
export const websiteUrlFromGraph = (
  addresses: string[] | null | undefined,
): string | null => {
  for (const address of addresses ?? []) {
    const url = safeWebsiteUrl(address)
    if (url) {
      return url.href
    }
  }
  return null
}

/**
 * Hydrate a graph node into a shallow OrganizationUnit (no relationships).
 * Returns null when the concrete category cannot be determined
 * (a unit node without mission label) — callers must skip the node.
 */
export const hydrateOrganizationNode = (
  node: GraphOrganizationUnitNode,
): OrganizationUnit | null => {
  const category = categoryFromGraphNode(node.types, node.generic_type)
  if (!category) {
    console.error(
      `Cannot determine category of organization ${node.uid} ` +
        `(labels: [${node.types?.join(', ') ?? ''}], generic_type: ${node.generic_type ?? 'unknown'}), skipping`,
    )
    return null
  }

  const identifiers = (node.identifiers ?? [])
    .map((identifier): OrganizationUnitIdentifier | null => {
      try {
        return {
          type: organizationIdentifierTypeFromString(identifier.type),
          value: identifier.value,
        }
      } catch {
        console.warn(
          `Unsupported organization identifier type for ${identifier.value}: ${identifier.type}`,
        )
        return null // Skip unsupported identifiers
      }
    })
    .filter((identifier) => identifier !== null)

  return new OrganizationUnit(
    node.uid,
    node.short_labels?.[0]?.value ?? null,
    (node.long_labels ?? []).map((label) =>
      Literal.fromObject({
        language: label.language ?? null,
        value: label.value,
      }),
    ),
    (node.descriptions ?? []).map((description) =>
      Literal.fromObject({
        language: description.language ?? null,
        value: description.value,
      }),
    ),
    category,
    genericTypeFromCategory(category),
    node.national_type ?? null,
    identifiers,
    null,
    node.external ?? false,
    (node.local_types ?? []).map((localType) =>
      Literal.fromObject({
        language: localType.language ?? null,
        value: localType.value,
      }),
    ),
    false,
    false,
    halCollectionCodeFromUrl(node.hal_collection),
    websiteUrlFromGraph(node.website_address),
  )
}
