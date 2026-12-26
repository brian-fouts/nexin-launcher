import { useEffect, useState } from 'react'

/** For this long after someone opens or comes back to a page, a match of theirs that still says "Playing" is asked about
 *  sooner: the game tells the matchmaker who left every 5 s, so "Playing" is often just not true any more. */
export const CAME_BACK_MS = 12_000
/** That often (at most 40 a minute, under the limits on these requests; each time someone comes back to the tab starts it again). */
export const CAME_BACK_POLL_MS = 1500

/** When this page was opened or last shown again (another tab, the back button). */
export function useCameBack(): () => number {
  const [seen] = useState(() => ({ at: Date.now() }))
  useEffect(() => {
    const shown = () => { if (!document.hidden) seen.at = Date.now() }
    document.addEventListener('visibilitychange', shown)
    window.addEventListener('pageshow', shown)
    return () => {
      document.removeEventListener('visibilitychange', shown)
      window.removeEventListener('pageshow', shown)
    }
  }, [seen])
  return () => seen.at
}

/** The next poll: sooner while one of your matches says "Playing" just after you came back, else `steady`. */
export function pollAfter(playing: boolean, cameBackAt: number, steady: number, now = Date.now()): number {
  return playing && now - cameBackAt < CAME_BACK_MS ? Math.min(steady, CAME_BACK_POLL_MS) : steady
}
