import type { TuiAgent } from './agent-launch/catalog/tui-agent'
import { isTuiAgent } from './agent-launch/catalog/tui-agent-config'

/** What a plain click on the tab bar's + does; `menu` keeps the dropdown as the click target. */
export type NewTabButtonAction = 'menu' | 'terminal' | `agent:${TuiAgent}`

export type ResolvedNewTabButtonAction =
  | { kind: 'menu' }
  | { kind: 'terminal' }
  | { kind: 'agent'; agent: TuiAgent }

const AGENT_PREFIX = 'agent:'

export function newTabButtonAgentAction(agent: TuiAgent): NewTabButtonAction {
  return `${AGENT_PREFIX}${agent}`
}

/** Missing, malformed and unknown-agent values all read as the menu. */
export function resolveNewTabButtonAction(value: unknown): ResolvedNewTabButtonAction {
  if (value === 'terminal') {
    return { kind: 'terminal' }
  }
  if (typeof value === 'string' && value.startsWith(AGENT_PREFIX)) {
    const agent = value.slice(AGENT_PREFIX.length)
    if (isTuiAgent(agent)) {
      return { kind: 'agent', agent }
    }
  }
  return { kind: 'menu' }
}

export function storedNewTabButtonAction(action: ResolvedNewTabButtonAction): NewTabButtonAction {
  return action.kind === 'agent' ? newTabButtonAgentAction(action.agent) : action.kind
}
