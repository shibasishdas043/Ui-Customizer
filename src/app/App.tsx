import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ExternalLink, X, Sliders } from 'lucide-react'
import { Navbar } from '../shared'
import { Clock, Greeting } from '../features/clock'
import { SearchBar } from '../features/search'
import { QuickLinks } from '../features/bookmarks'
import { WallpaperBackground } from '../features/wallpaper'
import { CustomizerDrawer, useSettingsStorage } from '../features/customizer'
import { WeatherWidget } from '../features/weather'
import { QuotesWidget } from '../features/quotes'
import { useBrowserBehavior } from '../features/browser-settings'
import { MediaPill, useNowPlayingTab } from '../features/media-pill'
import { useAutoUpdate, UpdateAvailableToast } from '../features/auto-update'
import type { AccentColor } from '../features/customizer'

const ACCENT_COLOR_MAP: Record<AccentColor, { hex: string; rgb: string; contrast: string; canonical: 'ocean' | 'cyan' | 'cream' | 'peach' | 'coral' }> = {
  ocean: { hex: '#0081a7', rgb: '0, 129, 167', contrast: '#ffffff', canonical: 'ocean' },
  cyan: { hex: '#00afb9', rgb: '0, 175, 185', contrast: '#082326', canonical: 'cyan' },
  cream: { hex: '#fdfcdc', rgb: '253, 252, 220', contrast: '#1f1d14', canonical: 'cream' },
  peach: { hex: '#fed9b7', rgb: '254, 217, 183', contrast: '#24180f', canonical: 'peach' },
  coral: { hex: '#f07167', rgb: '240, 113, 103', contrast: '#230f0e', canonical: 'coral' },
  // Backward compatibility mappings
  indigo: { hex: '#0081a7', rgb: '0, 129, 167', contrast: '#ffffff', canonical: 'ocean' },
  emerald: { hex: '#00afb9', rgb: '0, 175, 185', contrast: '#082326', canonical: 'cyan' },
  rose: { hex: '#f07167', rgb: '240, 113, 103', contrast: '#230f0e', canonical: 'coral' },
  amber: { hex: '#fed9b7', rgb: '254, 217, 183', contrast: '#24180f', canonical: 'peach' },
  violet: { hex: '#0081a7', rgb: '0, 129, 167', contrast: '#ffffff', canonical: 'ocean' },
}

