import type { QuoteItem, QuoteType, QuoteFrequency } from '../types'
import { getFallbackQuotes, DEFAULT_QUOTES } from '../config/quotesList'

/**
 * Parses user-provided custom quotes text with support for:
 * - CSV: "Author, Quote text"
 * - Hyphen / Dash: "Quote text - Author" or "Quote text — Author"
 * - Colon: "Author: Quote text"
 * - JSON: '[{"quote":"...","author":"..."}]' or '[{"content":"...","author":"..."}]'
 * - Single lines: "Quote text" (assigned author 'Anonymous')
 */
export function parseCustomQuotes(input: string): QuoteItem[] {
  if (!input || !input.trim()) return []

  const trimmed = input.trim()

  // Try JSON parsing if input looks like an array or object
  if (
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    (trimmed.startsWith('{') && trimmed.endsWith('}'))
  ) {
    try {
      const parsed: unknown = JSON.parse(trimmed)
      const items = extractQuotesFromJson(parsed)
      if (items.length > 0) return items
    } catch {
      // Fall through to line-by-line parsing
    }
  }

  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0)
  const results: QuoteItem[] = []

  for (const line of lines) {
    // 1. Dash format: "Quote - Author" or "Quote — Author" or "Quote ~ Author" (check before colon so quotes containing colons stay intact)
    const dashMatch = line.match(/^(.*?)\s+[—–~-]\s+([^—–~-]+)$/)
    if (dashMatch) {
      const firstPart = cleanQuoteText(dashMatch[1].trim())
      const secondPart = cleanQuoteText(dashMatch[2].trim())

      if (firstPart && secondPart) {
        results.push({ quote: firstPart, author: secondPart })
        continue
      }
    }

    // 2. Colon format: "Author: Quote" (only short author-like prefix without leading quotes or timestamps like 9:30)
    if (line.includes(':') && !/^[""'“]/.test(line)) {
      const firstColon = line.indexOf(':')
      const author = line.slice(0, firstColon).trim()
      const afterColon = line.slice(firstColon + 1).trim()
      const isTimestamp = /\d$/.test(author) && /^\d/.test(afterColon)
      const looksLikeAuthor =
        !isTimestamp &&
        author.length > 0 &&
        author.length <= 40 &&
        !/[.!?,]/.test(author)
      if (looksLikeAuthor) {
        const quote = cleanQuoteText(afterColon)
        if (quote.length > 0) {
          results.push({ quote, author })
          continue
        }
      }
    }

    // 3. Fallback: Entire line is the quote (avoid splitting plain quotes on commas)
    const cleanLine = cleanQuoteText(line)
    if (cleanLine.length > 0) {
      results.push({ quote: cleanLine, author: 'Anonymous' })
    }
  }

  return results
}

function extractQuotesFromJson(data: unknown): QuoteItem[] {
  const toItem = (raw: unknown): QuoteItem | null => {
    if (typeof raw === 'string') {
      const quote = cleanQuoteText(raw)
      return quote ? { quote, author: 'Anonymous' } : null
    }
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const obj = raw as Record<string, unknown>
      const quote = cleanQuoteText(String(obj.quote ?? obj.content ?? obj.text ?? '').trim())
      const author = String(obj.author ?? obj.by ?? 'Anonymous').trim() || 'Anonymous'
      return quote ? { quote, author } : null
    }
    return null
  }

  if (Array.isArray(data)) {
    return data.map(toItem).filter((item): item is QuoteItem => item !== null)
  }

  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>
    if (Array.isArray(obj.quotes)) {
      return obj.quotes.map(toItem).filter((item): item is QuoteItem => item !== null)
    }
    const single = toItem(obj)
    return single ? [single] : []
  }

  return []
}

/**
 * Strips accidental wrapping quotation marks and extra whitespace
 */
function cleanQuoteText(text: string): string {
  let cleaned = text.trim()
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith('“') && cleaned.endsWith('”')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim()
  }
  return cleaned
}

