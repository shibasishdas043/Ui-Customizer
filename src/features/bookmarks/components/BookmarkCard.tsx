import type React from 'react'
import { motion } from 'framer-motion'
import type { Variants } from 'framer-motion'
import type { BookmarkItem } from '../types'
import { BookmarkThumbnail } from './BookmarkThumbnail'
import { GlassSurface } from '../../../shared/components/GlassSurface'
import { getSafeHttpUrl } from '../../../shared'

interface BookmarkCardProps {
  bookmark: BookmarkItem
  index?: number
  openInNewTab?: boolean
  size?: 'sm' | 'md' | 'lg'
  showTitle?: boolean
  styleMode?: 'dock' | 'grid' | 'inline' | 'minimal'
  showBackground?: boolean
  isAltPressed?: boolean
}

const titleVariants: Variants = {
  rest: {
    opacity: 0.9,
    y: 0,
    transition: { duration: 0.25, ease: [0.16, 1, 0.3, 1] },
  },
  hover: {
    opacity: 1,
    y: -1.5,
    transition: { duration: 0.25, ease: [0.16, 1, 0.3, 1] },
  },
  tap: {
    y: 0,
    opacity: 0.85,
    transition: { duration: 0.1 },
  },
}

export const BookmarkCard: React.FC<BookmarkCardProps> = ({
  bookmark,
  index = 0,
  openInNewTab = false,
  size = 'md',
  showTitle = true,
  styleMode = 'dock',
  showBackground = true,
  isAltPressed = false,
}) => {
  const isEffectiveBackground = styleMode === 'minimal' || styleMode === 'dock' ? false : showBackground
  const safeHref = getSafeHttpUrl(bookmark.url) ?? undefined

  // 1. Inline Capsule Mode (Bonjourr inline style with authentic liquid glass)
  if (styleMode === 'inline') {
    return (
      <motion.a
        href={safeHref}
        target={openInNewTab ? '_blank' : '_self'}
        rel={openInNewTab ? 'noopener noreferrer' : undefined}
        layout
        whileHover={{ scale: 1.05, y: -2 }}
        whileTap={{ scale: 0.96 }}
        exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
        className="group relative inline-flex items-center cursor-pointer select-none rounded-full shrink-0"
        title={`${bookmark.title}\n(${bookmark.url})${index < 9 ? `\nAlt+${index + 1} to open` : ''}`}
      >
        <GlassSurface
          width="auto"
          height="auto"
          borderRadius={22}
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
          className="inline-flex shrink-0 transition-transform duration-200"
          contentClassName="!p-0 w-auto h-auto flex items-center justify-start shrink-0"
        >
          <div
            className={`flex items-center gap-2.5 ${
              showTitle ? 'pl-3.5 pr-6' : 'px-3'
            } py-2 min-h-[42px] shrink-0 whitespace-nowrap`}
          >
            <BookmarkThumbnail
              title={bookmark.title}
              url={bookmark.url}
              icon={bookmark.icon}
              size="xs"
              interactive={false}
              showBackground={false}
            />
            {showTitle && (
              <span className="text-[13.5px] font-semibold text-neutral-900 dark:text-white/95 whitespace-nowrap truncate max-w-[180px] drop-shadow-xs leading-normal select-none">
                {bookmark.title}
              </span>
            )}
            {isAltPressed && index < 9 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-md bg-[var(--accent-color)] text-[var(--accent-contrast,#ffffff)] text-[10px] font-bold font-mono shadow-xs shrink-0 leading-none">
                {index + 1}
              </span>
            )}
          </div>
        </GlassSurface>
      </motion.a>
    )
  }

  // 2. Standard Dock / Grid Card Mode
  const widthClass = {
    sm: 'w-14 sm:w-16',
    md: 'w-16 sm:w-18 md:w-20',
    lg: 'w-20 sm:w-22 md:w-24',
  }[size]

  const textWidthClass = {
    sm: 'max-w-[62px] sm:max-w-[72px]',
    md: 'max-w-[76px] sm:max-w-[88px]',
    lg: 'max-w-[92px] sm:max-w-[108px]',
  }[size]

  return (
    <motion.a
      href={safeHref}
      target={openInNewTab ? '_blank' : '_self'}
      rel={openInNewTab ? 'noopener noreferrer' : undefined}
      layout
      initial="rest"
      animate="rest"
      whileHover="hover"
      whileTap="tap"
      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
      className={`group relative flex flex-col items-center justify-start ${widthClass} cursor-pointer select-none`}
      title={`${bookmark.title}\n(${bookmark.url})${
        index < 9 ? `\nAlt+${index + 1} to open` : ''
      }`}
    >
      <div className="relative">
        {/* Squircle thumbnail with calibrated spring interaction */}
        <BookmarkThumbnail
          title={bookmark.title}
          url={bookmark.url}
          icon={bookmark.icon}
          size={size}
          interactive
          showBackground={isEffectiveBackground}
        />

        {/* Bonjourr Alt-key shortcut badge overlay */}
        {isAltPressed && index < 9 && (
          <motion.div
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            className="absolute -top-1.5 -right-1.5 min-w-4.5 h-4.5 px-1 rounded-full bg-[var(--accent-color)] text-[var(--accent-contrast,#ffffff)] text-[10px] font-extrabold font-mono flex items-center justify-center shadow-md z-20 pointer-events-none ring-1.5 ring-black/40"
          >
            {index + 1}
          </motion.div>
        )}
      </div>

      {showTitle && (
        <motion.span
          variants={titleVariants}
          className={`text-[11px] sm:text-xs font-semibold text-white text-contrast-subtle truncate ${textWidthClass} text-center mt-1.5 pointer-events-none tracking-tight`}
        >
          {bookmark.title}
        </motion.span>
      )}
    </motion.a>
  )
}
