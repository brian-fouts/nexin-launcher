import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { v2, type InviteInfo } from './api'
import { AliasPrompt, IdentityBadge, useIdentity } from './Identity'
import OperaNotice from './OperaNotice'
import { isMine, sessionButtons, stateLabel, YOU_ARE_IN, type ButtonKind } from './logic'
import { UUID_RE } from './returnTo'
import { gamePath } from './share'

/** Refresh at most this often, paused while the tab is hidden, stopped after Join/Watch or once ended (P2). */
export const INVITE_REFRESH_MS = 5000

/**
 * Invite link landing page `/join/:sessionId` (matchmaker spec §10 step 4): "<host>'s <Game>", the roster and
 * settings, and the usual Join / Rejoin / Watch buttons. Never joins by itself; a visitor without a name picks
 * one inline. All user text is JSX text (S8).
 */
export default function InvitePage({ refreshMs = INVITE_REFRESH_MS }: { refreshMs?: number }) {
  const { sessionId = '' } = useParams()
  const valid = UUID_RE.test(sessionId)
  const me = useIdentity()
  const [left, setLeft] = useState(false) // Join/Watch pressed: we're on our way to the game, stop refreshing
  const info = useQuery({
    queryKey: ['v2', 'invite', sessionId],
    queryFn: () => v2.session(sessionId),
    enabled: valid,
    retry: 1,
    refetchInterval: (q) => (left || q.state.data?.ended ? false : refreshMs),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: (q) => !left && !q.state.data?.ended,
  })
  const ticket = useMutation({
    mutationFn: (a: { kind: ButtonKind }) => pickTicket(sessionId, a.kind),
    onSuccess: (r) => window.location.assign(r.url),
    onError: () => setLeft(false),
  })
  const ended: Extract<InviteInfo, { ended: true }> | null = !valid
    ? { ended: true }
    : info.data?.ended ? info.data : null
  const live = info.data && !info.data.ended ? info.data : null
  const hasIdentity = !!me.data

  return (
    <div className="v2-page">
      <div className="v2-row">
        <Link to="/" className="v2-link">← All games</Link>
        <IdentityBadge />
      </div>
      <OperaNotice />
      {ended && (
        <div data-testid="ended">
          <h1 style={{ margin: 0 }}>This game has ended</h1>
          <p className="v2-muted">
            <Link to="/" className="v2-link">All games</Link>
            {ended.game_slug && (
              <>
                {' · '}
                <Link to={gamePath(ended.game_slug)} className="v2-link">Start or join another one</Link>
              </>
            )}
          </p>
        </div>
      )}
      {valid && info.isError && <p role="alert" className="v2-error">Couldn't load this game. Trying again…</p>}
      {live && <InviteCard info={live} hasIdentity={hasIdentity} busy={ticket.isPending || left}
        onPick={(kind) => { setLeft(true); ticket.mutate({ kind }) }} />}
      {live && me.isSuccess && !me.data && <AliasPrompt />}
      {ticket.error && <p role="alert" className="v2-error">{(ticket.error as Error).message}</p>}
    </div>
  )
}

/** The ticket a row's button asks for: Rejoin only ever your own seat (`intent: rejoin`, R1). */
export function pickTicket(sessionId: string, kind: ButtonKind) {
  return kind === 'watch' ? v2.ticket(sessionId, 'watcher')
    : kind === 'rejoin' ? v2.ticket(sessionId, 'player', 'rejoin') : v2.ticket(sessionId, 'player')
}

export function InviteCard({ info, hasIdentity, busy, onPick }: {
  info: Extract<InviteInfo, { ended: false }>
  hasIdentity: boolean
  busy: boolean
  onPick: (kind: ButtonKind) => void
}) {
  const s = info.session
  const host = (s.roster ?? []).find((p) => p.host)?.name
  const { buttons, status } = sessionButtons(s, hasIdentity, info.mode)
  return (
    <>
      <h1 style={{ margin: 0 }} data-testid="invite-title">{host ? `${host}'s ${info.game_name}` : info.game_name}</h1>
      <div className="v2-card" data-testid="session">
        <span>{stateLabel(s)}</span>
        <span className="v2-muted">
          {s.players.count}/{s.players.max} players
          {s.watchers_allowed && s.watchers.max > 0 ? ` · ${s.watchers.count}/${s.watchers.max} watching` : ''}
        </span>
        <span data-testid="roster" style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
          {isMine(s) && <span className="v2-chip v2-chip-mine" data-testid="you-are-in">{YOU_ARE_IN}</span>}
          {(s.roster ?? []).map((p, i) => (
            <span key={i} className="v2-chip">{p.host ? '👑 ' : ''}{p.name}</span>
          ))}
          {settingsText(s.settings).map((t, i) => (
            <span key={i} className="v2-muted" style={{ fontSize: '0.85em' }}>{t}</span>
          ))}
        </span>
        <span style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginLeft: 'auto' }}>
          {status && <span className="v2-muted">({status.toLowerCase()})</span>}
          {buttons.map((b) => (
            <button key={b.kind} type="button" disabled={b.disabled || busy} title={b.hint}
              onClick={() => onPick(b.kind)}>
              {b.label}
            </button>
          ))}
        </span>
      </div>
      <p className="v2-muted">
        <Link to={gamePath(info.game_slug)} className="v2-link">See all {info.game_name} games</Link>
      </p>
    </>
  )
}

/** The match's settings in a few words (no schema here: key and value as text). */
export function settingsText(settings: Record<string, unknown> | undefined): string[] {
  if (!settings) return []
  return Object.entries(settings)
    .filter(([, v]) => v !== undefined && v !== null && v !== '' && typeof v !== 'object')
    .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v === true ? 'yes' : v === false ? 'no' : String(v)}`)
}
