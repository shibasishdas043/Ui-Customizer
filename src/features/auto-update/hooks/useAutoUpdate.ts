import { useState, useEffect, useCallback, useRef } from 'react'
import {
  getLastCheckTime,
  getLastCheckTimeAsync,
  setLastCheckTime,
  shouldCheckForUpdate,
  requestChromeUpdateCheck,
  applyUpdate,
} from '../utils/updateChecker'
import { getAppVersion, isExtensionRuntime } from '../../../shared/utils/version'
import type { UpdateInfo } from '../types'

declare const chrome: any

export function useAutoUpdate() {
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo>(() => ({
    status: 'idle',
    currentVersion: getAppVersion(),
    lastCheckedTime: getLastCheckTime(),
    isExtension: isExtensionRuntime(),
  }))

  const isCheckingRef = useRef(false)
  const hasUpdateRef = useRef(false)

  // Hydrate lastCheckedTime from chrome.storage.local when available
  useEffect(() => {
    let active = true
    getLastCheckTimeAsync().then((ts) => {
      if (active && ts > 0) {
        setUpdateInfo((prev) =>
          ts > prev.lastCheckedTime ? { ...prev, lastCheckedTime: ts } : prev,
        )
      }
    })
    return () => {
      active = false
    }
  }, [])

  // 1. Listen for Chrome's onUpdateAvailable event (fired when Chrome completes downloading an update)
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.onUpdateAvailable) return

    const handleUpdateAvailable = (details: { version: string }) => {
      hasUpdateRef.current = true
      setUpdateInfo((prev) => ({
        ...prev,
        status: 'update_available',
        availableVersion: details.version,
      }))
    }

    try {
      chrome.runtime.onUpdateAvailable.addListener(handleUpdateAvailable)
    } catch {}

    return () => {
      try {
        chrome.runtime.onUpdateAvailable.removeListener(handleUpdateAvailable)
      } catch {}
    }
  }, [])

  // 2. Perform an update check (either triggered manually or by daily scheduler)
  const checkForUpdate = useCallback(async (force = false) => {
    if (isCheckingRef.current || hasUpdateRef.current) return
    if (!force && !shouldCheckForUpdate(false)) return
    isCheckingRef.current = true

    setUpdateInfo((prev) =>
      prev.status === 'update_available' ? prev : { ...prev, status: 'checking', error: undefined },
    )

    try {
      const result = await requestChromeUpdateCheck()
      const now = Date.now()

      if (result.status === 'update_available') {
        hasUpdateRef.current = true
        setLastCheckTime(now)
        setUpdateInfo((prev) => ({
          ...prev,
          status: 'update_available',
          availableVersion: result.version,
          lastCheckedTime: now,
        }))
      } else if (result.status === 'no_update') {
        setLastCheckTime(now)
        setUpdateInfo((prev) =>
          prev.status === 'update_available'
            ? prev
            : { ...prev, status: 'up_to_date', lastCheckedTime: now },
        )
      } else if (result.status === 'throttled') {
        setUpdateInfo((prev) =>
          prev.status === 'update_available' ? prev : { ...prev, status: 'throttled' },
        )
      } else if (result.status === 'unsupported') {
        setUpdateInfo((prev) =>
          prev.status === 'update_available' ? prev : { ...prev, status: 'unsupported' },
        )
      } else {
        setUpdateInfo((prev) =>
          prev.status === 'update_available'
            ? prev
            : { ...prev, status: 'error', error: result.error },
        )
      }
    } finally {
      isCheckingRef.current = false
    }
  }, [])

  // 3. Once-in-a-day automatic check on initial tab mount (extension only)
  useEffect(() => {
    if (!isExtensionRuntime()) return
    if (shouldCheckForUpdate(false)) {
      const timer = setTimeout(() => {
        void checkForUpdate(false)
      }, 3000)
      return () => clearTimeout(timer)
    }
  }, [checkForUpdate])

  const triggerManualCheck = useCallback(() => {
    void checkForUpdate(true)
  }, [checkForUpdate])

  return {
    updateInfo,
    checkForUpdate: triggerManualCheck,
    applyUpdate,
  }
}
