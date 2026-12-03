import { describe, expect, it } from 'vitest'
import { extractOsAppLinks, normalizeOsAppLinkUrl } from './os-app-link-url'

describe('normalizeOsAppLinkUrl', () => {
  it.each(['orcaws://open?ws=a%3A%3A%2Fb&name=b', 'orca://worktree?id=abc', 'ORCA://pair#x'])(
    'allows %s',
    (url) => {
      expect(normalizeOsAppLinkUrl(url)).not.toBeNull()
    }
  )

  it.each([
    'https://example.com',
    'file:///etc/passwd',
    'vscode://file/etc/passwd',
    'orcawsx://open',
    'xorca://open',
    'orca:worktree',
    'orca://open?a=1\tb',
    'orca://open?a=1 b',
    'orca://open\u0000',
    ` orcaws://open`,
    `orca://${'a'.repeat(2048)}`
  ])('rejects %j', (url) => {
    expect(normalizeOsAppLinkUrl(url)).toBeNull()
  })
})

describe('extractOsAppLinks', () => {
  it('finds allowlisted links in terminal text and leaves prose and markdown around them', () => {
    const line =
      'See [orca](orcaws://open?ws=a%3A%3A%2Fb&name=b), orca://worktree?id=a(b). ' +
      'Not vscode://x, my-orca://x or https://orca://y'
    expect(
      extractOsAppLinks(line).map((link) => line.slice(link.startIndex, link.endIndex))
    ).toEqual(['orcaws://open?ws=a%3A%3A%2Fb&name=b', 'orca://worktree?id=a(b)'])
  })
})
