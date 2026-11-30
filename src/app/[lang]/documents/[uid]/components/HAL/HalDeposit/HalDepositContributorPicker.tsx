'use client'

// Shown in the HAL deposit tab on a structure perspective: a deposit is made on
// behalf of a person, so the user picks one of the eligible contributors.
// What will block the deposit form on their perspective is shown next to them.
import { Trans } from '@lingui/react/macro'
import { Alert, List, ListItemButton, Typography } from '@mui/material'
import type { Person } from '@/types/Person'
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

export function HalDepositContributorPicker({
  contributors,
  lang,
  onSelect,
}: {
  contributors: EligibleDepositContributor[]
  lang: ExtendedLanguageCode
  onSelect: (contributor: Person) => void
}) {
  if (contributors.length === 0) {
    return (
      <Alert severity='warning'>
        <Trans>hal_deposit_structure_no_eligible_contributor</Trans>
      </Alert>
    )
  }

  return (
    <>
      <Alert severity='info'>
        <Trans>hal_deposit_structure_select_contributor</Trans>
      </Alert>
      {/* Names and messages form two columns, so the messages line up */}
      <List
        sx={{
          display: 'grid',
          gridTemplateColumns: 'max-content 1fr',
          columnGap: 4,
        }}
      >
        {contributors.map(({ person, blockers }) => (
          <ListItemButton
            key={person.uid}
            onClick={() => onSelect(person)}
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
          </ListItemButton>
        ))}
      </List>
    </>
  )
}
