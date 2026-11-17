import { defineFixture } from '../../../../component-fixtures/component-fixture'
import { getDefaultSettings } from '../../../../../../shared/orca-profiles/constants'
import { computerAwakeSettingsForMode } from '../../../../../../shared/app-lifecycle/computer-awake-mode'
import { AgentAwakeSetting } from './AgentAwakeSetting'

const agentMode = {
  ...getDefaultSettings('/home/test'),
  ...computerAwakeSettingsForMode('auto')
}

export const lidClosedOff = defineFixture({
  width: 760,
  store: { settings: agentMode },
  render: () => <AgentAwakeSetting settings={agentMode} updateSettings={() => {}} />
})

const lidClosedAwake = { ...agentMode, keepAwakeWithLidClosed: true }

export const lidClosedOn = defineFixture({
  width: 760,
  store: { settings: lidClosedAwake },
  render: () => <AgentAwakeSetting settings={lidClosedAwake} updateSettings={() => {}} />
})
