import { useEffect } from 'react'

export function useReplayTimer(playing: boolean, intervalMs: number, onTick: () => void): void {
  useEffect(() => {
    if (!playing) return
    const handle = window.setInterval(onTick, intervalMs)
    return () => window.clearInterval(handle)
  }, [playing, intervalMs, onTick])
}
