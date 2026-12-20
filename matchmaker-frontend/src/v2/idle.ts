import { useEffect, useState } from 'react'

/** Polls on the games page stop after this long without user input (CTO review, CloudFront budget): an open,
 *  visible games page left alone made ~38 requests a minute. */
export const IDLE_MS = 10 * 60_000

/** What counts as the user being there: pointer, key, touch or scroll. */
export const IDLE_INPUT_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel', 'scroll'] as const

/**
 * True after `ms` without input; false again at once on any input or when the tab becomes visible. One timer, reset
 * lazily: input only records the time (cheap on pointermove); the timer checks it when it fires.
 */
export function useUserIdle(ms: number = IDLE_MS): boolean {
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    let last = Date.now()
    let timer: ReturnType<typeof setTimeout> | undefined
    const arm = (wait: number) => {
      if (timer !== undefined) clearTimeout(timer)
      timer = setTimeout(check, wait)
    }
    const check = () => {
      timer = undefined
      const quiet = Date.now() - last
      if (quiet >= ms) setIdle(true)
      else arm(ms - quiet)
    }
    const active = () => {
      last = Date.now()
      setIdle(false) // no re-render when already false
      if (timer === undefined) arm(ms)
    }
    const onVisibility = () => { if (!document.hidden) active() }
    const opts = { passive: true, capture: true } as const
    for (const t of IDLE_INPUT_EVENTS) window.addEventListener(t, active, opts)
    document.addEventListener('visibilitychange', onVisibility)
    arm(ms)
    return () => {
      if (timer !== undefined) clearTimeout(timer)
      for (const t of IDLE_INPUT_EVENTS) window.removeEventListener(t, active, opts)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [ms])
  return idle
}
