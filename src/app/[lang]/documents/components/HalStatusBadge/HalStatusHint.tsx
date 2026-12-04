'use client'

import { t } from '@lingui/core/macro'
import { Trans as TransById } from '@lingui/react'
import { HalSubmitType } from '@prisma/client'
import { joinWithConjunction } from '@/utils/joinWithConjunction'

// Explains the meaning of a HAL status badge, shown on hover whatever the perspective
export type HalStatusHintProps =
  | {
      kind:
        'outside_hal' | 'in_moderation' | 'action_required' | 'deposit_error'
    }
  | {
      kind: 'in_collection' | 'out_of_collection'
      halSubmitType: HalSubmitType | null
      acronyms: string[]
    }

const HalStatusHint = (props: HalStatusHintProps) => {
  switch (props.kind) {
    case 'outside_hal':
      return <TransById id='documents_page_hal_status_hint_outside_hal' />
    case 'in_moderation':
      return <TransById id='documents_page_hal_status_hint_in_moderation' />
    case 'action_required':
      return <TransById id='documents_page_hal_status_hint_action_required' />
    case 'deposit_error':
      return <TransById id='documents_page_hal_status_hint_deposit_error' />
  }

  const values = {
    halSubmitType: props.halSubmitType ?? 'other',
    count: props.acronyms.length,
    acronyms: joinWithConjunction(props.acronyms, t`list_conjunction_and`),
  }

  if (props.acronyms.length === 0) {
    return (
      <TransById
        id='documents_page_hal_status_hint_unknown_collection'
        values={values}
      />
    )
  }

  return props.kind === 'in_collection' ? (
    <TransById
      id='documents_page_hal_status_hint_in_collection'
      values={values}
    />
  ) : (
    <TransById
      id='documents_page_hal_status_hint_out_of_collection'
      values={values}
    />
  )
}

export default HalStatusHint
