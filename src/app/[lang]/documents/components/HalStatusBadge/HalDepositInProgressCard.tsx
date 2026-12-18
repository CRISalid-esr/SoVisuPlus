'use client'

import React from 'react'
import {
  Box,
  Button,
  Card,
  CardContent,
  CardHeader,
  Divider,
  IconButton,
  Stack,
  Typography,
} from '@mui/material'
import { useTheme } from '@mui/material/styles'
import { Trans } from '@lingui/react/macro'
import { Close, OpenInNew } from '@mui/icons-material'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

// Card of a HAL deposit not published yet (in moderation or awaiting an action), linking to its follow-up tab
export type HalDepositInProgressCardProps = {
  title: string
  titleColor: string
  message: React.ReactNode
  onClose: () => void
  documentUid: string | null
}

const HalDepositInProgressCard = ({
  title,
  titleColor,
  message,
  onClose,
  documentUid,
}: HalDepositInProgressCardProps) => {
  const theme = useTheme()
  const router = useRouter()
  const pathname = usePathname()
  const lang = pathname.split('/')[1]
  const searchParams = useSearchParams()

  const navigateToDepositPage = () => {
    if (documentUid) {
      const params = new URLSearchParams(searchParams?.toString())
      params.set('tab', 'add_in_hal')
      router.push(`/${lang}/documents/${documentUid}?${params.toString()}`)
    }
  }

  return (
    <Card
      sx={{
        borderRadius: 1,
        boxShadow: 1,
        display: 'flex',
        flexDirection: 'column',
        width: '320px',
        padding: theme.spacing(1),
      }}
    >
      <CardHeader
        title={
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <Typography
              align='center'
              sx={{
                fontSize: '14px',
                fontWeight: 700,
                lineHeight: 1.25,
                color: titleColor,
              }}
            >
              {title}
            </Typography>
            <IconButton onClick={onClose}>
              <Close fontSize='small' />
            </IconButton>
          </Box>
        }
      />
      <Divider />
      <CardContent>
        <Stack alignItems='center' spacing={theme.spacing(2)}>
          <Typography sx={{ fontSize: '12px', wordBreak: 'break-word' }}>
            {message}
          </Typography>
          <Button
            variant={'contained'}
            sx={{ fontSize: '12px', wordBreak: 'break-word' }}
            onClick={navigateToDepositPage}
            startIcon={<OpenInNew />}
          >
            <Trans>
              documents_page_hal_status_badge_deposit_tooltip_card_see_deposit_button
            </Trans>
          </Button>
        </Stack>
      </CardContent>
    </Card>
  )
}
export default HalDepositInProgressCard
