import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { v2 } from './api'
import { AliasPrompt, IdentityBadge, useIdentity } from './Identity'
import { listingPicture, type ListingPicture } from './listingArt'
import { synopsis } from './synopsis'
import FeedbackForm from '../feedback/FeedbackForm'
import { gamePath } from './share'

export const REFRESH_MS = 3000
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

export default function GamesPage() {
  const me = useIdentity()
  const games = useQuery({ queryKey: ['v2', 'games'], queryFn: v2.games, refetchInterval: REFRESH_MS })
  return (
    <div className="v2-page">
      <div className="v2-row">
        <h1 style={{ margin: 0 }}>Games</h1>
        <IdentityBadge />
      </div>
      {me.isSuccess && !me.data && <AliasPrompt />}
      {games.isLoading && <p className="v2-muted">Loading…</p>}
      {games.isError && <p className="v2-error">Couldn't load the games list.</p>}
      {games.data?.length === 0 && <p className="v2-muted">No games are running right now.</p>}
      <ul className="v2-list" aria-label="Games">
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
