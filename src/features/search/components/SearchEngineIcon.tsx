import type React from 'react'
import { useState } from 'react'
import { Sparkles, Globe } from 'lucide-react'
import type { SearchEngineItem } from '../types'
import { extractEngineDomain, getSearchEngineFaviconUrl } from '../utils/searchFaviconHelper'

interface SearchEngineIconProps {
  engine: SearchEngineItem
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

/**
 * Renders the search engine's authentic live or cached thumbnail from the internet.
 * Completely free of hardcoded brand SVGs - displays authentic cached or live site thumbnails.
 */
export const SearchEngineIcon: React.FC<SearchEngineIconProps> = ({
  engine,
  size = 'md',
  className = '',
}) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null)

  const sizeClass = {
    sm: 'w-4 h-4',
    md: 'w-4.5 h-4.5',
    lg: 'w-5.5 h-5.5',
  }[size]

  const domain = engine.url ? extractEngineDomain(engine.url) : ''
  const isGemini = domain === 'gemini.google.com' || engine.id === 'gemini'
  const isGoogleOrBing =
    !isGemini &&
    (engine.id === 'google' ||
      engine.id === 'bing' ||
      domain === 'google.com' ||
      domain.endsWith('.google.com') ||
      domain === 'bing.com' ||
      domain.endsWith('.bing.com'))

  // Prefer permanently cached Base64 icon; if missing, legacy, or bad S2 fallback, query authentic live favicon endpoint
  const isBadOldS2 = Boolean(
    isGoogleOrBing &&
    engine.iconType !== 'upload' &&
    engine.iconType !== 'custom' &&
    engine.icon &&
    engine.icon.startsWith('data:image/') &&
    engine.icon.length < 1500
  )

  const isDirectImage =
    engine.icon &&
    !isBadOldS2 &&
    (engine.icon.startsWith('data:image/') || engine.icon.startsWith('http'))

  const displaySrc = isDirectImage
    ? engine.icon!
    : engine.url
      ? getSearchEngineFaviconUrl(engine.url)
      : ''

  if (displaySrc && failedSrc !== displaySrc) {
    return (
      <img
        src={displaySrc}
        alt={engine.name || 'Search Engine'}
        className={`${sizeClass} object-contain rounded-full shrink-0 select-none ${className}`}
        onError={() => setFailedSrc(displaySrc)}
      />
    )
  }

  // Graceful Fallback: Category or Letter Avatar
  if (engine.category === 'AI') {
    return <Sparkles className={`${sizeClass} text-cyan-400 shrink-0 ${className}`} />
  }

  const firstChar = engine.name ? Array.from(engine.name.trim())[0] || '' : ''
  const initial = firstChar ? firstChar.toUpperCase() : ''
  if (initial) {
    return (
      <div
        className={`${sizeClass} rounded-full bg-white/10 text-white flex items-center justify-center font-bold text-[10px] shrink-0 select-none ${className}`}
      >
        {initial}
      </div>
    )
  }

  return <Globe className={`${sizeClass} text-slate-400 shrink-0 ${className}`} />
}


