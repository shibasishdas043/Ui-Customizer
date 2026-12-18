import { useState, useEffect, useCallback, useRef } from 'react'
import type { CustomizerSettings } from '../types'
import { DEFAULT_SETTINGS } from '../config/defaultSettings'

declare const chrome: any

const STORAGE_KEY = 'aura_customizer_settings_v1'

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val))
}

export function migrateSettings(raw: Partial<CustomizerSettings>): CustomizerSettings {
  const next: CustomizerSettings = { ...DEFAULT_SETTINGS, ...raw }

  // 1. Heal broken YouTube icon in quick links & drop invalid items
  if (Array.isArray(next.quickLinks)) {
    next.quickLinks = next.quickLinks
      .filter((link): link is CustomizerSettings['quickLinks'][number] =>
        Boolean(link && typeof link === 'object' && typeof link.url === 'string' && typeof link.title === 'string'),
      )
      .map((link) => {
        if (
          (link.url.includes('youtube.com') || link.title.toLowerCase() === 'youtube') &&
          (!link.icon || link.icon.includes('f7c8ec1b'))
        ) {
          return {
            ...link,
            icon: 'https://www.google.com/s2/favicons?domain=youtube.com&sz=128',
          }
        }
        return link
      })
  } else {
    next.quickLinks = DEFAULT_SETTINGS.quickLinks
  }

  // 2. Ensure searchEngines exists and contains valid entries
  if (!Array.isArray(next.searchEngines) || next.searchEngines.length === 0) {
    next.searchEngines = DEFAULT_SETTINGS.searchEngines
  } else {
    const validEngines = next.searchEngines.filter(
      (e): e is CustomizerSettings['searchEngines'][number] =>
        Boolean(e && typeof e === 'object' && typeof e.id === 'string' && typeof e.url === 'string' && typeof e.name === 'string'),
    )
    next.searchEngines = validEngines.length > 0 ? validEngines : DEFAULT_SETTINGS.searchEngines
  }

  // 3. Ensure searchEngine ID points to a valid engine in searchEngines
  const engineExists = next.searchEngines.some((e) => e.id === next.searchEngine)
  if (!engineExists) {
    next.searchEngine = next.searchEngines[0]?.id || 'google'
  }

  // 4. Ensure weatherGeolocation is valid (default to 'approximate' if invalid or missing)
  if (!next.weatherGeolocation) {
    next.weatherGeolocation = 'approximate'
  }

  return next
}

function persistSettingsToStorage(next: CustomizerSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch (e) {
    console.warn('Failed to write settings to localStorage', e)
  }
  if (typeof chrome !== 'undefined' && chrome?.storage?.local) {
    try {
      chrome.storage.local.set({ [STORAGE_KEY]: next }, () => {
        if (chrome.runtime?.lastError) {
          console.warn('Failed to write settings to chrome.storage.local', chrome.runtime.lastError)
        }
      })
    } catch (e) {
      console.warn('Failed to write settings to chrome.storage.local', e)
    }
  }
}

export function useSettingsStorage() {
  const [settings, setSettings] = useState<CustomizerSettings>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const parsed: unknown = JSON.parse(saved)
        if (isPlainObject(parsed)) {
          return migrateSettings(parsed as Partial<CustomizerSettings>)
        }
      }
    } catch (e) {
      console.warn('Failed to read settings from localStorage', e)
    }
    return DEFAULT_SETTINGS
  })

  const [isLoaded, setIsLoaded] = useState(
    () => !(typeof chrome !== 'undefined' && chrome?.storage?.local),
  )
  const modifiedKeysRef = useRef<Set<keyof CustomizerSettings>>(new Set())

  // Sync with chrome.storage.local on mount and keep cross-tab changes synchronized
  useEffect(() => {
    if (typeof chrome !== 'undefined' && chrome?.storage?.local) {
      chrome.storage.local.get([STORAGE_KEY], (result: Record<string, unknown> | undefined) => {
        if (!chrome.runtime?.lastError && result && isPlainObject(result[STORAGE_KEY])) {
          const stored = result[STORAGE_KEY] as Partial<CustomizerSettings>
          setSettings((prev) => {
            try {
              const merged: Partial<CustomizerSettings> = { ...prev, ...stored }
              // Do not clobber keys edited after mount before async load completed
              modifiedKeysRef.current.forEach((key) => {
                ;(merged as Record<string, unknown>)[key] = prev[key]
              })
              return migrateSettings(merged)
            } catch (err) {
              console.warn('Failed to migrate settings from chrome.storage.local', err)
              return prev
            }
          })
        }
        setIsLoaded(true)
      })

      const handleChromeStorageChange = (
        changes: Record<string, { newValue?: unknown }>,
        areaName: string,
      ) => {
        if (areaName !== 'local' || !changes[STORAGE_KEY]) return
        const newVal = changes[STORAGE_KEY].newValue
        if (isPlainObject(newVal)) {
          try {
            setSettings(migrateSettings(newVal as Partial<CustomizerSettings>))
          } catch (err) {
            console.warn('Failed to sync settings change', err)
          }
        }
      }

      chrome.storage.onChanged?.addListener(handleChromeStorageChange)
      return () => {
        chrome.storage.onChanged?.removeListener(handleChromeStorageChange)
      }
    }

    const handleLocalStorageChange = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return
      try {
        const parsed: unknown = JSON.parse(e.newValue)
        if (isPlainObject(parsed)) {
          setSettings(migrateSettings(parsed as Partial<CustomizerSettings>))
        }
      } catch {}
    }

    window.addEventListener('storage', handleLocalStorageChange)
    return () => window.removeEventListener('storage', handleLocalStorageChange)
  }, [])

  // Persist outside the state updater so React StrictMode never double-writes
  const updateSettings = useCallback(
    (updater: Partial<CustomizerSettings> | ((prev: CustomizerSettings) => CustomizerSettings)) => {
      setSettings((prev) => {
        let next: CustomizerSettings
        if (typeof updater === 'function') {
          next = migrateSettings(updater(prev))
          ;(Object.keys(next) as (keyof CustomizerSettings)[]).forEach((k) => {
            if (next[k] !== prev[k]) modifiedKeysRef.current.add(k)
          })
        } else {
          ;(Object.keys(updater) as (keyof CustomizerSettings)[]).forEach((k) => {
            modifiedKeysRef.current.add(k)
          })
          next = migrateSettings({ ...prev, ...updater })
        }
        queueMicrotask(() => persistSettingsToStorage(next))
        return next
      })
    },
    [],
  )

  const resetSettings = useCallback(() => {
    const fresh: CustomizerSettings = { ...DEFAULT_SETTINGS }
    ;(Object.keys(DEFAULT_SETTINGS) as (keyof CustomizerSettings)[]).forEach((k) => {
      modifiedKeysRef.current.add(k)
    })
    setSettings(fresh)
    persistSettingsToStorage(fresh)
  }, [])

  return {
    settings,
    updateSettings,
    resetSettings,
    isLoaded,
  }
}
