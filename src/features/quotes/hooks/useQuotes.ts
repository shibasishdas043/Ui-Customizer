import { useState, useEffect, useCallback, useRef } from 'react'
import type { QuoteItem, QuotesConfig, QuoteType } from '../types'
import { getFallbackQuotes, DEFAULT_QUOTES } from '../config/quotesList'
import {
  parseCustomQuotes,
  needsQuoteChange,
  fetchQuotesWithStatus,
} from '../utils/quoteParsers'

interface UseQuotesReturn {
  currentQuote: QuoteItem | null
  isLoading: boolean
  totalInPool: number
}

const QUOTE_CACHE_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours

interface CachedQuotesPool {
  items: QuoteItem[]
  savedAt: number
}

function getSafeStorage(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function setSafeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {}
}

function getCacheKey(type: QuoteType, lang: string, url: string): string {
  if (type === 'classic') return `aura_quote_cache_${type}_${lang || 'en'}`
  if (type === 'url') return `aura_quote_cache_${type}_${encodeURIComponent(url || '')}`
  return `aura_quote_cache_${type}`
}

export function useQuotes(config: QuotesConfig): UseQuotesReturn {
  const {
    showQuotes = true,
    quoteType = 'classic',
    quoteFrequency = 'tabs',
    quoteLanguage = 'en',
    customQuotesText = '',
    customQuotesUrl = '',
    onUpdateQuote,
  } = config

  const onUpdateQuoteRef = useRef(onUpdateQuote)
  useEffect(() => {
    onUpdateQuoteRef.current = onUpdateQuote
  }, [onUpdateQuote])

  const [currentQuote, setCurrentQuote] = useState<QuoteItem | null>(() => {
    const saved = getSafeStorage(`aura_active_quote_${quoteType}`)
    if (saved) {
      try {
        const parsed = JSON.parse(saved)
        if (parsed?.quote && parsed?.author) return parsed
      } catch {}
    }
    const initialPool = getFallbackQuotes(quoteType)
    return initialPool[0] || DEFAULT_QUOTES[0]
  })

  const [isLoading, setIsLoading] = useState(false)
  const [poolCount, setPoolCount] = useState(1)

  const saveCurrentQuote = useCallback(
    (quote: QuoteItem, timestamp: number) => {
      setCurrentQuote(quote)
      setSafeStorage(`aura_active_quote_${quoteType}`, JSON.stringify(quote))
      setSafeStorage(`aura_quote_last_ts_${quoteType}`, timestamp.toString())
      onUpdateQuoteRef.current?.(quote, timestamp)
    },
    [quoteType],
  )

  useEffect(() => {
    if (!showQuotes) return

    let isMounted = true
    const controller = new AbortController()
    const poolCacheKey = getCacheKey(quoteType, quoteLanguage, customQuotesUrl)

    async function initializeQuotes() {
      let activePool: QuoteItem[] = []
      if (quoteType === 'user') {
        const parsed = parseCustomQuotes(customQuotesText)
        activePool = parsed.length > 0 ? parsed : DEFAULT_QUOTES
      } else if (quoteType === 'wisdom') {
        activePool = DEFAULT_QUOTES
      } else {
        const cachedRaw = getSafeStorage(poolCacheKey)
        if (cachedRaw) {
          try {
            const parsed = JSON.parse(cachedRaw) as CachedQuotesPool | QuoteItem[]
            if (Array.isArray(parsed) && parsed.length > 0) {
              // Legacy un-timestamped cache entry
              activePool = parsed
            } else if (
              parsed &&
              !Array.isArray(parsed) &&
              Array.isArray(parsed.items) &&
              parsed.items.length > 0 &&
              Date.now() - (parsed.savedAt || 0) < QUOTE_CACHE_TTL_MS
            ) {
              activePool = parsed.items
            }
          } catch {}
        }

        if (activePool.length === 0) {
          setIsLoading(true)
          try {
            const { items, isFallback } = await fetchQuotesWithStatus(
              quoteType,
              quoteLanguage,
              customQuotesUrl,
              controller.signal,
            )
            if (!isMounted || controller.signal.aborted) return
            activePool = items.length > 0 ? items : getFallbackQuotes(quoteType)
            // Never poison cache with offline fallback quotes
            if (!isFallback && activePool.length > 0) {
              const payload: CachedQuotesPool = { items: activePool, savedAt: Date.now() }
              setSafeStorage(poolCacheKey, JSON.stringify(payload))
            }
          } catch {
            if (!isMounted || controller.signal.aborted) return
            activePool = getFallbackQuotes(quoteType)
          } finally {
            if (isMounted && !controller.signal.aborted) setIsLoading(false)
          }
        }
      }

      if (!isMounted || controller.signal.aborted) return

      setPoolCount(activePool.length)

      const lastTs = Number.parseInt(getSafeStorage(`aura_quote_last_ts_${quoteType}`) || '0', 10) || 0
      const shouldChange = needsQuoteChange(quoteFrequency, lastTs)

      if (shouldChange) {
        const randomIndex = Math.floor(Math.random() * activePool.length)
        const chosen = activePool[randomIndex] || activePool[0] || DEFAULT_QUOTES[0]
        saveCurrentQuote(chosen, Date.now())
      } else {
        const savedRaw = getSafeStorage(`aura_active_quote_${quoteType}`)
        let restored: QuoteItem | null = null
        if (savedRaw) {
          try {
            const parsed = JSON.parse(savedRaw)
            if (parsed?.quote && parsed?.author) restored = parsed
          } catch {}
        }
        if (restored) {
          setCurrentQuote(restored)
        } else {
          const chosen = activePool[0] || DEFAULT_QUOTES[0]
          saveCurrentQuote(chosen, Date.now())
        }
      }
    }

    void initializeQuotes()

    return () => {
      isMounted = false
      controller.abort()
    }
  }, [
    showQuotes,
    quoteType,
    quoteFrequency,
    quoteLanguage,
    customQuotesText,
    customQuotesUrl,
    saveCurrentQuote,
  ])

  return {
    currentQuote,
    isLoading,
    totalInPool: poolCount,
  }
}
