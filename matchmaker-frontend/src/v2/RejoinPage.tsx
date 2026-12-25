import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { v2, type InviteInfo } from './api'
import { AliasPrompt, IdentityBadge, useIdentity } from './Identity'
import { InviteCard, pickTicket } from './InvitePage'
import { isMine } from './logic'
import { hopAllowed, recordHop, safeGameUrl } from './rejoin'
import { UUID_RE } from './returnTo'
import { gamePath } from './share'

/**
 * `/rejoin/:sessionId` (docs/matchmaker-spec.md §15, docs/tech/rejoin.md R5/R7): where a game page sends a reload or a
 * refused ticket. One GET (the match) and, only if you hold a seat (or were playing in a game that frees a leaver's
 * seat, `may_return`), one POST `intent=rejoin`; then `location.replace` to the ticket URL, only on an allowlisted game origin and at most once per 30 s per tab. Anything else shows the
 * match row with its normal buttons (never an automatic join), or "This game has ended" (also after a rematch: the
 * old id never leads into the new match).
 */
export default function RejoinPage() {
  const { sessionId = '' } = useParams()
  const valid = UUID_RE.test(sessionId)
  const me = useIdentity()
  const info = useQuery({
    queryKey: ['v2', 'rejoin', sessionId],
    queryFn: () => v2.session(sessionId),
    enabled: valid,
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })
  const [ended, setEnded] = useState(!valid)
  const [hopping, setHopping] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const live = !ended && info.data && !info.data.ended ? info.data : null
  const mine = !!live && (isMine(live.session) || !!live.session.may_return)

  useEffect(() => {
    if (!mine || hopping || note) return
    if (!hopAllowed(sessionId)) {
      setNote("Couldn't get you back in automatically. Try Rejoin.")
      return
    }
    setHopping(true)
    v2.rejoin(sessionId).then((r) => {
      if (r.kind === 'ended') return setEnded(true)
      const url = r.kind === 'url' ? safeGameUrl(r.url) : null
      if (!url) {
        setHopping(false)
        return setNote(r.kind === 'not_in' ? null : "Couldn't open the game from here. Try Rejoin.")
      }
      recordHop(sessionId)
      window.location.replace(url)
    }, () => {
      setHopping(false)
      setNote("Couldn't get you back in. Try Rejoin.")
    })
  }, [mine, hopping, note, sessionId])

  const ticket = useMutation({
    mutationFn: (a: { kind: 'rejoin' | 'join' | 'watch' }) => pickTicket(sessionId, a.kind),
    onSuccess: (r) => {
      const url = safeGameUrl(r.url)
      if (url) window.location.assign(url)
      else setNote("Couldn't open the game from here.")
    },
  })
  const endedInfo: Extract<InviteInfo, { ended: true }> | null = ended || !valid
    ? { ended: true, game_slug: info.data?.ended ? info.data.game_slug : live?.game_slug }
    : info.data?.ended ? info.data : null

  return (
    <div className="v2-page">
      <div className="v2-row">
        <Link to="/" className="v2-link">← All games</Link>
        <IdentityBadge />
      </div>
      {endedInfo && (
        <div data-testid="ended">
          <h1 style={{ margin: 0 }}>This game has ended</h1>
          <p className="v2-muted">
            <Link to="/" className="v2-link">All games</Link>
            {endedInfo.game_slug && (
              <>
                {' · '}
                <Link to={gamePath(endedInfo.game_slug)} className="v2-link">Start or join another one</Link>
              </>
            )}
          </p>
        </div>
      )}
      {valid && info.isError && <p role="alert" className="v2-error">Couldn't load this game.</p>}
      {!endedInfo && hopping && <p className="v2-muted" role="status">Taking you back to your game…</p>}
      {live && !hopping && (
        <InviteCard info={live} hasIdentity={!!me.data} busy={ticket.isPending}
          onPick={(kind) => ticket.mutate({ kind })} />
      )}
      {live && !hopping && note && <p role="status" className="v2-muted">{note}</p>}
      {live && me.isSuccess && !me.data && <AliasPrompt />}
      {ticket.error && <p role="alert" className="v2-error">{(ticket.error as Error).message}</p>}
    </div>
  )
}
