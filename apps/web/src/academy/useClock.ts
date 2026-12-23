import { useEffect, useState } from 'react'

export const defaultNow = (): number => Date.now()

export function useClock(
  active: boolean,
  readNow: () => number = defaultNow,
  intervalMs = 1_000
): number {
  const [now, setNow] = useState<number>(() => readNow())

  useEffect(() => {
    if (!active) return
    const id = window.setInterval(() => {
      setNow(readNow())
    }, intervalMs)
    return () => {
      window.clearInterval(id)
    }
  }, [active, readNow, intervalMs])

  return now
}
