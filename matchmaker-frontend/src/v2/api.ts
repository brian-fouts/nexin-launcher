// Matchmaker v2 launcher API (docs/matchmaker-spec.md §5). Same origin; identity is an HttpOnly cookie.
import { parseRetryAfter } from './logic'
export interface Identity { identity_id: string; name: string; kind: 'alias' | 'discord' }
export interface SettingField {
  key: string
  label?: string
  type: 'choice' | 'boolean' | 'number'
  choices?: string[]
  min?: number
  max?: number
  default?: string | number | boolean
  /** after a number: "minutes" */
  unit?: string
  /** the tooltip; one line per \n */
  help?: string
  /** what 0 means, in a word or two: "never" */
  zero?: string
}
/** `rejoin`: you hold a seat in this fixed-roster match (spec §15); `resume` is its old name, kept one deploy. */
export interface Actions { rejoin?: boolean; resume: boolean; join: boolean; watch: boolean; full: boolean }
export interface SessionInfo {
  session_id: string
  state: 'waiting' | 'in_progress' | 'complete'
  settings: Record<string, unknown>
  players: { count: number; max: number }
  /** who is in it, the host first (owner: show the roster so you can pick a specific game) */
  roster?: { name: string; host: boolean }[]
  watchers: { count: number; max: number }
  watchers_allowed: boolean
  actions: Actions
  /** you hold a seat in this fixed-roster match (the chip, whether or not you're playing right now) */
  you_are_in?: boolean
  /** you have the game open right now (the game's last heartbeat): the chip without Rejoin */
  connected?: boolean
  /** `/rejoin/<id>` may bring you straight back: you were playing here, and this game frees a leaver's seat */
  may_return?: boolean
}
/** "Your games" (`GET me/sessions`, spec §15): the live fixed-roster matches you hold a seat in. */
export interface MySession {
  game_id: string
  game_name: string
  session_id: string
  state: SessionInfo['state']
  you_are_in: boolean
  /** you have the game open right now: "Playing", no Rejoin */
  connected?: boolean
}
/** `POST tickets {intent: rejoin}`: your seat's URL, or why there is none (never a join of someone else's game). */
export type RejoinResult = { kind: 'url'; url: string } | { kind: 'ended' } | { kind: 'not_in' }
export interface GameSummary {
  game_id: string
  /** friendly URL name (`/games/checkers`); UUIDs in launcher URLs are for sessions only */
  slug: string
  name: string
  mode: 'creatable' | 'singleton'
  players: { min: number; max: number }
  watchers: { max: number }
  active_sessions: number
  active_users: number
}
/** A launcher lobby waiting for players on the game page ("Lobby n/m", spec §13 step 3). */
export interface LobbyRow {
  lobby_id: string
  state: 'open' | 'starting' | 'launched'
  settings: Record<string, unknown>
  players: { count: number; max: number }
  host: string | null
}
/** "Join a game" strip (`GET sessions/open`, feedback 2fc052ee, tech L4): a game page row plus which game it is. */
export type OpenSession = { game_id: string; game_name: string; slug: string } & (
  | ({ kind: 'lobby' } & LobbyRow)
  | ({ kind: 'live' } & SessionInfo))
export interface GameDetail extends GameSummary {
  settings_schema: SettingField[]
  sessions: SessionInfo[]
  /** lobby-capable games only (old game servers never have lobbies) */
  lobbies?: LobbyRow[]
}

/** Create: a launcher lobby for lobby-capable roster-locked multi-seat games, else the game at once (today's flow). */
export type CreateResult = { lobby_id: string } | { session_id: string; url: string }

export interface LobbySeat { team: number; seat: number; name: string | null; host: boolean; bot: boolean; you: boolean }
export interface LobbyLayout {
  teams: string[]
  per_team: number[]
  seats: number
  bots: 'none' | 'count' | 'seat' | 'fill_on_start'
  bots_max: number
  min_humans: number
  even_teams: boolean
  fill_button: boolean
  auto_start_when_full: boolean
  /** Castle: the creator may stand up and Start a bot-only match to watch */
  watch_bots?: boolean
}
/** `GET /api/v2/lobbies/<id>`: one viewer's poll (docs/matchmaker-spec.md §13). `go` is only ever this viewer's own. */
export interface LobbyInfo {
  lobby_id: string
  game_id: string
  game_name: string
  state: 'open' | 'starting' | 'launched'
  settings: Record<string, unknown>
  watchers_allowed: boolean
  layout: LobbyLayout
  seats: LobbySeat[][]
  standing: string[]
  bots: number
  bots_limit: number
  host: string | null
  you: { host: boolean; seated: boolean } | null
  start_in: number
  refusal: string | null
  fill: boolean
  full: boolean
  message: string | null
  session_id: string | null
  watch: boolean
  go: string | null
  /** open: Start now plays bots only, for you (the creator, standing) to watch; launched: it did */
  watch_bots?: boolean
  /** launched non-roster-locked game (Bounty Hunters, the mazes): you are not in its lineup but may still drop in */
  drop_in?: boolean
}
/**
 * A lobby poll: the lobby, `closed` (404: expired, abandoned, unknown or a matchmaker restart), or `match` (200
 * `{not_lobby: true}`: the id is a live or recently ended match, i.e. an invite link `/join/<session_id>`).
 */
