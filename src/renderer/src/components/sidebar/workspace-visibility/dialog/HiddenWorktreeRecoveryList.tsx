import React, { useId, useMemo, useRef, useState } from 'react'
import { Activity, FolderMinus, GitPullRequest, Search } from 'lucide-react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { cn } from '@/lib/class-names'
import {
  getReviewStateIcon,
  getReviewStateTone
} from '@/components/github/review-state-presentation'
import { useTranslate } from '@/i18n/use-translate'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type {
  DetectedWorktree,
  DetectedWorktreeListResult
} from '../../../../../../shared/worktree/types'
import {
  getHiddenImportableExternalWorktrees,
  getVisibleNonOrcaWorktrees
} from '../../../../../../shared/worktree/visibility/external-worktree-inbox'
import { relativePathInsideRoot } from '../../../../../../shared/file-access/cross-platform-path'
import {
  groupHiddenWorktrees,
  type HiddenWorktreeFacts,
  type HiddenWorktreeGroup,
  type HiddenWorktreeGroupBy
} from '../../../../../../shared/worktree/visibility/hidden-worktree-groups'
import { useHiddenWorktreeFacts } from './use-hidden-worktree-facts'

// Group headers only earn their space once the list needs search.
const GROUPED_LIST_THRESHOLD = 10
const LIST_MAX_HEIGHT = 288

type ListItem =
  | { kind: 'header'; id: string; group: HiddenWorktreeGroup<DetectedWorktree> }
  | { kind: 'row'; id: string; worktree: DetectedWorktree }

type Props = {
  repo: Repo
  detected: DetectedWorktreeListResult | undefined
  listState: 'checking' | 'ready' | 'failed'
  busyPath: string | null
  toggling: boolean
  onShow: (worktreePath: string) => Promise<void>
}

