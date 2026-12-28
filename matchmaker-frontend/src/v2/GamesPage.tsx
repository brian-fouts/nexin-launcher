import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useUserIdle } from './idle'
import { Link } from 'react-router-dom'
import { v2, type MySession } from './api'
import { pollAfter, useCameBack } from './cameBack'
import { PLAYING, stateLabel, YOU_ARE_IN } from './logic'
import { safeGameUrl } from './rejoin'
import { AliasPrompt, IdentityBadge, useIdentity } from './Identity'
import OperaNotice from './OperaNotice'
import { listingPicture, type ListingPicture } from './listingArt'
import { synopsis } from './synopsis'
import FeedbackForm from '../feedback/FeedbackForm'
import { gamePath } from './share'
import { OpenSessionsStrip, useOpenSessions } from './OpenSessions'

export const REFRESH_MS = 3000
/** "Your games" poll (rejoin.md P3): 10 s, never the 3 s list cadence. */
export const MY_GAMES_MS = 10000
/** Cards above the fold load their picture eagerly; the rest lazily (tech L5). */
export const EAGER_PICTURES = 4

/** Fixed-size picture slot, reserved before load; a failed load hides the image but keeps the slot (L6).
 *  The picture opens the game page like the name (feedback ca0e3cbb). It is a mouse/touch shortcut only: out of the
 *  tab order and hidden from screen readers, so each card stays one tab stop (the name). The href comes only from
 *  `gamePath(slug)` (SW20). */
function Picture({ pic, eager, slug }: { pic: ListingPicture; eager: boolean; slug: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <Link to={gamePath(slug)} className="v2-pic" tabIndex={-1} aria-hidden="true">
      {!failed && (
        <img src={pic.src} alt={pic.alt} width={128} height={128} decoding="async"
          loading={eager ? 'eager' : 'lazy'} onError={() => setFailed(true)} />
      )}
    </Link>
  )
}

/** Landing page: every game that's running, with active sessions and active users. */
/** Bottom of the games list: anyone with a name can pitch a game (docs/matchmaker-spec.md §12). */
function PitchCard() {
  const [open, setOpen] = useState(false)
  if (open) return <section aria-label="Pitch a new game"><FeedbackForm kind="pitch" namePromptOnPage onClose={() => setOpen(false)} /></section>
  return (
    <section aria-label="Pitch a new game" className="v2-card">
      <div className="v2-card-body">
        <span className="v2-title">Have an idea for a game?</span>
        <span className="v2-muted">Tell us. If we build it, you're credited.</span>
      </div>
      <button type="button" onClick={() => setOpen(true)}>Pitch a new game</button>
    </section>
  )
}

/** "Your games" (spec §15): the fixed-roster matches you hold a seat in, each with Rejoin (or "Playing" while you have it open). Only with a name; polled
 * every 10 s while the tab is visible, again on focus and whenever the landing page mounts; sooner for a few seconds after someone
 * comes back while a match still says Playing (cameBack.ts), so Rejoin follows soon after leaving. */
function YourGames({ refreshMs, idle }: { refreshMs: number; idle: boolean }) {
  const cameBack = useCameBack()
  const mine = useQuery({
    queryKey: ['v2', 'me', 'sessions'], queryFn: v2.mySessions,
    refetchInterval: (q) => (idle ? false : pollAfter(!!q.state.data?.some((s) => s.connected), cameBack(), refreshMs)),
    refetchIntervalInBackground: false, refetchOnWindowFocus: 'always', refetchOnMount: 'always',
  })
  const rejoin = useMutation({
    mutationFn: (s: MySession) => v2.rejoin(s.session_id),
    onSuccess: (r) => {
      const url = r.kind === 'url' ? safeGameUrl(r.url) : null
      if (url) window.location.assign(url)
      else void mine.refetch()  // ended or no longer yours: the row goes away
    },
  })
  const rows = mine.data ?? []
  if (rows.length === 0) return null
  return (
    <section aria-label="Your games">
      <h2 style={{ margin: '0.5rem 0' }}>Your games</h2>
      <ul className="v2-list">
        {rows.map((s) => (
          <li key={s.session_id} className="v2-card" data-testid="my-game">
            <div className="v2-card-body">
              <Link to={gamePath(s.game_id)} className="v2-title">{s.game_name}</Link>
              <span className="v2-muted">{stateLabel(s)}</span>
            </div>
            <span style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginLeft: 'auto' }}>
              <span className="v2-chip v2-chip-mine">{YOU_ARE_IN}</span>
              {s.connected
                ? <span className="v2-muted" data-testid="playing">{PLAYING}</span>
                : <button type="button" disabled={rejoin.isPending} onClick={() => rejoin.mutate(s)}>Rejoin</button>}
            </span>
          </li>
        ))}
      </ul>
      {rejoin.isError && <p role="alert" className="v2-error">{(rejoin.error as Error).message}</p>}
    </section>
  )
}

export default function GamesPage({ myGamesMs = MY_GAMES_MS }: { myGamesMs?: number }) {
  const me = useIdentity()
  // all three polls stop after IDLE_MS without input and restart, fetching at once, on input or when the tab shows
  const idle = useUserIdle()
  const open = useOpenSessions(idle)
  // paused while the tab is hidden (rejoin.md P3)
  const games = useQuery({ queryKey: ['v2', 'games'], queryFn: v2.games, refetchInterval: idle ? false : REFRESH_MS,
    refetchIntervalInBackground: false })
  const qc = useQueryClient()
  const wasIdle = useRef(false)
  useEffect(() => {
    if (wasIdle.current && !idle) {
      void qc.refetchQueries({ queryKey: ['v2', 'games'], type: 'active' })
      void qc.refetchQueries({ queryKey: ['v2', 'me', 'sessions'], type: 'active' })
    }
    wasIdle.current = idle
  }, [idle, qc])
  return (
    <div className="v2-page v2-games-page">
      <div className="v2-row">
        <h1 style={{ margin: 0 }}>Games</h1>
        <IdentityBadge />
      </div>
      <OperaNotice />
      {me.isSuccess && !me.data && <AliasPrompt />}
      <OpenSessionsStrip rows={open} />
      {me.data && <YourGames refreshMs={myGamesMs} idle={idle} />}
      {games.isLoading && <p className="v2-muted">Loading…</p>}
      {games.isError && <p className="v2-error">Couldn't load the games list.</p>}
      {games.data?.length === 0 && <p className="v2-muted">No games are running right now.</p>}
      <ul className="v2-list v2-games-grid" aria-label="Games">
        {games.data?.map((g, i) => {
          const pic = listingPicture(g.name)
          const how = synopsis(g.name)
          return (
            <li key={g.game_id} className="v2-card">
              {pic && <Picture pic={pic} eager={i < EAGER_PICTURES} slug={g.slug} />}
              <div className="v2-card-body">
                <Link to={gamePath(g.slug)} className="v2-title">{g.name}</Link>
                <span className="v2-muted">
                  {g.mode === 'singleton' ? 'Open world' : `${g.active_sessions} active session${g.active_sessions === 1 ? '' : 's'}`}
                  {' · '}
                  {g.active_users} playing
                </span>
                {how && <p className="v2-synopsis">{how}</p>}
              </div>
            </li>
          )
        })}
      </ul>
      <PitchCard />
    </div>
  )
}
