import { EventEmitter } from 'node:events'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MacosLidSleepAssertion } from './macos-lid-sleep-assertion'

class FakeLidHelperProcess extends EventEmitter {
  pid = 123
  stdin = Object.assign(new EventEmitter(), { destroy: vi.fn() })
  kill = vi.fn(() => true)
}

const HELPER_PATH = '/Applications/Orca.app/Contents/MacOS/orca-lid-awake'

describe('MacosLidSleepAssertion', () => {
  let dir: string
  let markerPath: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'orca-lid-awake-test-'))
    markerPath = join(dir, 'lid-closed-awake-hold')
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  function createAssertion(spawn: () => FakeLidHelperProcess): MacosLidSleepAssertion {
    return new MacosLidSleepAssertion({
      helperPath: HELPER_PATH,
      logger: { debug: vi.fn(), warn: vi.fn() },
      markerPath,
      platform: 'darwin',
      spawn
    })
  }

  it('holds through the helper with the battery cutoff and releases by closing its stdin', () => {
    const helper = new FakeLidHelperProcess()
    const spawn = vi.fn(() => helper)
    const assertion = createAssertion(spawn)

    assertion.start('status-change')

    expect((spawn.mock.calls as unknown[][]).map(([program, args]) => [program, args])).toEqual([
      [HELPER_PATH, ['hold', '20']]
    ])
    expect(existsSync(markerPath)).toBe(true)

    assertion.stop('settings-change')

    expect(helper.stdin.destroy).toHaveBeenCalledTimes(1)
    expect(existsSync(markerPath)).toBe(false)
  })

  it('restores lid sleep on launch when a crashed run left its hold marker', () => {
    writeFileSync(markerPath, '')
    const spawn = vi.fn(() => new FakeLidHelperProcess())

    createAssertion(spawn)

    expect((spawn.mock.calls as unknown[][]).map(([program, args]) => [program, args])).toEqual([
      [HELPER_PATH, ['restore']]
    ])
    expect(existsSync(markerPath)).toBe(false)
  })

  it('restores lid sleep itself when the helper was killed before the hold ended', () => {
    const spawn = vi.fn(() => new FakeLidHelperProcess())
    const assertion = createAssertion(spawn)
    assertion.start('status-change')
    spawn.mock.results[0].value.emit('exit', null, 'SIGKILL')

    assertion.stop('settings-change')

    expect((spawn.mock.calls as unknown[][]).map(([program, args]) => [program, args])).toEqual([
      [HELPER_PATH, ['hold', '20']],
      [HELPER_PATH, ['restore']]
    ])
  })
})
