import { spawnProcess } from '@orca/process-host'

const LID_SLEEP_ASSERTION_RETRY_MS = 30_000
// Consecutive failures double the retry delay up to this many base delays.
const MAX_RETRY_BACKOFF_FACTOR = 16

type Logger = Pick<Console, 'debug' | 'warn'>

type LidHolderErrorListener = (error: Error & { code?: string }) => void
type LidHolderExitListener = (code: number | null, signal: NodeJS.Signals | null) => void

type LidHolderProcess = {
  kill: () => boolean
  stdin: {
    destroy(): void
    on(event: 'error', listener: LidHolderErrorListener): void
  } | null
  on(event: 'error', listener: LidHolderErrorListener): void
  on(event: 'exit', listener: LidHolderExitListener): void
  on(event: 'close', listener: () => void): void
  off(event: 'error', listener: LidHolderErrorListener): void
  off(event: 'exit', listener: LidHolderExitListener): void
  off(event: 'close', listener: () => void): void
  pid?: number
}

export type LidHolderSpawn = (
  command: string,
  args: string[],
  options: { stdio: ['pipe', 'ignore', 'ignore']; windowsHide: true; shell?: false }
) => LidHolderProcess

export type ChildHeldLidSleepAssertionOptions = {
  logger?: Logger
  now?: () => number
  onUnexpectedFailure?: (reason: string) => void
  platform?: NodeJS.Platform
  spawn?: LidHolderSpawn
}

type LidHolderCommand = {
  /** The only platform this holder runs on. */
  platform: NodeJS.Platform
  /** Log name, e.g. "Linux". */
  label: string
  /** Prefix of the reasons passed to onUnexpectedFailure. */
  failureReasonPrefix: string
  program: string
  /** Must hold until stdin EOF so a killed Orca still releases the lid. */
  args: string[]
}

/** Holds lid-close sleep off through a child process that releases on stdin EOF. */
export class ChildHeldLidSleepAssertion {
  private readonly logger: Logger
  private readonly now: () => number
  private readonly onUnexpectedFailure: (reason: string) => void
  private readonly platform: NodeJS.Platform
  private readonly spawn: LidHolderSpawn
  private readonly command: LidHolderCommand
  private child: LidHolderProcess | null = null
  private childStartedAt: number | null = null
  private consecutiveFailures = 0
  private retryNotBefore: number | null = null
  private retryTimer: ReturnType<typeof setTimeout> | null = null
  private commandUnavailable = false
  private lastFailureKey: string | null = null
  private warnedForLastFailure = false
  private readonly intentionalStops = new WeakSet<LidHolderProcess>()
  private readonly reportedFailures = new WeakSet<LidHolderProcess>()
  private readonly childCleanups = new WeakMap<LidHolderProcess, () => void>()

  constructor(command: LidHolderCommand, options: ChildHeldLidSleepAssertionOptions = {}) {
    this.command = command
    this.logger = options.logger ?? console
    this.now = options.now ?? Date.now
    this.onUnexpectedFailure = options.onUnexpectedFailure ?? (() => {})
    this.platform = options.platform ?? process.platform
    this.spawn =
      options.spawn ?? ((program, args, { stdio }) => spawnProcess({ program, args, stdio }))
  }

  /** True while a holder process is alive. */
  get holding(): boolean {
    return this.child !== null
  }

  start(reason: string): void {
    if (this.platform !== this.command.platform || this.child || this.commandUnavailable) {
      return
    }
    if (this.retryNotBefore !== null && this.now() < this.retryNotBefore) {
      this.scheduleRetry()
      return
    }

    let child: LidHolderProcess
    try {
      child = this.spawn(this.command.program, this.command.args, {
        stdio: ['pipe', 'ignore', 'ignore'],
        windowsHide: true
      })
    } catch (error) {
      this.handleFailure('spawn-error', reason, error, 'spawn-error')
      return
    }

    this.child = child
    this.childStartedAt = this.now()
    const onError: LidHolderErrorListener = (error) => {
      this.handleChildFailure(
        child,
        `error:${String(error.code ?? error.message)}`,
        'error',
        reason,
        error
      )
    }
    const onExit: LidHolderExitListener = (code, signal) => {
      this.handleChildFailure(child, `exit:${String(code)}:${String(signal)}`, 'exit', reason, {
        code,
        signal
      })
    }
    const onClose = (): void => this.detachChildListeners(child)
    this.childCleanups.set(child, () => {
      child.off('error', onError)
      child.off('exit', onExit)
      child.off('close', onClose)
    })
    child.on('error', onError)
    child.on('exit', onExit)
    child.on('close', onClose)
    child.stdin?.on('error', onError)
    // Not a held lock yet: the holder can still exit right after spawning.
    this.resetRetrySuppression()
  }

