import { useEffect, useRef } from 'react'

export interface UseWheelClockOptions {
  readonly active: boolean
  readonly tickMs?: number
  readonly simMsPerTick?: number
  readonly onTick: (deltaMs: number) => void
}

export function useWheelClock({
  active,
  tickMs = 1000,
  simMsPerTick = 1000,
  onTick,
}: UseWheelClockOptions): void {
  const onTickRef = useRef(onTick)

  useEffect(() => {
    onTickRef.current = onTick
  }, [onTick])

  useEffect(() => {
    if (!active || tickMs <= 0 || simMsPerTick <= 0) return undefined
    const handle = window.setInterval(() => {
      onTickRef.current(simMsPerTick)
    }, tickMs)
    return () => {
      window.clearInterval(handle)
    }
  }, [active, tickMs, simMsPerTick])
}
