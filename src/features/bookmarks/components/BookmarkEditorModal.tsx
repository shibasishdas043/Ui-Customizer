import { useState, useRef, useEffect } from 'react'
import type React from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { X, ExternalLink, Globe, Sparkles, Link2, Upload, Check, Loader2 } from 'lucide-react'
import type { BookmarkItem } from '../types'
import { getFaviconUrl, normalizeUrl } from '../utils/faviconHelper'
import { resolveAndCacheFavicon } from '../utils/faviconCacheHelper'
import { BOOKMARK_PRESETS } from '../config/presets'
import { BookmarkThumbnail } from './BookmarkThumbnail'
import { useThemeIsDark } from '../../../shared'

interface BookmarkEditorModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (item: BookmarkItem) => void
  initialBookmark?: BookmarkItem | null
}

type ThumbnailMode = 'auto' | 'preset' | 'custom' | 'upload'

interface BookmarkEditorDialogProps {
  onClose: () => void
  onSave: (item: BookmarkItem) => void
  initialBookmark?: BookmarkItem | null
}

const BookmarkEditorDialog: React.FC<BookmarkEditorDialogProps> = ({
  onClose,
  onSave,
  initialBookmark,
}) => {
  const [title, setTitle] = useState(initialBookmark?.title || '')
  const [url, setUrl] = useState(initialBookmark?.url || '')
  const [thumbnailMode, setThumbnailMode] = useState<ThumbnailMode>(initialBookmark?.iconType || 'auto')
  const [customIconUrl, setCustomIconUrl] = useState(
    initialBookmark?.iconType === 'custom' ? (initialBookmark.icon || '') : ''
  )
  const [uploadedIcon, setUploadedIcon] = useState(
    initialBookmark?.iconType === 'upload' ? (initialBookmark.icon || '') : ''
  )
  const [selectedPresetId, setSelectedPresetId] = useState<string | null>(() => {
    if (initialBookmark?.iconType === 'preset') {
      const found = BOOKMARK_PRESETS.find((p) => p.icon === initialBookmark.icon)
      return found ? found.id : null
    }
    return null
  })
  const fileInputRef = useRef<HTMLInputElement>(null)
  const isMountedRef = useRef(true)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  // Compute live effective icon
  const getEffectiveIcon = (): string => {
    switch (thumbnailMode) {
      case 'custom':
        return customIconUrl.trim()
      case 'upload':
        return uploadedIcon
      case 'preset': {
        const preset = BOOKMARK_PRESETS.find((p) => p.id === selectedPresetId)
        return preset ? preset.icon : (initialBookmark?.iconType === 'preset' ? (initialBookmark.icon || '') : '')
      }
      case 'auto':
      default:
        return url.trim() ? getFaviconUrl(url) : ''
    }
  }

  const effectiveIcon = getEffectiveIcon()

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    if (!file.type.startsWith('image/')) {
      alert('Please select a valid image file.')
      return
    }

    if (file.size > 2 * 1024 * 1024) {
      alert('Icon image must be under 2MB')
      return
    }

    const reader = new FileReader()
    reader.onload = (event) => {
      const result = event.target?.result as string
      if (result) {
        setUploadedIcon(result)
        setThumbnailMode('upload')
      }
    }
    reader.readAsDataURL(file)
  }

  const handleSelectPreset = (preset: (typeof BOOKMARK_PRESETS)[0]) => {
    setSelectedPresetId(preset.id)
    setThumbnailMode('preset')
    if (!title) setTitle(preset.name)
    if (!url) setUrl(preset.url)
  }

  const [isSaving, setIsSaving] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !url.trim() || isSaving) return

    const formattedUrl = normalizeUrl(url)
    if (!formattedUrl) {
      alert('Please enter a valid http:// or https:// URL.')
      return
    }

    setIsSaving(true)

    // Resolve and permanently cache the icon as a Base64 Data URL or vector
    const preferredForFetch = thumbnailMode === 'auto' ? undefined : effectiveIcon
    let finalIcon = effectiveIcon
    try {
      finalIcon = await resolveAndCacheFavicon(formattedUrl, preferredForFetch)
    } catch {
      finalIcon = effectiveIcon || getFaviconUrl(formattedUrl)
    }
    if (!isMountedRef.current) return

    const bookmark: BookmarkItem = {
      id: initialBookmark?.id || `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim(),
      url: formattedUrl,
      icon: finalIcon,
      iconType: thumbnailMode,
    }

    onSave(bookmark)
    setIsSaving(false)
    onClose()
  }

  const isEditing = !!initialBookmark
  const isDark = useThemeIsDark()

  return (
    <motion.div
      key="bookmark-modal-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.28, ease: [0.16, 1, 0.3, 1] } }}
      exit={{ opacity: 0, transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } }}
      data-modal-backdrop="true"
      className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 backdrop-blur-md"
      style={{
        backgroundColor: isDark ? 'rgba(0, 0, 0, 0.72)' : 'rgba(20, 20, 19, 0.45)',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose()
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0, transition: { duration: 0.28, ease: [0.16, 1, 0.3, 1] } }}
        exit={{ opacity: 0, scale: 0.96, y: 10, transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } }}
          data-settings-theme={isDark ? 'dark' : 'light'}
          className={`settings-modal ${isDark ? 'dark' : ''} w-full max-w-lg rounded-3xl flex flex-col max-h-[88vh] overflow-hidden border-0 outline-none transition-colors duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]`}
          style={{
            backgroundColor: isDark ? '#181715' : '#faf9f5',
            color: isDark ? '#ece6dc' : '#141413',
            boxShadow: isDark
              ? '0 32px 100px rgba(0, 0, 0, 0.85)'
              : '0 25px 70px rgba(20, 20, 19, 0.16)',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Fixed Header */}
          <div className="shrink-0 px-6 py-4 border-b border-black/5 dark:border-white/5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[var(--accent-color)]/15 text-[var(--accent-color)] flex items-center justify-center shrink-0 border-0 outline-none">
                <ExternalLink className="w-4 h-4" />
              </div>
              <div>
                <h3 className="settings-serif-title text-base sm:text-lg font-normal tracking-tight text-[#141413] dark:text-[#faf9f5]">
                  {isEditing ? 'Modify Quick Link' : 'Add New Quick Link'}
                </h3>
                <p className="text-[11px] text-[#736e65] dark:text-[#b5b1a8]">
                  Configure URL, title, and dynamic thumbnail
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center text-[#736e65] dark:text-[#b5b1a8] hover:text-[#141413] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/[0.08] transition-colors cursor-pointer border-0 outline-none"
              title="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Form with Scrollable Body and Pinned Footer */}
          <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0 overflow-hidden">
            <div className="flex-1 overflow-y-auto px-6 py-4.5 space-y-4 min-h-0">
              {/* Live Preview Card */}
              <div className="p-3.5 rounded-2xl bg-black/[0.03] dark:bg-white/[0.03] border border-black/5 dark:border-white/5 flex items-center justify-between gap-4 border-0 outline-none">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-[1.5px] text-[#736e65] dark:text-[#b5b1a8]">
                    Live Startpage Preview
                  </span>
                  <p className="text-xs text-[#524f49] dark:text-slate-300 mt-0.5">
                    How this tile will appear on your dashboard
                  </p>
                </div>
                <div className="flex flex-col items-center justify-center w-20 py-2 px-2 rounded-2xl bg-white dark:bg-black/40 border border-black/5 dark:border-white/5 shadow-xs">
                  <BookmarkThumbnail
                    title={title || 'Example'}
                    url={url || 'https://example.com'}
                    icon={effectiveIcon}
                    size="md"
                  />
                  <span className="text-[11px] font-semibold text-[#141413] dark:text-white/95 truncate max-w-[68px] text-center mt-1.5">
                    {title || 'Title'}
                  </span>
                </div>
              </div>

              {/* Title & URL Inputs */}
              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#141413] dark:text-slate-200 mb-1.5">
                    Link Title
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    placeholder="e.g. YouTube, Reddit, Docs"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-black/40 text-xs sm:text-sm text-[#141413] dark:text-slate-100 placeholder:text-[#8c827a] dark:placeholder:text-slate-500 border border-black/10 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[var(--accent-color)]/30 focus:border-[var(--accent-color)] shadow-xs transition-[background-color,border-color,color,box-shadow] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#141413] dark:text-slate-200 mb-1.5">
                    Web Address (URL)
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      placeholder="e.g. reddit.com or https://..."
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-black/40 text-xs sm:text-sm text-[#141413] dark:text-slate-100 placeholder:text-[#8c827a] dark:placeholder:text-slate-500 border border-black/10 dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[var(--accent-color)]/30 focus:border-[var(--accent-color)] shadow-xs transition-[background-color,border-color,color,box-shadow] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] pr-14"
                    />
                    {url && (
                      <button
                        type="button"
                        onClick={() => setUrl('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-[#736e65] dark:text-slate-400 hover:text-[#141413] dark:hover:text-white cursor-pointer border-0 bg-transparent"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Thumbnail / Icon Source Selector */}
              <div className="p-3.5 rounded-2xl bg-black/[0.03] dark:bg-white/[0.03] border border-black/5 dark:border-white/5 space-y-3">
                <label className="block text-[10px] font-bold uppercase tracking-[1.5px] text-[#736e65] dark:text-[#b5b1a8]">
                  Thumbnail / Icon Source
                </label>

                {/* Segmented Mode Selector with No Truncation */}
                <div className="grid grid-cols-4 gap-1 p-1 bg-black/[0.04] dark:bg-white/[0.04] rounded-xl border border-black/5 dark:border-white/5">
                  {(
                    [
                      { id: 'auto', label: 'Favicon', icon: <Globe className="w-3.5 h-3.5" /> },
                      { id: 'preset', label: 'Presets', icon: <Sparkles className="w-3.5 h-3.5" /> },
                      { id: 'custom', label: 'Web URL', icon: <Link2 className="w-3.5 h-3.5" /> },
                      { id: 'upload', label: 'Upload', icon: <Upload className="w-3.5 h-3.5" /> },
                    ] as { id: ThumbnailMode; label: string; icon: React.ReactNode }[]
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setThumbnailMode(mode.id)}
                      className={`flex items-center justify-center gap-1.5 py-2 px-1 rounded-lg text-xs font-medium transition-[background-color,color,box-shadow] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer border-0 outline-none ${
                        thumbnailMode === mode.id
                          ? 'bg-[var(--accent-color)] text-[var(--accent-contrast,#ffffff)] font-semibold shadow-xs'
                          : 'text-[#524f49] dark:text-[#a8a49c] hover:text-[#141413] dark:hover:text-[#faf9f5] hover:bg-black/5 dark:hover:bg-white/[0.06] font-medium'
                      }`}
                    >
                      {mode.icon}
                      <span className="truncate">{mode.label}</span>
                    </button>
                  ))}
                </div>

                {/* Mode 1: Auto Domain Favicon */}
                {thumbnailMode === 'auto' && (
                  <div className="text-xs text-[#524f49] dark:text-slate-300 space-y-1.5 bg-white dark:bg-black/30 p-3 rounded-xl border border-black/5 dark:border-white/5 shadow-xs">
                    <p className="font-semibold text-[#141413] dark:text-slate-100 flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-[var(--accent-color)]" />
                      Automatic High-Resolution Favicon
                    </p>
                    <p className="text-[11px] text-[#736e65] dark:text-slate-400 leading-relaxed">
                      Ui-Customizer automatically detects the domain favicon with high-res multi-engine
                      fallback. If a site lacks an icon, a sleek initials badge will be rendered.
                    </p>
                  </div>
                )}

                {/* Mode 2: Presets */}
                {thumbnailMode === 'preset' && (
                  <div className="space-y-2">
                    <span className="text-[11px] font-semibold text-[#524f49] dark:text-slate-300">
                      Choose from curated brand icons:
                    </span>
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-40 overflow-y-auto p-1">
                      {BOOKMARK_PRESETS.map((preset) => {
                        const isSelected = selectedPresetId === preset.id
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => handleSelectPreset(preset)}
                            className={`flex flex-col items-center justify-center p-2 rounded-xl transition-[background-color,border-color,box-shadow] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] cursor-pointer border outline-none ${
                              isSelected
                                ? 'bg-[var(--accent-color)]/15 border-[var(--accent-color)]/50 shadow-xs'
                                : 'bg-white dark:bg-white/[0.04] hover:bg-black/5 dark:hover:bg-white/[0.1] border-black/5 dark:border-white/5'
                            }`}
                          >
                            <img
                              src={preset.icon}
                              alt={preset.name}
                              className={`w-6 h-6 object-contain rounded-sm ${
                                isDark && (preset.name.toLowerCase().includes('github') || preset.name === 'X (Twitter)')
                                  ? 'invert brightness-200'
                                  : ''
                              }`}
                            />
                            <span className="text-[10px] font-medium text-[#141413] dark:text-slate-300 truncate max-w-full mt-1">
                              {preset.name}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Mode 3: Custom URL */}
                {thumbnailMode === 'custom' && (
                  <div className="space-y-2">
                    <label className="block text-xs font-semibold text-[#141413] dark:text-slate-200">
                      Custom Image or SVG URL
                    </label>
                    <input
                      type="url"
                      placeholder="https://example.com/logo.png"
                      value={customIconUrl}
                      onChange={(e) => setCustomIconUrl(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white dark:bg-black/40 text-xs text-[#141413] dark:text-slate-100 placeholder:text-[#8c827a] dark:placeholder:text-slate-500 border border-black/10 dark:border-white/10 focus:outline-none focus:ring-1 focus:ring-[var(--accent-color)] shadow-xs transition-[background-color,border-color,color,box-shadow] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)]"
                    />
                    <p className="text-[11px] text-[#736e65] dark:text-slate-400">
                      Paste any direct image link (.png, .svg, .webp, .jpg).
                    </p>
                  </div>
                )}

                {/* Mode 4: File Upload */}
                {thumbnailMode === 'upload' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-3">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3.5 py-2 rounded-xl bg-white dark:bg-white/[0.08] hover:bg-black/5 dark:hover:bg-white/[0.12] text-xs font-semibold text-[#141413] dark:text-white flex items-center gap-2 cursor-pointer transition-colors border border-black/10 dark:border-white/10 shadow-xs"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Choose Local Image
                      </button>
                      {uploadedIcon && (
                        <span className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-semibold">
                          <Check className="w-3.5 h-3.5" /> Loaded
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#736e65] dark:text-slate-400">
                      Image is stored locally in your browser storage. Supports SVG, PNG, WebP, JPG up to 2MB.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Pinned Footer Actions */}
            <div className="shrink-0 px-6 py-3.5 border-t border-black/5 dark:border-white/5 flex items-center justify-end gap-3 bg-black/[0.02] dark:bg-white/[0.02]">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#524f49] dark:text-slate-300 hover:text-[#141413] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer transition-colors border-0 outline-none"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-[var(--accent-color)] hover:opacity-90 text-[var(--accent-contrast,#ffffff)] cursor-pointer transition-[background-color,color,opacity,box-shadow] duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] flex items-center gap-1.5 border-0 outline-none shadow-sm"
              >
                {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isEditing ? 'Update Quick Link' : 'Save Quick Link'}</span>
              </button>
            </div>
          </form>
        </motion.div>
      </motion.div>
  )
}

export const BookmarkEditorModal: React.FC<BookmarkEditorModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialBookmark,
}) => {
  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <BookmarkEditorDialog
          key={initialBookmark?.id || 'new_bookmark'}
          initialBookmark={initialBookmark}
          onClose={onClose}
          onSave={onSave}
        />
      )}
    </AnimatePresence>
  )

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body)
  }

  return modalContent
}
