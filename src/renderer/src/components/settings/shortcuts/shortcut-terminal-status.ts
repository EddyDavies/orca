import {
  isKeybindingAllowedInTerminal,
  isKeybindingPotentialTerminalConflict,
  keybindingIsActiveInContext
} from '../../../../../shared/keybindings/effective'
import type {
  KeybindingDefinition,
  TerminalShortcutOverrides,
  TerminalShortcutOwner,
  TerminalShortcutPolicy
} from '../../../../../shared/keybindings/types'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'

export type ShortcutTerminalStatus = {
  label: string
  description: string
  /** Null when the row cannot be pinned (terminal-pane actions Orca always owns). */
  owner: TerminalShortcutOwner | 'default' | null
}

export function getShortcutTerminalStatus(
  definition: KeybindingDefinition,
  terminalShortcutPolicy: TerminalShortcutPolicy,
  hasEffectiveBinding: boolean,
  t: Translate = translate,
  terminalShortcutOverrides?: TerminalShortcutOverrides
): ShortcutTerminalStatus | undefined {
  if (!hasEffectiveBinding) {
    return undefined
  }
  const status = getUnpinnedShortcutTerminalStatus(definition, terminalShortcutPolicy, t)
  if (!status) {
    return undefined
  }
  const override = terminalShortcutOverrides?.[definition.id]
  if (status.owner === null || !override) {
    return status
  }
  return override === 'orca'
    ? {
        owner: 'orca',
        label: t('auto.components.settings.ShortcutTerminalOwner.alwaysOrca', 'Always Orca'),
        description: t(
          'auto.components.settings.ShortcutTerminalOwner.alwaysOrcaDescription',
          'Runs in Orca even while a terminal or TUI has keyboard focus.'
        )
      }
    : {
        owner: 'terminal',
        label: t(
          'auto.components.settings.ShortcutTerminalOwner.alwaysTerminal',
          'Always terminal'
        ),
        description: t(
          'auto.components.settings.ShortcutTerminalOwner.alwaysTerminalDescription',
          'Goes to the terminal or TUI while it has keyboard focus.'
        )
      }
}

function getUnpinnedShortcutTerminalStatus(
  definition: KeybindingDefinition,
  terminalShortcutPolicy: TerminalShortcutPolicy,
  t: Translate
): ShortcutTerminalStatus | undefined {
  if (definition.scope === 'terminal' && isKeybindingAllowedInTerminal(definition)) {
    return {
      owner: null,
      label: t('auto.components.settings.ShortcutsPane.cb02e00202', 'Terminal'),
      description: t(
        'auto.components.settings.ShortcutsPane.781cb74d22',
        'Runs from terminal panes.'
      )
    }
  }
  if (isKeybindingAllowedInTerminal(definition)) {
    return {
      owner: 'default',
      label: t('auto.components.settings.ShortcutsPane.25b0004fbf', 'Terminal active'),
      description: t(
        'auto.components.settings.ShortcutsPane.3c0fac059a',
        'Still runs while a terminal has keyboard focus.'
      )
    }
  }
  if (!isKeybindingPotentialTerminalConflict(definition)) {
    return undefined
  }
  const activeInTerminal = keybindingIsActiveInContext(definition, {
    context: 'terminal',
    terminalShortcutPolicy
  })
  return activeInTerminal
    ? {
        owner: 'default',
        label: t('auto.components.settings.ShortcutsPane.2a0e8aeccf', 'Orca first'),
        description: t(
          'auto.components.settings.ShortcutsPane.dfa8ff612f',
          'Also runs while a terminal or TUI has keyboard focus.'
        )
      }
    : {
        owner: 'default',
        label: t('auto.components.settings.ShortcutsPane.5c65d5db9d', 'Terminal first'),
        description: t(
          'auto.components.settings.ShortcutsPane.f0b35b0b2e',
          'Disabled while a terminal or TUI has keyboard focus.'
        )
      }
}