export type LobbyPoll = { closed: false; lobby: LobbyInfo } | { closed: true; match?: boolean }

/** The invite page's match (`GET /api/v2/sessions/<id>`), or `ended` when it is finished or unknown (404). */
export type InviteInfo =
  | { ended: false; game_id: string; game_slug: string; game_name: string; mode: GameSummary['mode']; session: SessionInfo }
  | { ended: true; game_slug?: string }

/** Player feedback (docs/matchmaker-spec.md §12): who sent it comes from the identity cookie, never this body. */
export type FeedbackKind = 'platform' | 'game' | 'pitch' | 'art'
export interface FeedbackInput {
  kind: FeedbackKind; body: string; title?: string; game_name?: string
  /** kind `art` only (§12b): which art page, item and what was showing (feedback/artRef.ts) */
  art_page?: string; art_item?: string; art_view?: string
}

export class ApiError extends Error {
  /** `retryAfterMs`: a 429's Retry-After (ms), when the server sent one. */
  constructor(public status: number, message: string, public body?: Record<string, unknown>,
    public retryAfterMs: number | null = null) {
    super(message)
  }
}

const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '') + '/api/v2'

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    credentials: 'include',
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers as Record<string, string>) },
  })
  if (res.status === 204) return null as T
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    const retry = res.status === 429 ? parseRetryAfter(res.headers.get('Retry-After'), Date.now()) : null
    throw new ApiError(res.status, body.detail ?? body.error ?? `Request failed (${res.status})`, body, retry)
  }
  return body as T
}

export const v2 = {
  me: () => call<Identity | null>('/identity/me'),
  alias: (name: string) => call<Identity>('/identity/alias', { method: 'POST', body: JSON.stringify({ name }) }),
  logout: () => call<null>('/identity/logout', { method: 'POST' }),
  games: () => call<GameSummary[]>('/games'),
  /** `game`: the slug (old links: the game id, which the backend still resolves) */
  game: (id: string) => call<GameDetail>(`/games/${encodeURIComponent(id)}`),
  create: (id: string, settings: Record<string, unknown>, watchersAllowed: boolean) =>
    call<CreateResult>(`/games/${encodeURIComponent(id)}/sessions`, {
      method: 'POST',
      body: JSON.stringify({ settings, watchers_allowed: watchersAllowed }),
    }),
  session: async (sessionId: string): Promise<InviteInfo> => {
    try {
      const r = await call<Omit<Extract<InviteInfo, { ended: false }>, 'ended'>>(`/sessions/${encodeURIComponent(sessionId)}`)
      return { ended: false, ...r }
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 404) throw e
      return { ended: true, game_slug: e.body && typeof e.body.game_slug === 'string' ? e.body.game_slug : undefined }
    }
  },
  lobby: async (lobbyId: string): Promise<LobbyPoll> => {
    try {
      const r = await call<LobbyInfo | { not_lobby: true }>(`/lobbies/${encodeURIComponent(lobbyId)}`)
      return 'not_lobby' in r ? { closed: true, match: true } : { closed: false, lobby: r }
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return { closed: true }
      throw e
    }
  },
  /** Lobby writes: JSON bodies (the matchmaker refuses others, T5); each answers with the viewer's lobby. */
  lobbyAction: (lobbyId: string, action: 'sit' | 'stand' | 'bot' | 'bots' | 'start', body: Record<string, unknown> = {}) =>
    call<LobbyInfo>(`/lobbies/${encodeURIComponent(lobbyId)}/${action}`, { method: 'POST', body: JSON.stringify(body) }),
  feedback: (input: FeedbackInput) =>
    call<{ id: string }>('/feedback', { method: 'POST', body: JSON.stringify(input) }),
  updates: () => call<unknown>('/updates'),
  /** Feedback not done yet (public, read-only; feedback/queueLogic.ts parses it). */
  feedbackQueue: (offset: number, limit: number) =>
    call<unknown>(`/feedback/queue?offset=${encodeURIComponent(offset)}&limit=${encodeURIComponent(limit)}`),
  /** Anyone with a name: note "I approve this" on a flagged art item or sound (clears nothing; the owner decides). */
  approve: (art_page: string, art_item: string) =>
    call<{ id: string; created: boolean }>('/art/approve', { method: 'POST', body: JSON.stringify({ art_page, art_item }) }),
  ticket: (sessionId: string, role: 'player' | 'watcher', intent?: 'rejoin') =>
    call<{ url: string }>(`/sessions/${encodeURIComponent(sessionId)}/tickets`, {
      method: 'POST',
      body: JSON.stringify(intent ? { role, intent } : { role }),
    }),
  openSessions: async (): Promise<OpenSession[]> => (await call<{ sessions: OpenSession[] }>('/sessions/open')).sessions,
  mySessions: async (): Promise<MySession[]> => (await call<{ sessions: MySession[] }>('/me/sessions')).sessions,
  rejoin: async (sessionId: string): Promise<RejoinResult> => {
    try {
      const r = await call<{ url: string }>(`/sessions/${encodeURIComponent(sessionId)}/tickets`, {
        method: 'POST',
        body: JSON.stringify({ role: 'player', intent: 'rejoin' }),
      })
      return { kind: 'url', url: r.url }
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return { kind: 'ended' }
      if (e instanceof ApiError && e.status === 409) return { kind: 'not_in' }
      throw e
    }
  },
}
