import {
  Autocomplete,
  Box,
  Button,
  Divider,
  Icon,
  InputAdornment,
  Link,
  Pagination,
  Snackbar,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import { useEffect, useMemo, useState } from 'react'
import { Add, InfoOutlined, Search } from '@mui/icons-material'
import {
  SuggestResponse,
  SuggestResponseSchema,
} from '@/lib/services/VocabSearchClient'
import { Vocab } from '@/types/Vocab'
import Image from 'next/image'
import { VOCABS } from '@/lib/services/Vocabs'
import { Trans, useLingui } from '@lingui/react'
import { defineMessage } from '@lingui/core/macro'
import { MessageDescriptor } from '@lingui/core'
import { Concept } from '@/types/Concept'
import { Literal } from '@/types/Literal'
import useStore from '@/stores/global_store'
import DOMPurify from 'dompurify'
import { useSession } from 'next-auth/react'
import { abilityFromAuthzContext } from '@/app/auth/ability'
import { PermissionAction } from '@/types/Permission'

export type SuggestedKeyword = {
  concept: Concept
  num: string
  text: string
  vocab: string
  highlight: string | null
}

export type SuggestedKeywordsData = {
  items: SuggestedKeyword[]
  total: number
  vocab: string
}

const getData = async (
  value: string,
  vocab: string,
  offset: number,
): Promise<SuggestedKeywordsData> => {
  const response = await fetch(
    '/api/vocabs' +
      '?q=' +
      value +
      '&limit=5' +
      '&offset=' +
      offset +
      '&vocabs=' +
      vocab +
      '&highlight=true',
  )
  if (response.ok) {
    const json: SuggestResponse = SuggestResponseSchema.parse(
      await response.json(),
    )
    return {
      total: json.total,
      vocab: vocab.toUpperCase(),
      items: json.items
        .map((item) =>
          item.best_label
            ? Object.assign(
                { num: Vocab.iriToIdentifier(item.iri, item.scheme) },
                {
                  text: item.best_label?.text,
                  highlight: item.best_label?.highlight,
                  vocab: item.scheme,
                },
                {
                  concept: new Concept(
                    item.iri,
                    item.pref
                      ? item.pref.map((label) =>
                          Literal.fromObject({
                            value: label.text,
                            language: label.lang,
                          }),
                        )
                      : [],
                    item.alt
                      ? item.alt.map((label) =>
                          Literal.fromObject({
                            value: label.text,
                            language: label.lang,
                          }),
                        )
                      : [],
                    item.iri,
                  ),
                },
              )
            : undefined,
        )
        .filter((item) => item != undefined),
    }
  } else {
    throw new Error(
      'Failed while fetching keywords suggestion : ' + response.statusText,
    )
  }
}

const fetchWrapper = async (
  value: string,
  vocabs = Vocab.getVocabs(),
): Promise<SuggestedKeywordsData[]> => {
  if (value && vocabs) {
    const results = await Promise.all(
      vocabs.map((vocab) => getData(value, vocab, 0)),
    )
    return results.flat()
  } else {
    return []
  }
}

export type KeywordSearchAutocompleteProps = {
  fetchKeywords?: (
    value: string,
    vocabs?: string[],
  ) => Promise<SuggestedKeywordsData[]>
  selectedVocabs?: string[]
}

const KeywordSearchAutocomplete = ({
  fetchKeywords = fetchWrapper,
  selectedVocabs,
}: KeywordSearchAutocompleteProps) => {
  const { _ } = useLingui()
  const [keywordInput, setKeywordInput] = useState<string>('')
  const [keywords, setKeywords] = useState<SuggestedKeywordsData[]>([])
  // Search (input and vocabularies) the current keywords were fetched for
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [fetchError, setFetchError] = useState<Error | null>(null)
  const [add, setAdd] = useState<boolean>(false)
  const [selectedKeyword, setSelectedKeyword] = useState<SuggestedKeyword>()
  const [open, setOpen] = useState<boolean>(false)
  // Feedback shown in the snackbar after adding a concept. Stored as a Lingui
  // MessageDescriptor (built with `defineMessage`) so the ids are discoverable by the
  // extractor here — the render site below selects the id dynamically, which the
  // extractor cannot see.
  const [feedbackMessage, setFeedbackMessage] =
    useState<MessageDescriptor | null>(null)
  const { data: session } = useSession()

  const ability = useMemo(
    () => abilityFromAuthzContext(session?.user.authz),
    [session?.user?.authz],
  )

  const { selectedDocument = null } = useStore((state) => state.document)

  const updateKeywords = async (vocab: string, page: number) => {
    const pageItems = await getData(keywordInput, vocab, (page - 1) * 5)
    setKeywords((prev) =>
      prev.map((keyword) =>
        keyword.vocab.toUpperCase() === vocab.toUpperCase()
          ? { ...keyword, items: pageItems.items }
          : keyword,
      ),
    )
  }

  const addConcepts = useStore((state) => state.document.addConcepts)

  const onAddConcept = async () => {
    if (!selectedDocument) {
      return
    }
    if (
      !ability.can(PermissionAction.update, selectedDocument, 'documentType')
    ) {
      return
    }
    if (selectedKeyword?.concept) {
      try {
        await addConcepts([selectedKeyword.concept])
        setFeedbackMessage(defineMessage`keywords_concept_added_success`)
      } catch {
        setFeedbackMessage(defineMessage`keywords_concept_added_failure`)
      } finally {
        setOpen(true)
      }
    }
  }

  const handleClose = () => {
    setOpen(false)
  }

  // Suggestions are searched from 3 characters, in at least one vocabulary
  const canSearch =
    keywordInput.length >= 3 && !!selectedVocabs && selectedVocabs.length != 0
  const searchKey = `${keywordInput}|${selectedVocabs?.join(',')}`
  // Loading until the keywords match the current search: older ones stay hidden
  const loading = canSearch && loadedKey !== searchKey

  useEffect(() => {
    if (!canSearch) return
    let cancelled = false
    const handler = setTimeout(async () => {
      let data: SuggestedKeywordsData[] = []
      try {
        data = await fetchKeywords(keywordInput, selectedVocabs)
      } catch (error) {
        if (error instanceof Error && !cancelled) setFetchError(error)
      }
      // A response for an outdated search is ignored
      if (cancelled) return
      setKeywords(data)
      setLoadedKey(searchKey)
    }, 600)
    return () => {
      cancelled = true
      clearTimeout(handler)
    }
  }, [canSearch, fetchKeywords, keywordInput, searchKey, selectedVocabs])

  useEffect(() => {
    if (fetchError) {
      console.error('Error fetching keyword suggestions:', fetchError)
    }
  }, [fetchError])

  return (
    <Box sx={{ width: '100%', display: 'flex', gap: '10px' }}>
      <Autocomplete
        autoComplete
        clearOnBlur={false}
        clearOnEscape
        filterOptions={(x) => x}
        getOptionLabel={(option) => option.text}
        groupBy={(option) => option.vocab}
        includeInputInList
        inputValue={keywordInput}
        loading={loading}
        loadingText={
          <Trans id='document_details_page_keywords_input_options_loading' />
        }
        noOptionsText={
          fetchError ? (
            <Trans id='document_details_page_keywords_input_options_fetch_error' />
          ) : keywordInput.length < 3 ? (
            <Trans id='document_details_page_keywords_input_default' />
          ) : selectedVocabs?.length == 0 ? (
            <Trans id='document_details_page_keywords_input_options_no_vocabs' />
          ) : (
            <Trans id='document_details_page_keywords_input_options_no_options' />
          )
        }
        onChange={(event, value) => {
          if (value) {
            setAdd(true)
            setSelectedKeyword(value)
          } else {
            setAdd(false)
            setSelectedKeyword(undefined)
          }
        }}
        onInputChange={(event, value) => {
          setSelectedKeyword(undefined)
          setAdd(false)
          setKeywordInput(value)
        }}
        options={(canSearch && !loading ? keywords : [])
          .sort((a, b) =>
            a.vocab.toLowerCase().localeCompare(b.vocab.toLowerCase()),
          )
          .map((item) => item.items)
          .flat()}
        renderInput={(params) => (
          <TextField
            {...params}
            error={!!fetchError}
            helperText={
              fetchError ? (
                <Trans id='document_details_page_keywords_input_fetch_error_label' />
              ) : (
                ''
              )
            }
            slotProps={{
              input: {
                ...params.InputProps,
                startAdornment: (
                  <InputAdornment position='start' sx={{ marginLeft: '12px' }}>
                    <Search />
                  </InputAdornment>
                ),
              },
            }}
          />
        )}
        renderGroup={(params) => {
          const group = (canSearch && !loading ? keywords : []).find(
            (group) => group.vocab === params.group,
          )
          return (
            group && (
              <Box
                key={params.key}
                sx={{
                  marginLeft: '20px',
                  marginTop: '10px',
                  marginBottom: '30px',
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center' }}>
                  <Image
                    src={
                      group
                        ? VOCABS[group?.vocab.toUpperCase()].icon
                        : '/icons/default.png'
                    }
                    alt={
                      (group ? group.vocab.toUpperCase() : 'Vocab') + ' icon'
                    }
                    width={24}
                    height={24}
                  />
                  <Typography sx={{ marginLeft: '15px', fontWeight: 'bold' }}>
                    {group
                      ? VOCABS[group?.vocab.toUpperCase()].org +
                        ' - ' +
                        VOCABS[group?.vocab.toUpperCase()].name
                      : ''}
                  </Typography>
                </Box>
                <Box sx={{ marginTop: '10px', marginBottom: '10px' }}>
                  {params.children}
                </Box>
                {group && group.total > group.items.length ? (
                  <Pagination
                    count={Math.ceil(group.total / 5)}
                    onChange={async (event, page) =>
                      await updateKeywords(group.vocab.toLowerCase(), page)
                    }
                    sx={{ marginBottom: '20px' }}
                  />
                ) : null}
                <Divider />
              </Box>
            )
          )
        }}
        renderOption={(props, option) => {
          const { key, ...optionProps } = props
          return (
            <Box
              key={`${String(key)}${option.num}`}
              component={'li'}
              {...optionProps}
            >
              <Icon />
              <Typography
                dangerouslySetInnerHTML={{
                  __html: DOMPurify.sanitize(
                    option.highlight ? option.highlight : option.text,
                    {
                      USE_PROFILES: { html: true },
                    },
                  ),
                }}
                sx={{
                  '& em': {
                    fontStyle: 'normal',
                    backgroundColor: 'yellow',
                  },
                }}
              />
              <Typography sx={{ whiteSpace: 'pre' }}>
                {' '}
                ({option.num}){' '}
              </Typography>
              <Tooltip
                title={option.concept.getPageUrl() ?? option.concept.uid}
              >
                <Link
                  href={option.concept.getPageUrl() ?? undefined}
                  target='_blank'
                  rel='noopener noreferrer'
                  sx={{ display: 'inherit' }}
                >
                  <InfoOutlined />
                </Link>
              </Tooltip>
            </Box>
          )
        }}
        sx={{ flex: '1' }}
      />
      <Button
        disabled={!add}
        onClick={onAddConcept}
        aria-label={'adding_button'}
        sx={{ borderRadius: '5px' }}
        startIcon={<Add />}
      />
      <Snackbar
        open={open}
        autoHideDuration={3000}
        message={feedbackMessage ? _(feedbackMessage) : ''}
        onClose={handleClose}
      />
    </Box>
  )
}

export default KeywordSearchAutocomplete
