import { existsSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { spawnProcess } from '@orca/process-host'
import { LID_CLOSED_AWAKE_BATTERY_CUTOFF_PERCENT } from '../../shared/app-lifecycle/computer-awake-mode'
import {
  ChildHeldLidSleepAssertion,
  type ChildHeldLidSleepAssertionOptions,
  type LidHolderSpawn
} from './child-held-lid-sleep-assertion'

// Bundled Swift helper (native/lid-awake-macos): disables clamshell sleep until stdin EOF.
const HELPER_EXECUTABLE = 'orca-lid-awake'

type MacosLidSleepAssertionOptions = ChildHeldLidSleepAssertionOptions & {
  helperPath?: string
  /** Outlives a crash so the next launch restores lid sleep a killed helper never released. */
  markerPath: string
}

export class MacosLidSleepAssertion {
  private readonly holder: ChildHeldLidSleepAssertion
  private readonly helperPath: string
  private readonly logger: Pick<Console, 'debug' | 'warn'>
  private readonly markerPath: string
  private readonly platform: NodeJS.Platform
  private readonly spawn: LidHolderSpawn
  private holdRequested = false

  constructor(options: MacosLidSleepAssertionOptions) {
    this.helperPath = options.helperPath ?? join(dirname(process.execPath), HELPER_EXECUTABLE)
    this.logger = options.logger ?? console
    this.markerPath = options.markerPath
    this.platform = options.platform ?? process.platform
    this.spawn =
      options.spawn ?? ((program, args, { stdio }) => spawnProcess({ program, args, stdio }))
    this.holder = new ChildHeldLidSleepAssertion(
      {
        platform: 'darwin',
        label: 'macOS',
        failureReasonPrefix: 'macos-lid-assertion',
        program: this.helperPath,
        args: ['hold', String(LID_CLOSED_AWAKE_BATTERY_CUTOFF_PERCENT)]
      },
      { ...options, spawn: this.spawn }
    )
    if (this.platform === 'darwin' && existsSync(this.markerPath)) {
      this.restoreLidSleep()
      this.clearMarker()
    }
  }

  start(reason: string): void {
    if (this.platform !== 'darwin') {
      return
    }
    if (!this.holdRequested) {
      this.holdRequested = true
      this.writeMarker()
    }
    this.holder.start(reason)
  }

  stop(reason: string): void {
    if (!this.holdRequested) {
      return
    }
    this.holdRequested = false
    // A live helper restores on stdin EOF; a killed one left the kernel switch set.
    const helperAlive = this.holder.holding
    this.holder.stop(reason)
    if (!helperAlive) {
      this.restoreLidSleep()
    }
    this.clearMarker()
  }

  dispose(): void {
    this.stop('dispose')
  }

  private restoreLidSleep(): void {
    try {
      const child = this.spawn(this.helperPath, ['restore'], {
        stdio: ['pipe', 'ignore', 'ignore'],
        windowsHide: true
      })
      const onError = (error: Error): void => {
        this.logger.warn('[agent-awake] failed to restore macOS lid sleep', { error })
      }
      child.on('error', onError)
      child.stdin?.on('error', onError)
      child.stdin?.destroy()
    } catch (error) {
      this.logger.warn('[agent-awake] failed to restore macOS lid sleep', { error })
    }
  }

  private writeMarker(): void {
    try {
      writeFileSync(this.markerPath, '')
    } catch (error) {
      this.logger.warn('[agent-awake] failed to write macOS lid hold marker', { error })
    }
  }

  private clearMarker(): void {
    try {
      rmSync(this.markerPath, { force: true })
    } catch (error) {
      this.logger.warn('[agent-awake] failed to clear macOS lid hold marker', { error })
    }
  }
}
