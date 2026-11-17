import {
  ChildHeldLidSleepAssertion,
  type ChildHeldLidSleepAssertionOptions
} from './child-held-lid-sleep-assertion'

export class LinuxLidSleepAssertion extends ChildHeldLidSleepAssertion {
  constructor(options: ChildHeldLidSleepAssertionOptions = {}) {
    super(
      {
        platform: 'linux',
        label: 'Linux',
        failureReasonPrefix: 'linux-lid-assertion',
        program: 'systemd-inhibit',
        // logind may ignore sleep inhibitors for lid events; acquire both locks.
        args: [
          '--what=sleep:handle-lid-switch',
          '--who=Orca',
          '--why=Agents are working',
          '--mode=block',
          // EOF releases the inhibitor even when Orca is killed without running cleanup.
          'cat'
        ]
      },
      options
    )
  }
}
