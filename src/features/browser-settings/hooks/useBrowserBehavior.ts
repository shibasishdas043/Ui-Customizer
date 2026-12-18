import { useEffect, useState } from 'react'
import type { BrowserBehaviorConfig } from '../types'
import { normalizeSafeHttpUrl } from '../../../shared'

declare const chrome: any

const BROWSER_SESSION_KEY = 'aura_browser_session_started_v1'

interface BrowserBehaviorOptions {
  paused?: boolean
  isLoaded?: boolean
}

export function useBrowserBehavior(
  config: BrowserBehaviorConfig,
  options: BrowserBehaviorOptions = {},
) {
  const { paused = false, isLoaded = true } = options
  const { newTabMode, newTabRedirectUrl, redirectCountdown = 0, startupMode, startupUrl } = config
  const [isCancelled, setIsCancelled] = useState(false)
  const [redirectingTo, setRedirectingTo] = useState<string | null>(null)
  const [countdown, setCountdown] = useState<number>(redirectCountdown)

  // 1. Check for browser startup override once per browser session (chrome.storage.session when available)
  useEffect(() => {
    if (!isLoaded || paused) return
    if (startupMode !== 'custom_url' || !startupUrl.trim()) return

    const safeTarget = normalizeSafeHttpUrl(startupUrl.trim())
    if (!safeTarget) return

    if (typeof chrome !== 'undefined' && chrome?.storage?.session) {
      let cancelled = false
      chrome.storage.session.get([BROWSER_SESSION_KEY], (res: Record<string, unknown> | undefined) => {
        if (cancelled || chrome.runtime?.lastError) return
        if (!res || !res[BROWSER_SESSION_KEY]) {
          chrome.storage.session.set({ [BROWSER_SESSION_KEY]: true }, () => {
            if (!cancelled && !chrome.runtime?.lastError) {
              window.location.replace(safeTarget)
            }
          })
        }
      })
      return () => {
        cancelled = true
      }
    }

    try {
      const isFirstTabInSession = !sessionStorage.getItem('aura_session_active')
      sessionStorage.setItem('aura_session_active', 'true')
      if (isFirstTabInSession) {
        window.location.replace(safeTarget)
      }
    } catch {}
  }, [isLoaded, paused, startupMode, startupUrl])

  // 2. Check for New Tab redirect (waits for storage load and pauses while Settings is open)
  useEffect(() => {
    if (!isLoaded || paused || newTabMode !== 'redirect' || !newTabRedirectUrl.trim() || isCancelled) {
      const clearTimer = setTimeout(() => setRedirectingTo(null), 0)
      return () => clearTimeout(clearTimer)
    }

    const target = normalizeSafeHttpUrl(newTabRedirectUrl.trim())
    if (!target) {
      const clearTimer = setTimeout(() => setRedirectingTo(null), 0)
      return () => clearTimeout(clearTimer)
    }

    if (redirectCountdown <= 0) {
      window.location.replace(target)
      return
    }

    const initTimer = setTimeout(() => {
      setRedirectingTo(target)
      setCountdown(redirectCountdown)
    }, 0)

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer)
          window.location.replace(target)
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => {
      clearTimeout(initTimer)
      clearInterval(timer)
    }
  }, [isLoaded, paused, newTabMode, newTabRedirectUrl, redirectCountdown, isCancelled])

  const cancelRedirect = () => {
    setIsCancelled(true)
    setRedirectingTo(null)
  }

  return {
    redirectingTo,
    countdown,
    cancelRedirect,
    isCancelled,
  }
}
