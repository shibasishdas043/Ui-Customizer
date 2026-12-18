import { isSafeHttpUrl, normalizeSafeHttpUrl } from '../../../shared'

/**
 * Helper to build search queries with support for:
 * 1. %s placeholders (e.g. "https://perplexity.ai/search?q=%s")
 * 2. Standard query URL appending (e.g. "https://www.google.com/search?q=")
 * 3. Direct URL navigation (e.g. "github.com" or "https://...")
 */

const COMMON_CODE_OR_FILE_EXTENSIONS = new Set([
  'js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'css', 'scss', 'sass', 'less',
  'html', 'htm', 'json', 'yaml', 'yml', 'toml', 'xml', 'svg', 'png', 'jpg',
  'jpeg', 'gif', 'webp', 'ico', 'md', 'txt', 'csv', 'env', 'log', 'lock',
  'map', 'sql', 'py', 'rb', 'go', 'rs', 'java', 'kt', 'swift', 'php', 'sh',
  'ps1', 'bat', 'exe', 'dll', 'pdf', 'zip', 'tar', 'gz', 'wasm',
])

const KNOWN_MULTI_TLDS = new Set([
  'com', 'org', 'net', 'edu', 'gov', 'mil', 'io', 'dev', 'app', 'ai', 'co',
  'me', 'tv', 'gg', 'uk', 'us', 'ca', 'au', 'de', 'fr', 'jp', 'in', 'nl',
  'eu', 'es', 'it', 'br', 'ru', 'cn', 'kr', 'ch', 'se', 'no', 'fi', 'pl',
  'info', 'biz', 'xyz', 'tech', 'site', 'online', 'store', 'cloud', 'page',
  'design', 'blog', 'wiki', 'news', 'live', 'pro', 'space', 'studio', 'so',
  'ly', 'to', 'cc', 'sh', 'is', 'be', 'it', 'fm', 'im', 'vc', 'la',
])

export function isValidUrl(input: string): boolean {
  const trimmed = input.trim()
  if (!trimmed || /\s/.test(trimmed)) return false

  // Direct http(s) scheme check only (never allow javascript:, data:, etc.)
  if (/^https?:\/\//i.test(trimmed)) {
    return isSafeHttpUrl(trimmed)
  }

  // Reject any explicit non-http scheme
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:(?!\d+(?:[/?#]|$))/.test(trimmed)) {
    return false
  }

  // Support localhost(:port)?(/path)?
  if (/^localhost(:\d+)?([/?#].*)?$/i.test(trimmed)) {
    return true
  }

  // Support IPv4(:port)?(/path)?
  const ipv4Match = trimmed.match(/^(\d{1,3}(?:\.\d{1,3}){3})(:\d+)?([/?#].*)?$/)
  if (ipv4Match) {
    const octets = ipv4Match[1].split('.').map(Number)
    return octets.every((n) => n >= 0 && n <= 255)
  }

  // Domain with TLD check (e.g. "reddit.com", "sub.domain.org/path", "example.com?a=1")
  const domainMatch = trimmed.match(
    /^([a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+([a-zA-Z]{2,})(:\d+)?([/?#].*)?$/i
  )
  if (!domainMatch) return false

  const hasExplicitStructure = Boolean(domainMatch[4] || domainMatch[5])
  const tld = domainMatch[3].toLowerCase()

  // Avoid hijacking code/file searches like "console.log", "React.useEffect", "package.json"
  if (!hasExplicitStructure) {
    if (COMMON_CODE_OR_FILE_EXTENSIONS.has(tld)) return false
    if (!KNOWN_MULTI_TLDS.has(tld)) return false
  }

  return true
}

export function buildSearchUrl(engineUrl: string, query: string, allowDirectUrl = true): string {
  const safeEngineUrl = normalizeSafeHttpUrl(engineUrl)
  if (!safeEngineUrl) return 'https://www.google.com/search?q='

  const trimmed = query.trim()
  if (!trimmed) return safeEngineUrl

  // Check if input is a direct URL
  if (allowDirectUrl && isValidUrl(trimmed)) {
    const direct = normalizeSafeHttpUrl(trimmed)
    if (direct) return direct
  }

  const encodedQuery = encodeURIComponent(trimmed)

  // 1. If engine URL contains %s placeholder (use replacer fn so $$ / $& are literal)
  if (safeEngineUrl.includes('%s')) {
    return safeEngineUrl.replace(/%s/g, () => encodedQuery)
  }

  // 2. If engine URL ends with = or ? or &
  if (/[=?&]$/.test(safeEngineUrl)) {
    return `${safeEngineUrl}${encodedQuery}`
  }

  // 3. If engine URL has query params already
  if (safeEngineUrl.includes('?')) {
    return `${safeEngineUrl}&q=${encodedQuery}`
  }

  // 4. Default: append ?q=
  return `${safeEngineUrl}?q=${encodedQuery}`
}

export function extractHostnameFromSearch(url: string): string {
  try {
    let formatted = url.trim()
    if (!/^https?:\/\//i.test(formatted)) {
      formatted = `https://${formatted}`
    }
    const parsed = new URL(formatted)
    return parsed.hostname.replace(/^www\./i, '')
  } catch {
    return ''
  }
}
