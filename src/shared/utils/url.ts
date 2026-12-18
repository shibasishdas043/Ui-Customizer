const BLOCKED_OR_NON_HTTP_SCHEMES =
  /^(javascript|data|vbscript|blob|file|mailto|tel|about|chrome|chrome-extension|edge|brave|moz-extension|ftp|view-source):/i

/**
 * Returns true only if the string parses as an absolute http:// or https:// URL.
 */
export function isSafeHttpUrl(url: string): boolean {
  const trimmed = url.trim()
  if (!trimmed) return false
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * Returns the trimmed URL if it is already a safe absolute http(s) URL, otherwise null.
 */
export function getSafeHttpUrl(url: string): string | null {
  const trimmed = url.trim()
  return isSafeHttpUrl(trimmed) ? trimmed : null
}

/**
 * Normalizes user-entered URLs (e.g. "github.com" or "localhost:3000") to https://
 * while strictly rejecting javascript:, data:, file:, chrome:, and other non-HTTP(S) schemes.
 */
export function normalizeSafeHttpUrl(url: string): string | null {
  const trimmed = url.trim()
  if (!trimmed) return null
  if (BLOCKED_OR_NON_HTTP_SCHEMES.test(trimmed)) return null

  let candidate = trimmed
  if (!/^https?:\/\//i.test(candidate)) {
    // Reject unknown explicit schemes (allow host:port like localhost:3000)
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:(?!\d+(?:[/?#]|$))/.test(candidate)) {
      return null
    }
    candidate = `https://${candidate}`
  }

  try {
    const parsed = new URL(candidate)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
    if (!parsed.hostname) return null
    return candidate
  } catch {
    return null
  }
}
