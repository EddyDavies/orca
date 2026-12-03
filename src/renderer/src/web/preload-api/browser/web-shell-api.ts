import type { PreloadApi } from '../../../../../preload/api-types'
import { holdBrowserAttachmentFiles } from '@/lib/files/drop/browser-attachment-files'
import { resolveRuntimeFilePath } from '../workspaces/web-runtime-worktree-catalog'
import { normalizeOsAppLinkUrl } from '../../../../../shared/app-links/os-app-link-url'

async function pathExistsOnRuntime(path: string): Promise<boolean> {
  try {
    await resolveRuntimeFilePath(path)
    return true
  } catch {
    return false
  }
}

/** The browser's file picker; resolves empty when the user cancels it. */
function pickBrowserFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.addEventListener('change', () => resolve(Array.from(input.files ?? [])), { once: true })
    input.addEventListener('cancel', () => resolve([]), { once: true })
    input.click()
  })
}

// Why a frame: a new tab would stay behind, empty, once the browser hands the link to its app.
function openAppLinkInHiddenFrame(rawUrl: string): void {
  const url = normalizeOsAppLinkUrl(rawUrl)
  if (!url) {
    return
  }
  const frame = document.createElement('iframe')
  frame.hidden = true
  frame.src = url
  document.body.appendChild(frame)
  window.setTimeout(() => frame.remove(), 1000)
}

export function createShellApi(): NonNullable<Partial<PreloadApi>['shell']> {
  const openResult = { ok: true } as const
  return {
    openPath: (path) =>
      Promise.resolve(window.open(path, '_blank', 'noopener,noreferrer') as never),
    openInFileManager: () => Promise.resolve(openResult),
    openInExternalEditor: () => Promise.resolve(openResult),
    openUrl: (url) => Promise.resolve(window.open(url, '_blank', 'noopener,noreferrer') as never),
    openAppLink: (url) => Promise.resolve(openAppLinkInHiddenFrame(url)),
    openFilePath: () => Promise.resolve(false),
    openFileUri: (uri) => {
      window.open(uri, '_blank', 'noopener,noreferrer')
      return Promise.resolve('opened')
    },
    pathExists: async (path) => pathExistsOnRuntime(path),
    // Without this the fallback proxy answers `undefined` and the caller's batch rejects.
    pathsExist: (paths) => Promise.all(paths.map((path) => pathExistsOnRuntime(path))),
    pickAttachment: () => Promise.resolve(null),
    // Tokens for the picked files, which the chat upload reads; a browser has no file paths.
    pickAttachments: async () => holdBrowserAttachmentFiles(await pickBrowserFiles()),
    pickImage: () => Promise.resolve(null),
    pickRepoIconImage: () => Promise.resolve(null),
    pickAudio: () => Promise.resolve(null),
    pickDirectory: () => Promise.resolve(null)
  }
}
