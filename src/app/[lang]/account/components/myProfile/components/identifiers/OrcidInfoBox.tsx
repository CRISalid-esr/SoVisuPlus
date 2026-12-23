'use client'

import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Chip,
  CircularProgress,
  List,
  ListItem,
  Typography,
} from '@mui/material'
import ExpandMoreIcon from '@mui/icons-material/ExpandMore'
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined'
import { useEffect, useRef, useState } from 'react'
import { Trans } from '@lingui/react/macro'
import { OrcidPersonData } from '@/lib/services/OrcidPublicClient'

type LoadState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'loaded'; data: OrcidPersonPreview }
  | { status: 'not_found' }
  | { status: 'error' }

/** Preview response: the profile, plus whether another person holds it. */
type OrcidPersonPreview = OrcidPersonData & { usedByAnotherPerson?: boolean }

type OrcidInfoBoxProps = {
  orcid: string
  /** Person the ORCID is added to; enables the "used by another person" check. */
  personUid?: string
  forceOpen?: boolean
  onReady?: () => void // called when data loaded or not found (ready for user decision)
}

// The user may save once the identifier is known to be free, unknown or unverifiable
const isReady = (state: LoadState): boolean =>
  state.status === 'not_found' ||
  (state.status === 'loaded' && !state.data.usedByAnotherPerson)

/**
 * ORCID public-profile preview for the manual ORCID confirmation flow — the
 * ORCID counterpart of IdRefInfoBox / HalInfoBox. Fetches /api/orcid/person and
 * shows the matched person's identity so the editor can confirm before adding.
 */
const OrcidInfoBox = ({
  orcid,
  personUid,
  forceOpen = false,
  onReady,
}: OrcidInfoBoxProps) => {
  const [expanded, setExpanded] = useState(forceOpen)
  // Forced open: the preview is fetched on mount, so it starts loading
  const [state, setState] = useState<LoadState>(
    forceOpen ? { status: 'loading' } : { status: 'idle' },
  )
  const loadedRef = useRef<string | null>(null)

  const fetchPreview = async (id: string): Promise<LoadState> => {
    try {
      const query = personUid ? `?${new URLSearchParams({ personUid })}` : ''
      const res = await fetch(
        `/api/orcid/person/${encodeURIComponent(id)}${query}`,
      )
      if (res.status === 404) {
        return { status: 'not_found' }
      }
      if (!res.ok) {
        return { status: 'error' }
      }
      const data: OrcidPersonPreview = await res.json()
      return { status: 'loaded', data }
    } catch {
      return { status: 'error' }
    }
  }

  const load = (id: string) => {
    if (loadedRef.current === id) return
    loadedRef.current = id
    fetchPreview(id).then((fetched) => {
      setState(fetched)
      if (isReady(fetched)) onReady?.()
    })
  }

  useEffect(() => {
    if (forceOpen) {
      load(orcid)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forceOpen, orcid])

  const handleChange = (_: React.SyntheticEvent, isExpanded: boolean) => {
    if (forceOpen) return
    setExpanded(isExpanded)
    if (!isExpanded || loadedRef.current === orcid) return
    setState({ status: 'loading' })
    load(orcid)
  }

  const displayName = (d: OrcidPersonData) => {
    const full = `${d.givenNames ?? ''} ${d.familyName ?? ''}`.trim()
    return full || d.creditName || ''
  }

  return (
    <Accordion
      expanded={expanded}
      onChange={handleChange}
      disableGutters
      elevation={0}
      sx={{
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 2,
        '&:before': { display: 'none' },
        '&.Mui-expanded': { borderColor: 'primary.light' },
      }}
    >
      <AccordionSummary
        expandIcon={forceOpen ? null : <ExpandMoreIcon />}
        sx={{ minHeight: 48, px: 2 }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <InfoOutlinedIcon fontSize='small' color='primary' />
          <Typography variant='subtitle2' fontWeight='bold'>
            <Trans>orcid_info_box_title</Trans>
          </Typography>
          {state.status === 'loading' && (
            <CircularProgress size={14} thickness={5} />
          )}
        </Box>
      </AccordionSummary>

      <AccordionDetails sx={{ px: 2, pb: 2, pt: 0 }}>
        {state.status === 'loading' && (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}>
            <CircularProgress size={32} />
          </Box>
        )}

        {state.status === 'not_found' && (
          <Typography variant='body2' color='text.secondary' fontStyle='italic'>
            <Trans>orcid_info_box_not_found</Trans>
          </Typography>
        )}

        {state.status === 'error' && (
          <Typography variant='body2' color='error'>
            <Trans>orcid_info_box_error</Trans>
          </Typography>
        )}

        {state.status === 'loaded' && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            {state.data.usedByAnotherPerson && (
              <Alert severity='warning'>
                <Trans>orcid_info_box_used_by_another_person</Trans>
              </Alert>
            )}
            <Typography variant='body1' fontWeight='medium'>
              {displayName(state.data)}
            </Typography>

            {state.data.otherNames.length > 0 && (
              <Box>
                <Typography
                  variant='caption'
                  color='text.secondary'
                  fontWeight='bold'
                  textTransform='uppercase'
                >
                  <Trans>orcid_info_box_other_names</Trans>
                </Typography>
                <Box
                  sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.5 }}
                >
                  {state.data.otherNames.map((n, i) => (
                    <Chip key={i} label={n} size='small' variant='outlined' />
                  ))}
                </Box>
              </Box>
            )}

            {state.data.affiliations.length > 0 && (
              <Box>
                <Typography
                  variant='caption'
                  color='text.secondary'
                  fontWeight='bold'
                  textTransform='uppercase'
                >
                  <Trans>orcid_info_box_affiliations</Trans>
                </Typography>
                <List dense disablePadding sx={{ mt: 0.5 }}>
                  {state.data.affiliations.map((aff, i) => (
                    <ListItem key={i} disablePadding sx={{ pb: 0.5 }}>
                      <Typography variant='body2' color='text.secondary'>
                        {aff}
                      </Typography>
                    </ListItem>
                  ))}
                </List>
              </Box>
            )}
          </Box>
        )}
      </AccordionDetails>
    </Accordion>
  )
}

export default OrcidInfoBox
