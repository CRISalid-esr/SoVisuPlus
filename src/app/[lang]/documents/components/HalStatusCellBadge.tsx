import { t } from '@lingui/core/macro'
import { Chip, ChipProps, ClickAwayListener, Tooltip } from '@mui/material'
import OutsideHalCard from '@/app/[lang]/documents/components/HalStatusBadge/OutsideHalCard'
import { HalDepositStatus, HalSubmitType } from '@prisma/client'
import OutsideHalMissingIdCard from '@/app/[lang]/documents/components/HalStatusBadge/OutsideHalMissingIdCard'
import HalDepositInProgressCard from '@/app/[lang]/documents/components/HalStatusBadge/HalDepositInProgressCard'
import HalStatusHint from '@/app/[lang]/documents/components/HalStatusBadge/HalStatusHint'
import useStore from '@/stores/global_store'
import React, { useState } from 'react'

export enum HalStatusCellType {
  InCollection = 'InCollection',
  OutOfCollection = 'OutOfCollection',
  InModeration = 'InModeration',
  ActionRequired = 'ActionRequired',
  OutsideHal = 'OutsideHal',
  OutsideHalMissingId = 'OutsideHalMissingId',
}

const multilineChipSx = {
  height: 'auto',
  padding: '.1875rem 0',
  '& .MuiChip-label': {
    display: 'block',
    whiteSpace: 'normal',
  },
}

const ACTION_REQUIRED_TEXT_COLOR = 'rgba(0, 0, 0, 0.87)'

const actionRequiredChipSx = {
  backgroundColor: 'warningYellow',
  color: ACTION_REQUIRED_TEXT_COLOR,
}

const cardTooltipSlotProps = {
  tooltip: {
    sx: {
      backgroundColor: 'transparent',
      padding: 0,
      border: 'none',
    },
  },
}

/** What the user may do on the current perspective, gating the card actions. */
export type HalActionRights = {
  canDeposit: boolean
  canEditIdentifiers: boolean
}

const NO_RIGHTS: HalActionRights = {
  canDeposit: false,
  canEditIdentifiers: false,
}

// Props shared by every badge; each variant only declares what it uses
type CommonBadgeProps = {
  rights?: HalActionRights
  // Rendered in the filter dropdown: one line, no hint and no card
  isSingleLine?: boolean
}

export type HalStatusCellBadgeProps = CommonBadgeProps &
  (
    | {
        type: HalStatusCellType.InCollection | HalStatusCellType.OutOfCollection
        icon?: React.ReactElement | null
        // In collection: the perspective's collections holding the document;
        // out of collection: all the perspective's collections
        acronyms: string[]
        halSubmitType: HalSubmitType | null
      }
    | {
        type: HalStatusCellType.InModeration | HalStatusCellType.ActionRequired
        halDepositStatus?: HalDepositStatus | null
        documentUid: string | null
      }
    | {
        type: HalStatusCellType.OutsideHal
        documentUid: string | null
      }
    | {
        type: HalStatusCellType.OutsideHalMissingId
      }
  )

type BadgeProps = {
  label: string
  color: ChipProps['color']
  sx?: ChipProps['sx']
  icon?: React.ReactElement | null
  isSingleLine?: boolean
  hint: React.ReactNode
  // No card for the in-HAL badges: the hint is enough and the HAL link is in the Sources column
  canOpenCard?: boolean
  card?: (onClose: () => void) => React.ReactNode
}

/**
 * Chip showing an explanatory tooltip on hover for every user, and opening a
 * detailed card on click when it has one and the user may act on it.
 */
const Badge = ({
  label,
  color,
  sx,
  icon,
  isSingleLine,
  hint,
  canOpenCard = false,
  card,
}: BadgeProps) => {
  const [cardOpen, setCardOpen] = useState<boolean>(false)
  const [hintOpen, setHintOpen] = useState<boolean>(false)
  const clickable = canOpenCard && !!card && !isSingleLine
  const closeCard = () => setCardOpen(false)

  const chip = (
    <Chip
      sx={[
        ...(isSingleLine ? [] : [multilineChipSx]),
        ...(Array.isArray(sx) ? sx : sx ? [sx] : []),
      ]}
      {...(icon && { icon })}
      label={label}
      size='small'
      color={color}
      onClick={clickable ? () => setCardOpen(!cardOpen) : undefined}
      // A chip without onClick is not focusable: make the hint reachable by keyboard
      {...(!clickable && !isSingleLine && { tabIndex: 0 })}
    />
  )

  if (isSingleLine) return chip

  // A single tooltip shows the card while it is open, the hint otherwise
  // (nesting two tooltips makes MUI warn about the child's title prop)
  return (
    <ClickAwayListener onClickAway={closeCard}>
      <Tooltip
        title={cardOpen && card ? card(closeCard) : hint}
        open={cardOpen || hintOpen}
        onOpen={() => setHintOpen(true)}
        onClose={() => setHintOpen(false)}
        {...(cardOpen && { slotProps: cardTooltipSlotProps })}
      >
        {chip}
      </Tooltip>
    </ClickAwayListener>
  )
}

