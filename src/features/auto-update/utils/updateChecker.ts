import { isExtensionRuntime } from '../../../shared/utils/version'

declare const chrome: any

const STORAGE_KEY_LAST_CHECK = 'aura_auto_update_last_check'
const ONE_DAY_MS = 24 * 60 * 60 * 1000 // 24 hours in milliseconds

/**
 * Returns the Unix timestamp of the last update check.
 */
export function getLastCheckTime(): number {
  try {
    const val = localStorage.getItem(STORAGE_KEY_LAST_CHECK)
    if (!val) return 0
    const parsed = Number.parseInt(val, 10)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
  } catch {
    return 0
  }
}

export async function getLastCheckTimeAsync(): Promise<number> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    try {
      const fromChrome = await new Promise<number>((resolve) => {
        chrome.storage.local.get([STORAGE_KEY_LAST_CHECK], (res: Record<string, unknown> | undefined) => {
          if (chrome.runtime?.lastError || !res) {
            resolve(0)
            return
          }
          const raw = res[STORAGE_KEY_LAST_CHECK]
          const parsed = typeof raw === 'number' ? raw : Number.parseInt(String(raw ?? ''), 10)
          resolve(Number.isFinite(parsed) && parsed > 0 ? parsed : 0)
        })
      })
      if (fromChrome > 0) return fromChrome
    } catch {}
  }
  return getLastCheckTime()
}

/**
 * Persists the timestamp of the last update check to both localStorage and chrome.storage.local.
 */
export function setLastCheckTime(time: number = Date.now()): void {
  try {
    localStorage.setItem(STORAGE_KEY_LAST_CHECK, time.toString())
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      chrome.storage.local.set({ [STORAGE_KEY_LAST_CHECK]: time }, () => {
        if (chrome.runtime?.lastError) {
          // Ignore write errors
        }
      })
    }
  } catch {}
}

/**
 * Determines whether a daily check is due.
 */
export function shouldCheckForUpdate(force = false): boolean {
  if (force) return true
  const lastCheck = getLastCheckTime()
  return Date.now() - lastCheck >= ONE_DAY_MS
}

export interface CheckUpdateResult {
  status: 'update_available' | 'no_update' | 'throttled' | 'unsupported' | 'error'
  version?: string
  error?: string
}

/**
 * Triggers Chrome's native update check for extensions installed via Chrome Web Store.
 * Requires 0 new permissions (uses standard chrome.runtime).
 */
export async function requestChromeUpdateCheck(): Promise<CheckUpdateResult> {
  if (!isExtensionRuntime() || typeof chrome === 'undefined' || !chrome.runtime?.requestUpdateCheck) {
    return { status: 'unsupported' }
  }

  return new Promise((resolve) => {
    try {
      chrome.runtime.requestUpdateCheck((status: string, details?: { version?: string }) => {
        if (chrome.runtime?.lastError) {
          resolve({ status: 'error', error: chrome.runtime.lastError.message || 'Update check failed' })
          return
        }
        if (status === 'update_available') {
          resolve({ status: 'update_available', version: details?.version })
        } else if (status === 'throttled') {
          resolve({ status: 'throttled' })
        } else {
          resolve({ status: 'no_update' })
        }
      })
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Update check failed'
      resolve({ status: 'error', error: message })
    }
  })
}

/**
 * Applies a downloaded update by reloading the extension runtime.
 */
export function applyUpdate(): void {
  if (typeof chrome !== 'undefined' && chrome.runtime?.reload) {
    chrome.runtime.reload()
  } else {
    window.location.reload()
  }
}
