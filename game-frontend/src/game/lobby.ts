// Checkers lobby rules as plain functions (docs/checkers-design.md §1, docs/tech/checkers-lobby.md F1/F2).
// Ported from arcade-frontend/src/lobby.ts (sides mode): two sides, Black and Red, one seat each.
import type { Color, GameView, LobbyView } from './protocol'

export interface LobbySide {
  color: Color
  label: string
  /** who sits here, or null when the seat is open (it gets the bot if the host starts) */
  player: { name: string; you: boolean; host: boolean } | null
  /** you are a player, the seat is open and you sit on the other side */
  canSit: boolean
}

export interface LobbyModel {
  sides: LobbySide[]
  isHost: boolean
  watcher: boolean
  open: number
}

const SIDES: { color: Color; label: string }[] = [
  { color: 'black', label: 'Black (moves first)' },
  { color: 'red', label: 'Red' },
]

export function lobbyModel(lobby: LobbyView | null | undefined, role: GameView['role']): LobbyModel {
  const player = role === 'player'
  const seats = lobby?.seats ?? { black: null, red: null }
  const sides: LobbySide[] = SIDES.map(({ color, label }) => {
    const s = seats[color]
    return { color, label, player: s ? { name: s.name, you: !!s.you, host: !!s.host } : null, canSit: false }
  })
  const seated = sides.some((s) => s.player?.you)
  for (const s of sides) s.canSit = player && seated && !s.player
  return {
    sides,
    isHost: player && !!lobby?.host,
    watcher: !player,
    open: sides.filter((s) => !s.player).length,
  }
}

/** The name on a seat chip: crown for the host, "(you)" for you. */
export function chipText(p: { name: string; you: boolean; host: boolean }): string {
  return p.name + (p.host ? ' 👑' : '') + (p.you ? ' (you)' : '')
}

/** What a non-host sees where the host's Start button would be. */
export function waitingNote(model: LobbyModel): string {
  return model.watcher ? "You're watching. The host starts the game." : 'Waiting for the host to start…'
}

/** The host's Start button: greyed out for the server's start grace (`startIn`), and with an open seat the first click
 *  only asks "Start with 1 bot?" (a second click starts). The countdown is display only: the server checks (F2). */
export interface StartButton {
  enabled: boolean
  label: string
  confirm: boolean
  note: string
}

export function startButton(model: LobbyModel, waitMs: number, confirming: boolean): StartButton {
  const open = model.open
  const bots = `${open} empty seat${open === 1 ? '' : 's'} will be ${open === 1 ? 'a bot' : 'bots'}`
  if (waitMs > 0)
    return {
      enabled: false, label: `Start game (${Math.ceil(waitMs / 1000)})`, confirm: false,
      note: 'Waiting a moment so a friend can join and pick a side.',
    }
  if (open > 0 && confirming)
    return { enabled: true, label: `Start with ${open} bot${open === 1 ? '' : 's'}?`, confirm: false, note: `Start now? ${bots}.` }
  return { enabled: true, label: 'Start game', confirm: open > 0, note: open > 0 ? `Waiting for a friend? Or start: ${bots}.` : '' }
}

/** Only a real mouse/touch click starts a game: Enter/Space on a focused button (detail 0) does not. */
export function isPointerClick(ev: { detail?: number }): boolean {
  return (ev.detail ?? 0) > 0
}

/** What a click on the host's Start button does: send "start", ask to confirm (open seat), or nothing. */
export function startClick(btn: StartButton, ev: { detail?: number }): 'send' | 'confirm' | 'ignore' {
  if (!btn.enabled || !isPointerClick(ev)) return 'ignore'
  return btn.confirm ? 'confirm' : 'send'
}

/** The lobby until Start, then the board (roster locked: the board never waits for an opponent). */
export function screenFor(v: Pick<GameView, 'phase'>): 'lobby' | 'board' {
  return v.phase === 'lobby' ? 'lobby' : 'board'
}

export interface Timers {
  setTimeout: (fn: () => void, ms: number) => unknown
  clearTimeout: (id: unknown) => void
}

/** Calls onTick about once a second until `startAt` (ms on `now`'s clock) has passed, then once more.
 *  Returns a stop function; after stop (or the last tick) no timer is left running (F1). */
export function countdown(startAt: number, now: () => number, onTick: () => void, timers: Timers = globalThis as unknown as Timers): () => void {
  let id: unknown = null
  const step = () => {
    const wait = startAt - now()
    if (wait <= 0) {
      id = null
      return
    }
    id = timers.setTimeout(() => {
      id = null
      onTick()
      step()
    }, Math.min(wait, 1000) + 20)
  }
  step()
  return () => {
    if (id !== null) timers.clearTimeout(id)
    id = null
  }
}
