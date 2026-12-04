/**
 * Values accepted by the `halStatus` column filter of the publications table.
 * Shared between the client (filter dropdown, request building) and the server
 * (Prisma where clause in DocumentDAO) so both sides agree on the wire format.
 */
export enum HalStatusFilterValue {
  InCollection = 'in_collection',
  OutOfCollection = 'out_of_collection',
  InModeration = 'in_moderation',
  ActionRequired = 'action_required',
  OutsideHal = 'outside_hal',
}

/**
 * HAL statuses covered by the "HAL deposit" tab. The tab restricts its filter
 * dropdown to these values and scopes its query to them.
 */
export const OUTSIDE_HAL_TAB_STATUSES: string[] = [
  HalStatusFilterValue.InModeration,
  HalStatusFilterValue.ActionRequired,
  HalStatusFilterValue.OutsideHal,
]

/** halStatus filter values whose where clause depends on the latest HAL deposit. */
const DEPOSIT_DEPENDENT_HAL_STATUSES: string[] = [
  HalStatusFilterValue.InModeration,
  HalStatusFilterValue.ActionRequired,
  HalStatusFilterValue.OutsideHal,
]

/** halStatus filter values whose result depends on the user's deposit right. */
const DEPOSIT_RIGHT_DEPENDENT_HAL_STATUSES: string[] = [
  HalStatusFilterValue.ActionRequired,
  HalStatusFilterValue.OutsideHal,
]

const selectedHalStatuses = (
  columnFilters: { id: string; value: unknown }[],
): string[] => {
  const halStatus = columnFilters.find((filter) => filter.id === 'halStatus')
  return Array.isArray(halStatus?.value)
    ? halStatus.value.filter(
        (value): value is string => typeof value === 'string',
      )
    : []
}

/** Whether the halStatus filter needs the latest HAL deposit of each document. */
export const halStatusFilterDependsOnDeposits = (
  columnFilters: { id: string; value: unknown }[],
): boolean =>
  selectedHalStatuses(columnFilters).some((value) =>
    DEPOSIT_DEPENDENT_HAL_STATUSES.includes(value),
  )

/** Whether the halStatus filter result changes with the user's deposit right. */
export const halStatusFilterDependsOnDepositRight = (
  columnFilters: { id: string; value: unknown }[],
): boolean =>
  selectedHalStatuses(columnFilters).some((value) =>
    DEPOSIT_RIGHT_DEPENDENT_HAL_STATUSES.includes(value),
  )
