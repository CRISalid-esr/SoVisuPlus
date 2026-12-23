'use client'

import { t } from '@lingui/core/macro'
import * as Lingui from '@lingui/core'
import SearchIcon from '@mui/icons-material/Search'
import UnfoldLessIcon from '@mui/icons-material/UnfoldLess'
import UnfoldMoreIcon from '@mui/icons-material/UnfoldMore'
import {
  Box,
  IconButton,
  InputAdornment,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material'
import { RichTreeView } from '@mui/x-tree-view/RichTreeView'
import { TreeItem, TreeItemProps } from '@mui/x-tree-view/TreeItem'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { buildDirectoryForest, StructureRow } from './directoryRows'
import {
  ancestorsOf,
  buildTreeItems,
  clampPanelWidth,
  decorateForest,
  filterForest,
  indexForest,
  PANEL_WIDTH,
  PANEL_WIDTH_KEY,
} from './treeExplorerUtils'
import { isGroupNodeId, structureGroupLabel } from './structureGroups'
import StructureDetail from './StructureDetail'
import { MAX_NAME_SEARCH_QUERY_LENGTH } from '@/utils/fuzzySearch/constants'

const KEYBOARD_RESIZE_STEP = 16
// Same delay as the client-side table searches (Material React Table)
const SEARCH_DEBOUNCE_MS = 250

/**
 * Node ids of the hidden structures, so the item slot can dim them without
 * threading a prop through `RichTreeView`. Non-empty only when a structure
 * manager turned the "show hidden" switch on.
 */
const HiddenNodesContext = createContext<Set<string>>(new Set())

/**
 * Tree item that renders the synthetic group headers as quiet section titles
 * rather than as selectable structures, and hidden structures dimmed.
 */
const StructureTreeItem = forwardRef<HTMLLIElement, TreeItemProps>(
  function StructureTreeItem(props, ref) {
    const hiddenNodes = useContext(HiddenNodesContext)
    if (!isGroupNodeId(props.itemId)) {
      if (!hiddenNodes.has(props.itemId)) {
        return <TreeItem {...props} ref={ref} />
      }
      return (
        <TreeItem
          {...props}
          ref={ref}
          sx={{
            '& > .MuiTreeItem-content .MuiTreeItem-label': {
              opacity: 0.55,
              fontStyle: 'italic',
            },
          }}
        />
      )
    }
    return (
      <TreeItem
        {...props}
        ref={ref}
        // The icon container's own click handler does not stop propagation, so
        // the click also reaches the content handler and fires a selection —
        // which, for a group, would toggle the expansion a second time and
        // cancel it out. Keep the icon click to expansion only.
        slotProps={{
          iconContainer: {
            onClick: (event) => event.stopPropagation(),
          },
        }}
        sx={{
          '& > .MuiTreeItem-content': {
            cursor: 'default',
            '&.Mui-selected, &.Mui-selected.Mui-focused': {
              backgroundColor: 'transparent',
            },
          },
          '& > .MuiTreeItem-content .MuiTreeItem-label': {
            textTransform: 'uppercase',
            fontSize: '0.6875rem',
            fontWeight: 700,
            letterSpacing: '0.06em',
            color: 'text.secondary',
          },
        }}
      />
    )
  },
)

const subscribeToNothing = () => () => {}

const readStoredPanelWidth = (): number => {
  try {
    const stored = Number(localStorage.getItem(PANEL_WIDTH_KEY))
    if (Number.isFinite(stored) && stored > 0) {
      return clampPanelWidth(stored)
    }
  } catch {
    // Private mode or blocked storage: keep the default width.
  }
  return PANEL_WIDTH.default
}

/**
 * Master-detail Arborescence view: RichTreeView over the same forest as the
 * hierarchical table on the left, detail panel for the selected structure on
 * the right. The selection is synced to the `structure` query param as the
 * bare structure uid; a uid duplicated across roots resolves to its first
 * occurrence in tree order.
 *
 * The forest goes through `decorateForest` before being indexed, which sorts
 * siblings alphabetically and inserts the group headers under institutions.
 * The panel split is draggable, its width persisted per browser.
 */
const StructureTreeExplorer = ({
  data,
  includeExternal,
  onNavigate,
  canManageVisibility = false,
  onToggleHidden,
  onSelectionChange,
}: {
  data: StructureRow[]
  includeExternal: boolean
  onNavigate: (row: StructureRow) => void
  canManageVisibility?: boolean
  onToggleHidden?: (uid: string, hidden: boolean) => void
  /** Bare uid of the selected structure, null when the selection is cleared. */
  onSelectionChange?: (uid: string | null) => void
}) => {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const locale = Lingui.i18n.locale

  const forest = useMemo(
    () => buildDirectoryForest(data, includeExternal),
    [data, includeExternal],
  )
  const displayForest = useMemo(
    () =>
      decorateForest(
        forest,
        (key) => structureGroupLabel(Lingui.i18n, key),
        locale,
      ),
    [forest, locale],
  )
  const index = useMemo(() => indexForest(displayForest), [displayForest])
  const hiddenNodes = useMemo(
    () =>
      new Set(
        [...index.rowByNodeId.entries()]
          .filter(([, row]) => row.hiddenEffective)
          .map(([nodeId]) => nodeId),
      ),
    [index],
  )

  const [selectedItem, setSelectedItem] = useState<string | null>(null)
  const [expandedItems, setExpandedItems] = useState<string[]>([])
  const [search, setSearch] = useState('')
  // What the tree is filtered on: the input value, debounced (fuzzy matching
  // walks the whole forest)
  const [filterQuery, setFilterQuery] = useState('')
  const preFilterExpanded = useRef<string[] | null>(null)

  const containerRef = useRef<HTMLDivElement>(null)
  // localStorage is unavailable during SSR (and hydration): the stored width
  // applies once on the client, until the user resizes the panel.
  const isClient = useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  )
  const [resizedWidth, setLeftWidth] = useState<number | null>(null)
  const leftWidth =
    resizedWidth ?? (isClient ? readStoredPanelWidth() : PANEL_WIDTH.default)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    if (resizedWidth === null) return
    try {
      localStorage.setItem(PANEL_WIDTH_KEY, String(resizedWidth))
    } catch {
      // Nothing to do: the width simply won't be restored next time.
    }
  }, [resizedWidth])

  useEffect(() => {
    const timeout = setTimeout(
      () => setFilterQuery(search.trim()),
      SEARCH_DEBOUNCE_MS,
    )
    return () => clearTimeout(timeout)
  }, [search])

  const filtered = useMemo(
    () =>
      filterQuery !== '' ? filterForest(displayForest, filterQuery) : null,
    [displayForest, filterQuery],
  )
  const displayedForest = filtered ? filtered.forest : displayForest
  const items = useMemo(
    () => buildTreeItems(displayedForest),
    [displayedForest],
  )

  // While a filter is active, keep the ancestor chain of every match open.
  const [handledFiltered, setHandledFiltered] = useState(filtered)
  if (filtered !== handledFiltered) {
    setHandledFiltered(filtered)
    if (filtered) {
      setExpandedItems(filtered.expandedIds)
    }
  }

  const selectNode = useCallback(
    (nodeId: string | null) => {
      // Group headers are containers, not structures: clicking one toggles it
      // and leaves the current selection (and the URL) untouched.
      if (nodeId !== null && isGroupNodeId(nodeId)) {
        setExpandedItems((prev) =>
          prev.includes(nodeId)
            ? prev.filter((id) => id !== nodeId)
            : [...prev, nodeId],
        )
        return
      }
      setSelectedItem(nodeId)
      if (nodeId !== null) {
        setExpandedItems((prev) => [
          ...new Set([...prev, ...ancestorsOf(nodeId, index.parentByNodeId)]),
        ])
      }
      const row = nodeId !== null ? index.rowByNodeId.get(nodeId) : undefined
      const uid = row ? (row.originalUid ?? row.uid) : null
      const params = new URLSearchParams(searchParams.toString())
      if (uid) {
        params.set('structure', uid)
      } else {
        params.delete('structure')
      }
      const query = params.toString()
      router.replace(query ? `${pathname}?${query}` : pathname, {
        scroll: false,
      })
    },
    [index, pathname, router, searchParams],
  )

  // URL → selection: deep link on load, back/forward, and re-resolution when
  // the forest changes (e.g. the external switch). Skipped when the current
  // selection already carries the uid, so the updates pushed by selectNode
  // (possibly on a non-first occurrence) don't bounce the selection around.
  const urlUid = searchParams.get('structure')
  const [handledUrl, setHandledUrl] = useState<{
    urlUid: string | null
    index: typeof index
  } | null>(null)
  if (handledUrl?.urlUid !== urlUid || handledUrl.index !== index) {
    setHandledUrl({ urlUid, index })
    const current =
      selectedItem !== null ? index.rowByNodeId.get(selectedItem) : undefined
    const nodeId = urlUid ? index.firstNodeIdByUid.get(urlUid) : undefined
    if (
      urlUid &&
      nodeId &&
      !(current && (current.originalUid ?? current.uid) === urlUid)
    ) {
      setSelectedItem(nodeId)
      setExpandedItems((prev) => [
        ...new Set([...prev, ...ancestorsOf(nodeId, index.parentByNodeId)]),
      ])
    }
  }

  // Report the selection to the page, which keeps a just-hidden structure on
  // screen until the user moves away from it. Only actual changes are
  // reported: the forest is reindexed on every directory refresh, and
  // re-announcing the same structure would look like the user moving away.
  const reportedUid = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    if (!onSelectionChange) {
      return
    }
    const row =
      selectedItem !== null ? index.rowByNodeId.get(selectedItem) : undefined
    const uid = row ? (row.originalUid ?? row.uid) : null
    if (uid === reportedUid.current) {
      return
    }
    reportedUid.current = uid
    onSelectionChange(uid)
  }, [selectedItem, index, onSelectionChange])

  const handleSearchChange = (value: string) => {
    const wasFiltering = search.trim() !== ''
    const isFiltering = value.trim() !== ''
    if (isFiltering && !wasFiltering) {
      preFilterExpanded.current = expandedItems
    }
    if (!isFiltering && wasFiltering) {
      setExpandedItems(preFilterExpanded.current ?? [])
      preFilterExpanded.current = null
      // Clearing is not debounced: restore the full tree with its expansion
      setFilterQuery('')
    }
    setSearch(value)
  }

  const resizeTo = (clientX: number) => {
    const container = containerRef.current
    if (container) {
      setLeftWidth(
        clampPanelWidth(clientX - container.getBoundingClientRect().left),
      )
    }
  }

  const selectedRow =
    selectedItem !== null && !isGroupNodeId(selectedItem)
      ? index.rowByNodeId.get(selectedItem)
      : undefined

  return (
    <Box
      ref={containerRef}
      sx={{
        display: 'flex',
        border: 1,
        borderColor: 'divider',
        borderRadius: 1,
        height: 'calc(100vh - 340px)',
        minHeight: 480,
        overflow: 'hidden',
        userSelect: dragging ? 'none' : undefined,
      }}
    >
      <Box
        sx={{
          width: leftWidth,
          flexShrink: 0,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <Box
          sx={{
            p: 1.5,
            pb: 0.5,
            display: 'flex',
            alignItems: 'center',
            gap: 0.5,
          }}
        >
          <TextField
            size='small'
            fullWidth
            value={search}
            onChange={(event) => handleSearchChange(event.target.value)}
            placeholder={t`research_structures_tree_search_placeholder`}
            slotProps={{
              htmlInput: { maxLength: MAX_NAME_SEARCH_QUERY_LENGTH },
              input: {
                startAdornment: (
                  <InputAdornment position='start'>
                    <SearchIcon fontSize='small' />
                  </InputAdornment>
                ),
              },
            }}
          />
          <Tooltip title={t`research_structures_tree_expand_all`}>
            <IconButton
              size='small'
              onClick={() =>
                setExpandedItems(
                  filtered ? filtered.expandedIds : index.expandableNodeIds,
                )
              }
            >
              <UnfoldMoreIcon fontSize='small' />
            </IconButton>
          </Tooltip>
          <Tooltip title={t`research_structures_tree_collapse_all`}>
            <IconButton size='small' onClick={() => setExpandedItems([])}>
              <UnfoldLessIcon fontSize='small' />
            </IconButton>
          </Tooltip>
        </Box>
        <Box sx={{ flex: 1, overflow: 'auto', px: 1, py: 1 }}>
          {items.length === 0 ? (
            <Typography variant='body2' color='text.secondary' sx={{ p: 1 }}>
              {t`research_structures_tree_no_results`}
            </Typography>
          ) : (
            <HiddenNodesContext.Provider value={hiddenNodes}>
              <RichTreeView
                items={items}
                slots={{ item: StructureTreeItem }}
                selectedItems={selectedItem}
                onSelectedItemsChange={(_, itemId) => selectNode(itemId)}
                expandedItems={expandedItems}
                onExpandedItemsChange={(_, itemIds) =>
                  setExpandedItems(itemIds)
                }
                expansionTrigger='iconContainer'
                sx={{
                  '& .MuiTreeItem-label': {
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    fontSize: '0.875rem',
                  },
                }}
              />
            </HiddenNodesContext.Provider>
          )}
        </Box>
      </Box>
      <Box
        role='separator'
        aria-orientation='vertical'
        aria-label={t`research_structures_tree_resize_handle`}
        aria-valuenow={leftWidth}
        aria-valuemin={PANEL_WIDTH.min}
        aria-valuemax={PANEL_WIDTH.max}
        tabIndex={0}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId)
          setDragging(true)
        }}
        onPointerMove={(event) => {
          if (dragging) {
            resizeTo(event.clientX)
          }
        }}
        onPointerUp={(event) => {
          event.currentTarget.releasePointerCapture(event.pointerId)
          setDragging(false)
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault()
            const delta =
              event.key === 'ArrowLeft'
                ? -KEYBOARD_RESIZE_STEP
                : KEYBOARD_RESIZE_STEP
            setLeftWidth(clampPanelWidth(leftWidth + delta))
          }
        }}
        sx={{
          width: '7px',
          flexShrink: 0,
          cursor: 'col-resize',
          borderLeft: 1,
          borderRight: 1,
          borderColor: 'divider',
          bgcolor: dragging ? 'action.selected' : undefined,
          touchAction: 'none',
          '&:hover, &:focus-visible': { bgcolor: 'action.hover' },
        }}
      />
      <Box sx={{ flex: 1, minWidth: 0, overflow: 'auto', p: 3 }}>
        {selectedRow ? (
          <StructureDetail
            row={selectedRow}
            onNavigate={onNavigate}
            onSelectChild={selectNode}
            canManageVisibility={canManageVisibility}
            onToggleHidden={onToggleHidden}
          />
        ) : (
          <Box
            sx={{
              height: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Typography variant='body1' color='text.secondary'>
              {t`research_structures_tree_empty_state`}
            </Typography>
          </Box>
        )}
      </Box>
    </Box>
  )
}

export default StructureTreeExplorer
