// Matchmaker v2 launcher API (docs/matchmaker-spec.md §5). Same origin; identity is an HttpOnly cookie.
export interface Identity { identity_id: string; name: string; kind: 'alias' | 'discord' }
export interface SettingField {
  key: string
  label?: string
  type: 'choice' | 'boolean' | 'number'
  choices?: string[]
  min?: number
  max?: number
  default?: string | number | boolean
}
export interface Actions { resume: boolean; join: boolean; watch: boolean; full: boolean }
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
}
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
export interface GameDetail extends GameSummary {
  settings_schema: SettingField[]
  sessions: SessionInfo[]
}

/** The invite page's match (`GET /api/v2/sessions/<id>`), or `ended` when it is finished or unknown (404). */
export type InviteInfo =
  | { ended: false; game_id: string; game_slug: string; game_name: string; mode: GameSummary['mode']; session: SessionInfo }
  | { ended: true; game_slug?: string }

/** Player feedback (docs/matchmaker-spec.md §12): who sent it comes from the identity cookie, never this body. */
export type FeedbackKind = 'platform' | 'game' | 'pitch'
export interface FeedbackInput { kind: FeedbackKind; body: string; title?: string; game_name?: string }

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: Record<string, unknown>) {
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
  if (!res.ok) throw new ApiError(res.status, body.detail ?? `Request failed (${res.status})`, body)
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
    call<{ session_id: string; url: string }>(`/games/${encodeURIComponent(id)}/sessions`, {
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
  feedback: (input: FeedbackInput) =>
    call<{ id: string }>('/feedback', { method: 'POST', body: JSON.stringify(input) }),
  updates: () => call<unknown>('/updates'),
  ticket: (sessionId: string, role: 'player' | 'watcher') =>
    call<{ url: string }>(`/sessions/${encodeURIComponent(sessionId)}/tickets`, {
      method: 'POST',
      body: JSON.stringify({ role }),
    }),
}
