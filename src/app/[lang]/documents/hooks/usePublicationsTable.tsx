import { DocumentTypeService } from '@/lib/services/DocumentTypeService'
import {
  Document,
  DocumentState,
  DocumentType,
  isDocument,
} from '@/types/Document'
import { DocumentTypeLabels } from '@/app/[lang]/documents/components/DocumentTypeLabels'
import {
  Box,
  Button,
  IconButton,
  Link,
  Tooltip,
  Typography,
} from '@mui/material'
import { DocumentTypeIcons } from '@/app/[lang]/documents/components/DocumentTypeIcons'
import React, {
  ReactElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import * as Lingui from '@lingui/core'
import { useLingui } from '@lingui/react'
import {
  MRT_ActionMenuItem,
  MRT_Column,
  MRT_ColumnDef,
  MRT_ColumnFiltersState,
  MRT_Row,
  MRT_SortingState,
  MRT_TableInstance,
  MRT_TableOptions,
} from 'material-react-table'
import { alphabeticalSortColumn } from '@/components/alphabeticalSortColumn'
import { t } from '@lingui/core/macro'
import { Literal } from '@/types/Literal'
import { getLocalizedValue } from '@/utils/getLocalizedValue'
import NextLink, { LinkProps } from 'next/link'
import Highlighter from 'react-highlight-words'
import { findDocumentSearchChunks } from '@/utils/fuzzySearch/fuzzySearch'
import {
  MAX_DOCUMENT_SEARCH_QUERY_LENGTH,
  MAX_NAME_SEARCH_QUERY_LENGTH,
} from '@/utils/fuzzySearch/constants'
import { searchFieldProps } from '@/components/searchFieldProps'
import { LanguageChips } from '@/components/LanguageChips'
import ContributorNames from '@/app/[lang]/documents/components/ContributorNames'
import dayjs, { Dayjs } from 'dayjs'
import { LocaleDateFormats } from '@/types/LocaleDateFormats'
import HalStatusCell from '@/app/[lang]/documents/components/HalStatusCell'
import HalStatusCellBadge, {
  HalActionRights,
  HalStatusCellType,
} from '@/app/[lang]/documents/components/HalStatusCellBadge'
import { HalSubmitType, OAStatus } from '@prisma/client'
import OAStatusCell from '@/app/[lang]/documents/components/OAStatusCell'
import OAStatusCellBadge from '@/app/[lang]/documents/components/OAStatusCellBadge'
import {
  BibliographicPlatform,
  BibliographicPlatformMetadata,
} from '@/types/BibliographicPlatform'
import Image from 'next/image'
import { useDocumentTable } from '@/app/[lang]/documents/hooks/documentTable/useDocumentTable'
import useStore from '@/stores/global_store'
import { ParsedUrlQueryInput } from 'node:querystring'
import {
  ReadonlyURLSearchParams,
  useRouter,
  useSearchParams,
} from 'next/navigation'
import { ExtendedLanguageCode } from '@/types/ExtendLanguageCode'
import InfoIcon from '@mui/icons-material/Info'
import {
  COLUMN_FILTERS_KEY,
  ColumnFiltersByTab,
  CONCEPTS_FILTER_KEY,
  ConceptFilter,
  DEFAULT_PAGINATION,
  readInitialColumnFilters,
  readInitialConceptsFilter,
  readInitialGlobalFilter,
  readInitialPagination,
  readInitialSorting,
  readInitialStructuresFilter,
} from '@/app/[lang]/documents/hooks/documentTable/utils/persistence'
import {
  OUTSIDE_HAL_TAB,
  PUBLICATION_TABS,
} from '@/app/[lang]/documents/hooks/documentTable/utils/tabs'
import {
  HalStatusFilterValue,
  OUTSIDE_HAL_TAB_STATUSES,
} from '@/types/HalStatusFilter'
import { useSession } from 'next-auth/react'
import { abilityFromAuthzContext } from '@/app/auth/ability'
import { canDepositForPerspective } from '@/app/auth/halDepositAbility'
import { PermissionAction } from '@/types/Permission'
import { isPerson } from '@/types/Person'
import {
  applyTabScope,
  normalizeDateFilters,
} from '@/app/[lang]/documents/hooks/documentTable/utils/columns'
import utc from 'dayjs/plugin/utc'
import customParseFormat from 'dayjs/plugin/customParseFormat'
import { ColumnFilter } from '@tanstack/table-core'

dayjs.extend(utc)
dayjs.extend(customParseFormat)

const DEFAULT_SORTING = [
  {
    id: 'date',
    desc: true,
  },
]

// Stable reference for tabs with no filters yet: `columnFilters` feeds the
// fetch effect and the tableOptions memo, so a fresh [] each render would loop.
const EMPTY_COLUMN_FILTERS: MRT_ColumnFiltersState = []

// Same limits as the documents API routes, so the user never gets their 400
const longSearchFieldProps = searchFieldProps(MAX_DOCUMENT_SEARCH_QUERY_LENGTH)
const nameSearchFieldProps = searchFieldProps(MAX_NAME_SEARCH_QUERY_LENGTH)

const createDocTypeTree = (
  _: (descriptor: Lingui.MessageDescriptor) => string,
) =>
  DocumentTypeService.toMenuTree()
    .filter((n) => n.value !== DocumentType.Document)
    .map(({ value, depth }) => {
      const plainLabel = _(DocumentTypeLabels[value])
      return {
        value,
        label: (
          <Box
            className='doc-type-option'
            sx={{ display: 'flex', alignItems: 'center', pl: depth * 2 }}
          >
            <Box sx={{ mr: 1 }}>{DocumentTypeIcons[value]}</Box>
            <Typography variant='body2' noWrap>
              {plainLabel}
            </Typography>
          </Box>
        ),
        plainLabel,
      }
    })

const detailsPageUrl = (
  documentUid: string,
  searchParams: ReadonlyURLSearchParams,
  lang: ExtendedLanguageCode,
): LinkProps['href'] => {
  const params = new URLSearchParams(searchParams.toString())
  params.set('tab', 'bibliographic_information')
  const query: ParsedUrlQueryInput = {}

  params.forEach((value, key) => {
    query[key] = value
  })

  return {
    pathname: `/${lang}/documents/${documentUid}`,
    query,
  }
}

const usePublicationsTableStorage = (
  globalFilter: string,
  sorting: MRT_SortingState,
  structuresFilter: { uid: string; name: string }[],
  conceptsFilter: ConceptFilter[],
  columnFiltersByTab: ColumnFiltersByTab,
  pagination: {
    pageIndex: number
    pageSize: number
  },
  setPagination: React.Dispatch<
    React.SetStateAction<{
      pageIndex: number
      pageSize: number
    }>
  >,
  setGlobalFilter: React.Dispatch<React.SetStateAction<string>>,
  setColumnFiltersByTab: React.Dispatch<
    React.SetStateAction<ColumnFiltersByTab>
  >,
  setStructuresFilter: React.Dispatch<
    React.SetStateAction<{ uid: string; name: string }[]>
  >,
  setConceptsFilter: React.Dispatch<React.SetStateAction<ConceptFilter[]>>,
) => {
  useEffect(() => {
    const id = setTimeout(() => {
      sessionStorage.setItem(
        'mrt_global_publication_table',
        JSON.stringify(globalFilter),
      )
    }, 250)
    return () => clearTimeout(id)
  }, [globalFilter])

  useEffect(() => {
    if (!sorting) return
    sessionStorage.setItem(
      'mrt_sorting_publication_table',
      JSON.stringify(sorting),
    )
  }, [sorting])

  useEffect(() => {
    const id = setTimeout(() => {
      sessionStorage.setItem(
        'mrt_structuresFilter_publication_table',
        JSON.stringify(structuresFilter),
      )
    }, 250)
    return () => clearTimeout(id)
  }, [structuresFilter])

  useEffect(() => {
    const id = setTimeout(() => {
      sessionStorage.setItem(
        CONCEPTS_FILTER_KEY,
        JSON.stringify(conceptsFilter),
      )
    }, 250)
    return () => clearTimeout(id)
  }, [conceptsFilter])

  useEffect(() => {
    const id = setTimeout(() => {
      sessionStorage.setItem(
        COLUMN_FILTERS_KEY,
        JSON.stringify(columnFiltersByTab),
      )
    }, 250)
    return () => clearTimeout(id)
  }, [columnFiltersByTab])

  const { currentPerspective } = useStore((state) => state.user)

  useEffect(() => {
    // A perspective still loading is not a perspective change: resetting now
    // would wipe the filters before the perspective is even known.
    if (!currentPerspective) return
    const raw = sessionStorage.getItem('mrt_pagination_publication_table')
    if (raw) {
      const data = JSON.parse(raw)
      if (data.slug != currentPerspective?.slug) {
        sessionStorage.setItem(
          'mrt_pagination_publication_table',
          JSON.stringify({
            ...DEFAULT_PAGINATION,
            slug: currentPerspective?.slug,
          }),
        )
        setPagination({
          pageIndex: DEFAULT_PAGINATION.pageIndex,
          pageSize: DEFAULT_PAGINATION.pageSize,
        })
        // Clear all filters on perspective change: the partnership/affiliation
        // context (and any other filter) is meaningless under a new
        // perspective. Every tab is cleared, not just the one on screen.
        setStructuresFilter([])
        setConceptsFilter([])
        setColumnFiltersByTab({})
        setGlobalFilter('')
        sessionStorage.setItem(
          'mrt_structuresFilter_publication_table',
          JSON.stringify([]),
        )
        sessionStorage.setItem(CONCEPTS_FILTER_KEY, JSON.stringify([]))
        sessionStorage.setItem(COLUMN_FILTERS_KEY, JSON.stringify({}))
        sessionStorage.setItem(
          'mrt_global_publication_table',
          JSON.stringify(''),
        )
        return
      }
    }
    sessionStorage.setItem(
      'mrt_pagination_publication_table',
      JSON.stringify({ ...pagination, slug: currentPerspective?.slug }),
    )
  }, [
    currentPerspective,
    pagination,
    setPagination,
    setGlobalFilter,
    setColumnFiltersByTab,
    setStructuresFilter,
    setConceptsFilter,
  ])
}

const usePublicationsTableDataFetching = (
  columnFiltersByTab: ColumnFiltersByTab,
  structuresFilter: { uid: string; name: string }[],
  conceptsFilter: ConceptFilter[],
  globalFilter: string,
  sorting: MRT_SortingState,
  pagination: {
    pageIndex: number
    pageSize: number
  },
  selectedTab: string,
  triggerReloadList: boolean,
) => {
  const { currentPerspective } = useStore((state) => state.user)
  const lang = Lingui.i18n.locale as ExtendedLanguageCode

  const { fetchDocuments, countDocuments, latestDocumentRequestId } = useStore(
    (state) => state.document,
  )

  const requestIdRef = useRef(latestDocumentRequestId || 0)
  const countDocumentsRequestIdRef = useRef(0)

  // The filters a given tab sends to the API: its own column filters, with the
  // shared structures filter appended, dates normalised and the tab's HAL
  // scope applied. Shared by the list and the badge counts so a badge always
  // matches the list its tab would show.
  const buildTabFilters = useCallback(
    (tab: string) => {
      const filters = normalizeDateFilters(
        columnFiltersByTab[tab] ?? EMPTY_COLUMN_FILTERS,
      )
      filters.push({
        id: 'structures',
        value: structuresFilter.map((s) => s.uid),
      })
      filters.push({
        id: 'concepts',
        value: conceptsFilter.flatMap((c) => c.uids),
      })

      return applyTabScope(filters, tab)
    },
    [columnFiltersByTab, structuresFilter, conceptsFilter],
  )

  useEffect(() => {
    const contributorType = currentPerspective?.type
    if (!contributorType) return

    const nextRequestId = ++requestIdRef.current
    fetchDocuments({
      tab: selectedTab,
      page: pagination.pageIndex + 1,
      pageSize: pagination.pageSize,
      searchTerm: globalFilter,
      searchLang: lang,
      columnFilters: JSON.stringify(buildTabFilters(selectedTab)),
      sorting: JSON.stringify(sorting),
      contributorUid: currentPerspective?.uid || '',
      contributorType: contributorType,
      requestId: nextRequestId,
      halCollectionCodes: JSON.stringify(
        currentPerspective.currentHalCollectionUnits.map(
          ({ halCollection }) => halCollection,
        ),
      ),
      // Kept wired to false: the "incomplete HAL filling" filter is not exposed
      // by any tab for now, but the plumbing stays ready for a future tab.
      areHalCollectionCodesOmitted: false,
    }).catch((error) => {
      console.error('Error fetching documents:', error)
    })
  }, [
    buildTabFilters,
    globalFilter,
    pagination.pageIndex,
    pagination.pageSize,
    sorting,
    lang,
    fetchDocuments,
    currentPerspective,
    selectedTab,
    triggerReloadList,
  ])

  // Only the tabs the user is NOT on need counting: the selected tab's badge is
  // fed by the totalItems the list query already returns. The inactive tabs are
  // recounted too, because they share the search term and structures filter.
  useEffect(() => {
    const contributorType = currentPerspective?.type
    if (!contributorType) return

    PUBLICATION_TABS.filter((tab) => tab !== selectedTab).forEach((tab) => {
      const nextCountDocumentsRequestId = ++countDocumentsRequestIdRef.current
      countDocuments({
        tab,
        searchTerm: globalFilter,
        searchLang: lang,
        columnFilters: JSON.stringify(buildTabFilters(tab)),
        contributorUid: currentPerspective?.uid || '',
        contributorType: contributorType,
        requestId: nextCountDocumentsRequestId,
        halCollectionCodes: JSON.stringify(
          currentPerspective.currentHalCollectionUnits.map(
            ({ halCollection }) => halCollection,
          ),
        ),
        areHalCollectionCodesOmitted: false,
      }).catch((error) => {
        console.error('Error counting documents:', error)
      })
    })
  }, [
    buildTabFilters,
    globalFilter,
    lang,
    countDocuments,
    currentPerspective,
    selectedTab,
    triggerReloadList,
  ])
}

export const usePublicationsTable = (
  selectedTab: string,
  triggerReloadList: boolean,
  setOpenDialog: React.Dispatch<React.SetStateAction<boolean>>,
) => {
  const { data: session } = useSession()
  const ability = useMemo(
    () => abilityFromAuthzContext(session?.user.authz),
    [session?.user?.authz],
  )
  const { _ } = useLingui()
  const lang = Lingui.i18n.locale as ExtendedLanguageCode
  const supportedLocales = process.env.NEXT_PUBLIC_SUPPORTED_LOCALES?.split(',')

  const searchParams = useSearchParams()
  const router = useRouter()
  const navigateToDetailsPage = useCallback(
    (documentUid: string) => detailsPageUrl(documentUid, searchParams, lang),
    [searchParams, lang],
  )

  const {
    loading,
    documents = [],
    totalItems,
  } = useStore((state) => state.document)

  const [selectedTitleLangs, setSelectedTitleLangs] = useState<
    Record<string, string>
  >({})
  // Each tab keeps its own column filters. Deriving the current tab's filters
  // from a map — rather than swapping a flat state on tab change — keeps them
  // always consistent with `selectedTab`, with no ordering race between the
  // "load the other tab's filters" and "persist the current filters" effects.
  const [columnFiltersByTab, setColumnFiltersByTab] =
    useState<ColumnFiltersByTab>(readInitialColumnFilters)

  const columnFilters = columnFiltersByTab[selectedTab] ?? EMPTY_COLUMN_FILTERS

  const setColumnFilters = useCallback<
    React.Dispatch<React.SetStateAction<MRT_ColumnFiltersState>>
  >(
    (updater) =>
      setColumnFiltersByTab((previous) => ({
        ...previous,
        [selectedTab]:
          typeof updater === 'function'
            ? updater(previous[selectedTab] ?? EMPTY_COLUMN_FILTERS)
            : updater,
      })),
    [selectedTab],
  )

  const [globalFilter, setGlobalFilter] = useState(readInitialGlobalFilter)

  const [sorting, setSorting] = useState<MRT_SortingState>(readInitialSorting)

  const [selectedDocuments, setSelectedDocuments] = useState<string[]>([])

  const [structuresFilter, setStructuresFilter] = useState<
    { uid: string; name: string }[]
  >(readInitialStructuresFilter)

  const [conceptsFilter, setConceptsFilter] = useState<ConceptFilter[]>(
    readInitialConceptsFilter,
  )

  const [yearsFilter, setYearsFilter] = useState<Dayjs[]>([])

  const initialPagination = useMemo(() => {
    const pagination = readInitialPagination()
    return { pageIndex: pagination.pageIndex, pageSize: pagination.pageSize }
  }, [])

  const [pagination, setPagination] = useState(initialPagination)

  const { currentPerspective } = useStore((state) => state.user)

  usePublicationsTableStorage(
    globalFilter,
    sorting,
    structuresFilter,
    conceptsFilter,
    columnFiltersByTab,
    pagination,
    setPagination,
    setGlobalFilter,
    setColumnFiltersByTab,
    setStructuresFilter,
    setConceptsFilter,
  )

  // Declared after usePublicationsTableStorage so that, in a commit where the
  // perspective changes, these filters are applied after its reset.
  useEffect(() => {
    // Wait for the perspective the link targets: filters applied earlier would
    // be wiped by the perspective-change reset.
    const perspectiveSlugFromUrl = searchParams.get('perspective')
    if (
      !currentPerspective ||
      (perspectiveSlugFromUrl &&
        currentPerspective.slug !== perspectiveSlugFromUrl)
    ) {
      return
    }
    const rawStructures: { uid: string; name: string }[] = JSON.parse(
      decodeURIComponent(searchParams.get('structures') || '[]'),
    )
    const structures = Array.isArray(rawStructures)
      ? rawStructures
      : [rawStructures]
    const years = searchParams.get('years')
    // Open-ended period starting on an exact day (YYYY-MM-DD)
    const from = searchParams.get('from')
    if (years || from) {
      setStructuresFilter(structures)
      const formattedYears = years
        ? years
            .split(',')
            .map((year) => dayjs(year, 'YYYY', true))
            .map((date, index) =>
              index === 0 ? date.startOf('year') : date.endOf('year'),
            )
        : [dayjs(from, 'YYYY-MM-DD', true)]
      const contributor = searchParams.get('contributor')
      const concepts: ConceptFilter[] = JSON.parse(
        searchParams.get('concepts') || '[]',
      )
      // Keep only the filters carried by the link when it asks for a reset.
      if (searchParams.get('resetFilters') === 'true') {
        setColumnFiltersByTab({
          [selectedTab]: [
            { id: 'date', value: formattedYears },
            ...(contributor
              ? [{ id: 'contributions', value: contributor }]
              : []),
          ],
        })
        setConceptsFilter(concepts)
        setGlobalFilter('')
        setPagination((previous) => ({ ...previous, pageIndex: 0 }))
      } else {
        setYearsFilter(formattedYears)
      }
      const params = new URLSearchParams(searchParams.toString())
      params.delete('years')
      params.delete('from')
      params.delete('structures')
      params.delete('resetFilters')
      params.delete('contributor')
      params.delete('concepts')
      router.replace(`/${lang}/documents?${params}`)
    }
  }, [currentPerspective, lang, router, searchParams, selectedTab])

  useEffect(() => {
    const yearsFilterSet = yearsFilter.length > 0
    if (yearsFilterSet) {
      const dateFilter:
        { id: 'date'; value: [string | null, string | null] } | undefined =
        columnFilters.find((filter) => filter.id === 'date') as {
          id: 'date'
          value: [string | null, string | null]
        }
      if (dateFilter) {
        const newColumnFilters = columnFilters.map((filter) => {
          if (filter.id == 'date') {
            return {
              id: filter.id,
              value: yearsFilter,
            } as ColumnFilter
          } else {
            return filter
          }
        })
        setColumnFilters(newColumnFilters)
      } else {
        setColumnFilters((prev) => [
          ...prev,
          { id: 'date', value: yearsFilter },
        ])
      }
      setYearsFilter([])
    }
    // setColumnFilters is bound to the selected tab, so a stale copy would
    // write these filters onto the wrong tab.
  }, [columnFilters, yearsFilter, setColumnFilters])

  // Each tab is its own result set with its own page count, so keeping the
  // page index across a switch would land on an out-of-range page. The ref
  // guard keeps the restored page index intact on mount.
  const previousTabRef = useRef(selectedTab)

  useEffect(() => {
    if (previousTabRef.current === selectedTab) return
    previousTabRef.current = selectedTab
    setPagination((previous) => ({ ...previous, pageIndex: 0 }))
  }, [selectedTab])

  usePublicationsTableDataFetching(
    columnFiltersByTab,
    structuresFilter,
    conceptsFilter,
    globalFilter,
    sorting,
    pagination,
    selectedTab,
    triggerReloadList,
  )

  const typeOptions = useMemo(() => createDocTypeTree(_), [_])

  const canDeposit = useMemo(
    () => canDepositForPerspective(ability, currentPerspective),
    [ability, currentPerspective],
  )
  const halActionRights = useMemo<HalActionRights>(
    () => ({
      canDeposit,
      canEditIdentifiers:
        isPerson(currentPerspective) &&
        ability.can(PermissionAction.update, currentPerspective, 'identifiers'),
    }),
    [ability, canDeposit, currentPerspective],
  )

  // On the "outside HAL" tab the in-HAL statuses can never match, so only the
  // statuses listed in OUTSIDE_HAL_TAB_STATUSES are offered.
  const halStatusFilterSelectOptions = useMemo(() => {
    const options = [
      {
        label: (
          <HalStatusCellBadge
            type={HalStatusCellType.InCollection}
            acronyms={[]}
            halSubmitType={HalSubmitType.file}
            isSingleLine
          />
        ),
        value: HalStatusFilterValue.InCollection,
      },
      {
        label: (
          <HalStatusCellBadge
            type={HalStatusCellType.OutOfCollection}
            halSubmitType={HalSubmitType.file}
            acronyms={[]}
            isSingleLine
          />
        ),
        value: HalStatusFilterValue.OutOfCollection,
      },
      {
        label: (
          <HalStatusCellBadge
            type={HalStatusCellType.InModeration}
            isSingleLine
            documentUid={''}
          />
        ),
        value: HalStatusFilterValue.InModeration,
      },
      {
        label: (
          <HalStatusCellBadge
            type={HalStatusCellType.ActionRequired}
            isSingleLine
            documentUid={''}
          />
        ),
        value: HalStatusFilterValue.ActionRequired,
      },
      {
        label: (
          <HalStatusCellBadge
            type={HalStatusCellType.OutsideHal}
            isSingleLine
            documentUid={''}
          />
        ),
        value: HalStatusFilterValue.OutsideHal,
      },
    ]

    // A deposit awaiting an action is only revealed to its potential depositors
    const visibleOptions = canDeposit
      ? options
      : options.filter(
          (option) => option.value !== HalStatusFilterValue.ActionRequired,
        )

    return selectedTab === OUTSIDE_HAL_TAB
      ? visibleOptions.filter((option) =>
          OUTSIDE_HAL_TAB_STATUSES.includes(option.value),
        )
      : visibleOptions
  }, [selectedTab, canDeposit])

  const columns = useMemo<
    MRT_ColumnDef<Document>[]
  >((): MRT_ColumnDef<Document>[] => {
    return [
      {
        enableSorting: false,
        accessorKey: 'type',
        header: t`documents_page_type_column`,
        Cell({ row }: { row: { original: { documentType: DocumentType } } }) {
          return (
            <Tooltip title={_(DocumentTypeLabels[row.original.documentType])}>
              {DocumentTypeIcons[row.original.documentType]}
            </Tooltip>
          )
        },
        filterVariant: 'multi-select',
        filterColumn: 'type',
        //@ts-expect-error:  override filterSelectOptions to accept Element.jsx instead of Element
        filterSelectOptions: typeOptions,
      },
      alphabeticalSortColumn<Document>({
        size: 200,
        accessorKey: `titles`,
        muiFilterTextFieldProps: longSearchFieldProps,
        accessorFn: (row) => {
          return row.titles
        },
        header: t`documents_page_title_column`,
        Cell({
          row,
          column,
        }: {
          row: {
            original: {
              titles: Array<Literal>
              uid: string
              state: DocumentState
            }
          }
          column: MRT_Column<Document>
        }) {
          const { titles, uid, state } = row.original
          const isWaiting = state == DocumentState.waiting_for_update
          const preferredRowLang = selectedTitleLangs[uid] || lang
          const localizedTitle = getLocalizedValue(
            titles,
            preferredRowLang,
            supportedLocales,
            t`no_title_available`,
          )
          return (
            <Box sx={{ display: 'flex', flexDirection: 'column' }}>
              <Box
                component={NextLink}
                href={navigateToDetailsPage(row.original.uid)}
                sx={{
                  cursor: isWaiting ? 'progress' : 'pointer',
                  color: 'primary.main',
                  textDecoration: 'none',
                  '&:hover': {
                    color: 'primary.dark',
                  },
                }}
              >
                <Highlighter
                  highlightClassName='highlight'
                  searchWords={[
                    globalFilter,
                    column.getFilterValue() as string,
                  ]}
                  findChunks={findDocumentSearchChunks}
                  textToHighlight={localizedTitle.value}
                />
              </Box>
              <LanguageChips
                texts={titles}
                selectedLang={localizedTitle.language}
                onLanguageSelect={(newLang) =>
                  setSelectedTitleLangs((prev) => ({
                    ...prev,
                    [uid]: newLang,
                  }))
                }
              />
            </Box>
          )
        },
      }),
      {
        enableSorting: false,
        accessorFn: (row) => {
          return row.contributions
        },
        accessorKey: 'contributions',
        muiFilterTextFieldProps: nameSearchFieldProps,
        header: t`documents_page_contributors_column`,
        Cell({
          row,
          column,
        }: {
          row: { original: Document }
          column: MRT_Column<Document>
        }) {
          return (
            <ContributorNames
              document={row.original}
              searchWords={[globalFilter, column.getFilterValue() as string]}
              findChunks={findDocumentSearchChunks}
            />
          )
        },
      },
      {
        size: 100,
        accessorKey: 'date',
        header: t`documents_page_publication_date_column`,
        Cell({ row }: { row: { original: Document } }) {
          const dateStr = row.original?.publicationDate
          if (!dateStr) {
            return t`documents_page_publication_date_column_no_date_available`
          }
          if (!dayjs(dateStr, 'YYYY-MM-DD').isValid()) {
            return (
              <Highlighter
                highlightClassName='highlight'
                searchWords={[globalFilter]}
                findChunks={findDocumentSearchChunks}
                textToHighlight={dateStr}
              />
            )
          }
          const dateFormat = LocaleDateFormats[lang] || 'MM-DD-YYYY'
          const localizedDate = dayjs(dateStr, 'YYYY-MM-DD').format(dateFormat)

          return (
            <Highlighter
              highlightClassName='highlight'
              searchWords={[globalFilter]}
              findChunks={findDocumentSearchChunks}
              textToHighlight={localizedDate}
            />
          )
        },
        filterVariant: 'date-range',
        muiTableHeadCellProps: {
          sx: { '& .MuiBox-root': { gridTemplateColumns: '1fr' } },
        },
      },
      alphabeticalSortColumn<Document>({
        accessorKey: 'publishedIn',
        muiFilterTextFieldProps: nameSearchFieldProps,
        header: t`documents_page_publishedIn_column`,
        Cell({ row, column }) {
          const { journal } = row.original
          const title = journal?.title

          return (
            title && (
              <Highlighter
                highlightClassName='highlight'
                searchWords={[globalFilter, column.getFilterValue() as string]}
                findChunks={findDocumentSearchChunks}
                textToHighlight={title}
              />
            )
          )
        },
      }),
      {
        enableSorting: false,
        accessorKey: 'halStatus',
        header: t`documents_page_halStatus_column`,
        Cell({ row }) {
          return <HalStatusCell row={row} rights={halActionRights} />
        },
        filterVariant: 'multi-select',
        // @ts-expect-error: so that label accepts an Element
        filterSelectOptions: halStatusFilterSelectOptions,
      },
      {
        enableSorting: false,
        accessorFn: (row) =>
          row.upwOAStatus
            ? row.upwOAStatus
            : row.oaStatus
              ? row.oaStatus
              : 'UNKNOWN',
        accessorKey: 'oaStatus',
        header: t`documents_page_oaStatus_column`,
        Cell({ row }) {
          return <OAStatusCell row={row} />
        },
        filterVariant: 'multi-select',
        filterSelectOptions: [
          //@ts-expect-error:  override filterSelectOptions to accept Element.jsx instead of Element
          ...Object.values(OAStatus).map((option) => {
            return {
              label: <OAStatusCellBadge type={option} />,
              value: option,
            }
          }),
          {
            // @ts-expect-error: so that label accepts an Element
            label: <OAStatusCellBadge type={'UNKNOWN'} />,
            value: 'UNKNOWN',
          },
        ],
      },
      {
        enableSorting: false,
        accessorKey: 'source',
        header: t`documents_page_source_column`,
        Cell({ row }: { row: { original: Document } }) {
          const orderedPlatforms = Object.values(BibliographicPlatform)

          return (
            <Box
              sx={{
                display: 'flex',
                alignItems: 'center',
                gap: 1,
              }}
            >
              {orderedPlatforms.reduce<ReactElement[]>((acc, platform) => {
                const record = row.original.records.find(
                  (record) => record.platform === platform,
                )
                if (record) {
                  const metadata =
                    BibliographicPlatformMetadata[record.platform]
                  const imageElement = (
                    <Image
                      src={metadata?.icon || '/icons/default.png'}
                      alt={metadata?.name || 'Unknown Source'}
                      width={24}
                      height={24}
                      priority
                      title={metadata?.name || 'Unknown Source'} // Tooltip on hover
                    />
                  )

                  acc.push(
                    record.url ? (
                      <IconButton
                        key={record.platform}
                        component='a'
                        href={record.url}
                        target='_blank'
                        rel='noopener noreferrer'
                        sx={{ padding: 0 }}
                      >
                        {imageElement}
                      </IconButton>
                    ) : (
                      <Box key={record.platform}>{imageElement}</Box>
                    ),
                  )
                }
                return acc
              }, [])}
            </Box>
          )
        },
        filterVariant: 'multi-select',
        filterColumn: 'source',
        //@ts-expect-error:  override filterSelectOptions to accept Element.jsx instead of Element
        filterSelectOptions: Object.values(BibliographicPlatform).map(
          (platform) => {
            const metadata = BibliographicPlatformMetadata[platform]
            return {
              value: platform,
              label: (
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    width: '100%',
                  }}
                >
                  <Typography>{metadata?.name || platform}</Typography>
                  <Image
                    src={metadata?.icon || '/icons/default.png'}
                    alt={metadata?.name || 'Unknown Source'}
                    width={24}
                    height={24}
                    priority
                  />
                </Box>
              ),
            }
          },
        ),
      },
    ]
  }, [
    lang,
    globalFilter,
    selectedTitleLangs,
    supportedLocales,
    navigateToDetailsPage,
    _,
    typeOptions,
    halStatusFilterSelectOptions,
    halActionRights,
  ])
  // The user has any selectable row only if they can merge at least one listed
  // document that isn't waiting for an update — drives the toolbar "select all"
  // checkbox, which must be disabled for users without merge permission.
  const hasSelectableRow = documents.some(
    (doc) =>
      isDocument(doc) &&
      ability.can(PermissionAction.merge, doc) &&
      doc.state === DocumentState.default,
  )
  const tableOptions: MRT_TableOptions<Document> = useMemo(
    () => ({
      columns,
      data: documents,
      enableRowActions: true,
      enableRowSelection: (row: MRT_Row<Document>) => {
        if (!isDocument(row.original)) return false
        const canMerge = ability.can(PermissionAction.merge, row.original)
        return canMerge && row.original.state == DocumentState.default
      },
      muiSelectAllCheckboxProps: { disabled: !hasSelectableRow },
      manualFiltering: true,
      muiSearchTextFieldProps: longSearchFieldProps,
      manualPagination: true,
      manualSorting: true,
      muiTableBodyRowProps: ({
        row,
      }: {
        isDetailPanel?: boolean | undefined
        row: MRT_Row<Document>
        staticRowIndex: number
        table: MRT_TableInstance<Document>
      }) => {
        const isWaiting = row.original.state === 'waiting_for_update'
        return {
          className: isWaiting ? 'mrt-row-waiting' : '',
        }
      },
      onColumnFiltersChange: setColumnFilters,
      onGlobalFilterChange: setGlobalFilter,
      onPaginationChange: setPagination,
      onSortingChange: setSorting,
      positionActionsColumn: 'last',
      renderTopToolbarCustomActions: ({
        table,
      }: {
        table: MRT_TableInstance<Document>
      }) => (
        <Box sx={{ display: 'flex', gap: '1rem', p: '4px' }}>
          <Button
            color='secondary'
            disabled={table.getSelectedRowModel().rows.length < 2}
            onClick={() => {
              setSelectedDocuments(
                table.getSelectedRowModel().rows.map((row) => row.original.uid),
              )
              setOpenDialog(true)
            }}
            variant='contained'
          >
            {t`documents_page_merge_selected_documents_button`}
          </Button>
        </Box>
      ),
      renderRowActionMenuItems: ({
        row,
        table,
      }: {
        closeMenu: () => void
        row: MRT_Row<Document>
        staticRowIndex?: number | undefined
        table: MRT_TableInstance<Document>
      }) => {
        const isWaiting =
          row.original.state === DocumentState.waiting_for_update
        if (isWaiting) return []
        return [
          <Box sx={{ display: 'flex' }} key={row.original.uid}>
            <Link
              component={NextLink}
              href={navigateToDetailsPage(row.original.uid)}
              underline='none'
              color='inherit'
              sx={{ display: 'block', width: '100%' }}
            >
              <MRT_ActionMenuItem
                icon={<InfoIcon />}
                key='edit'
                label={t`documents_page_action_column_details`}
                table={table}
              />
            </Link>
          </Box>,
        ]
      },
      rowCount: totalItems,
      state: {
        columnFilters,
        globalFilter,
        isLoading: loading,
        pagination,
        sorting: sorting || DEFAULT_SORTING,
      },
    }),
    [
      columns,
      documents,
      totalItems,
      columnFilters,
      globalFilter,
      loading,
      pagination,
      sorting,
      ability,
      hasSelectableRow,
      setOpenDialog,
      navigateToDetailsPage,
      // Bound to the selected tab: without this the table would keep calling
      // the previous tab's setter and write filters onto the wrong tab.
      setColumnFilters,
    ],
  )

  const table = useDocumentTable(tableOptions, () => {
    setStructuresFilter([])
    setConceptsFilter([])
  })
  return {
    table: table,
    selectedDocuments: selectedDocuments,
    structuresFilter: structuresFilter,
    setStructuresFilter: setStructuresFilter,
    conceptsFilter: conceptsFilter,
    setConceptsFilter: setConceptsFilter,
  }
}
