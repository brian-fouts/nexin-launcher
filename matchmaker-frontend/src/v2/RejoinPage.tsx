import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ApiError, v2, type InviteInfo } from './api'
import { CAME_BACK_POLL_MS, pollAfter, useCameBack } from './cameBack'
import { AliasPrompt, IdentityBadge, useIdentity } from './Identity'
import OperaNotice from './OperaNotice'
import { useUserIdle } from './idle'
import { InviteCard, pickTicket } from './InvitePage'
import { isMine } from './logic'
import { CLICK_HASH, hopAllowed, recordHop, safeGameUrl } from './rejoin'
import { UUID_RE } from './returnTo'
import { gamePath } from './share'

/** The match shown here is asked about this often, sooner just after someone came back (cameBack.ts); not while hidden, idle, ended
 *  or on the way to the game. */
export const ROW_REFRESH_MS = 10_000
/** A click keeps trying this long when the server can't give the seat back yet: it hears who left only every 5 s. */
export const CLICK_TRIES_MS = 8000
const retryMs = (e: unknown) => Math.max(CAME_BACK_POLL_MS, (e instanceof ApiError && e.retryAfterMs) || 0)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * `/rejoin/:sessionId` (docs/matchmaker-spec.md §15, docs/tech/rejoin.md R5/R7): where a game page sends a reload or a
 * refused ticket. One GET (the match) and, only if you hold a seat (or were playing in a game that frees a leaver's
 * seat, `may_return`), one POST `intent=rejoin`; then `location.replace` to the ticket URL, only on an allowlisted game origin. By
 * itself at most once per 30 s per tab; a person's click on a game's link (`CLICK_HASH`) goes on whenever it comes, and tries again
 * for a few seconds. Anything else shows the match row with its normal buttons (never an automatic join), kept fresh, or "This game
 * has ended" (also after a rematch: the old id never leads into the new match).
 */
export default function RejoinPage() {
  const { sessionId = '' } = useParams()
  const valid = UUID_RE.test(sessionId)
  const me = useIdentity()
  const [ended, setEnded] = useState(!valid)
  const [hopping, setHopping] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const { hash } = useLocation()
  const [clicked] = useState(hash === CLICK_HASH)
  const cameBack = useCameBack()
  const idle = useUserIdle()
  const tried = useRef(false) // one way back per load
  const here = useRef(true)
  const info = useQuery({
    queryKey: ['v2', 'rejoin', sessionId],
    queryFn: () => v2.session(sessionId),
    enabled: valid,
    retry: false,
    staleTime: Infinity,
    refetchInterval: (q) => {
      const d = q.state.data
      if (hopping || ended || idle || d?.ended) return false
      if (q.state.status === 'error') return Math.max(ROW_REFRESH_MS / 2, retryMs(q.state.error))
      return pollAfter(!!d?.session.connected, cameBack(), ROW_REFRESH_MS)
    },
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: hopping || ended ? false : 'always',
  })
  const live = !ended && info.data && !info.data.ended ? info.data : null
  const mine = !!live && (isMine(live.session) || !!live.session.may_return)

  // the click is used up: Back and a reload see the plain address
  useEffect(() => {
    if (clicked && window.location.hash === CLICK_HASH) {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
    }
  }, [clicked])
  useEffect(() => {
    here.current = true
    return () => { here.current = false }
  }, [])

  useEffect(() => {
    if (!live || tried.current) return
    tried.current = true // only what the first answer says counts: a match you join later in another tab doesn't pull this page in
    if (!mine) return
    if (!clicked && !hopAllowed(sessionId)) {
      setNote("Couldn't get you back in automatically. Try Rejoin.")
      return
    }
    const until = Date.now() + (clicked ? CLICK_TRIES_MS : 0)
    const stay = (text: string | null) => {
      setHopping(false)
      setNote(text)
    }
    const go = async () => {
      setHopping(true)
      for (;;) {
        let wait = CAME_BACK_POLL_MS
        let why: string | null = null
        try {
          const r = await v2.rejoin(sessionId)
          if (!here.current) return // gone to another page of the launcher meanwhile
          if (r.kind === 'ended') return setEnded(true)
          if (r.kind === 'url') {
            const url = safeGameUrl(r.url)
            if (!url) return stay("Couldn't open the game from here. Try Rejoin.")
            recordHop(sessionId)
            return window.location.replace(url)
          }
        } catch (e) {
          why = "Couldn't get you back in. Try Rejoin."
          wait = retryMs(e)
        }
        if (Date.now() + wait > until) return stay(why)
        await sleep(wait)
        if (!here.current) return
      }
    }
    void go()
  }, [live, mine, clicked, sessionId])

  const ticket = useMutation({
    mutationFn: (a: { kind: 'rejoin' | 'join' | 'watch' }) => pickTicket(sessionId, a.kind),
    onSuccess: (r, a) => {
      const url = safeGameUrl(r.url)
      if (url) {
        if (a.kind === 'rejoin') recordHop(sessionId) // Back to this page then stays here instead of going straight on again
        window.location.assign(url)
      } else setNote("Couldn't open the game from here.")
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
      <OperaNotice />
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
      {valid && info.isError && <p role="alert" className="v2-error">Couldn't load this game. Trying again…</p>}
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
