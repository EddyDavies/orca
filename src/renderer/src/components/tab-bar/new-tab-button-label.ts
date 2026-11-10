import type { Translate } from '@/i18n/use-translate'
import { getAgentLabel } from '@/lib/agent-catalog/agent-catalog'
import type { ResolvedNewTabButtonAction } from '../../../../shared/new-tab-button-action'

/** Names what a plain click does, and how to reach the menu once it no longer opens it. */
export function newTabButtonLabel(action: ResolvedNewTabButtonAction, t: Translate): string {
  switch (action.kind) {
    case 'menu':
      return t('auto.components.tab.bar.TabBar.b1a132357f', 'New tab')
    case 'terminal':
      return t(
        'components.tabBar.newTabButton.terminalHint',
        'New terminal (Shift-click or right-click for more)'
      )
    case 'agent':
      return t(
        'components.tabBar.newTabButton.agentHint',
        'New {{agent}} agent (Shift-click or right-click for more)',
        { agent: getAgentLabel(action.agent) }
      )
  }
}