export default function App() {
  const { settings, updateSettings, resetSettings, isLoaded } = useSettingsStorage()
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false)
  const [isMediaPillHovered, setIsMediaPillHovered] = useState(false)
  const [isSearchTyping, setIsSearchTyping] = useState(false)
  const [isInitialMount, setIsInitialMount] = useState(true)

  useEffect(() => {
    const timer = setTimeout(() => setIsInitialMount(false), 350)
    return () => clearTimeout(timer)
  }, [])

  // Real-time tab audio and media tracker
  const { activeMedia, togglePlayPause, toggleMute, jumpToTab } = useNowPlayingTab(
    settings.showMediaPill ?? true,
  )

  const hasActiveMediaPill = Boolean(settings.showMediaPill && activeMedia)
  const [prevHasMediaPill, setPrevHasMediaPill] = useState(hasActiveMediaPill)
  if (prevHasMediaPill !== hasActiveMediaPill) {
    setPrevHasMediaPill(hasActiveMediaPill)
    if (!hasActiveMediaPill && isMediaPillHovered) {
      setIsMediaPillHovered(false)
    }
  }
  const mediaPillExpanded = hasActiveMediaPill && isMediaPillHovered

  const handleEngineChange = useCallback(
    (engine: string) => updateSettings({ searchEngine: engine }),
    [updateSettings],
  )
  const handleUpdateEngines = useCallback(
    (newEngines: typeof settings.searchEngines) => updateSettings({ searchEngines: newEngines }),
    [updateSettings],
  )
  const handleUpdateLinks = useCallback(
    (newLinks: typeof settings.quickLinks) => updateSettings({ quickLinks: newLinks }),
    [updateSettings],
  )
  const handleOpenSettings = useCallback(() => setIsCustomizerOpen(true), [])

  // Auto update check (runs once a day in background, listens for Chrome update downloads)
  const { updateInfo, checkForUpdate, applyUpdate } = useAutoUpdate()

  // Browser redirect & startup hook (waits for storage load and pauses while Settings is open)
  const { redirectingTo, countdown, cancelRedirect } = useBrowserBehavior(
    {
      newTabMode: settings.newTabMode,
      newTabRedirectUrl: settings.newTabRedirectUrl,
      startupMode: settings.startupMode,
      startupUrl: settings.startupUrl,
      homepageUrl: settings.homepageUrl,
      redirectCountdown: settings.redirectCountdown,
    },
    { isLoaded, paused: isCustomizerOpen },
  )

  // Synchronize HTML theme class (Dark / Light / System) with real-time OS listener
  useEffect(() => {
    const root = document.documentElement
    const applyTheme = (isDark: boolean) => {
      root.classList.toggle('dark', isDark)
      root.setAttribute('data-theme', isDark ? 'dark' : 'light')
    }

    if (settings.themeMode === 'system') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
      applyTheme(mediaQuery.matches)
      const listener = (e: MediaQueryListEvent) => applyTheme(e.matches)
      mediaQuery.addEventListener('change', listener)
      return () => mediaQuery.removeEventListener('change', listener)
    } else {
      applyTheme(settings.themeMode === 'dark')
    }
  }, [settings.themeMode])

  // Synchronize Accent Color CSS custom properties & data-accent attribute
  useEffect(() => {
    const root = document.documentElement
    const config = ACCENT_COLOR_MAP[settings.accentColor] || ACCENT_COLOR_MAP.ocean
    root.style.setProperty('--accent-color', config.hex)
    root.style.setProperty('--accent-rgb', config.rgb)
    root.style.setProperty('--accent-glow', 'transparent')
    root.style.setProperty('--accent-contrast', config.contrast)
    root.setAttribute('data-accent', config.canonical)
  }, [settings.accentColor])

  // Synchronize Typography Style attribute
  useEffect(() => {
    document.documentElement.setAttribute('data-font', settings.fontFamily)
  }, [settings.fontFamily])

  // Clean up ?focus query parameter from the address bar when auto-focus or search is disabled
  useEffect(() => {
    if (
      (settings.searchAutoFocus === false || settings.showSearch === false) &&
      typeof window !== 'undefined'
    ) {
      try {
        const params = new URLSearchParams(window.location.search)
        if (!params.has('focus')) return
        params.delete('focus')
        const remaining = params.toString()
        const cleanUrl = window.location.pathname + (remaining ? `?${remaining}` : '') + window.location.hash
        window.history.replaceState(null, '', cleanUrl)
      } catch {}
    }
  }, [settings.searchAutoFocus, settings.showSearch])

  return (
    <main className="relative min-h-screen w-full flex flex-col justify-between overflow-hidden bg-transparent">
      {/* Live Custom CSS Injection */}
      {settings.customCss && (
        <style>{settings.customCss}</style>
      )}

      {/* Dynamic Wallpaper Ambience Engine */}
      <WallpaperBackground
        config={{
          backgroundProvider: settings.backgroundProvider,
          defaultCategory: settings.defaultCategory,
          customCollectionId: settings.customCollectionId,
          customSearchQuery: settings.customSearchQuery,
          redditSubreddit: settings.redditSubreddit,
          customBackgroundUrl: settings.customBackgroundUrl,
          localImageDataUrl: settings.localImageDataUrl,
          solidColor: settings.solidColor,
          backgroundBlur: settings.backgroundBlur,
          backgroundBrightness: settings.backgroundBrightness,
          wallpaperFit: settings.wallpaperFit || 'cover',
          wallpaperPosition: settings.wallpaperPosition || 'center',
          wallpaperBase: settings.wallpaperBase || 'window',
          wallpaperZoom: settings.wallpaperZoom ?? 100,
          wallpaperOffsetY: settings.wallpaperOffsetY ?? 50,
          wallpaperOffsetX: settings.wallpaperOffsetX ?? 50,
          wallpaperTexture: settings.wallpaperTexture,
          wallpaperTextureOpacity: settings.wallpaperTextureOpacity,
          changeFrequency: settings.changeFrequency,
          changeOnReload: settings.changeOnReload,
          currentPhoto: settings.currentPhoto,
          lastWallpaperChange: settings.lastWallpaperChange,
          onUpdatePhoto: (photo, timestamp) => {
            updateSettings({
              currentPhoto: photo,
              currentUnsplashPhoto: photo,
              lastWallpaperChange: timestamp,
            })
          },
          backgroundType: settings.backgroundType,
          selectedPresetId: settings.selectedPresetId,
          unsplashCollectionId: settings.unsplashCollectionId,
          currentUnsplashPhoto: settings.currentUnsplashPhoto,
          onUpdateUnsplashPhoto: (photo, timestamp) => {
            updateSettings({
              currentPhoto: photo,
              currentUnsplashPhoto: photo,
              lastWallpaperChange: timestamp,
            })
          },
        }}
      />

      {/* Main Interface Layer (Instant presentation without blackout or backdrop-root isolation) */}
      <div
        id="interface"
        className={`relative z-10 min-h-screen w-full flex flex-col justify-between ${
          settings.fontFamily === 'mono'
            ? 'font-mono'
            : settings.fontFamily === 'display'
            ? 'font-display'
            : settings.fontFamily === 'caveat'
            ? 'font-caveat'
            : settings.fontFamily === 'playwrite'
            ? 'font-playwrite'
            : settings.fontFamily === 'stalemate'
            ? 'font-stalemate'
            : 'font-sans'
        }`}
      >
        {/* Dynamic Top Navigation Header */}
        <Navbar
          onOpenSettings={() => setIsCustomizerOpen(true)}
          isAnalogClock={settings.clockAnalog}
          weatherSlot={
            <WeatherWidget
              config={{
                showWeather: settings.showWeather,
                tempUnit: settings.tempUnit,
                city: settings.weatherCity,
                autoLocation: settings.weatherAutoLocation,
                geolocationMode: settings.weatherGeolocation || 'approximate',
                fontFamily: settings.fontFamily,
              }}
            />
          }
          clockSlot={
            !settings.clockAnalog ? (
              <Clock
                config={{
                  showClock: settings.showClock,
                  analog: false,
                  use24Hour: settings.use24Hour,
                  showSeconds: settings.showSeconds,
                  showDate: settings.showDate,
                  showGreeting: settings.showGreeting,
                  userName: settings.userName,
                  fontFamily: settings.fontFamily,
                }}
                layout="top-left"
              />
            ) : null
          }
        />

      {/* Redirect Countdown Notice Banner (if New Tab redirect is active) */}
      <AnimatePresence>
        {redirectingTo && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-18 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-2xl glass-panel flex items-center gap-3 shadow-2xl text-xs text-slate-200"
          >
            <ExternalLink className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>
              Opening saved website in <strong className="text-white font-mono">{countdown}s</strong>: {redirectingTo}
            </span>
            <button
              onClick={cancelRedirect}
              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-white font-medium flex items-center gap-1 cursor-pointer transition-colors"
            >
              <X className="w-3 h-3" />
              Stay on Aura
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hero Center Section */}
      <div className="flex-1 flex flex-col items-center justify-center px-4 py-16 z-10">
        <div
          className={`w-full max-w-4xl flex flex-col items-center space-y-6 sm:space-y-8 transition-[transform,opacity,margin] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] ${
            !settings.clockAnalog || !settings.showClock ? 'pt-16 sm:pt-24 md:pt-28' : ''
          }`}
        >
          {/* Clock & Greeting Feature (Only shown in center hero when Analog mode is active) */}
          {settings.clockAnalog && (
            <Clock
              config={{
                showClock: settings.showClock,
                analog: true,
                use24Hour: settings.use24Hour,
                showSeconds: settings.showSeconds,
                showDate: settings.showDate,
                showGreeting: settings.showGreeting,
                userName: settings.userName,
                fontFamily: settings.fontFamily,
              }}
              layout="center"
              weatherSlot={
                settings.showWeather ? (
                  <WeatherWidget
                    config={{
                      showWeather: settings.showWeather,
                      tempUnit: settings.tempUnit,
                      city: settings.weatherCity,
                      autoLocation: settings.weatherAutoLocation,
                      geolocationMode: settings.weatherGeolocation || 'approximate',
                      fontFamily: settings.fontFamily,
                    }}
                    inline={true}
                  />
                ) : null
              }
            />
          )}

          {/* Greeting Banner above Search Bar (when Digital clock is active) */}
          {!settings.clockAnalog && (
            <Greeting
              userName={settings.userName}
              showGreeting={settings.showGreeting}
              showDate={settings.showDate}
              use24Hour={settings.use24Hour}
              fontFamily={settings.fontFamily}
              align="center"
            />
          )}

          {/* Search Bar & Now Playing Media Pill Row */}
          {(settings.showSearch || hasActiveMediaPill) && (
            <div
              className={`w-full mx-auto flex flex-wrap sm:flex-nowrap items-center justify-center gap-3 px-4 z-20 ${
                settings.showSearch && hasActiveMediaPill
                  ? 'max-w-3xl'
                  : 'max-w-2xl'
              }`}
            >
              {settings.showSearch && (
                <motion.div
                  initial={false}
                  onMouseEnter={() => {
                    // Instantly restore search bar if user intentionally moves back onto it
                    if (isMediaPillHovered) {
                      setIsMediaPillHovered(false)
                    }
                  }}
                  animate={{
                    width: hasActiveMediaPill
                      ? mediaPillExpanded
                        ? isSearchTyping
                          ? 230
                          : 50
                        : isSearchTyping
                        ? 620
                        : 480
                      : '100%',
                  }}
                  transition={{
                    duration: isInitialMount ? 0 : 0.36,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className={`flex items-center justify-center min-w-0 max-w-full will-change-[width] ${
                    !hasActiveMediaPill ? 'w-full max-w-2xl shrink-0' : 'sm:shrink-0'
                  }`}
                >
                  <SearchBar
                    visible={settings.showSearch}
                    autoFocus={settings.searchAutoFocus ?? true}
                    currentEngine={settings.searchEngine}
                    searchInNewTab={settings.searchInNewTab}
                    engines={settings.searchEngines}
                    onEngineChange={handleEngineChange}
                    onOpenSettings={handleOpenSettings}
                    onUpdateEngines={handleUpdateEngines}
                    className="px-0 w-full"
                    isCollapsed={!!(hasActiveMediaPill && mediaPillExpanded && !isSearchTyping)}
                    onTypingChange={setIsSearchTyping}
                  />
                </motion.div>
              )}

              {/* Now Playing Media Pill */}
              <AnimatePresence>
                {hasActiveMediaPill && activeMedia && (
                  <div className="shrink-0 max-w-full relative z-30 flex items-center justify-center">
                    <MediaPill
                      media={activeMedia}
                      hasSearchAdjacent={settings.showSearch}
                      autoExpandOnHover={settings.mediaPillHoverExpand}
                      showControls={settings.mediaPillShowControls}
                      isExpanded={mediaPillExpanded}
                      onHoverChange={setIsMediaPillHovered}
                      onTogglePlayPause={togglePlayPause}
                      onToggleMute={toggleMute}
                      onJumpToTab={jumpToTab}
                      isSearchTyping={isSearchTyping}
                    />
                  </div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* Quick Links / Bookmarks Dock */}
          <QuickLinks
            visible={settings.showQuickLinks}
            links={settings.quickLinks}
            openInNewTab={settings.bookmarksInNewTab}
            cols={settings.quickLinksCols}
            size={settings.quickLinksSize}
            showTitles={settings.quickLinksShowTitle}
            styleMode={settings.quickLinksStyle ?? 'dock'}
            showBackground={settings.quickLinksBackground ?? true}
            onUpdateLinks={handleUpdateLinks}
          />

          {/* Daily Inspirational Quotes */}
          <QuotesWidget
            config={{
              showQuotes: settings.showQuotes,
              quoteType: settings.quoteType,
              quoteFrequency: settings.quoteFrequency,
              alwaysShowAuthor: settings.alwaysShowAuthor,
              quoteLanguage: settings.quoteLanguage,
              customQuotesText: settings.customQuotesText,
              customQuotesUrl: settings.customQuotesUrl,
            }}
          />
        </div>
      </div>

      {/* Floating Settings Action Button at bottom-right (Always present in all modes) */}
      <motion.div
        initial={false}
        animate={{ opacity: 1, scale: 1 }}
        className="fixed bottom-5 sm:bottom-6 right-5 sm:right-6 z-40 pointer-events-auto"
      >
        <button
          onClick={() => setIsCustomizerOpen(true)}
          title="Open UI Customizer"
          className="p-2 sm:p-2.5 rounded-full text-white/35 hover:text-white hover:bg-neutral-950/35 hover:scale-110 active:scale-95 transition-[color,background-color,transform,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group cursor-pointer drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]"
        >
          <Sliders className="w-4 h-4 transition-transform group-hover:rotate-45 duration-300" />
        </button>
      </motion.div>
      </div>

      {/* Slide-over UI Customizer Drawer */}
      <CustomizerDrawer
        isOpen={isCustomizerOpen}
        onClose={() => setIsCustomizerOpen(false)}
        settings={settings}
        onUpdate={(updated) => updateSettings(updated)}
        onReset={resetSettings}
        autoUpdate={{ updateInfo, checkForUpdate, applyUpdate }}
      />

      {/* Auto-Update Notification Pill */}
      {updateInfo.status === 'update_available' && (
        <UpdateAvailableToast
          availableVersion={updateInfo.availableVersion}
          onApplyUpdate={applyUpdate}
        />
      )}
    </main>
  )
}