export default function HiddenWorktreeRecoveryList({
  repo,
  detected,
  listState,
  busyPath,
  toggling,
  onShow
}: Props): React.JSX.Element | null {
  const t = useTranslate()
  const [query, setQuery] = useState('')
  const [groupBy, setGroupBy] = useState<HiddenWorktreeGroupBy>('status')
  const headingId = useId()
  const listRef = useRef<HTMLDivElement>(null)
  const hidden = useMemo(() => getHiddenImportableExternalWorktrees(detected), [detected])
  const factsById = useHiddenWorktreeFacts(repo, hidden)
  const grouped = hidden.length >= GROUPED_LIST_THRESHOLD
  const normalizedQuery = query.trim().toLowerCase()
  const filtered = normalizedQuery
    ? hidden.filter(
        (worktree) =>
          worktree.displayName.toLowerCase().includes(normalizedQuery) ||
          worktree.path.toLowerCase().includes(normalizedQuery) ||
          worktree.branch.toLowerCase().includes(normalizedQuery)
      )
    : hidden
  const discoveredCount = hidden.length + getVisibleNonOrcaWorktrees(detected).length
  const groups = groupHiddenWorktrees(filtered, grouped ? groupBy : 'status', factsById)
  const items: ListItem[] = groups.flatMap((group) => [
    ...(grouped ? [{ kind: 'header' as const, id: `header:${group.id}`, group }] : []),
    ...group.worktrees.map((worktree) => ({ kind: 'row' as const, id: worktree.id, worktree }))
  ])
  const rowPositions = new Map(
    items.filter((item) => item.kind === 'row').map((item, index) => [item.id, index])
  )
  const groupLabel = (group: HiddenWorktreeGroup<DetectedWorktree>): string => {
    const key = group.key
    if (key.kind === 'status') {
      switch (key.status) {
        case 'open-pr':
          return t('auto.components.sidebar.HiddenWorktreeRecoveryList.statusOpenPr', 'Open PR')
        case 'draft-pr':
          return t('auto.components.sidebar.HiddenWorktreeRecoveryList.statusDraftPr', 'Draft PR')
        case 'active':
          return t(
            'auto.components.sidebar.HiddenWorktreeRecoveryList.statusActive',
            'Open in Orca, no PR'
          )
        case 'no-pr':
          return t('auto.components.sidebar.HiddenWorktreeRecoveryList.statusNoPr', 'No PR')
        case 'merged':
          return t('auto.components.sidebar.HiddenWorktreeRecoveryList.statusMerged', 'Merged')
        case 'closed':
          return t('auto.components.sidebar.HiddenWorktreeRecoveryList.statusClosed', 'Closed')
      }
    }
    if (key.kind === 'location') {
      const where = relativePathInsideRoot(repo.path, key.parentPath) || key.parentPath
      if (key.locationKind === 'claude-agent') {
        return t(
          'auto.components.sidebar.HiddenWorktreeRecoveryList.locationClaudeAgent',
          'Claude agent worktrees · {{value0}}',
          { value0: where }
        )
      }
      if (key.locationKind === 'orca-workspace') {
        return t(
          'auto.components.sidebar.HiddenWorktreeRecoveryList.locationOrcaWorkspace',
          'Orca workspace folder · {{value0}}',
          { value0: where }
        )
      }
      return where
    }
    return key.topic ?? t('auto.components.sidebar.HiddenWorktreeRecoveryList.topicOther', 'Other')
  }
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => listRef.current,
    estimateSize: (index) => (items[index]?.kind === 'header' ? 28 : 56),
    getItemKey: (index) => items[index]?.id ?? index,
    overscan: 3,
    initialRect: { width: 480, height: LIST_MAX_HEIGHT }
  })

  if (hidden.length === 0 && listState !== 'ready') {
    return null
  }

  return (
    <section className="grid min-w-0 gap-2">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 id={headingId} className="text-sm font-medium">
            {t(
              'auto.components.sidebar.WorktreeVisibilityDialog.7d21c5e848',
              'Hidden worktrees ({{value0}})',
              { value0: hidden.length }
            )}
          </h3>
          <p className="text-xs text-muted-foreground">
            {t(
              'auto.components.sidebar.HiddenWorktreeRecoveryList.64e6f53f05',
              'Show one without enabling its source.'
            )}
          </p>
        </div>
        {grouped ? (
          <div className="flex shrink-0 items-center gap-2">
            <Select
              value={groupBy}
              onValueChange={(value) => {
                if (value === 'status' || value === 'location' || value === 'topic') {
                  setGroupBy(value)
                }
              }}
            >
              <SelectTrigger
                size="sm"
                className="w-32"
                aria-label={t(
                  'auto.components.sidebar.HiddenWorktreeRecoveryList.groupBy',
                  'Group hidden worktrees by'
                )}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="status">
                  {t(
                    'auto.components.sidebar.HiddenWorktreeRecoveryList.groupByStatus',
                    'By status'
                  )}
                </SelectItem>
                <SelectItem value="location">
                  {t(
                    'auto.components.sidebar.HiddenWorktreeRecoveryList.groupByLocation',
                    'By location'
                  )}
                </SelectItem>
                <SelectItem value="topic">
                  {t('auto.components.sidebar.HiddenWorktreeRecoveryList.groupByTopic', 'By topic')}
                </SelectItem>
              </SelectContent>
            </Select>
            <div className="relative w-48 shrink-0">
              <Search className="pointer-events-none absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
              <Input
                type="search"
                className="h-8 pl-8 text-xs"
                value={query}
                aria-label={t(
                  'auto.components.sidebar.WorktreeVisibilityDialog.search',
                  'Search hidden worktrees'
                )}
                placeholder={t(
                  'auto.components.sidebar.WorktreeVisibilityDialog.searchHiddenPlaceholder',
                  'Search {{count}} worktrees…',
                  { count: hidden.length, defaultValue_one: 'Search {{count}} worktree…' }
                )}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
          </div>
        ) : null}
      </div>
      {filtered.length > 0 ? (
        <div
          ref={listRef}
          role="region"
          aria-labelledby={headingId}
          className="scrollbar-sleek min-w-0 overflow-y-auto"
          tabIndex={0}
          style={{
            height: `${Math.min(virtualizer.getTotalSize(), LIST_MAX_HEIGHT)}px`,
            maxHeight: `${LIST_MAX_HEIGHT}px`
          }}
        >
          <ul className="relative min-w-0" style={{ height: `${virtualizer.getTotalSize()}px` }}>
            {virtualizer.getVirtualItems().map((virtualRow) => {
              const item = items[virtualRow.index]
              if (!item) {
                return null
              }
              if (item.kind === 'header') {
                return (
                  <li
                    key={item.id}
                    ref={virtualizer.measureElement}
                    data-index={virtualRow.index}
                    role="presentation"
                    className="absolute left-0 top-0 flex w-full min-w-0 items-baseline gap-2 px-1 pb-1 pt-2"
                    style={{ transform: `translateY(${virtualRow.start}px)` }}
                  >
                    <span className="truncate text-xs font-medium text-muted-foreground">
                      {groupLabel(item.group)}
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground/70">
                      {item.group.worktrees.length}
                    </span>
                  </li>
                )
              }
              const worktree = item.worktree
              const displayPath = relativePathInsideRoot(repo.path, worktree.path) || worktree.path
              const branch = worktree.branch.replace(/^refs\/heads\//, '')
              // Agent folders like agent-a3cb18d8 only read once their branch is shown.
              const showBranch = branch !== '' && !branch.endsWith(worktree.displayName)
              const facts = factsById.get(worktree.id)
              return (
                <li
                  key={item.id}
                  ref={virtualizer.measureElement}
                  data-index={virtualRow.index}
                  className="absolute left-0 top-0 w-full pb-1"
                  style={{ transform: `translateY(${virtualRow.start}px)` }}
                  aria-posinset={(rowPositions.get(worktree.id) ?? 0) + 1}
                  aria-setsize={filtered.length}
                >
                  <div className="flex min-w-0 items-center gap-3 rounded-md border border-border px-3 py-2 hover:bg-accent/50">
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-sm">{worktree.displayName}</span>
                        <HiddenWorktreeBadges facts={facts} />
                      </div>
                      <div className="truncate font-mono text-xs text-muted-foreground">
                        {showBranch ? `${branch} · ${displayPath}` : displayPath}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyPath !== null || toggling || listState === 'checking'}
                      aria-label={t(
                        'auto.components.sidebar.HiddenWorktreeRecoveryList.showWorktree',
                        'Show {{value0}} at {{value1}}',
                        { value0: worktree.displayName, value1: displayPath }
                      )}
                      onClick={() => void onShow(worktree.path)}
                    >
                      {busyPath === worktree.path
                        ? t(
                            'auto.components.sidebar.WorktreeVisibilityDialog.2f80cd4b97',
                            'Showing…'
                          )
                        : t('auto.components.sidebar.WorktreeVisibilityDialog.e64b81d3a9', 'Show')}
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ) : listState === 'ready' ? (
        <div className="flex min-h-16 items-center gap-3 rounded-lg border border-border bg-muted/30 p-3">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground">
            <FolderMinus className="size-3.5" />
          </span>
          <div className="min-w-0">
            <div className="text-[13px] font-medium">
              {normalizedQuery
                ? t(
                    'auto.components.sidebar.WorktreeVisibilityDialog.noMatches',
                    'No matching worktrees'
                  )
                : discoveredCount > 0
                  ? t(
                      'auto.components.sidebar.WorktreeVisibilityDialog.allShown',
                      'All discovered worktrees are shown'
                    )
                  : t(
                      'auto.components.sidebar.WorktreeVisibilityDialog.noneFound',
                      'No non-Orca worktrees found'
                    )}
            </div>
            <div className="text-xs text-muted-foreground">
              {normalizedQuery
                ? t(
                    'auto.components.sidebar.WorktreeVisibilityDialog.tryDifferentSearch',
                    'Try a different name or path.'
                  )
                : discoveredCount > 0
                  ? t(
                      'auto.components.sidebar.WorktreeVisibilityDialog.disableSource',
                      'Disable a source to manage its worktrees individually.'
                    )
                  : t(
                      'auto.components.sidebar.WorktreeVisibilityDialog.appearWhenDetected',
                      'New worktrees will appear here when Orca detects them.'
                    )}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}

function HiddenWorktreeBadges({
  facts
}: {
  facts: HiddenWorktreeFacts | undefined
}): React.JSX.Element | null {
  const t = useTranslate()
  const state = facts?.reviewState
  const reviewState =
    state === 'open' || state === 'draft' || state === 'merged' || state === 'closed' ? state : null
  const ReviewIcon = reviewState ? (getReviewStateIcon(reviewState) ?? GitPullRequest) : null
  if (!ReviewIcon && !facts?.active) {
    return null
  }
  return (
    <>
      {ReviewIcon && typeof facts?.reviewNumber === 'number' ? (
        <span
          className={cn(
            'inline-flex h-4 shrink-0 items-center gap-0.5 rounded-full border px-1.5 text-3xs font-medium tabular-nums',
            getReviewStateTone(reviewState)
          )}
        >
          {React.createElement(ReviewIcon, { className: 'size-2.5', 'aria-hidden': true })}#
          {facts.reviewNumber}
        </span>
      ) : null}
      {facts?.active ? (
        <span
          className="inline-flex h-4 shrink-0 items-center gap-0.5 rounded-full border border-status-success-border bg-status-success-background px-1.5 text-3xs font-medium text-status-success"
          title={t(
            'auto.components.sidebar.HiddenWorktreeRecoveryList.activeHint',
            'An Orca terminal or agent is running here'
          )}
        >
          <Activity className="size-2.5" aria-hidden />
          {t('auto.components.sidebar.HiddenWorktreeRecoveryList.active', 'Active')}
        </span>
      ) : null}
    </>
  )
}
