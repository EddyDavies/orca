import { useEffect, useMemo } from 'react'
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type { DetectedWorktree } from '../../../../../../shared/worktree/types'
import type { HiddenWorktreeFacts } from '../../../../../../shared/worktree/visibility/hidden-worktree-groups'
import { readWorkspaceReviewPR } from '../../../../../../shared/sidebar-list/feed-facts/workspace-review-facts'
import { isFreshNonDoneAgentStatus } from '../../../../../../shared/agent-status/contracts/agent-status-freshness'
import { tabHasLivePty } from '../../../../../../shared/workspace-layout/terminal-surfaces/tab-has-live-pty'
import { isPathInsideOrEqual } from '../../../../../../shared/file-access/cross-platform-path'
import { mapWithConcurrency } from '../../../../../../shared/concurrency/map-with-concurrency'
import { getWorktreeIdsWithLiveAgent } from '@/lib/workspace/activity/worktree-activity-state'
import { getAgentStatusEpochNow } from '@/lib/agent-status/evidence/agent-status-epoch-clock'
import { getWorktreeIdsWithStructuredChat } from '@/components/sidebar/worktree-list/listing/visible-worktree-activity-inputs'

const PR_LOOKUP_CONCURRENCY = 4

function hasBranch(worktree: DetectedWorktree): boolean {
  return worktree.branch.replace(/^refs\/heads\//, '').trim() !== ''
}

/**
 * PR state and Orca-owned activity for hidden worktrees. Activity covers Orca terminals and chats
 * bound to the path or started inside it; agents launched outside Orca are not visible here.
 */
function listActiveHiddenWorktreeIds(
  state: Pick<
    AppState,
    | 'agentStatusByPaneKey'
    | 'tabsByWorktree'
    | 'ptyIdsByTabId'
    | 'unifiedTabsByWorktree'
    | 'structuredChatSleptAtByPaneKey'
  >,
  hidden: readonly DetectedWorktree[],
  now: number
): string {
  const liveAgentIds = getWorktreeIdsWithLiveAgent(
    state.agentStatusByPaneKey,
    state.tabsByWorktree,
    now
  )
  const chatIds = getWorktreeIdsWithStructuredChat(
    state.unifiedTabsByWorktree,
    state.structuredChatSleptAtByPaneKey
  )
  const activeDirectories: string[] = []
  for (const entry of state.agentStatusByPaneKey.values()) {
    const cwd = entry.providerSession?.cwd
    if (cwd && isFreshNonDoneAgentStatus(entry, now)) {
      activeDirectories.push(cwd)
    }
  }
  for (const tabs of Object.values(state.tabsByWorktree)) {
    for (const tab of tabs) {
      if (tab.startupCwd && tabHasLivePty(state.ptyIdsByTabId, tab.id)) {
        activeDirectories.push(tab.startupCwd)
      }
    }
  }
  return hidden
    .filter(
      (worktree) =>
        liveAgentIds.has(worktree.id) ||
        chatIds.has(worktree.id) ||
        (state.tabsByWorktree[worktree.id] ?? []).some((tab) =>
          tabHasLivePty(state.ptyIdsByTabId, tab.id)
        ) ||
        activeDirectories.some((directory) => isPathInsideOrEqual(worktree.path, directory))
    )
    .map((worktree) => worktree.id)
    .join('\n')
}

/**
 * PR state and Orca-owned activity for hidden worktrees. Activity covers Orca terminals and chats
 * bound to the path or started inside it; agents launched outside Orca are not visible here.
 */
export function useHiddenWorktreeFacts(
  repo: Repo,
  hidden: readonly DetectedWorktree[]
): ReadonlyMap<string, HiddenWorktreeFacts> {
  const prCache = useAppStore((s) => s.prCache)
  const fetchPRForBranch = useAppStore((s) => s.fetchPRForBranch)
  const agentStatusNow = getAgentStatusEpochNow(useAppStore((s) => s.agentStatusEpoch))
  // A joined id string keeps the selector stable, so agent ticks elsewhere don't re-render the list.
  const activeKey = useAppStore((s) => listActiveHiddenWorktreeIds(s, hidden, agentStatusNow))

  const lookupKey = hidden
    .filter(hasBranch)
    .map((worktree) => worktree.branch)
    .join('\n')
  useEffect(() => {
    const controller = new AbortController()
    const branches = lookupKey ? [...new Set(lookupKey.split('\n'))] : []
    // Fresh cache entries return without a request, so reopening the dialog stays cheap.
    void mapWithConcurrency(branches, PR_LOOKUP_CONCURRENCY, (branch) =>
      controller.signal.aborted
        ? Promise.resolve(null)
        : fetchPRForBranch(repo.path, branch.replace(/^refs\/heads\//, ''), {
            repoId: repo.id,
            repoOwnerExecutionHostId: repo.executionHostId ?? undefined,
            signal: controller.signal
          }).catch(() => null)
    )
    return () => controller.abort()
  }, [fetchPRForBranch, lookupKey, repo.executionHostId, repo.id, repo.path])

  return useMemo(() => {
    const activeIds = new Set(activeKey ? activeKey.split('\n') : [])
    const facts = new Map<string, HiddenWorktreeFacts>()
    for (const worktree of hidden) {
      const pr = readWorkspaceReviewPR(worktree, repo, prCache)
      facts.set(worktree.id, {
        reviewState: pr?.state?.toLowerCase() ?? null,
        ...(typeof pr?.number === 'number' ? { reviewNumber: pr.number } : {}),
        active: activeIds.has(worktree.id)
      })
    }
    return facts
  }, [activeKey, hidden, prCache, repo])
}
