import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { v2 } from './api'
import { AliasPrompt, IdentityBadge, useIdentity } from './Identity'
import { listingPicture, type ListingPicture } from './listingArt'

export const REFRESH_MS = 3000
/** Cards above the fold load their picture eagerly; the rest lazily (tech L5). */
export const EAGER_PICTURES = 4

/** Fixed-size picture slot, reserved before load; a failed load hides the image but keeps the slot (L6). */
function Picture({ pic, eager }: { pic: ListingPicture; eager: boolean }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className="v2-pic">
      {!failed && (
        <img src={pic.src} alt={pic.alt} width={128} height={128} decoding="async"
          loading={eager ? 'eager' : 'lazy'} onError={() => setFailed(true)} />
      )}
    </span>
  )
}

/** Landing page: every game that's running, with active sessions and active users. */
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
          return (
            <li key={g.game_id} className="v2-card">
              {pic && <Picture pic={pic} eager={i < EAGER_PICTURES} />}
              <div className="v2-card-body">
                <Link to={`/games/${g.game_id}`} className="v2-title">{g.name}</Link>
                <span className="v2-muted">
                  {g.mode === 'singleton' ? 'Open world' : `${g.active_sessions} active session${g.active_sessions === 1 ? '' : 's'}`}
                  {' · '}
                  {g.active_users} playing
                </span>
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
