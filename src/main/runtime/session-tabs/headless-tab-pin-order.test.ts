import { expect, it, vi } from 'vitest'
import { HEADLESS_RUNTIME_WINDOW_ID } from '../../../shared/remote-runtime/session-graph/runtime-session-contracts'

await import('../orca-runtime-tests/runtime-test-module-registration.spec')
await import('../orca-runtime-tests/orca-runtime-test-lifecycle.spec')
const { TEST_WORKTREE_ID, TEST_WORKTREE_PATH } =
  await import('../orca-runtime-tests/orca-runtime-test-fixtures.spec')
const { SURFACE_TAB_ID } = await import('../terminal/surface/terminal-surface-replies.test-fixture')
const { SECOND_TAB_ID, THIRD_TAB_ID, tabStrip, threeTabSurfaceRuntime } =
  await import('./session-tabs-layout-moves.test-fixture')

const WORKTREE = `id:${TEST_WORKTREE_ID}`

async function headlessRuntime() {
  const harness = threeTabSurfaceRuntime()
  await harness.runtime.syncWindowGraph(HEADLESS_RUNTIME_WINDOW_ID, { tabs: [], leaves: [] })
  harness.runtime.setPtyController({
    spawn: vi.fn(async () => ({ id: 'pty-new' })),
    write: () => true,
    kill: () => true,
    stopAndWait: async () => true,
    getForegroundProcess: async () => null,
    listProcesses: async () =>
      ['pty-a', 'pty-b'].map((id) => ({ id, cwd: TEST_WORKTREE_PATH, title: 'sh' }))
  })
  await harness.runtime.listMobileSessionTabs(WORKTREE)
  return harness
}

const parentOrder = (rows: readonly { type: string; id: string; parentTabId?: string }[]) => [
  ...new Set(rows.map((row) => (row.type === 'terminal' ? row.parentTabId! : row.id)))
]

it('moves a tab pinned on a windowless server to the front of the pinned run, and keeps it there', async () => {
  const { runtime, store } = await headlessRuntime()

  await runtime.setMobileSessionTabProps(WORKTREE, { tabId: THIRD_TAB_ID, isPinned: true })
  await runtime.setMobileSessionTabProps(WORKTREE, { tabId: SECOND_TAB_ID, isPinned: true })

  const pinnedFirst = [SECOND_TAB_ID, THIRD_TAB_ID, SURFACE_TAB_ID]
  const listed = await runtime.listMobileSessionTabs(WORKTREE)
  expect(tabStrip(listed)).toEqual([pinnedFirst])
  expect(parentOrder(listed.tabs)).toEqual(pinnedFirst)
  expect(store.getSession().tabGroups?.[TEST_WORKTREE_ID]?.[0]?.tabOrder).toEqual(pinnedFirst)

  await runtime.setMobileSessionTabProps(WORKTREE, { tabId: SECOND_TAB_ID, isPinned: false })

  const unpinned = [THIRD_TAB_ID, SECOND_TAB_ID, SURFACE_TAB_ID]
  expect(tabStrip(await runtime.listMobileSessionTabs(WORKTREE))).toEqual([unpinned])
})
