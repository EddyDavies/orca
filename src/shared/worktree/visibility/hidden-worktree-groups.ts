import type { DetectedWorktree } from '../types'

export type HiddenWorktreeGroupBy = 'status' | 'location' | 'topic'

export type HiddenWorktreeStatus = 'open-pr' | 'draft-pr' | 'active' | 'no-pr' | 'merged' | 'closed'

export const HIDDEN_WORKTREE_STATUS_ORDER: readonly HiddenWorktreeStatus[] = [
  'open-pr',
  'draft-pr',
  'active',
  'no-pr',
  'merged',
  'closed'
]

export type HiddenWorktreeLocationKind = 'claude-agent' | 'orca-workspace' | 'folder'

export type HiddenWorktreeFacts = {
  /** Lowercase hosted review state ('open' | 'draft' | 'merged' | 'closed'), null when none is known. */
  reviewState: string | null
  reviewNumber?: number
  /** An agent session or live terminal runs inside the worktree. */
  active: boolean
}

export type HiddenWorktreeGroupKey =
  | { kind: 'status'; status: HiddenWorktreeStatus }
  | { kind: 'location'; locationKind: HiddenWorktreeLocationKind; parentPath: string }
  | { kind: 'topic'; topic: string | null }

export type HiddenWorktreeGroup<T> = {
  id: string
  key: HiddenWorktreeGroupKey
  worktrees: T[]
}

type GroupableWorktree = Pick<DetectedWorktree, 'id' | 'path' | 'branch' | 'displayName'> &
  Partial<Pick<DetectedWorktree, 'ownership'>>

export function getHiddenWorktreeStatus(
  facts: HiddenWorktreeFacts | undefined
): HiddenWorktreeStatus {
  const state = facts?.reviewState
  if (state === 'open') {
    return 'open-pr'
  }
  if (state === 'draft') {
    return 'draft-pr'
  }
  if (state === 'merged' || state === 'closed') {
    return state
  }
  return facts?.active ? 'active' : 'no-pr'
}

function splitPath(path: string): { parent: string; segments: string[] } {
  const trimmed = path.replace(/[\\/]+$/, '')
  const cut = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'))
  const parent = cut > 0 ? trimmed.slice(0, cut) : trimmed
  return { parent, segments: parent.split(/[\\/]/).filter(Boolean) }
}

export function getHiddenWorktreeLocation(worktree: GroupableWorktree): {
  locationKind: HiddenWorktreeLocationKind
  parentPath: string
} {
  const { parent, segments } = splitPath(worktree.path)
  const at = (name: string): number => segments.lastIndexOf(name)
  const claude = at('.claude')
  if (
    worktree.ownership === 'agent-scratch' ||
    (claude !== -1 && segments[claude + 1] === 'worktrees')
  ) {
    return { locationKind: 'claude-agent', parentPath: parent }
  }
  const orca = segments.findIndex(
    (segment, index) =>
      /^orca$/i.test(segment) && /^workspaces(\.noindex)?$/i.test(segments[index + 1] ?? '')
  )
  return { locationKind: orca !== -1 ? 'orca-workspace' : 'folder', parentPath: parent }
}

const TICKET_PATTERN = /^([a-z][a-z0-9]{1,9})-(\d+)(?:-|$)/i

