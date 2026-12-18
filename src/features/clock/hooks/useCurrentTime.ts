import { useState, useEffect } from 'react'

export function useCurrentTime() {
  const [currentTime, setCurrentTime] = useState<Date>(() => new Date())

  useEffect(() => {
    let timerId: ReturnType<typeof setTimeout> | null = null

    const scheduleNext = () => {
      const msUntilNextSecond = 1000 - (Date.now() % 1000)
      timerId = setTimeout(() => {
        setCurrentTime(new Date())
        scheduleNext()
      }, msUntilNextSecond)
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        setCurrentTime(new Date())
        if (timerId !== null) clearTimeout(timerId)
        scheduleNext()
      }
    }

    scheduleNext()
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      if (timerId !== null) clearTimeout(timerId)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  return currentTime
}
