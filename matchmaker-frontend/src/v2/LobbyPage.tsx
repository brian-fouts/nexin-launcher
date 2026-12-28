import { useMutation, useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ApiError, v2, type CreateResult, type LobbyInfo, type LobbySeat } from './api'
import { settingsSummary, ShareButton } from './GamePage'
import { AliasPrompt, IdentityBadge, useIdentity } from './Identity'
import OperaNotice from './OperaNotice'
import InvitePage, { settingsText } from './InvitePage'
import { botsStepper, lobbyGameHint, lobbyNextPollMs, lobbyStartButton, lobbyTeamHint } from './logic'
import { guardRightButton } from '../gestures'
import { UUID_RE } from './returnTo'
import { gamePath, inviteUrl } from './share'
import { shareSlug } from './slug'

/** What the page remembers of a lobby it showed, so a closed one can offer "Create again" (same game + settings) even
 * after a reload, and a launched one that has expired leads to its match. Last few lobbies only. */
export interface LobbyMemo { game_id: string; game_name: string; settings: Record<string, unknown>; watchers_allowed: boolean; session_id: string | null }
const MEMO_KEY = 'nexin.lobbies'
const MEMO_MAX = 10

export function recallLobby(id: string): LobbyMemo | null {
  try {
    const all = JSON.parse(localStorage.getItem(MEMO_KEY) ?? '{}') as Record<string, LobbyMemo>
    const m = all[id]
    return m && typeof m.game_id === 'string' ? m : null
  } catch {
    return null
  }
}

export function rememberLobby(id: string, l: LobbyInfo): void {
  try {
    const all = JSON.parse(localStorage.getItem(MEMO_KEY) ?? '{}') as Record<string, LobbyMemo>
    delete all[id]
    const memo: LobbyMemo = { game_id: l.game_id, game_name: l.game_name, settings: l.settings,
      watchers_allowed: l.watchers_allowed, session_id: l.session_id }
    const kept = Object.entries(all).slice(-(MEMO_MAX - 1))
    localStorage.setItem(MEMO_KEY, JSON.stringify(Object.fromEntries([...kept, [id, memo]])))
  } catch {
    // storage blocked: Create again just isn't offered after a reload
  }
}

type Poll =
  | { kind: 'loading' }
  | { kind: 'lobby'; lobby: LobbyInfo }
  | { kind: 'closed' } // 404 after we knew it as a lobby (or remembered it): This lobby closed
  | { kind: 'not-lobby' } // a match's id (200 not_lobby), or 404 on the first poll and never seen: an invite link

/**
 * Polls the lobby: every 1.5 s while visible, 5 s while hidden, never stopped while the page is open (the poll is the
 * viewer's presence, CTO L5). Stops only on 404 (closed / not a lobby) or the redirect into the game. A 429 waits out
 * its Retry-After; a network error or 5xx backs off 1.5 s, 3 s, 6 s, 10 s (reset by the next success).
 */
