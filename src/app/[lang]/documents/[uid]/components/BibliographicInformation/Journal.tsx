import { t } from '@lingui/core/macro'
import { Trans } from '@lingui/react/macro'
import { useState } from 'react'
import useStore from '@/stores/global_store'
import {
  Box,
  Button,
  Card,
  CardContent,
  ClickAwayListener,
  Grow,
  Link,
  Popper,
  Typography,
} from '@mui/material'
import { useTheme } from '@mui/material/styles'

const Journal = () => {
  const [titleEl, setTitleEl] = useState<HTMLButtonElement | null>(null)
  const [isPopperOpen, setIsPopperOpen] = useState(false)
  const theme = useTheme()

  const { selectedDocument = null } = useStore((state) => state.document)
  const journal = selectedDocument?.journal
  const title = journal?.title

  const handleClick = () => {
    setIsPopperOpen(!isPopperOpen)
  }

  const handleClickAway = () => {
    setIsPopperOpen(false)
  }

  return (
    title && (
      <ClickAwayListener onClickAway={handleClickAway}>
        <Box>
          <Button
            variant='text'
            ref={setTitleEl}
            onClick={handleClick}
            sx={{ p: 0 }}
          >
            {title}
          </Button>

          <Popper
            open={isPopperOpen}
            anchorEl={titleEl}
            placement='bottom-start'
            transition
            disablePortal
            sx={{
              zIndex: 1,
            }}
          >
            {({ TransitionProps }) => (
              <Grow {...TransitionProps} timeout={200}>
                <Card>
                  <CardContent>
                    <Typography
                      gutterBottom
                      variant='h6'
                      sx={{ color: theme.palette.primary.main }}
                    >
                      {title}
                    </Typography>
                    <Typography
                      sx={{ fontWeight: theme.typography.fontWeightBold }}
                    >
                      <Trans id='document_details_page_journal_issn'>
                        <Link
                          href={`https://portal.issn.org/resource/ISSN/${journal.issnL}`}
                          target='_blank'
                          rel='noopener noreferrer'
                        >
                          {journal.issnL}
                        </Link>
                      </Trans>
                    </Typography>
                    <Typography
                      sx={{ fontWeight: theme.typography.fontWeightBold }}
                    >
                      <Trans id='document_details_page_journal_source_type'>
                        {t`document_details_page_journal_journal`}
                      </Trans>
                    </Typography>
                    <Typography
                      sx={{ fontWeight: theme.typography.fontWeightBold }}
                    >
                      <Trans id='document_details_page_journal_publisher'>
                        {journal.publisher}
                      </Trans>
                    </Typography>
                  </CardContent>
                </Card>
              </Grow>
            )}
          </Popper>
        </Box>
      </ClickAwayListener>
    )
  )
}
export default Journal