  stop(_reason: string): void {
    this.resetRetrySuppression()
    if (!this.child) {
      return
    }
    const child = this.child
    this.resetFailureStreakIfHeld()
    this.child = null
    this.childStartedAt = null
    // Pipe and child errors can arrive after stop; close ends both event sources.
    this.intentionalStops.add(child)
    try {
      if (child.stdin) {
        child.stdin.destroy()
      } else {
        child.kill()
      }
    } catch (error) {
      if (!isEsrchError(error)) {
        this.logger.warn(`[agent-awake] failed to stop ${this.command.label} lid sleep assertion`, {
          error
        })
      }
    }
  }

  dispose(): void {
    this.stop('dispose')
  }

  private handleChildFailure(
    child: LidHolderProcess,
    failureKey: string,
    failureType: 'error' | 'exit',
    startReason: string,
    details: unknown
  ): void {
    child.stdin?.destroy()
    if (this.intentionalStops.has(child)) {
      return
    }
    if (this.reportedFailures.has(child)) {
      return
    }
    this.reportedFailures.add(child)
    if (this.child === child) {
      this.resetFailureStreakIfHeld()
      this.child = null
      this.childStartedAt = null
    }
    this.handleFailure(failureKey, startReason, details, failureType)
  }

  private detachChildListeners(child: LidHolderProcess): void {
    const cleanup = this.childCleanups.get(child)
    if (!cleanup) {
      return
    }
    cleanup()
    this.childCleanups.delete(child)
  }

  private handleFailure(
    failureKey: string,
    reason: string,
    details: unknown,
    failureType: 'error' | 'exit' | 'spawn-error'
  ): void {
    if (isMissingCommand(details)) {
      this.commandUnavailable = true
      this.resetRetrySuppression()
      this.logFailure('command-missing', reason, details, failureType)
      return
    }
    this.logFailure(failureKey, reason, details, failureType)
    this.consecutiveFailures += 1
    this.retryNotBefore =
      this.now() +
      LID_SLEEP_ASSERTION_RETRY_MS *
        Math.min(2 ** (this.consecutiveFailures - 1), MAX_RETRY_BACKOFF_FACTOR)
    this.scheduleRetry()
    this.onUnexpectedFailure(`${this.command.failureReasonPrefix}-failure`)
  }

  private logFailure(
    failureKey: string,
    reason: string,
    details: unknown,
    failureType: 'error' | 'exit' | 'spawn-error'
  ): void {
    const payload = {
      reason,
      failureType,
      details
    }
    if (this.lastFailureKey === failureKey && this.warnedForLastFailure) {
      this.logger.debug(
        `[agent-awake] ${this.command.label} lid sleep assertion failed repeatedly`,
        payload
      )
      return
    }
    this.lastFailureKey = failureKey
    this.warnedForLastFailure = true
    this.logger.warn(`[agent-awake] ${this.command.label} lid sleep assertion failed`, payload)
  }

  // Only a lock held for a retry interval ends the streak; idle/active cycles keep it.
  private resetFailureStreakIfHeld(): void {
    if (
      this.childStartedAt !== null &&
      this.now() - this.childStartedAt >= LID_SLEEP_ASSERTION_RETRY_MS
    ) {
      this.lastFailureKey = null
      this.warnedForLastFailure = false
      this.consecutiveFailures = 0
    }
  }

  private scheduleRetry(): void {
    if (this.retryNotBefore === null || this.retryTimer) {
      return
    }
    const retryDelay = Math.max(0, this.retryNotBefore - this.now())
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null
      this.onUnexpectedFailure(`${this.command.failureReasonPrefix}-retry`)
    }, retryDelay)
    if (typeof this.retryTimer.unref === 'function') {
      this.retryTimer.unref()
    }
  }

  private resetRetrySuppression(): void {
    this.retryNotBefore = null
    if (!this.retryTimer) {
      return
    }
    clearTimeout(this.retryTimer)
    this.retryTimer = null
  }
}

function isMissingCommand(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ENOENT'
  )
}

function isEsrchError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ESRCH'
  )
}
