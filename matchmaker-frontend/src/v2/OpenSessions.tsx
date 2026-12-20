import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError, v2, type OpenSession } from './api'
import { listingPicture } from './listingArt'
import { openCard, openNextPollMs } from './logic'
import { UUID_RE } from './returnTo'

/**
 * Polls `GET sessions/open` (tech L4e): one request in flight at most, every 5 s while the tab is visible, none while
 * it is hidden (a poll starts again when it shows), 30 s after a 429. Errors keep the last list. `paused` (the user is
 * idle, idle.ts): no polls; un-pausing polls at once.
 */
export function useOpenSessions(paused = false): OpenSession[] {
  const [rows, setRows] = useState<OpenSession[]>([])
  useEffect(() => {
    if (paused) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let inFlight = false
    const schedule = (ms: number) => {
      if (timer !== undefined) clearTimeout(timer)
      timer = document.hidden ? undefined : setTimeout(tick, ms)
    }
    const tick = async () => {
      timer = undefined
      if (inFlight || document.hidden) return
      inFlight = true
      let next = openNextPollMs(false)
      try {
        const r = await v2.openSessions()
        if (alive) setRows(r)
      } catch (e) {
        if (e instanceof ApiError && e.status === 429) next = openNextPollMs(true, e.retryAfterMs)
      } finally {
        inFlight = false
      }
      if (alive) schedule(next)
    }
    const onVisibility = () => {
      if (document.hidden) {
        if (timer !== undefined) clearTimeout(timer)
        timer = undefined
      } else if (timer === undefined && !inFlight) void tick()
    }
    document.addEventListener('visibilitychange', onVisibility)
    void tick()
    return () => {
      alive = false
      if (timer !== undefined) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [paused])
  return rows
}

/** "Join a game" (feedback 2fc052ee): every game's joinable lobbies and matches, newest first, in one sideways row at the
 * top of the games page; hidden when there are none. Names are JSX text (S8); the picture is the game's listing
 * picture at 96 px (compile-time map, never from the API). */
export function OpenSessionsStrip({ rows }: { rows: OpenSession[] }) {
  if (rows.length === 0) return null
  return (
    <section aria-label="Join a game" data-testid="open-strip" className="v2-open">
      <h2 style={{ margin: '0.5rem 0' }}>Join a game</h2>
      <ul className="v2-open-strip">
        {rows.map((r) => {
          const c = openCard(r)
          if (!UUID_RE.test(c.id)) return null // ids are uuid4 (S1); anything else gets no link
          const pic = listingPicture(r.game_name)
          return (
            <li key={c.id} className="v2-card v2-open-card" data-testid="open-session">
              <span className="v2-open-pic">
                {pic && <img src={pic.src} alt={pic.alt} width={96} height={96} decoding="async" loading="lazy" />}
              </span>
              <span className="v2-card-body v2-open-body">
                <span className="v2-title">{r.game_name}</span>
                <span className="v2-muted">{c.host ? `${c.host}'s game` : r.kind === 'lobby' ? 'Lobby' : 'Live game'}</span>
                <span className="v2-muted">{c.seatsLeft} seat{c.seatsLeft === 1 ? '' : 's'} left</span>
                {/* under the text: the text gets the card's full width beside the picture (verifier round 3) */}
                <Link to={`/join/${c.id}`} className="v2-open-join" role="button">Join</Link>
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
