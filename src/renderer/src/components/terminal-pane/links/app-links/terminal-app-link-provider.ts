import type { ILink, ILinkProvider, Terminal } from '@xterm/xterm'
import { extractOsAppLinks } from '../../../../../../shared/app-links/os-app-link-url'
import { terminalLogicalLinkHasOscLink } from '../../../../../../shared/terminal/links/terminal-osc-link-cells'
import {
  buildWrappedLogicalLine,
  rangeForParsedFileLink
} from '../../../../../../shared/terminal/links/wrapped-terminal-link-ranges'
import { isTerminalLinkDirectActivation } from '../gestures/terminal-link-activation'
import { getTerminalAppLinkOpenHint } from '../terminal-link-open-hints'

/** Plain-text `orca://` and `orcaws://` links; an OSC 8 hyperlink goes through the pane's link handler. */
export function createTerminalAppLinkProvider(
  terminal: Terminal,
  linkTooltip: HTMLElement
): ILinkProvider {
  return {
    provideLinks: (bufferLineNumber, callback) => {
      const buffer = terminal.buffer.active
      const logicalLine = buildWrappedLogicalLine(buffer, bufferLineNumber)
      if (!logicalLine?.text.includes('://')) {
        callback(undefined)
        return
      }
      const links = extractOsAppLinks(logicalLine.text).flatMap((parsed): ILink[] => {
        const range = rangeForParsedFileLink(logicalLine, parsed.startIndex, parsed.endIndex)
        if (
          !range ||
          terminalLogicalLinkHasOscLink(buffer, logicalLine, parsed.startIndex, parsed.endIndex)
        ) {
          return []
        }
        return [
          {
            range,
            text: parsed.url,
            activate: (event) => {
              if (!isTerminalLinkDirectActivation(event)) {
                return
              }
              event.preventDefault()
              void window.api.shell.openAppLink(parsed.url).catch(() => undefined)
              terminal.clearSelection()
            },
            hover: () => {
              linkTooltip.textContent = `${parsed.url} (${getTerminalAppLinkOpenHint()})`
              linkTooltip.style.display = ''
            },
            leave: () => {
              linkTooltip.style.display = 'none'
            }
          }
        ]
      })
      callback(links.length > 0 ? links : undefined)
    }
  }
}
