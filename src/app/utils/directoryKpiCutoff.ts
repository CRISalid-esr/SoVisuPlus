/** Number of months covered by the research-structures directory KPIs. */
export const DIRECTORY_KPI_MONTHS = 24

/**
 * Start of the period covered by the directory KPIs (UTC midnight), shared by
 * the server computing the KPIs and the links opening the matching
 * publications list.
 */
export const directoryKpiCutoff = (now: Date = new Date()): Date =>
  new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth() - DIRECTORY_KPI_MONTHS,
      now.getUTCDate(),
    ),
  )
