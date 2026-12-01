'use client'

// "On behalf of" field of the HAL deposit form, shown on a structure
// perspective: SWORD deposits on behalf of a person, so the user picks one of
// the eligible contributors. Contributors the deposit would be blocked for are
// disabled, with the reason next to their name.
import { t } from '@lingui/core/macro'
import { Trans } from '@lingui/react/macro'
import {
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Typography,
} from '@mui/material'
import { ExtendedLanguageCode } from '@/types/ExtendLanguageCode'
import type { PersonDepositBlocker } from './halDepositGates'
import type { EligibleDepositContributor } from './eligibleDepositContributors'

// Authenticating with HAL stores both the idHAL and the HAL login, so a
// missing login is the only message shown when both are missing.
const BlockerMessage = ({ blockers }: { blockers: PersonDepositBlocker[] }) => {
  if (blockers.includes('missing_hal_login')) {
    return <Trans>hal_deposit_structure_blocker_missing_hal_login</Trans>
  }
  if (blockers.includes('missing_idhal')) {
    return <Trans>hal_deposit_structure_blocker_missing_idhal</Trans>
  }
  return null
}

const LABEL_ID = 'hal-deposit-on-behalf-of-label'

export function OnBehalfOfField({
  contributors,
  value,
  onChange,
  lang,
}: {
  contributors: EligibleDepositContributor[]
  value: string | null
  onChange: (personUid: string) => void
  lang: ExtendedLanguageCode
}) {
  const label = `${t`hal_deposit_field_on_behalf_of`} *`
  return (
    <FormControl fullWidth sx={{ mb: 2 }}>
      <InputLabel id={LABEL_ID}>{label}</InputLabel>
      <Select
        labelId={LABEL_ID}
        value={value ?? ''}
        label={label}
        onChange={(e) => onChange(e.target.value)}
        renderValue={(uid) =>
          contributors
            .find((c) => c.person.uid === uid)
            ?.person.getDisplayName(lang) ?? ''
        }
        MenuProps={{
          MenuListProps: {
            // Names and messages form two columns, so the messages line up
            sx: {
              display: 'grid',
              gridTemplateColumns: 'max-content 1fr',
              columnGap: 4,
            },
          },
        }}
      >
        {contributors.map(({ person, blockers }) => (
          <MenuItem
            key={person.uid}
            value={person.uid}
            disabled={blockers.length > 0}
            sx={{
              display: 'grid',
              gridColumn: '1 / -1',
              gridTemplateColumns: 'subgrid',
            }}
          >
            <Typography>{person.getDisplayName(lang)}</Typography>
            <Typography
              variant='body2'
              color='text.secondary'
              sx={{ fontStyle: 'italic', alignSelf: 'center' }}
            >
              <BlockerMessage blockers={blockers} />
            </Typography>
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  )
}
