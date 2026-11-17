import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: {}, powerMonitor: null, powerSaveBlocker: {} }))

import { AgentAwakeService } from './agent-awake-service'

function createHold() {
  const hold = {
    held: false,
    start: () => {
      hold.held = true
    },
    stop: () => {
      hold.held = false
    },
    dispose: () => {}
  }
  return hold
}

describe('AgentAwakeService lid-closed hold', () => {
  it('holds the macOS lid only while opted in and the awake mode is active', () => {
    const macosLid = createHold()
    const service = new AgentAwakeService({
      blocker: { start: () => 1, stop: () => {}, isStarted: () => false },
      linuxAssertion: createHold(),
      macosAssertion: createHold(),
      macosLidAssertion: macosLid,
      platform: 'darwin',
      powerMonitor: null
    })

    service.setMode('on')
    expect(macosLid.held).toBe(false)

    service.setLidClosedAwakeEnabled(true)
    expect(macosLid.held).toBe(true)

    service.setMode('off')
    expect(macosLid.held).toBe(false)

    service.setMode('on')
    expect(macosLid.held).toBe(true)

    service.setLidClosedAwakeEnabled(false)
    expect(macosLid.held).toBe(false)
  })
})
