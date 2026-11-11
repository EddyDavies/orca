import React from 'react'
import { ChevronDown, Terminal } from 'lucide-react'
import type {
  KeybindingActionId,
  TerminalShortcutOwner
} from '../../../../../shared/keybindings/types'
import { useAppStore } from '../../../store/index'
import { Badge } from '../../ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '../../ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '../../ui/tooltip'
import type { ShortcutTerminalStatus } from './shortcut-terminal-status'
import { useTranslate } from '@/i18n/use-translate'

export function ShortcutTerminalOwnerMenu({
  actionId,
  title,
  status
}: {
  actionId: KeybindingActionId
  title: string
  status: ShortcutTerminalStatus
}): React.JSX.Element {
  const t = useTranslate()
  const setOwner = (owner: TerminalShortcutOwner | null): void => {
    const { settings, updateSettings } = useAppStore.getState()
    const next = { ...settings?.terminalShortcutOverrides }
    if (owner) {
      next[actionId] = owner
    } else {
      delete next[actionId]
    }
    void updateSettings({ terminalShortcutOverrides: next })
  }
  const badge = (
    <>
      <Terminal className="size-3" />
      {status.label}
    </>
  )
  if (status.owner === null) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant="outline">{badge}</Badge>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={4}>
          {status.description}
        </TooltipContent>
      </Tooltip>
    )
  }
  return (
    <DropdownMenu modal={false}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="shrink-0 cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={t(
                'auto.components.settings.ShortcutTerminalOwner.menuLabel',
                'Who handles {{value0}} in terminals',
                { value0: title }
              )}
            >
              <Badge variant="outline">
                {badge}
                <ChevronDown className="size-3" />
              </Badge>
            </button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={4}>
          {status.description}
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>
          {t('auto.components.settings.ShortcutTerminalOwner.heading', 'In terminals')}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={status.owner}
          onValueChange={(value) =>
            setOwner(value === 'orca' || value === 'terminal' ? value : null)
          }
        >
          <DropdownMenuRadioItem value="default">
            {t('auto.components.settings.ShortcutTerminalOwner.followDefault', 'Follow default')}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="orca">
            {t('auto.components.settings.ShortcutTerminalOwner.alwaysOrca', 'Always Orca')}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="terminal">
            {t('auto.components.settings.ShortcutTerminalOwner.alwaysTerminal', 'Always terminal')}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
