// Checkers WebSocket protocol, matchmaker v2 (docs/matchmaker-spec.md §6). Pure functions, unit-tested.

export type Color = 'black' | 'red'

export interface GameView {
  role: 'player' | 'watcher'
  me: string
  myColor: Color | null
  players: { black: string | null; red: string | null }
  /** starting ("Starting...": the launcher lobby's players are still arriving), playing, then ended. Sides and the
   *  bot were picked in the launcher lobby (docs/matchmaker-spec.md §13): the game has no lobby. */
  phase: 'starting' | 'playing' | 'ended'
  state: 'waiting' | 'in_progress' | 'complete'
  board: number[][]
  currentTurn: Color
  mustContinue: number[] | null
  validMoves: { from: number[]; to: number[] }[]
  result: { reason: string; winner: string | null } | null
  rematch: { from: string; mine: boolean; expiresAt: number } | null
  watchers: number
  /** seconds until the match ends because nobody has done anything for a while; null while people play */
  idle?: number | null
}

export type ServerMessage =
  | ({ type: 'state' } & GameView)
  | { type: 'error'; message: string }
  | { type: 'redirect'; url: string }

export const LAUNCHER_URL: string =
  (import.meta.env?.VITE_LAUNCHER_URL as string | undefined)?.trim() || 'https://matchmaker.loki-console.com/'

const SERVER = /^\d{1,3}(-\d{1,3}){3}$/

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
  // Every game runs on its own server (docs/game-servers.md): the launcher's ?p= names it. Without it: any server.
  const server = search.get('p') ?? ''
  const route = SERVER.test(server) ? `/p/${server}` : ''
  return `${base}${route}/ws/checkers/?${q.toString()}`
}

export function parseMessage(raw: string): ServerMessage | null {
  try {
    const msg = JSON.parse(raw)
    return msg && typeof msg.type === 'string' ? (msg as ServerMessage) : null
  } catch {
    return null
  }
}

/** What the page shows: a static "Starting..." card until every player has arrived, then the board. */
export function screenFor(v: Pick<GameView, 'phase'>): 'starting' | 'board' {
  return v.phase === 'starting' ? 'starting' : 'board'
}

/** Close the game socket when the page goes away (tab closed, navigated off, put in the back/forward cache), so the
 *  server sees the player leave at once. Returns the unsubscribe function. */
export function closeOnPagehide(
  target: Pick<Window, 'addEventListener' | 'removeEventListener'>,
  socket: () => { close: () => void } | null | undefined,
): () => void {
  const onHide = () => socket()?.close()
  target.addEventListener('pagehide', onHide)
  return () => target.removeEventListener('pagehide', onHide)
}

/** Only allow redirects to our own sites (a rematch ticket URL or the rematch's launcher lobby). */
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

/** The one-line status shown above the board. The board only shows once the game plays, so there is no
 *  waiting-for-an-opponent state. */
export function statusText(v: GameView): string {
  if (v.result) return v.result.reason === `${v.me} won` && v.role === 'player' ? 'You won!' : v.result.reason
  const turnName = v.players[v.currentTurn] ?? v.currentTurn
  if (v.role === 'watcher') return `Watching: ${turnName} (${v.currentTurn}) to move`
  if (canMove(v)) return v.mustContinue ? 'Continue jumping!' : 'Your turn'
  return `${turnName}'s turn`
}

/** The warning before an idle match ends, for the status line; null while people play. */
export function idleText(v: GameView): string | null {
  if (v.idle == null || v.result) return null
  const min = Math.ceil(v.idle / 60)
  return `Nobody is playing: this game ends in ${min} ${min === 1 ? 'minute' : 'minutes'}. ${v.role === 'player' ? 'Click to keep it going.' : ''}`.trim()
}

/** The board stays up after the game, also once its server has gone (it stops a minute later). */
export function boardUp(v: GameView, connected: boolean): boolean {
  return screenFor(v) === 'board' && (connected || v.result !== null)
}

export type RematchButton = 'propose' | 'waiting' | 'accept' | null

export function rematchButton(v: GameView): RematchButton {
  if (v.role !== 'player' || v.state !== 'complete') return null
  if (!v.rematch) return 'propose'
  return v.rematch.mine ? 'waiting' : 'accept'
}
