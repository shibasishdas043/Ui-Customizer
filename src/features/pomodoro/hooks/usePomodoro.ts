import { useState, useEffect, useRef, useCallback } from 'react'
import type { PomodoroConfig, PomodoroMode } from '../types'

// Web Audio chime generator (works offline without external asset dependencies)
function playChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(587.33, ctx.currentTime) // D5
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.15) // A5
    gain.gain.setValueAtTime(0.3, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.onended = () => {
      ctx.close().catch(() => {})
    }
    osc.start()
    osc.stop(ctx.currentTime + 0.8)
  } catch (e) {
    console.warn('Audio chime unavailable', e)
  }
}

function getDurationSeconds(mode: PomodoroMode, config: PomodoroConfig): number {
  if (mode === 'work') return config.workDuration * 60
  if (mode === 'break') return config.breakDuration * 60
  return 15 * 60
}

export function usePomodoro(config: PomodoroConfig) {
  const [mode, setMode] = useState<PomodoroMode>('work')
  const [timeLeft, setTimeLeft] = useState(config.workDuration * 60)
  const [isRunning, setIsRunning] = useState(false)
  const endTimeRef = useRef<number | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const timeLeftRef = useRef(timeLeft)
  const configRef = useRef(config)

  useEffect(() => {
    timeLeftRef.current = timeLeft
  }, [timeLeft])

  useEffect(() => {
    configRef.current = config
  }, [config])

  const switchMode = useCallback(
    (newMode: PomodoroMode) => {
      endTimeRef.current = null
      setIsRunning(false)
      setMode(newMode)
      setTimeLeft(getDurationSeconds(newMode, configRef.current))
    },
    [],
  )

  // Keep stopped timer in sync when durations change in settings
  useEffect(() => {
    if (!isRunning) {
      const nextSeconds = getDurationSeconds(mode, configRef.current)
      const syncTimer = setTimeout(() => setTimeLeft(nextSeconds), 0)
      return () => clearTimeout(syncTimer)
    }
  }, [isRunning, mode, config.workDuration, config.breakDuration])

  // Wall-clock deadline tracking prevents background tab throttling drift
  useEffect(() => {
    if (!isRunning) {
      endTimeRef.current = null
      if (timerRef.current) clearInterval(timerRef.current)
      return
    }

    if (endTimeRef.current === null) {
      endTimeRef.current = Date.now() + timeLeftRef.current * 1000
    }

    const tick = () => {
      if (endTimeRef.current === null) return
      const remaining = Math.max(0, Math.ceil((endTimeRef.current - Date.now()) / 1000))
      if (remaining <= 0) {
        endTimeRef.current = null
        if (timerRef.current) clearInterval(timerRef.current)
        if (configRef.current.soundEnabled) playChime()
        const nextMode: PomodoroMode = mode === 'work' ? 'break' : 'work'
        setIsRunning(false)
        setMode(nextMode)
        setTimeLeft(getDurationSeconds(nextMode, configRef.current))
        return
      }
      setTimeLeft(remaining)
    }

    timerRef.current = setInterval(tick, 500)
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') tick()
    }
    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [isRunning, mode])

  const togglePlay = () => setIsRunning((prev) => !prev)
  const resetTimer = () => {
    switchMode(mode)
  }

  const minutes = Math.floor(timeLeft / 60)
    .toString()
    .padStart(2, '0')
  const seconds = (timeLeft % 60).toString().padStart(2, '0')

  return {
    mode,
    isRunning,
    timeLeft,
    minutes,
    seconds,
    togglePlay,
    resetTimer,
    switchMode,
  }
}
