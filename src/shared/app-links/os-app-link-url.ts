// Why an allowlist: a terminal can print hostile links, and each scheme here starts another app.
const OS_APP_LINK_PROTOCOLS = new Set(['orca:', 'orcaws:'])
const OS_APP_LINK_MAX_LENGTH = 2048
// Why the lookbehind: a link inside another URL (`https://x?next=orca://…`) is that URL's text.
const OS_APP_LINK_PATTERN = /(?<![^\s([<"'`])(?:orcaws|orca):\/\/[^\s<>"'`]+/gi
const TRAILING_PROSE_PUNCTUATION = /[.,;:!?\]}]$/

export type ParsedOsAppLink = { url: string; startIndex: number; endIndex: number }

/** The link as the operating system should receive it, or null when its scheme is not allowlisted. */
export function normalizeOsAppLinkUrl(rawUrl: string): string | null {
  // Why reject, not strip: URL parsing drops tabs and newlines, which would hide part of the printed link.
  if (rawUrl.length > OS_APP_LINK_MAX_LENGTH || /[\s\p{Cc}]/u.test(rawUrl)) {
    return null
  }
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return null
  }
  // Why `//`: `orca:worktree` in prose or a `host:port` pair is not a link.
  if (
    !OS_APP_LINK_PROTOCOLS.has(parsed.protocol) ||
    !rawUrl.slice(parsed.protocol.length).startsWith('//')
  ) {
    return null
  }
  return parsed.toString()
}

export function extractOsAppLinks(lineText: string): ParsedOsAppLink[] {
  const links: ParsedOsAppLink[] = []
  for (const match of lineText.matchAll(OS_APP_LINK_PATTERN)) {
    const text = trimTrailingProse(match[0])
    const url = normalizeOsAppLinkUrl(text)
    if (url) {
      links.push({ url, startIndex: match.index, endIndex: match.index + text.length })
    }
  }
  return links
}

function trimTrailingProse(candidate: string): string {
  let text = candidate
  for (;;) {
    // Why count: `[name](orcaws://…)` closes the markdown link, while `name=a(b)` keeps its own.
    const unbalancedClose = text.endsWith(')') && text.split(')').length > text.split('(').length
    if (!unbalancedClose && !TRAILING_PROSE_PUNCTUATION.test(text)) {
      return text
    }
    text = text.slice(0, -1)
  }
}
