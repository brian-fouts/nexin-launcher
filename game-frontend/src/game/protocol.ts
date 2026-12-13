// Checkers WebSocket protocol, matchmaker v2 (docs/matchmaker-spec.md §6). Pure functions, unit-tested.

export type Color = 'black' | 'red'

/** One lobby seat: names and flags only, never an identity id (docs/tech/checkers-lobby.md L4). */
export interface LobbySeat {
  name: string
  you: boolean
  host: boolean
}

/** The lobby block of a state message, sent while phase is "lobby" (game-backend consumers.py lobby_view). */
export interface LobbyView {
  seats: { black: LobbySeat | null; red: LobbySeat | null }
  /** you are the host (only the host gets a Start button) */
  host: boolean
  /** seconds until the server accepts Start; display only (F2) */
  startIn: number
}

export interface GameView {
  role: 'player' | 'watcher'
  me: string
  myColor: Color | null
  players: { black: string | null; red: string | null }
  /** lobby until the host starts (roster locked from then on), playing, then ended */
  phase: 'lobby' | 'playing' | 'ended'
  lobby: LobbyView | null
  state: 'waiting' | 'in_progress' | 'complete'
  board: number[][]
  currentTurn: Color
  mustContinue: number[] | null
  validMoves: { from: number[]; to: number[] }[]
  result: { reason: string; winner: string | null } | null
  rematch: { from: string; mine: boolean; expiresAt: number } | null
  watchers: number
}

export type ServerMessage =
  | ({ type: 'state' } & GameView)
  | { type: 'error'; message: string }
  | { type: 'redirect'; url: string }

export const LAUNCHER_URL: string =
  (import.meta.env?.VITE_LAUNCHER_URL as string | undefined)?.trim() || 'https://matchmaker.loki-console.com/'

/** WebSocket URL for the ticket in the page URL, or null when the page was opened without one. */
export function websocketUrl(
  location: { protocol: string; host: string },
  search: URLSearchParams,
  apiUrl = '',
): string | null {
  const ticket = search.get('ticket')
  if (!ticket) return null
  const base = apiUrl.trim()
    ? apiUrl.trim().replace(/^http/, 'ws').replace(/\/$/, '')
    : `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}`
  const q = new URLSearchParams({ ticket })
  const sessionId = search.get('session_id')
  if (sessionId) q.set('session_id', sessionId)
  return `${base}/ws/checkers/?${q.toString()}`
}

/** The client's lobby messages: only these shapes are ever sent (F2: Start carries nothing else). */
export function sideMessage(side: Color): string {
  return JSON.stringify({ type: 'side', side })
}

export function startMessage(): string {
  return JSON.stringify({ type: 'start' })
}

export function parseMessage(raw: string): ServerMessage | null {
  try {
    const msg = JSON.parse(raw)
    return msg && typeof msg.type === 'string' ? (msg as ServerMessage) : null
  } catch {
    return null
  }
}

/** Only allow redirects to our own sites (a rematch ticket URL). */
export function isSafeRedirect(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && (u.hostname === 'loki-console.com' || u.hostname.endsWith('.loki-console.com'))
  } catch {
    return false
  }
}

export function canMove(v: GameView): boolean {
  return v.role === 'player' && v.phase === 'playing' && v.state === 'in_progress' && !v.result && v.myColor === v.currentTurn
}

/** The one-line status shown above the board. The board only shows after Start (roster locked), so there is no
 *  waiting-for-an-opponent state. */
export function statusText(v: GameView): string {
  if (v.result) return v.result.reason === `${v.me} won` && v.role === 'player' ? 'You won!' : v.result.reason
  const turnName = v.players[v.currentTurn] ?? v.currentTurn
  if (v.role === 'watcher') return `Watching: ${turnName} (${v.currentTurn}) to move`
  if (canMove(v)) return v.mustContinue ? 'Continue jumping!' : 'Your turn'
  return `${turnName}'s turn`
}

export type RematchButton = 'propose' | 'waiting' | 'accept' | null

export function rematchButton(v: GameView): RematchButton {
  if (v.role !== 'player' || v.state !== 'complete') return null
  if (!v.rematch) return 'propose'
  return v.rematch.mine ? 'waiting' : 'accept'
}
