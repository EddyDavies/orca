import type React from 'react'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import {
  newTabButtonAgentAction,
  resolveNewTabButtonAction,
  storedNewTabButtonAction
} from '../../../../../shared/new-tab-button-action'
import { filterEnabledTuiAgents } from '../../../../../shared/agent-launch/catalog/tui-agent-selection'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select'
import { SearchableSetting } from '../section-layout/SearchableSetting'
import { SettingsRow } from '../form-controls/SettingsFormControls'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { getAgentCatalog } from '@/lib/agent-catalog/agent-catalog'
import { useAppStateValue } from '@/store/retained-views/app-state-view'
import { readNativeDetectedAgents } from '@/store/slices/agent-inventory/local-detected-agent-store-state'
import { useTranslate } from '@/i18n/use-translate'

export function NewTabButtonActionSetting({
  settings,
  keywords,
  updateSettings
}: {
  settings: Pick<GlobalSettings, 'newTabButtonAction' | 'disabledTuiAgents'>
  keywords?: string[]
  updateSettings: (updates: Partial<GlobalSettings>) => Promise<void> | void
}): React.JSX.Element {
  const t = useTranslate()
  const installedHere = useAppStateValue(readNativeDetectedAgents)
  const action = resolveNewTabButtonAction(settings.newTabButtonAction)
  const enabled = new Set(
    filterEnabledTuiAgents(
      getAgentCatalog().map((entry) => entry.id),
      settings.disabledTuiAgents
    )
  )
  // The saved agent stays listed even when this computer no longer detects it.
  const agents = getAgentCatalog().filter(
    (entry) =>
      (action.kind === 'agent' && action.agent === entry.id) ||
      (enabled.has(entry.id) && (installedHere === null || installedHere.includes(entry.id)))
  )
  const title = t('settings.general.newTabButton.title', 'New tab button')
  const description = t(
    'settings.general.newTabButton.description',
    'What clicking + in the tab bar does. Shift-click or right-click always opens the menu.'
  )
  return (
    <SearchableSetting
      title={title}
      description={description}
      keywords={keywords}
      className="max-w-none"
    >
      <SettingsRow
        label={title}
        description={description}
        control={
          <Select
            value={storedNewTabButtonAction(action)}
            onValueChange={(next) =>
              void updateSettings({
                newTabButtonAction: storedNewTabButtonAction(resolveNewTabButtonAction(next))
              })
            }
          >
            <SelectTrigger className="w-[180px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="menu">
                {t('settings.general.newTabButton.menu', 'Open the menu')}
              </SelectItem>
              <SelectItem value="terminal">
                {t('settings.general.newTabButton.terminal', 'New terminal')}
              </SelectItem>
              {agents.map((entry) => (
                <SelectItem key={entry.id} value={newTabButtonAgentAction(entry.id)}>
                  <AgentIcon agent={entry.id} size={14} />
                  {entry.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />
    </SearchableSetting>
  )
}