function useLobbyPoll(id: string, enabled: boolean) {
  const [poll, setPoll] = useState<Poll>({ kind: 'loading' })
  const [failing, setFailing] = useState(false)
  const seen = useRef(false)
  const setLobby = useCallback((lobby: LobbyInfo) => {
    seen.current = true
    rememberLobby(id, lobby)
    setPoll({ kind: 'lobby', lobby })
    if (lobby.go) window.location.assign(lobby.go)
  }, [id])
  useEffect(() => {
    if (!enabled) return
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let failures = 0 // failed polls in a row
    let retryAt = 0 // a 429's Retry-After: no poll before this clock time
    const schedule = () => {
      if (timer !== undefined) clearTimeout(timer)
      timer = setTimeout(tick, lobbyNextPollMs(document.hidden, failures, retryAt, Date.now()))
    }
    const tick = async () => {
      timer = undefined
      try {
        const r = await v2.lobby(id)
        if (!alive) return
        failures = 0
        retryAt = 0
        setFailing(false)
        if (r.closed) {
          setPoll(!r.match && (seen.current || recallLobby(id)) ? { kind: 'closed' } : { kind: 'not-lobby' })
          return
        }
        setLobby(r.lobby)
        if (r.lobby.go) return
      } catch (e) {
        if (!alive) return
        if (e instanceof ApiError && e.status === 429 && e.retryAfterMs !== null) {
          retryAt = Date.now() + e.retryAfterMs
        } else {
          failures += 1
        }
        setFailing(true)
      }
      schedule()
    }
    // the tab hidden/shown: switch cadence now, don't wait out the old delay
    const onVisibility = () => {
      if (timer !== undefined) schedule()
    }
    document.addEventListener('visibilitychange', onVisibility)
    void tick()
    return () => {
      alive = false
      if (timer !== undefined) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [id, enabled, setLobby])
  return { poll, failing, setLobby }
}

/**
 * `/join/:sessionId`: the launcher lobby (docs/matchmaker-spec.md §13 step 3) when the id is a lobby: seats per team,
 * Sit here, host bot controls, Start, Invite. Anything else (old invite links to a match) is the invite page. All
 * user text is JSX text (S8).
 */
export default function LobbyPage() {
  const { sessionId = '' } = useParams()
  // a fresh page per id: moving from an expired lobby to its match starts over (not-lobby -> invite page)
  return <LobbyOrInvite key={sessionId} id={sessionId} />
}

function LobbyOrInvite({ id }: { id: string }) {
  const valid = UUID_RE.test(id)
  const { poll, failing, setLobby } = useLobbyPoll(id.toLowerCase(), valid)
  const navigate = useNavigate()
  const memo = poll.kind === 'closed' ? recallLobby(id.toLowerCase()) : null
  useEffect(() => {
    // a launched lobby that has expired: on to its match (the invite page shows Watch / Resume / ended)
    if (memo?.session_id) navigate(`/join/${memo.session_id}`, { replace: true })
  }, [memo?.session_id, navigate])
  const lobbyView = valid && poll.kind !== 'not-lobby'
  // feedback ec8f6c14: the right button does nothing anywhere on the page while a lobby shows (a drag with it is Back
  // in Opera); text fields keep their menu
  useEffect(() => (lobbyView ? guardRightButton(window) : undefined), [lobbyView])
  if (!lobbyView) return <InvitePage />
  return (
    <div className="v2-page" data-testid="lobby-view">
      <div className="v2-row">
        <Link to="/" className="v2-link">← All games</Link>
        <IdentityBadge />
      </div>
      <OperaNotice />
      {failing && <p role="alert" className="v2-error">Couldn't load this lobby. Trying again…</p>}
      {poll.kind === 'closed' && !memo?.session_id && <ClosedLobby memo={memo} />}
      {poll.kind === 'lobby' && <Lobby lobby={poll.lobby} onLobby={setLobby} />}
    </div>
  )
}

function useCreate() {
  const navigate = useNavigate()
  return useMutation({
    mutationFn: (m: Pick<LobbyMemo, 'game_id' | 'settings' | 'watchers_allowed'>) =>
      v2.create(m.game_id, m.settings, m.watchers_allowed),
    onSuccess: (r: CreateResult) => {
      if ('lobby_id' in r) navigate(`/join/${r.lobby_id}`)
      else window.location.assign(r.url)
    },
  })
}

/** A lobby that expired, was abandoned or lost in a matchmaker restart: one click makes the same game again (R1). */
function ClosedLobby({ memo }: { memo: LobbyMemo | null }) {
  const me = useIdentity()
  const create = useCreate()
  return (
    <div data-testid="lobby-closed">
      <h1 style={{ margin: 0 }}>This lobby closed</h1>
      {memo ? (
        <p>
          <button type="button" disabled={!me.data || create.isPending} title={me.data ? undefined : 'Pick a name first'}
            onClick={() => create.mutate(memo)}>
            Create again
          </button>{' '}
          <span className="v2-muted">a new {memo.game_name} game with the same settings</span>
        </p>
      ) : (
        <p className="v2-muted"><Link to="/" className="v2-link">All games</Link></p>
      )}
      {me.isSuccess && !me.data && memo && <AliasPrompt />}
      {create.error && <p role="alert" className="v2-error">{(create.error as Error).message}</p>}
    </div>
  )
}

function Lobby({ lobby: l, onLobby }: { lobby: LobbyInfo; onLobby: (l: LobbyInfo) => void }) {
  const me = useIdentity()
  const hasIdentity = !!me.data
  const [confirming, setConfirming] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const act = useMutation({
    mutationFn: (a: { action: 'sit' | 'stand' | 'bot' | 'bots' | 'start'; body?: Record<string, unknown> }) =>
      v2.lobbyAction(l.lobby_id, a.action, a.body),
    onSuccess: (r) => {
      setErr(null)
      onLobby(r)
    },
    onError: (e) => setErr(e instanceof ApiError ? e.message : "Couldn't reach the lobby, try again."),
  })
  const watch = useMutation({
    mutationFn: () => v2.ticket(l.session_id ?? '', 'watcher'),
    onSuccess: (r) => window.location.assign(r.url),
  })
  // a launched non-roster-locked game (Bounty Hunters, the mazes) still takes players: drop in with a player ticket
  const join = useMutation({
    mutationFn: () => v2.ticket(l.session_id ?? '', 'player'),
    onSuccess: (r) => window.location.assign(r.url),
  })
  // Watch bots: the creator started a bot-only match; take them to it as a watcher (once)
  const watchedBots = useRef(false)
  useEffect(() => {
    if (l.state === 'launched' && l.watch_bots && l.you?.host && l.watch && l.session_id && !watchedBots.current) {
      watchedBots.current = true
      watch.mutate()
    }
  }, [l.state, l.watch_bots, l.you?.host, l.watch, l.session_id, watch])
  // a seat changed: ask "Start with 1 bot?" again rather than start on one click
  const seatKey = l.seats.map((t) => t.map((s) => (s.name === null ? '_' : s.bot ? 'b' : 'h')).join('')).join('|')
  useEffect(() => setConfirming(false), [seatKey])
  const open = l.state === 'open'
  const isHost = !!l.you?.host
  const busy = act.isPending || !open
  const start = lobbyStartButton(l, confirming)
  const hint = lobbyTeamHint(l)
  const gameHint = lobbyGameHint(l)
  const oneList = l.layout.teams.length === 1
  // settings by the create form's labels ("Max players: 3"), from the game's schema; raw keys only if that fails
  const game = useQuery({ queryKey: ['v2', 'game', l.game_id], queryFn: () => v2.game(l.game_id), staleTime: 5 * 60_000 })
  const settings = game.data ? settingsSummary(game.data.settings_schema, l.settings)
    : game.isError ? settingsText(l.settings) : []

  return (
    <>
      <div className="v2-row v2-game-head">
        <h1 className="v2-game-name" data-testid="lobby-title">{l.host ? `${l.host}'s ${l.game_name}` : l.game_name}</h1>
        <span className="v2-head-actions">
          {open && <ShareButton label="Invite" url={inviteUrl(window.location.origin, l.lobby_id, shareSlug(game.data?.slug, l.game_name))} title={`Join my ${l.game_name} game on Nexin`} />}
        </span>
      </div>
      {settings.length > 0 && (
        <p className="v2-muted" data-testid="lobby-settings">{settings.join(' · ')}</p>
      )}
      <div data-testid="teams" style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
        {l.seats.map((team, t) => (
          <section key={t} className="v2-card" style={{ flexDirection: 'column', alignItems: 'stretch', minWidth: '12rem' }}>
            {!oneList && <h2 style={{ margin: 0, fontSize: '1.05rem' }}>{l.layout.teams[t]}</h2>}
            <ul className="v2-list" aria-label={oneList ? 'Seats' : `${l.layout.teams[t]} seats`}>
              {team.map((s) => (
                <SeatRow key={s.seat} seat={s} lobby={l} hasIdentity={hasIdentity} busy={busy} isHost={isHost}
                  onAct={(action, body) => act.mutate({ action, body })} />
              ))}
            </ul>
          </section>
        ))}
      </div>
      {l.layout.bots === 'count' && (
        <BotsCount lobby={l} isHost={isHost} busy={busy} onSet={(count) => act.mutate({ action: 'bots', body: { count } })} />
      )}
      {l.standing.length > 0 && (
        <p className="v2-muted" data-testid="standing">Not seated: {l.standing.join(', ')}</p>
      )}
      {hint && <p className="v2-muted" data-testid="team-hint">{hint}</p>}
      {gameHint && <p className="v2-muted" data-testid="game-hint">{gameHint}</p>}
      {l.state === 'open' && l.layout.auto_start_when_full && (
        <p className="v2-muted">The game starts by itself when every seat is taken.</p>
      )}
      {l.state === 'starting' && <p role="status">Starting…</p>}
      {l.state === 'launched' && !l.go && (
        <p role="status">
          The game has started.{' '}
          {l.drop_in && l.session_id && hasIdentity && (
            <><button type="button" data-testid="drop-in" disabled={join.isPending} onClick={() => join.mutate()}>Join</button>{' '}</>
          )}
          {l.watch && l.session_id && (
            <button type="button" disabled={watch.isPending} onClick={() => watch.mutate()}>Watch</button>
          )}
        </p>
      )}
      {open && isHost && (
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" data-testid="start" disabled={!start.enabled || act.isPending}
            onClick={() => {
              if (start.confirm) setConfirming(true)
              else act.mutate({ action: 'start' })
            }}>
            {start.label}
          </button>
          {confirming && <button type="button" onClick={() => setConfirming(false)}>Not yet</button>}
          {start.note && <span className="v2-muted" data-testid="start-note">{start.note}</span>}
        </div>
      )}
      {open && !isHost && hasIdentity && (
        <p className="v2-muted">{l.host ? `Waiting for ${l.host} to start…` : 'Waiting for the host to start…'}</p>
      )}
      {(err || l.message) && <p role="alert" className="v2-error">{err ?? l.message}</p>}
      {me.isSuccess && !me.data && open && <AliasPrompt />}
      {watch.error && <p role="alert" className="v2-error">{(watch.error as Error).message}</p>}
      {join.error && <p role="alert" className="v2-error">{(join.error as Error).message}</p>}
      <p className="v2-muted">
        <Link to={gamePath(l.game_id)} className="v2-link">See all {l.game_name} games</Link>
      </p>
    </>
  )
}

function SeatRow({ seat: s, lobby: l, hasIdentity, busy, isHost, onAct }: {
  seat: LobbySeat
  lobby: LobbyInfo
  hasIdentity: boolean
  busy: boolean
  isHost: boolean
  onAct: (action: 'sit' | 'stand' | 'bot', body?: Record<string, unknown>) => void
}) {
  const at = { team: s.team, seat: s.seat }
  const empty = s.name === null
  const seatBots = l.layout.bots === 'seat'
  return (
    <li className="v2-card" data-testid="seat" style={{ padding: '0.4rem 0.6rem' }}>
      <span>
        {empty ? <span className="v2-muted">Open seat</span> : (
          <>
            {s.host ? '👑 ' : ''}{s.name}{s.you ? ' (you)' : ''}
          </>
        )}
      </span>
      <span style={{ display: 'flex', gap: '0.4rem', marginLeft: 'auto' }}>
        {empty && (
          <button type="button" disabled={busy || !hasIdentity} title={hasIdentity ? undefined : 'Pick a name to play'}
            onClick={() => onAct('sit', at)}>
            Sit here
          </button>
        )}
        {s.you && <button type="button" disabled={busy} onClick={() => onAct('stand')}>Stand up</button>}
        {empty && isHost && seatBots && (
          <button type="button" disabled={busy || l.bots >= l.layout.bots_max} onClick={() => onAct('bot', { ...at, on: true })}>
            Add bot
          </button>
        )}
        {s.bot && isHost && seatBots && (
          <button type="button" disabled={busy} onClick={() => onAct('bot', { ...at, on: false })}>Remove bot</button>
        )}
      </span>
    </li>
  )
}

/** Bots count (one-list games like Bling and Skimmer deathmatch): the host steps it, others see it. */
function BotsCount({ lobby, isHost, busy, onSet }: { lobby: LobbyInfo; isHost: boolean; busy: boolean; onSet: (n: number) => void }) {
  const { value, min, max } = botsStepper(lobby)
  return (
    <div className="v2-row" data-testid="bots" style={{ justifyContent: 'flex-start', gap: '0.5rem' }}>
      <span>Bots:</span>
      {isHost ? (
        <>
          <button type="button" aria-label="Fewer bots" disabled={busy || value <= min} onClick={() => onSet(value - 1)}>−</button>
          <output aria-label="Bots count">{value}</output>
          <button type="button" aria-label="More bots" disabled={busy || value >= max} onClick={() => onSet(value + 1)}>+</button>
          <span className="v2-muted">at most {max}</span>
        </>
      ) : (
        <output aria-label="Bots count">{value}</output>
      )}
    </div>
  )
}
