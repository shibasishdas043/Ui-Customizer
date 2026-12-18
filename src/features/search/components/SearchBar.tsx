import { useState, useRef, useEffect, useMemo } from 'react'
import type React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Search } from 'lucide-react'
import type { SearchEngineItem, SearchHistoryItem, SuggestionItem } from '../types'
import { DEFAULT_SEARCH_ENGINES } from '../config/defaultEngines'
import { EngineSelector, EngineSelectorDropdown } from './EngineSelector'
import { SearchEngineIcon } from './SearchEngineIcon'
import { SearchSuggestionsDropdown } from './SearchSuggestionsDropdown'
import { buildSearchUrl, isValidUrl } from '../utils/searchUrlHelper'
import { migrateSearchEnginesToPermanentCache } from '../utils/searchFaviconHelper'
import { fetchSearchSuggestions } from '../utils/searchSuggestionsHelper'
import {
  loadSearchHistory,
  addSearchHistory,
  removeSearchHistoryItem,
  clearAllSearchHistory,
} from '../utils/searchHistoryHelper'
import {
  getHistoryMatches,
  getTopGhostCompletion,
  blendSuggestions,
} from '../utils/searchRankingHelper'
import { GlassSurface } from '../../../shared/components/GlassSurface'
import { getSafeHttpUrl, normalizeSafeHttpUrl } from '../../../shared'


interface SearchBarProps {
  currentEngine: string
  onEngineChange: (engine: string) => void
  visible: boolean
  autoFocus?: boolean
  searchInNewTab?: boolean
  engines?: SearchEngineItem[]
  onOpenSettings?: () => void
  onUpdateEngines?: (engines: SearchEngineItem[]) => void
  className?: string
  isCollapsed?: boolean
  onTypingChange?: (isTyping: boolean) => void
}