function branchLeaf(worktree: GroupableWorktree): string {
  const branch = worktree.branch.replace(/^refs\/heads\//, '').trim()
  const source =
    branch || worktree.displayName || splitPath(`${worktree.path}/x`).segments.at(-1) || ''
  return (source.split('/').at(-1) ?? '').toLowerCase()
}

type TopicCandidates = { ticket: string | null; stem: string | null }

function topicCandidates(leaf: string, ticketPrefixes: ReadonlySet<string>): TopicCandidates {
  const ticketMatch = TICKET_PATTERN.exec(leaf)
  const ticket = ticketMatch ? `${ticketMatch[1]}-${ticketMatch[2]}`.toUpperCase() : null
  const rest = ticketMatch ? leaf.slice(ticketMatch[0].length) : leaf
  const words = rest.split(/[-_.]+/).filter((word) => word && !/^\d+$/.test(word))
  const first = words[0] ?? null
  // `pal-id-editor` shares the team prefix, so its stem is the first two words.
  const stem = first && ticketPrefixes.has(first) && words[1] ? `${first}-${words[1]}` : first
  return { ticket, stem }
}

/** Coarse work topic per worktree: a shared ticket, else a shared branch stem, else null. */
export function getHiddenWorktreeTopics<T extends GroupableWorktree>(
  worktrees: readonly T[]
): Map<string, string | null> {
  const leaves = worktrees.map((worktree) => branchLeaf(worktree))
  const ticketPrefixes = new Set<string>()
  for (const leaf of leaves) {
    const match = TICKET_PATTERN.exec(leaf)
    if (match) {
      ticketPrefixes.add(match[1].toLowerCase())
    }
  }
  const candidates = leaves.map((leaf) => topicCandidates(leaf, ticketPrefixes))
  const counts = new Map<string, number>()
  const bump = (key: string | null): void => {
    if (key) {
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  for (const { ticket, stem } of candidates) {
    bump(ticket ? `ticket:${ticket}` : null)
    bump(stem ? `stem:${stem}` : null)
  }
  const shared = (key: string | null): boolean => key !== null && (counts.get(key) ?? 0) >= 2
  const topics = new Map<string, string | null>()
  worktrees.forEach((worktree, index) => {
    const { ticket, stem } = candidates[index]
    topics.set(
      worktree.id,
      shared(ticket ? `ticket:${ticket}` : null)
        ? ticket
        : shared(stem ? `stem:${stem}` : null)
          ? stem
          : null
    )
  })
  return topics
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })
}

const LOCATION_ORDER: readonly HiddenWorktreeLocationKind[] = [
  'folder',
  'claude-agent',
  'orca-workspace'
]

/**
 * Groups hidden worktrees for scanning. Groups follow the work's urgency within each view, and rows
 * inside a group put open reviews, then running agents, first; merged and closed reviews sink.
 */
export function groupHiddenWorktrees<T extends GroupableWorktree>(
  worktrees: readonly T[],
  groupBy: HiddenWorktreeGroupBy,
  factsById: ReadonlyMap<string, HiddenWorktreeFacts>
): HiddenWorktreeGroup<T>[] {
  const statusRank = (worktree: T): number =>
    HIDDEN_WORKTREE_STATUS_ORDER.indexOf(getHiddenWorktreeStatus(factsById.get(worktree.id)))
  const compareRows = (a: T, b: T): number =>
    statusRank(a) - statusRank(b) ||
    Number(factsById.get(b.id)?.active === true) - Number(factsById.get(a.id)?.active === true) ||
    compareText(a.displayName, b.displayName) ||
    compareText(a.path, b.path)

  const groups = new Map<string, HiddenWorktreeGroup<T>>()
  const topics = groupBy === 'topic' ? getHiddenWorktreeTopics(worktrees) : null
  for (const worktree of worktrees) {
    let key: HiddenWorktreeGroupKey
    if (groupBy === 'status') {
      key = { kind: 'status', status: getHiddenWorktreeStatus(factsById.get(worktree.id)) }
    } else if (groupBy === 'location') {
      key = { kind: 'location', ...getHiddenWorktreeLocation(worktree) }
    } else {
      key = { kind: 'topic', topic: topics?.get(worktree.id) ?? null }
    }
    const id =
      key.kind === 'status'
        ? `status:${key.status}`
        : key.kind === 'location'
          ? `location:${key.parentPath}`
          : `topic:${key.topic ?? ''}`
    const group = groups.get(id) ?? { id, key, worktrees: [] }
    group.worktrees.push(worktree)
    groups.set(id, group)
  }

  const groupRank = (group: HiddenWorktreeGroup<T>): number =>
    Math.min(...group.worktrees.map((worktree) => statusRank(worktree)))
  const compareGroups = (a: HiddenWorktreeGroup<T>, b: HiddenWorktreeGroup<T>): number => {
    if (a.key.kind === 'status' && b.key.kind === 'status') {
      return (
        HIDDEN_WORKTREE_STATUS_ORDER.indexOf(a.key.status) -
        HIDDEN_WORKTREE_STATUS_ORDER.indexOf(b.key.status)
      )
    }
    if (a.key.kind === 'location' && b.key.kind === 'location') {
      return (
        LOCATION_ORDER.indexOf(a.key.locationKind) - LOCATION_ORDER.indexOf(b.key.locationKind) ||
        compareText(a.key.parentPath, b.key.parentPath)
      )
    }
    if (a.key.kind === 'topic' && b.key.kind === 'topic') {
      // Untopical leftovers trail the named topics.
      return (
        Number(a.key.topic === null) - Number(b.key.topic === null) ||
        groupRank(a) - groupRank(b) ||
        b.worktrees.length - a.worktrees.length ||
        compareText(a.key.topic ?? '', b.key.topic ?? '')
      )
    }
    return 0
  }

  const sorted = [...groups.values()]
  for (const group of sorted) {
    group.worktrees.sort(compareRows)
  }
  return sorted.sort(compareGroups)
}
