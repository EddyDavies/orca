import { ipcMain, shell } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import { normalizeOsAppLinkUrl } from '../../../shared/app-links/os-app-link-url'

export function registerAppLinkOpenHandler(ipc: IpcHandleRegistrar = ipcMain): void {
  // Why its own channel: shell:openUrl stays web-only, so no other caller can start an app.
  ipc.handle('shell:openAppLink', (_event, rawUrl: unknown) => {
    const appLink = typeof rawUrl === 'string' ? normalizeOsAppLinkUrl(rawUrl) : null
    return appLink ? shell.openExternal(appLink) : undefined
  })
}