export const SearchBar: React.FC<SearchBarProps> = ({
  currentEngine,
  onEngineChange,
  visible,
  autoFocus = true,
  searchInNewTab = false,
  engines = DEFAULT_SEARCH_ENGINES,
  onOpenSettings,
  onUpdateEngines,
  className,
  isCollapsed = false,
  onTypingChange,
}) => {
  const [query, setQuery] = useState('')
  const [typedQuery, setTypedQuery] = useState('')
  const [isFocused, setIsFocused] = useState(false)
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [selectedIndex, setSelectedIndex] = useState<number>(-1)
  const [showSuggestions, setShowSuggestions] = useState<boolean>(false)
  const [history, setHistory] = useState<SearchHistoryItem[]>([])

  const inputRef = useRef<HTMLInputElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const rawTypedQueryRef = useRef<string>('')
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const isTyping = typedQuery.trim().length > 0
  const isDropdownActive = dropdownOpen && !isCollapsed
  const isSuggestionsActive = showSuggestions && !isCollapsed

  // Cleanup pending blur timers on unmount
  useEffect(() => {
    return () => {
      if (blurTimerRef.current) {
        clearTimeout(blurTimerRef.current)
      }
    }
  }, [])

  // Load search history from local/extension storage on mount
  useEffect(() => {
    loadSearchHistory().then(setHistory)
  }, [])


  // Real-time synchronization of typing state with parent hero row coordinator
  useEffect(() => {
    onTypingChange?.(isTyping)
  }, [isTyping, onTypingChange])

  // Automatically blur search input when search bar collapses
  useEffect(() => {
    if (isCollapsed) {
      inputRef.current?.blur()
    }
  }, [isCollapsed])

  const attemptedEngineIconsRef = useRef<Set<string>>(new Set())
  const onUpdateEnginesRef = useRef(onUpdateEngines)

  useEffect(() => {
    onUpdateEnginesRef.current = onUpdateEngines
  }, [onUpdateEngines])

  // Background permanent search engine icon migrator:
  // Converts any uncached search engine icons into permanent Base64 Data URLs once per engine state.
  useEffect(() => {
    if (!engines || engines.length === 0 || !onUpdateEnginesRef.current) return
    const pending = engines.filter((engine) => {
      const sig = `${engine.id}|${engine.url}|${engine.icon || ''}|${engine.iconType || ''}`
      return !attemptedEngineIconsRef.current.has(sig)
    })
    if (pending.length === 0) return

    pending.forEach((engine) => {
      attemptedEngineIconsRef.current.add(`${engine.id}|${engine.url}|${engine.icon || ''}|${engine.iconType || ''}`)
    })

    let isMounted = true

    migrateSearchEnginesToPermanentCache(engines).then((migrated) => {
      if (isMounted && migrated && onUpdateEnginesRef.current) {
        onUpdateEnginesRef.current(migrated)
      }
    })

    return () => {
      isMounted = false
    }
  }, [engines])

  // Automatic search bar focus & text selection on browser launch, new tab open, window focus, and after hitting Home button
  useEffect(() => {
    if (!visible || !autoFocus) return

    const focusSearchInput = () => {
      if (!inputRef.current) return

      // Don't hijack focus if a modal or the customizer drawer is open
      const isModalOrDrawerOpen = !!(
        document.querySelector('[data-modal-backdrop]') ||
        document.querySelector('[role="dialog"]') ||
        document.querySelector('.settings-modal')
      )
      const activeEl = document.activeElement
      const isOtherInputActive =
        activeEl &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT') &&
        activeEl !== inputRef.current

      if (isModalOrDrawerOpen || isOtherInputActive) return

      inputRef.current.focus({ preventScroll: true })
      try {
        inputRef.current.select()
      } catch {
        // Safe fallback in non-standard environments
      }

      // Clean up the ?focus=1 query param from the address bar so the URL remains clean
      if (typeof window !== 'undefined') {
        try {
          const params = new URLSearchParams(window.location.search)
          if (params.has('focus')) {
            params.delete('focus')
            const remaining = params.toString()
            const cleanUrl = window.location.pathname + (remaining ? `?${remaining}` : '') + window.location.hash
            window.history.replaceState(null, '', cleanUrl)
          }
        } catch {}
      }
    }

    const extraTimers: ReturnType<typeof setTimeout>[] = []
    const scheduleFocus = (delay: number) => {
      const id = setTimeout(focusSearchInput, delay)
      extraTimers.push(id)
    }

    // 1. Initial focus routine on mount (New Tab open and Browser Launch)
    // In Chromium/Firefox new tabs, browser omnibox holds focus initially; staggered attempts capture focus seamlessly.
    focusSearchInput()
    const rafId = requestAnimationFrame(focusSearchInput)
    scheduleFocus(50)
    scheduleFocus(150)
    scheduleFocus(300)
    scheduleFocus(500)

    // 2. Window focus listener (when switching from other desktop apps or windows)
    const handleWindowFocus = () => {
      focusSearchInput()
      scheduleFocus(50)
    }

    // 3. Tab visibility listener (when restoring background tabs or switching between tabs)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        focusSearchInput()
        scheduleFocus(50)
      }
    }

    // 4. Page show listener (fired after hitting Home button, back/forward navigation, or BFCache restore)
    const handlePageShow = () => {
      focusSearchInput()
      scheduleFocus(50)
      scheduleFocus(150)
    }

    // 5. Popstate listener (history navigation / home button)
    const handlePopState = () => {
      focusSearchInput()
    }

    window.addEventListener('focus', handleWindowFocus)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pageshow', handlePageShow)
    window.addEventListener('popstate', handlePopState)

    return () => {
      cancelAnimationFrame(rafId)
      extraTimers.forEach(clearTimeout)
      window.removeEventListener('focus', handleWindowFocus)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pageshow', handlePageShow)
      window.removeEventListener('popstate', handlePopState)
    }
  }, [visible, autoFocus])

  // When auto-focus is disabled, guarantee that any residual ?focus=1 query param is immediately cleaned from the URL
  useEffect(() => {
    if (!autoFocus && typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search)
        if (!params.has('focus')) return
        params.delete('focus')
        const remaining = params.toString()
        const cleanUrl = window.location.pathname + (remaining ? `?${remaining}` : '') + window.location.hash
        window.history.replaceState(null, '', cleanUrl)
      } catch {}
    }
  }, [autoFocus])

  // Global keydown shortcuts: 'Alt+L' or '/' to focus & select, any typing when idle routes to search, and Escape to blur
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return
        inputRef.current?.blur()
        setDropdownOpen(false)
        setShowSuggestions(false)
        return
      }

      // Alt + L shortcut: focus and select search bar from anywhere on the page
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyL' || e.key === 'l' || e.key === 'L')) {
        // Don't intercept if a modal or customizer drawer is open
        if (
          document.querySelector('[data-modal-backdrop]') ||
          document.querySelector('[role="dialog"]') ||
          document.querySelector('.settings-modal')
        ) {
          return
        }

        e.preventDefault()
        inputRef.current?.focus({ preventScroll: true })
        inputRef.current?.select()
        return
      }

      // If active element is already an input, textarea, select, or contentEditable, let it type normally
      const activeEl = document.activeElement as HTMLElement | null
      const isInputActive =
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          activeEl.isContentEditable)

      if (isInputActive) return

      // Don't steal Space/Enter from focused buttons or links
      const isInteractiveControlActive =
        activeEl &&
        (activeEl.tagName === 'BUTTON' ||
          activeEl.tagName === 'A' ||
          activeEl.getAttribute('role') === 'button')
      if (isInteractiveControlActive && (e.key === ' ' || e.key === 'Enter')) return

      // Don't intercept if modifier keys like Ctrl, Cmd, Alt are pressed
      if (e.ctrlKey || e.metaKey || e.altKey) return

      // Don't intercept if a modal or customizer drawer is open
      if (
        document.querySelector('[data-modal-backdrop]') ||
        document.querySelector('[role="dialog"]') ||
        document.querySelector('.settings-modal')
      ) {
        return
      }

      if (e.key === '/') {
        e.preventDefault()
        inputRef.current?.focus({ preventScroll: true })
        inputRef.current?.select()
      } else if (e.key.length === 1 && !e.repeat && document.activeElement !== inputRef.current) {
        inputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Close dropdowns on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false)
        setShowSuggestions(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Real-time suggestions fetching based on what the user actually typed and active search engine
  useEffect(() => {
    const trimmed = typedQuery.trim()
    if (!trimmed || !isFocused) {
      const resetTimer = setTimeout(() => {
        setSuggestions((prev) => (prev.length > 0 ? [] : prev))
        setSelectedIndex((prev) => (prev !== -1 ? -1 : prev))
      }, 0)
      return () => clearTimeout(resetTimer)
    }

    const controller = new AbortController()
    const timer = setTimeout(() => {
      fetchSearchSuggestions(trimmed, currentEngine, controller.signal)
        .then((results) => {
          if (!controller.signal.aborted) {
            setSuggestions(results)
          }
        })
        .catch(() => {
          // Ignored on abort or network error
        })
    }, 120)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [typedQuery, currentEngine, isFocused])

  const activeEnginesList = engines && engines.length > 0 ? engines : DEFAULT_SEARCH_ENGINES
  const activeEngine =
    activeEnginesList.find((e) => e.id === currentEngine) || activeEnginesList[0]


  const trimmedTypedQuery = typedQuery.trim()

  // Compute matching history items based on frecency and query match
  const historyMatches = useMemo(() => {
    return getHistoryMatches(trimmedTypedQuery, history, 4)
  }, [trimmedTypedQuery, history])

  // Calculate top candidate for inline ghost auto-completion
  const ghostCandidate = useMemo(() => {
    return getTopGhostCompletion(typedQuery, historyMatches, suggestions)
  }, [typedQuery, historyMatches, suggestions])

  // Remainder to show as ghost text overlay (only active when no suggestion is highlighted via arrow keys)
  const ghostRemainder =
    selectedIndex === -1 &&
    ghostCandidate &&
    ghostCandidate.toLowerCase().startsWith(typedQuery.toLowerCase()) &&
    ghostCandidate.length > typedQuery.length
      ? ghostCandidate.slice(typedQuery.length)
      : ''

  // Unified items for the suggestions dropdown (strictly active only when typing)
  const dropdownItems: SuggestionItem[] = useMemo(() => {
    if (!isTyping || !trimmedTypedQuery) {
      return []
    }
    return [
      {
        id: 'current_query',
        type: 'current-query',
        query: trimmedTypedQuery,
        score: 1000,
      },
      ...blendSuggestions(trimmedTypedQuery, historyMatches, suggestions, 7),
    ]
  }, [isTyping, trimmedTypedQuery, historyMatches, suggestions])


  const persistHistoryBeforeNavigate = async (searchText: string, engineId: string) => {
    const savePromise = addSearchHistory(searchText, engineId).then(setHistory).catch(() => {})
    if (searchInNewTab) return
    await Promise.race([
      savePromise,
      new Promise<void>((resolve) => setTimeout(resolve, 250)),
    ])
  }

  const executeDirectUrlNavigation = (url: string) => {
    const safeUrl = getSafeHttpUrl(url)
    if (!safeUrl) return
    setShowSuggestions(false)
    setDropdownOpen(false)
    setSelectedIndex(-1)
    if (searchInNewTab) {
      window.open(safeUrl, '_blank', 'noopener,noreferrer')
    } else {
      window.location.assign(safeUrl)
    }
  }

  const executeSearchWithEngine = (engineId: string, customQuery?: string) => {
    const selectedItem = selectedIndex >= 0 ? dropdownItems[selectedIndex] : null

    const runNavigation = (url: string, historyText: string, saveEngineId: string) => {
      const safeUrl = getSafeHttpUrl(url)
      if (!safeUrl) return
      if (searchInNewTab) {
        void addSearchHistory(historyText, saveEngineId).then(setHistory).catch(() => {})
        executeDirectUrlNavigation(safeUrl)
      } else {
        void persistHistoryBeforeNavigate(historyText, saveEngineId).then(() => {
          executeDirectUrlNavigation(safeUrl)
        })
      }
    }

    // 1. If user selected a direct URL recommendation (only when not explicitly clicking another query)
    if (customQuery === undefined && selectedItem?.type === 'url' && selectedItem.url) {
      runNavigation(selectedItem.url, selectedItem.query, engineId)
      return
    }

    const rawTarget =
      customQuery !== undefined
        ? customQuery
        : selectedItem
        ? selectedItem.query
        : query

    const trimmed = rawTarget.trim()
    if (!trimmed) return

    // 2. Direct URL navigation check (e.g. user typed "github.com" or "localhost:3000")
    if (isValidUrl(trimmed)) {
      const directUrl = normalizeSafeHttpUrl(trimmed)
      if (directUrl) {
        runNavigation(directUrl, trimmed, engineId)
        return
      }
    }

    const engineToUse = activeEnginesList.find((e) => e.id === engineId) || activeEngine

    // Update active engine for future searches
    if (engineId !== currentEngine) {
      onEngineChange(engineId)
    }

    const targetUrl = buildSearchUrl(engineToUse.url, trimmed)
    runNavigation(targetUrl, trimmed, engineId)
  }

  const handleRemoveHistoryItem = (targetQuery: string) => {
    removeSearchHistoryItem(targetQuery).then(setHistory)
  }

  const handleClearAllHistory = () => {
    clearAllSearchHistory().then(() => setHistory([]))
  }

  const handleInsertSuggestion = (suggestionText: string) => {
    setQuery(suggestionText)
    setTypedQuery(suggestionText)
    rawTypedQueryRef.current = suggestionText
    setSelectedIndex(-1)
    setShowSuggestions(true)
    if (inputRef.current) {
      inputRef.current.focus()
      const len = suggestionText.length
      inputRef.current.setSelectionRange(len, len)
    }
  }

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const selectedItem = selectedIndex >= 0 ? dropdownItems[selectedIndex] : null
    const targetQuery =
      selectedItem
        ? selectedItem.query
        : query
    executeSearchWithEngine(currentEngine, targetQuery)
  }

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // 1. Shift + Delete: Chrome Omnibox instant removal of highlighted history suggestion
    if (e.shiftKey && e.key === 'Delete') {
      if (selectedIndex >= 0 && dropdownItems[selectedIndex]?.type === 'history') {
        e.preventDefault()
        const target = dropdownItems[selectedIndex].query
        handleRemoveHistoryItem(target)
        setSelectedIndex(-1)
        setQuery(rawTypedQueryRef.current)
        return
      }
    }

    // 2. Ctrl + Enter or Cmd + Enter: Browser Omnibox append "www. ... .com"
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      const clean = (selectedIndex >= 0 && dropdownItems[selectedIndex] ? dropdownItems[selectedIndex].query : query).trim()
      if (clean) {
        let candidateUrl: string | null = null
        if (/^https?:\/\//i.test(clean) || isValidUrl(clean)) {
          candidateUrl = normalizeSafeHttpUrl(clean)
        } else if (!/\s/.test(clean) && !clean.includes('/') && !clean.includes('.')) {
          candidateUrl = normalizeSafeHttpUrl(`https://www.${clean}.com`)
        }
        if (candidateUrl) {
          if (searchInNewTab) {
            void addSearchHistory(clean, currentEngine).then(setHistory).catch(() => {})
            executeDirectUrlNavigation(candidateUrl)
          } else {
            void persistHistoryBeforeNavigate(clean, currentEngine).then(() => {
              executeDirectUrlNavigation(candidateUrl)
            })
          }
          return
        }
      }
    }

    // 3. Tab key: First priority completes inline ghost text!
    if (e.key === 'Tab') {
      if (ghostRemainder && selectedIndex === -1) {
        e.preventDefault()
        const completed = typedQuery + ghostRemainder
        setQuery(completed)
        setTypedQuery(completed)
        rawTypedQueryRef.current = completed
        return
      }

      // Second priority: cycles through right-side search engines when typing
      if (isTyping && activeEnginesList.length > 1) {
        e.preventDefault()
        const currentIndex = activeEnginesList.findIndex((eng) => eng.id === currentEngine)
        const validIndex = currentIndex >= 0 ? currentIndex : 0

        const targetIndex = e.shiftKey
          ? (validIndex - 1 + activeEnginesList.length) % activeEnginesList.length
          : (validIndex + 1) % activeEnginesList.length

        const nextEngine = activeEnginesList[targetIndex]
        if (nextEngine) {
          onEngineChange(nextEngine.id)
        }
        return
      }
    }

    // 4. ArrowRight or End key: accepts ghost completion when caret is at the end of input
    if ((e.key === 'ArrowRight' || e.key === 'End') && ghostRemainder && selectedIndex === -1) {
      const input = inputRef.current
      if (input && input.selectionStart === query.length && input.selectionEnd === query.length) {
        e.preventDefault()
        const completed = typedQuery + ghostRemainder
        setQuery(completed)
        setTypedQuery(completed)
        rawTypedQueryRef.current = completed
        return
      }
    }

    // 5. ArrowDown: navigates dropdown suggestions with live input reflection (Google style)
    if (e.key === 'ArrowDown') {
      if (dropdownItems.length > 0) {
        e.preventDefault()
        const nextIndex = selectedIndex + 1 >= dropdownItems.length ? -1 : selectedIndex + 1
        setSelectedIndex(nextIndex)
        setShowSuggestions(true)
        const nextVal =
          nextIndex >= 0 && dropdownItems[nextIndex]
            ? dropdownItems[nextIndex].query
            : rawTypedQueryRef.current
        setQuery(nextVal)
        requestAnimationFrame(() => {
          if (inputRef.current) {
            const len = nextVal.length
            inputRef.current.setSelectionRange(len, len)
          }
        })
      }
    } else if (e.key === 'ArrowUp') {
      if (dropdownItems.length > 0) {
        e.preventDefault()
        const nextIndex = selectedIndex <= -1 ? dropdownItems.length - 1 : selectedIndex - 1
        setSelectedIndex(nextIndex)
        setShowSuggestions(true)
        const nextVal =
          nextIndex >= 0 && dropdownItems[nextIndex]
            ? dropdownItems[nextIndex].query
            : rawTypedQueryRef.current
        setQuery(nextVal)
        requestAnimationFrame(() => {
          if (inputRef.current) {
            const len = nextVal.length
            inputRef.current.setSelectionRange(len, len)
          }
        })
      }
    } else if (e.key === 'Escape') {
      if (showSuggestions || ghostRemainder || selectedIndex >= 0) {
        e.preventDefault()
        e.stopPropagation()
        e.nativeEvent.stopImmediatePropagation()
        setShowSuggestions(false)
        setSelectedIndex(-1)
        setQuery(rawTypedQueryRef.current)
      } else {
        inputRef.current?.blur()
      }
    }
  }

  if (!visible) return null

  return (
    <div
      ref={containerRef}
      className={`w-full mx-auto relative ${
        isDropdownActive || (isTyping && isSuggestionsActive && dropdownItems.length > 0) ? 'z-50' : 'z-20'
      } ${className !== undefined ? className : 'px-4'}`}
    >
      <div className="relative w-full">
        <GlassSurface
          width="100%"
          height={50}
          borderRadius={25}
          borderWidth={0.07}
          blur={11}
          brightness={50}
          opacity={0.93}
          distortionScale={-180}
          displace={3}
          redOffset={0}
          greenOffset={10}
          blueOffset={20}
          backgroundOpacity={0.28}
          saturation={1}
          className={`w-full transition-shadow duration-300 ${
            isFocused ? 'ring-2 ring-[var(--accent-color)]/45 shadow-[0_16px_48px_rgba(0,0,0,0.5)]' : 'shadow-lg'
          }`}
          contentClassName="!p-0 w-full h-full flex items-center justify-start overflow-hidden"
        >
        <form
          onSubmit={handleFormSubmit}
          onScroll={(e) => {
            e.currentTarget.scrollLeft = 0
          }}
          className="w-full h-full flex items-center bg-transparent min-w-0 justify-start p-0 overflow-hidden"
        >
          {/* Left Side: Search Engine Selector */}
          <div className="flex items-center justify-center shrink-0 h-full">
            <EngineSelector
              currentEngineId={currentEngine}
              engines={activeEnginesList}
              isOpen={isDropdownActive}
              compact={isCollapsed && !isTyping}
              onToggle={() => {
                if (isCollapsed && !isTyping) {
                  inputRef.current?.focus()
                  return
                }
                setDropdownOpen(!dropdownOpen)
                setShowSuggestions(false)
              }}
            />
          </div>

          {/* Search Input Field with Inline Ghost Completion Overlay */}
          <motion.div
            initial={false}
            animate={{
              opacity: isCollapsed && !isTyping ? 0 : 1,
            }}
            transition={{
              duration: isCollapsed && !isTyping ? 0.2 : 0.3,
              ease: [0.16, 1, 0.3, 1],
            }}
            className={`relative flex-1 min-w-0 flex items-center h-full will-change-[opacity] ${
              isCollapsed && !isTyping ? 'pointer-events-none' : ''
            }`}
          >
            {/* Ghost Auto-Completion Layer (Strictly Aligned) */}
            {ghostRemainder && selectedIndex === -1 && !isCollapsed && isFocused && (
              <div
                className="absolute inset-0 flex items-center pointer-events-none select-none px-2.5 text-sm sm:text-base font-medium truncate leading-normal"
                aria-hidden="true"
              >
                <span className="opacity-0 whitespace-pre">{query}</span>
                <span className="text-neutral-500 dark:text-neutral-400 font-normal whitespace-pre opacity-70">
                  {ghostRemainder}
                </span>
              </div>
            )}

            <input
              ref={inputRef}
              id="aura-search-input"
              autoFocus={visible && autoFocus}
              type="text"
              value={query}
              onChange={(e) => {
                const val = e.target.value

                // Fast Omnibox Bang shortcut check (e.g. "!yt ", "!w ", "!g ", "!d ")
                const bangMatch = val.match(/^!([a-zA-Z0-9]+)\s+(.*)$/)
                if (bangMatch) {
                  const shortcutKey = bangMatch[1].toLowerCase()
                  const remainderQuery = bangMatch[2]
                  const matchedEngine = activeEnginesList.find(
                    (eng) =>
                      eng.shortcut?.toLowerCase() === `!${shortcutKey}` ||
                      eng.shortcut?.toLowerCase() === shortcutKey ||
                      eng.id.toLowerCase() === shortcutKey
                  )
                  if (matchedEngine) {
                    onEngineChange(matchedEngine.id)
                    setQuery(remainderQuery)
                    setTypedQuery(remainderQuery)
                    rawTypedQueryRef.current = remainderQuery
                    setSelectedIndex(-1)
                    setShowSuggestions(true)
                    return
                  }
                }

                setQuery(val)
                setTypedQuery(val)
                rawTypedQueryRef.current = val
                setSelectedIndex(-1)
                if (dropdownOpen) setDropdownOpen(false)
                if (val.trim().length > 0) {
                  setShowSuggestions(true)
                } else {
                  setShowSuggestions(false)
                }
              }}
              onKeyDown={handleInputKeyDown}
              onFocus={() => {
                if (blurTimerRef.current) {
                  clearTimeout(blurTimerRef.current)
                  blurTimerRef.current = null
                }
                setIsFocused(true)
                if (typedQuery.trim().length > 0) {
                  setShowSuggestions(true)
                } else {
                  setShowSuggestions(false)
                  setSelectedIndex(-1)
                }
              }}
              onBlur={() => {
                // Keep focused true slightly for click events
                if (blurTimerRef.current) {
                  clearTimeout(blurTimerRef.current)
                }
                blurTimerRef.current = setTimeout(() => {
                  setIsFocused(false)
                  setShowSuggestions(false)
                  setSelectedIndex(-1)
                  if (rawTypedQueryRef.current !== query) {
                    setQuery(rawTypedQueryRef.current)
                  }
                }, 250)
              }}

              placeholder={
                isCollapsed
                  ? 'Search...'
                  : `Search with ${activeEngine.name} or type a URL...`
              }
              title={`Search with ${activeEngine.name} (Alt+L or / to focus)`}
              className={`w-full bg-transparent py-1 text-sm sm:text-base text-black dark:text-white placeholder-neutral-600 dark:placeholder-white/45 font-medium focus:outline-none transition-opacity duration-200 ${
                isCollapsed && !isTyping ? 'sr-only' : 'px-2.5 opacity-100'
              }`}
            />
          </motion.div>

          {/* Right Side: Normal submit button (when empty) OR row of round engine icons (when typing) */}
          <AnimatePresence mode="wait" initial={false}>
            {(!isCollapsed || isTyping) && (
              !isTyping ? (
                <motion.div
                  key="submit-button"
                  initial={{ opacity: 0, scale: 0.8, filter: 'blur(2px)' }}
                  animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, scale: 0.8, filter: 'blur(2px)' }}
                  transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                  className="flex items-center shrink-0 pr-2 will-change-transform"
                >
                  <button
                    type="submit"
                    className="p-2 rounded-full text-neutral-800 dark:text-slate-300 hover:text-[var(--accent-color)] hover:bg-black/8 dark:hover:bg-white/10 transition-colors cursor-pointer border-0 outline-none"
                  >
                    <Search className="w-4 h-4" />
                  </button>
                </motion.div>
              ) : (
                <motion.div
                  key="engine-thumbnails"
                  initial={{ opacity: 0, x: 8, filter: 'blur(2px)' }}
                  animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                  exit={{ opacity: 0, x: 8, filter: 'blur(2px)' }}
                  transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                  className="h-full flex items-center gap-1.5 shrink-0 pl-1.5 pr-2 select-none overflow-x-auto scrollbar-none max-w-[280px] sm:max-w-[340px] will-change-transform"
                >
                  {/* Subtle glass separator between input and engine thumbnails */}
                  <div className="w-px h-5 bg-neutral-900/10 dark:bg-white/15 mr-0.5 shrink-0" aria-hidden="true" />

                  {activeEnginesList.map((engine) => {
                    const isActive = engine.id === currentEngine
                    return (
                      <button
                        key={engine.id}
                        type="button"
                        onMouseDown={(e) => {
                          if (e.button !== 0) return
                          e.preventDefault()
                          e.stopPropagation()
                          executeSearchWithEngine(engine.id)
                        }}
                        onClick={(e) => {
                          if (e.detail === 0) {
                            executeSearchWithEngine(engine.id)
                          }
                        }}
                        title={`Search "${query.trim()}" on ${engine.name} (Press Tab to cycle)`}
                        className={`relative w-[30px] h-[30px] rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-[background-color,transform,opacity,box-shadow] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] border-0 outline-none select-none ${
                          isActive
                            ? 'bg-neutral-900/15 dark:bg-white/25 ring-2 ring-[var(--accent-color)] shadow-[0_0_10px_var(--accent-color)]/30 scale-105 z-10'
                            : 'bg-black/6 dark:bg-white/10 ring-1 ring-black/10 dark:ring-white/15 hover:bg-black/12 dark:hover:bg-white/20 hover:scale-105 active:scale-95 opacity-80 hover:opacity-100'
                        }`}
                      >
                        <SearchEngineIcon engine={engine} size="sm" />
                      </button>
                    )
                  })}
                </motion.div>
              )
            )}
          </AnimatePresence>
        </form>
      </GlassSurface>

      {/* Frosted Glass Dropdown rendered outside form to sample direct page backdrop */}
      <AnimatePresence>
        {!isTyping && isDropdownActive && (
          <EngineSelectorDropdown
            currentEngineId={currentEngine}
            engines={activeEnginesList}
            onSelect={(id) => {
              onEngineChange(id)
              setDropdownOpen(false)
              inputRef.current?.focus()
            }}
            onToggle={() => setDropdownOpen(!dropdownOpen)}
            onOpenSettings={onOpenSettings}
          />
        )}
      </AnimatePresence>

      {/* Realtime Autocomplete & History Suggestions Dropdown */}
      <AnimatePresence>
        {isTyping && isSuggestionsActive && dropdownItems.length > 0 && (
          <SearchSuggestionsDropdown
            items={dropdownItems}
            selectedIndex={selectedIndex}
            query={typedQuery}
            activeEngine={activeEngine}
            onSelect={(selectedSuggestion) => {
              setQuery(selectedSuggestion)
              setTypedQuery(selectedSuggestion)
              rawTypedQueryRef.current = selectedSuggestion
              executeSearchWithEngine(currentEngine, selectedSuggestion)
            }}
            onInsert={handleInsertSuggestion}
            onRemoveHistoryItem={handleRemoveHistoryItem}
            onClearAllHistory={handleClearAllHistory}
          />
        )}
      </AnimatePresence>
      </div>
    </div>
  )
}



