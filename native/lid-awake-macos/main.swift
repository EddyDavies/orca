import Foundation
import IOKit
import IOKit.ps

// Holds macOS lid-close (clamshell) sleep off while the parent keeps stdin open.
//   orca-lid-awake hold <battery-cutoff-percent>   hold until stdin EOF or a signal, then restore
//   orca-lid-awake restore                         restore normal lid sleep and exit
// Prints "held" / "released-low-battery" on state changes.

// kPMSetClamshellSleepState in the IOPMrootDomain user client (xnu RootDomainUserClient.h).
let setClamshellSleepStateSelector: UInt32 = 12
// powerd shares the same kernel bit and may clear it, so the hold is re-applied on this cadence.
let reassertIntervalSeconds = 10

func setClamshellSleepDisabled(_ disabled: Bool) -> Bool {
  let service = IOServiceGetMatchingService(mach_port_t(MACH_PORT_NULL), IOServiceMatching("IOPMrootDomain"))
  guard service != 0 else { return false }
  defer { IOObjectRelease(service) }
  var connect: io_connect_t = 0
  guard IOServiceOpen(service, mach_task_self_, 0, &connect) == KERN_SUCCESS else { return false }
  defer { IOServiceClose(connect) }
  var input: [UInt64] = [disabled ? 1 : 0]
  return IOConnectCallScalarMethod(connect, setClamshellSleepStateSelector, &input, 1, nil, nil)
    == KERN_SUCCESS
}

/// Charge percent when running on battery, nil on AC power or without a battery.
func batteryPercentWhenDischarging() -> Int? {
  guard let info = IOPSCopyPowerSourcesInfo()?.takeRetainedValue(),
    let sources = IOPSCopyPowerSourcesList(info)?.takeRetainedValue() as? [CFTypeRef]
  else { return nil }
  for source in sources {
    guard
      let description = IOPSGetPowerSourceDescription(info, source)?.takeUnretainedValue()
        as? [String: Any],
      description[kIOPSTypeKey] as? String == kIOPSInternalBatteryType,
      description[kIOPSPowerSourceStateKey] as? String == kIOPSBatteryPowerValue,
      let current = description[kIOPSCurrentCapacityKey] as? Int,
      let max = description[kIOPSMaxCapacityKey] as? Int, max > 0
    else { continue }
    return current * 100 / max
  }
  return nil
}

func emit(_ line: String) {
  print(line)
  fflush(stdout)
}

enum Hold {
  static var cutoffPercent = 0
  static var held: Bool?
}

func evaluate() {
  let percent = batteryPercentWhenDischarging()
  let shouldHold = percent.map { $0 > Hold.cutoffPercent } ?? true
  guard setClamshellSleepDisabled(shouldHold) else {
    if Hold.held == nil { exit(2) }
    return
  }
  if Hold.held != shouldHold {
    Hold.held = shouldHold
    emit(shouldHold ? "held" : "released-low-battery")
  }
}

let arguments = CommandLine.arguments
if arguments.count == 2, arguments[1] == "restore" {
  exit(setClamshellSleepDisabled(false) ? 0 : 2)
}
if arguments.count == 3, arguments[1] == "hold", let cutoff = Int(arguments[2]),
  (0...100).contains(cutoff)
{
  Hold.cutoffPercent = cutoff
} else {
  FileHandle.standardError.write(
    Data("usage: orca-lid-awake hold <battery-cutoff-percent> | restore\n".utf8))
  exit(64)
}

func restoreAndExit() -> Never {
  exit(setClamshellSleepDisabled(false) ? 0 : 2)
}

var signalSources: [DispatchSourceSignal] = []
for signalNumber in [SIGTERM, SIGINT, SIGHUP] {
  signal(signalNumber, SIG_IGN)
  let source = DispatchSource.makeSignalSource(signal: signalNumber, queue: .main)
  source.setEventHandler { restoreAndExit() }
  source.resume()
  signalSources.append(source)
}

// EOF means the parent closed the pipe or died without running cleanup.
let stdinSource = DispatchSource.makeReadSource(fileDescriptor: STDIN_FILENO, queue: .main)
stdinSource.setEventHandler {
  var buffer = [UInt8](repeating: 0, count: 256)
  if read(STDIN_FILENO, &buffer, buffer.count) <= 0 { restoreAndExit() }
}
stdinSource.resume()

let reassertTimer = DispatchSource.makeTimerSource(queue: .main)
reassertTimer.schedule(
  deadline: .now() + .seconds(reassertIntervalSeconds),
  repeating: .seconds(reassertIntervalSeconds))
reassertTimer.setEventHandler { evaluate() }
reassertTimer.resume()

if let powerSource = IOPSNotificationCreateRunLoopSource({ _ in evaluate() }, nil)?
  .takeRetainedValue()
{
  CFRunLoopAddSource(CFRunLoopGetMain(), powerSource, .defaultMode)
}

evaluate()
CFRunLoopRun()