const HalStatusCellBadge = (props: HalStatusCellBadgeProps) => {
  const { isSingleLine, rights = NO_RIGHTS } = props
  const { ownPerspective } = useStore((state) => state.user)
  const { canDeposit, canEditIdentifiers } = rights
  const outsideHalLabel = t`documents_page_hal_status_outside_hal`
  const inCollectionLabel = t`documents_page_hal_status_in_hal_in_collection`
  // The filter dropdown keeps the longer label, the table cell the short one
  const outOfCollectionLabel = isSingleLine
    ? t`documents_page_hal_status_in_hal_out_of_collection_filter`
    : t`documents_page_hal_status_in_hal_out_of_collection`

  switch (props.type) {
    case HalStatusCellType.OutsideHalMissingId:
      return (
        <Badge
          label={outsideHalLabel}
          color='error'
          isSingleLine={isSingleLine}
          hint={<HalStatusHint kind='outside_hal' />}
          canOpenCard={canEditIdentifiers}
          card={(onClose) => (
            <OutsideHalMissingIdCard
              onClose={onClose}
              ownPerspective={ownPerspective}
            />
          )}
        />
      )

    case HalStatusCellType.OutsideHal: {
      const { documentUid } = props
      return (
        <Badge
          label={outsideHalLabel}
          color='error'
          isSingleLine={isSingleLine}
          hint={<HalStatusHint kind='outside_hal' />}
          canOpenCard={canDeposit || canEditIdentifiers}
          card={(onClose) => (
            <OutsideHalCard
              onClose={onClose}
              documentUid={documentUid}
              ownPerspective={ownPerspective}
              canDeposit={canDeposit}
              canEditIdentifiers={canEditIdentifiers}
            />
          )}
        />
      )
    }

    case HalStatusCellType.InModeration: {
      const { documentUid } = props
      const label = t`documents_page_hal_status_in_moderation`
      const hint = <HalStatusHint kind='in_moderation' />
      return (
        <Badge
          label={label}
          color='warning'
          isSingleLine={isSingleLine}
          hint={hint}
          canOpenCard={canDeposit}
          card={(onClose) => (
            <HalDepositInProgressCard
              title={label}
              titleColor='warning.main'
              message={hint}
              onClose={onClose}
              documentUid={documentUid}
            />
          )}
        />
      )
    }

    case HalStatusCellType.ActionRequired: {
      const { documentUid, halDepositStatus } = props
      const label = t`documents_page_hal_status_action_required`
      const hint = (
        <HalStatusHint
          kind={
            halDepositStatus === HalDepositStatus.error
              ? 'deposit_error'
              : 'action_required'
          }
        />
      )
      return (
        <Badge
          label={label}
          color='default'
          sx={actionRequiredChipSx}
          isSingleLine={isSingleLine}
          hint={hint}
          canOpenCard={canDeposit}
          card={(onClose) => (
            <HalDepositInProgressCard
              title={label}
              titleColor={ACTION_REQUIRED_TEXT_COLOR}
              message={hint}
              onClose={onClose}
              documentUid={documentUid}
            />
          )}
        />
      )
    }

    case HalStatusCellType.InCollection:
    case HalStatusCellType.OutOfCollection: {
      const { icon, acronyms, halSubmitType } = props
      const isOutOfCollection = props.type === HalStatusCellType.OutOfCollection
      return (
        <Badge
          label={isOutOfCollection ? outOfCollectionLabel : inCollectionLabel}
          // Green: in a collection of the perspective. Blue: outside of them
          color={isOutOfCollection ? 'info' : 'success'}
          icon={icon}
          isSingleLine={isSingleLine}
          hint={
            <HalStatusHint
              kind={isOutOfCollection ? 'out_of_collection' : 'in_collection'}
              halSubmitType={halSubmitType}
              acronyms={acronyms}
            />
          }
        />
      )
    }
  }
}
export default HalStatusCellBadge
