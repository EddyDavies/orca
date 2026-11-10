import type React from 'react'
import { useMemo, useRef } from 'react'
import { useAppStore } from '../../store'
import { advanceAgentSessionsTourPastNewTab } from '@/components/contextual-tours/agent-sessions-tour-new-tab'
import {
  resolveNewTabButtonAction,
  type ResolvedNewTabButtonAction
} from '../../../../shared/new-tab-button-action'
import type { TabBarCreateMenuController } from './tab-bar-create-menu-contract'

export type NewTabButtonClickAction = {
  action: ResolvedNewTabButtonAction
  /** Spread on the + trigger; empty while a plain click opens the menu. */
  triggerProps: Pick<
    React.ComponentProps<'button'>,
    'onPointerDown' | 'onClick' | 'onKeyDown' | 'onContextMenu'
  >
}

type ModifierEvent = { altKey: boolean; shiftKey: boolean }
const asksForMenu = (event: ModifierEvent): boolean => event.altKey || event.shiftKey

/** Lets a plain click on the tab bar's + run the user's chosen action; modified and right clicks keep the menu. */
export function useNewTabButtonClickAction({
  createMenu,
  showAgentLaunchItems = true,
  onNewTerminalTab
}: {
  createMenu: TabBarCreateMenuController
  showAgentLaunchItems?: boolean
  onNewTerminalTab: () => void
}): NewTabButtonClickAction {
  const setting = useAppStore((s) => s.settings?.newTabButtonAction)
  const action = useMemo(() => resolveNewTabButtonAction(setting), [setting])
  const pointerClaimedRef = useRef(false)
  if (action.kind === 'menu') {
    return { action, triggerProps: {} }
  }
  const {
    agentMenu,
    launchAgentRow,
    newTabMenuOpen,
    setNewTabMenuOpen,
    queueNewActiveTerminalFocusAfterNewTabMenuClose,
    runPendingNewTabMenuFocusAfterClose
  } = createMenu
  const launch = (): boolean => {
    if (action.kind === 'terminal') {
      queueNewActiveTerminalFocusAfterNewTabMenuClose()
      onNewTerminalTab()
      return true
    }
    const row =
      showAgentLaunchItems && agentMenu.state === 'settled'
        ? agentMenu.rows.find(
            (candidate) => candidate.agent === action.agent && candidate.kind !== 'chat-unavailable'
          )
        : undefined
    return row !== undefined && launchAgentRow(row) !== false
  }
  const run = (): void => {
    if (!launch()) {
      // Why: an agent that cannot start right now still leaves every other choice one click away.
      setNewTabMenuOpen(true)
      return
    }
    // Why: no menu closes on this path, so the queued focus handoff runs here.
    runPendingNewTabMenuFocusAfterClose()
    advanceAgentSessionsTourPastNewTab()
  }
  return {
    action,
    triggerProps: {
      onPointerDown: (event) => {
        pointerClaimedRef.current =
          !newTabMenuOpen && event.button === 0 && !event.ctrlKey && !asksForMenu(event)
        if (pointerClaimedRef.current) {
          // Why: stops Radix opening the menu on press, and keeps focus off the + button.
          event.preventDefault()
        }
      },
      onClick: (event) => {
        // Why: a press released elsewhere leaves the claim set; a keyboard click (detail 0) must not spend it.
        const claimed = pointerClaimedRef.current && event.detail > 0
        pointerClaimedRef.current = false
        if (claimed) {
          run()
        }
      },
      onKeyDown: (event) => {
        if (
          !newTabMenuOpen &&
          (event.key === 'Enter' || event.key === ' ') &&
          !event.repeat &&
          !asksForMenu(event)
        ) {
          event.preventDefault()
          run()
        }
      },
      onContextMenu: (event) => {
        event.preventDefault()
        setNewTabMenuOpen(true)
      }
    }
  }
}
