import { describe, expect, it } from 'vitest'
import {
  getHiddenWorktreeLocation,
  getHiddenWorktreeTopics,
  groupHiddenWorktrees,
  type HiddenWorktreeFacts
} from './hidden-worktree-groups'

function row(path: string, branch: string) {
  const name = path.split('/').at(-1) ?? path
  return { id: `repo::${path}`, path, branch, displayName: name }
}

describe('hidden worktree groups', () => {
  it('derives topics from shared tickets and branch stems only', () => {
    const rows = [
      row('/w/pal-4520-merge-tracker', 'eddy/pal-4520-merge-tracker'),
      row('/w/pal-4520-review-fixes', 'eddy/pal-4520-review-fixes'),
      row('/w/merge-train-batch', 'eddy/merge-train-batch'),
      row('/w/call-readiness', 'refs/heads/eddy/call-readiness-context'),
      row('/w/call-voice', 'eddy/call-voice-context-pr'),
      row('/w/pal-id-editor-batch', 'eddy/pal-id-editor-batch'),
      row('/w/pal-id-confirm', 'devin/pal-id-confirm-sheet'),
      row('/w/luma-mcp-first', 'eddy/luma-mcp-first'),
      row('/w/skills-live', '')
    ]
    const topics = getHiddenWorktreeTopics(rows)
    expect(rows.map((r) => topics.get(r.id))).toEqual([
      'PAL-4520',
      'PAL-4520',
      'merge',
      'call',
      'call',
      'pal-id',
      'pal-id',
      null,
      null
    ])
  })

  it('classifies where a worktree lives', () => {
    expect(getHiddenWorktreeLocation(row('/r/.claude/worktrees/agent-a1', 'x')).locationKind).toBe(
      'claude-agent'
    )
    expect(getHiddenWorktreeLocation(row('/h/orca/workspaces/pa/x', 'x')).locationKind).toBe(
      'orca-workspace'
    )
    expect(getHiddenWorktreeLocation(row('C:\\code\\worktree.noindex\\x', 'x'))).toEqual({
      locationKind: 'folder',
      parentPath: 'C:\\code\\worktree.noindex'
    })
  })

  it('puts open reviews first, running agents next, and merged or closed last', () => {
    const rows = ['a', 'b', 'c', 'd', 'e', 'f'].map((n) => row(`/w/${n}`, `eddy/${n}`))
    const facts = new Map<string, HiddenWorktreeFacts>([
      [rows[0].id, { reviewState: 'merged', active: true }],
      [rows[1].id, { reviewState: null, active: false }],
      [rows[2].id, { reviewState: 'open', active: false }],
      [rows[3].id, { reviewState: null, active: true }],
      [rows[4].id, { reviewState: 'draft', active: false }],
      [rows[5].id, { reviewState: 'open', active: true }]
    ])
    const flat = groupHiddenWorktrees(rows, 'status', facts).flatMap((g) =>
      g.worktrees.map((w) => w.displayName)
    )
    expect(flat).toEqual(['f', 'c', 'e', 'd', 'b', 'a'])
    const byLocation = groupHiddenWorktrees(rows, 'location', facts)
    expect(byLocation[0].worktrees.map((w) => w.displayName)).toEqual(flat)
  })
})
