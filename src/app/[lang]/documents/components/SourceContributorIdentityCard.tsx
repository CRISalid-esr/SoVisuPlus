'use client'

import React from 'react'
import { Box, Card, CardContent, Stack, Typography } from '@mui/material'
import { useTheme } from '@mui/material/styles'

import { SourceContribution } from '@/types/SourceContribution'

const initialsFromDisplayName = (displayName: string): string => {
  const parts = displayName.trim().split(/\s+/).filter(Boolean)
  const initials = parts.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '')
  return initials.join('') || 'N/C'
}

const SourceContributorIdentityCard = ({
  contributor,
}: {
  contributor: SourceContribution
}) => {
  const person = contributor.person
  const theme = useTheme()
  const displayName = person.name

  return (
    <Card
      sx={{
        borderRadius: 1,
        boxShadow: 1,
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <CardContent sx={{ flex: 1, display: 'flex', py: 3 }}>
        <Stack
          alignItems='center'
          justifyContent='space-between'
          sx={{ flex: 1 }}
        >
          <Stack spacing={2.2} alignItems='center' sx={{ width: '100%' }}>
            <Box
              sx={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                bgcolor: theme.palette.primary.main,
                color: theme.palette.primary.contrastText,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: theme.utils.pxToRem(22),
                userSelect: 'none',
                mb: 0.5,
              }}
            >
              {initialsFromDisplayName(displayName)}
            </Box>

            <Typography
              align='center'
              sx={{ fontWeight: 700, lineHeight: 1.25 }}
            >
              {displayName || 'N/C'}
            </Typography>
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  )
}
export default SourceContributorIdentityCard