/**
 * Determines if a new quote should be rotated based on frequency and previous timestamp
 */
export function needsQuoteChange(frequency: QuoteFrequency = 'tabs', lastTimestamp: number = 0): boolean {
  if (frequency === 'locked') return false
  if (frequency === 'tabs') return true
  if (!lastTimestamp) return true

  const now = new Date()
  const last = new Date(lastTimestamp)

  if (frequency === 'hour') {
    const isDifferentHour = now.getHours() !== last.getHours()
    const isDifferentDay = now.toDateString() !== last.toDateString()
    return isDifferentHour || isDifferentDay
  }

  if (frequency === 'day') {
    return now.toDateString() !== last.toDateString()
  }

  return true
}

/**
 * Fetches quotes from Bonjourr Services API or custom URL with fallback support
 */
export async function fetchQuotesWithStatus(
  type: QuoteType = 'classic',
  lang: string = 'en',
  customUrl: string = '',
  signal?: AbortSignal,
): Promise<{ items: QuoteItem[]; isFallback: boolean }> {
  if (type === 'wisdom' || type === 'user') {
    return { items: DEFAULT_QUOTES, isFallback: false }
  }

  // Handle Custom URL
  if (type === 'url') {
    if (!customUrl || !/^https?:\/\//i.test(customUrl)) {
      return { items: getFallbackQuotes('classic'), isFallback: true }
    }
    try {
      const res = await fetch(customUrl, { signal })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)

      const contentType = res.headers.get('content-type') || ''
      let isJsonUrl = false
      try {
        isJsonUrl = new URL(customUrl).pathname.toLowerCase().endsWith('.json')
      } catch {}

      if (contentType.includes('application/json') || isJsonUrl) {
        const json: unknown = await res.json()
        const parsed = extractQuotesFromJson(json)
        if (parsed.length > 0) return { items: parsed, isFallback: false }
        return { items: getFallbackQuotes('classic'), isFallback: true }
      } else {
        const text = await res.text()
        const parsed = parseCustomQuotes(text)
        if (parsed.length > 0) return { items: parsed, isFallback: false }
        return { items: getFallbackQuotes('classic'), isFallback: true }
      }
    } catch (err) {
      if (signal?.aborted) throw err
      console.warn('Failed to fetch quotes from custom URL:', err)
      return { items: getFallbackQuotes('classic'), isFallback: true }
    }
  }

  // Bonjourr Quotes API Endpoint
  try {
    const endpoint = type === 'classic' ? `classic/${lang || 'en'}` : type
    const res = await fetch(`https://services.bonjourr.fr/quotes/${endpoint}`, {
      signal,
      headers: {
        Accept: 'application/json',
      },
    })

    if (!res.ok) {
      throw new Error(`Services API error: ${res.status}`)
    }

    const data = await res.json()
    if (Array.isArray(data) && data.length > 0) {
      const items: QuoteItem[] = data
        .map((item: { content?: string; quote?: string; author?: string }) => ({
          quote: cleanQuoteText(item.content || item.quote || ''),
          author: (item.author || 'Anonymous').trim(),
        }))
        .filter((item) => item.quote.length > 0)

      if (items.length > 0) return { items, isFallback: false }
    }
  } catch (err) {
    if (signal?.aborted) throw err
    console.warn(`Quotes fetch failed for type "${type}", using offline fallback:`, err)
  }

  return { items: getFallbackQuotes(type), isFallback: true }
}

/**
 * Fetches quotes from Bonjourr Services API or custom URL with fallback support
 */
export async function fetchQuotesFromApi(
  type: QuoteType = 'classic',
  lang: string = 'en',
  customUrl: string = '',
  signal?: AbortSignal,
): Promise<QuoteItem[]> {
  const result = await fetchQuotesWithStatus(type, lang, customUrl, signal)
  return result.items
}
