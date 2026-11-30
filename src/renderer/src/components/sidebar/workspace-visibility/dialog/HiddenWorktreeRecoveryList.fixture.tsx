import React from 'react'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import type { AppState } from '@/store/types'
import type { Repo } from '../../../../../../shared/repository/repo-types'
import type {
  DetectedWorktree,
  DetectedWorktreeListResult
} from '../../../../../../shared/worktree/types'
import { getGitHubPRCacheKeyCandidates } from '../../../../../../shared/github/cache/github-cache-key'
import HiddenWorktreeRecoveryList from './HiddenWorktreeRecoveryList'

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the list reads only id and path.
const repo = { id: 'repo-pa', path: '/home/dev/code/personal-agent' } as Repo

// [path, branch, PR number, PR state, Orca terminal open]
const ROWS: [string, string, number | null, string | null, boolean][] = [
  ['/home/dev/code/worktree/merge-train-batch', 'eddy/merge-train-batch', 9811, 'open', true],
  [
    '/home/dev/code/worktree/pal-4520-review-fixes',
    'eddy/pal-4520-review-fixes',
    9790,
    'open',
    false
  ],
  ['/home/dev/code/worktree/pal-4507-mac-batch', 'eddy/pal-4507-mac-batch', 9802, 'draft', false],
  ['/home/dev/code/worktree/pal-id-editor-batch', 'eddy/pal-id-editor-batch', 9777, 'open', false],
  ['/home/dev/code/worktree/pal-id-confirm', 'eddy/pal-id-confirm-sheet', null, null, true],
  ['/home/dev/code/worktree/luma-mcp-first', 'eddy/luma-mcp-first', null, null, false],
  ['/home/dev/code/worktree/ask-lifted-once', 'eddy/ask-lifted-once', 9701, 'merged', false],
  [
    '/home/dev/code/worktree/pal-4341-image-lock-intent',
    'eddy/pal-4341-image-lock-intent',
    9650,
    'draft',
    false
  ],
  ['/home/dev/code/worktree/pal-4341-eval', 'eddy/pal-4341-eval', null, null, false],
  [
    '/home/dev/code/personal-agent/.claude/worktrees/agent-a3cb18d8fa83bcef',
    'eddy/parallel-consumer-search',
    9740,
    'open',
    false
  ],
  [
    '/home/dev/code/personal-agent/.claude/worktrees/agent-a68e8fe14c055807',
    'eddy/call-readiness-context',
    9731,
    'draft',
    false
  ],
  [
    '/home/dev/code/personal-agent/.claude/worktrees/agent-aba9c54dbdf03f2d',
    'eddy/call-voice-context-pr',
    null,
    null,
    false
  ],
  ['/home/dev/code/personal-agent/.claude/worktrees/uat-merge', '', null, null, false],
  [
    '/home/dev/orca/workspaces/personal-agent/direct-signup-hours',
    'eddy/direct-signup-hours',
    9600,
    'closed',
    false
  ],
  [
    '/home/dev/orca/workspaces/personal-agent/growth-analytics-dbt',
    'eddy/growth-analytics-dbt',
    null,
    null,
    false
  ],
  ['/home/dev/code/worktrees.noindex/pr9785', 'train-9785', 9785, 'merged', false]
]

const worktrees: DetectedWorktree[] = ROWS.map(([path, branch]) => ({
  id: `${repo.id}::${path}`,
  repoId: repo.id,
  path,
  branch: branch ? `refs/heads/${branch}` : '',
  head: 'abc123',
  isBare: false,
  isMainWorktree: false,
  displayName: path.split('/').at(-1) ?? path,
  comment: '',
  linkedIssue: null,
  linkedPR: null,
  linkedLinearIssue: null,
  isArchived: false,
  isUnread: false,
  isPinned: false,
  sortOrder: 0,
  lastActivityAt: 0,
  ownership: 'external',
  selectedCheckout: false,
  visible: false
}))

const detected: DetectedWorktreeListResult = {
  repoId: repo.id,
  authoritative: true,
  source: 'git',
  worktrees
}

function buildStore(): Partial<AppState> {
  const prCache: Record<string, { data: unknown; fetchedAt: number }> = {}
  const tabsByWorktree: Record<string, unknown[]> = {}
  const ptyIdsByTabId: Record<string, string[]> = {}
  ROWS.forEach(([, branch, number, state, active], index) => {
    if (branch) {
      const [key] = getGitHubPRCacheKeyCandidates(repo, branch)
      prCache[key] = {
        data: number ? { number, state, title: branch } : null,
        fetchedAt: Date.now() + 60 * 60 * 1000
      }
    }
    if (active) {
      const tabId = `tab-${index}`
      tabsByWorktree[worktrees[index].id] = [{ id: tabId, worktreeId: worktrees[index].id }]
      ptyIdsByTabId[tabId] = [`pty-${index}`]
    }
  })
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: fixture seeds only the fields the list reads.
  return { repos: [repo], prCache, tabsByWorktree, ptyIdsByTabId } as unknown as Partial<AppState>
}

async function chooseGrouping(frame: HTMLElement, label: string): Promise<void> {
  const trigger = frame.querySelector<HTMLElement>('[aria-label="Group hidden worktrees by"]')
  trigger?.dispatchEvent(
    new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' })
  )
  await new Promise((resolve) => setTimeout(resolve, 100))
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (element) => element.textContent === label
  )
  option?.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse' }))
  option?.click()
  await new Promise((resolve) => setTimeout(resolve, 100))
}

function List(): React.JSX.Element {
  return (
    <div className="p-4">
      <HiddenWorktreeRecoveryList
        repo={repo}
        detected={detected}
        listState="ready"
        busyPath={null}
        toggling={false}
        onShow={async () => {}}
      />
    </div>
  )
}

export const byStatus = defineFixture({ width: 560, store: buildStore(), render: () => <List /> })

export const byLocation = defineFixture({
  width: 560,
  store: buildStore(),
  render: () => <List />,
  interact: (frame) => chooseGrouping(frame, 'By location')
})

export const byTopic = defineFixture({
  width: 560,
  store: buildStore(),
  render: () => <List />,
  interact: (frame) => chooseGrouping(frame, 'By topic')
})
