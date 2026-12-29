// Pure launcher rules (docs/matchmaker-spec.md §1). Unit-tested in logic.test.ts.
import type { GameDetail, LobbyInfo, OpenSession, SessionInfo, SettingField } from './api'

export type ButtonKind = 'rejoin' | 'join' | 'watch'
export interface SessionButton { kind: ButtonKind; label: string; disabled: boolean; hint?: string }

/** You hold a seat in this fixed-roster match (spec §15): the "You're in this game" chip and Rejoin. */
export function isMine(s: SessionInfo): boolean {
  return !!(s.you_are_in ?? s.actions.rejoin ?? s.actions.resume)
}

export const YOU_ARE_IN = "You're in this game"
/** Shown instead of Rejoin while you have the game open (owner: Rejoin is for after a disconnect). */
export const PLAYING = 'Playing'

/** Rejoin only when you hold the seat and aren't connected (spec §15: "if you disconnect ... offer a rejoin button"). */
export function canRejoin(s: Pick<SessionInfo, 'actions' | 'connected'>): boolean {
  return !!(s.actions.rejoin ?? s.actions.resume) && !s.connected
}

/** Buttons for one session row: Rejoin (your seat, while you're not connected) / Playing / Join / (full) / Watch. */
export function sessionButtons(s: SessionInfo, hasIdentity: boolean, mode: GameDetail['mode']): {
  buttons: SessionButton[]
  status: string | null
} {
  const buttons: SessionButton[] = []
  let status: string | null = null
  if (canRejoin(s)) {
    buttons.push({ kind: 'rejoin', label: 'Rejoin', disabled: false })
  } else if (isMine(s) && s.connected) {
    status = PLAYING
  } else if (s.actions.full) {
    status = mode === 'singleton' ? 'Server is full' : 'Full'
  } else if (!hasIdentity) {
    buttons.push({ kind: 'join', label: 'Join', disabled: true, hint: 'Pick a name to play' })
  } else if (s.actions.join) {
    buttons.push({ kind: 'join', label: 'Join', disabled: false })
  }
  if (s.actions.watch) buttons.push({ kind: 'watch', label: 'Watch', disabled: false })
  return { buttons, status }
}

export function stateLabel(s: Pick<SessionInfo, 'state'>): string {
  return s.state === 'waiting' ? 'Waiting for players' : s.state === 'in_progress' ? 'In progress' : 'Finished'
}

export function defaultSettings(schema: SettingField[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const f of schema) {
    if (f.default !== undefined) out[f.key] = f.default
    else if (f.type === 'choice' && f.choices?.length) out[f.key] = f.choices[0]
    else if (f.type === 'boolean') out[f.key] = false
    else if (f.type === 'number') out[f.key] = f.min ?? 0
  }
  return out
}

/** A setting's name and tooltip. Labels carry no parenthesis (feedback d22db96f); a server on an older release still
 *  sends "Name (explanation)", so the explanation moves to the tooltip here. */
export function fieldText(f: Pick<SettingField, 'key' | 'label' | 'help'>): { label: string; help?: string } {
  const full = f.label ?? f.key
  const m = /^([^(]+?)\s*\((.*)\)\s*$/s.exec(full)
  if (!m) return { label: full, help: f.help }
  return { label: m[1], help: f.help ?? m[2][0].toUpperCase() + m[2].slice(1) }
}

/** A choice as shown: "capture the flag" -> "Capture the flag". The value sent stays as the game declared it. */
export const choiceText = (c: string) => c.charAt(0).toUpperCase() + c.slice(1)

/** Client-side check before submitting the create form; the matchmaker validates again. */
export function settingsError(schema: SettingField[], values: Record<string, unknown>): string | null {
  for (const f of schema) {
    const v = values[f.key]
    const { label } = fieldText(f)
    if (f.type === 'number') {
      if (typeof v !== 'number' || Number.isNaN(v)) return `${label} must be a number`
      if (f.min !== undefined && v < f.min) return `${label} must be at least ${f.min}`
      if (f.max !== undefined && v > f.max) return `${label} must be at most ${f.max}`
    } else if (f.type === 'choice' && !f.choices?.includes(v as string)) {
      return `Pick a ${label}`
    }
  }
  return null
}

export function aliasError(name: string): string | null {
  const n = name.trim().replace(/\s+/g, ' ')
  if (!n) return 'Pick a name'
  if (n.length > 24) return 'Names are at most 24 characters'
  return null
}

// ---------------------------------------------------------------- launcher lobby (spec §13 step 3)

/** Lobby poll cadence: the poll is the viewer's presence, so it never stops while the page is open (CTO L5). */
export const LOBBY_POLL_VISIBLE_MS = 1500
export const LOBBY_POLL_HIDDEN_MS = 5000

export function lobbyPollMs(hidden: boolean): number {
  return hidden ? LOBBY_POLL_HIDDEN_MS : LOBBY_POLL_VISIBLE_MS
}

/** Back-off after a failed poll (network error, 5xx, a 429 without Retry-After): 1.5 s, 3 s, 6 s, then 10 s. */
export const LOBBY_BACKOFF_BASE_MS = 1500
export const LOBBY_BACKOFF_MAX_MS = 10000
/** A Retry-After longer than this is cut down: the poll is the viewer's presence (30 s, CTO L5). */
export const LOBBY_RETRY_AFTER_MAX_MS = 60000

/**
 * Delay before the next lobby poll. `failures` = failed polls in a row (0 after a success); `retryAt` = the clock time
 * a 429's Retry-After allows the next poll (0 = none). Never faster than the normal cadence, so the hidden 5 s stays.
 */
export function lobbyNextPollMs(hidden: boolean, failures: number, retryAt: number, now: number): number {
  let ms = lobbyPollMs(hidden)
  if (failures > 0) ms = Math.max(ms, Math.min(LOBBY_BACKOFF_BASE_MS * 2 ** (failures - 1), LOBBY_BACKOFF_MAX_MS))
  return Math.max(ms, retryAt - now)
}

/** A Retry-After header (seconds or an HTTP date) in ms, at most LOBBY_RETRY_AFTER_MAX_MS; null if absent or bad. */
export function parseRetryAfter(value: string | null, now: number): number | null {
  if (!value) return null
  const v = value.trim()
  const ms = /^\d+$/.test(v) ? Number(v) * 1000 : Date.parse(v) - now
  if (!Number.isFinite(ms)) return null
  return Math.min(Math.max(ms, 0), LOBBY_RETRY_AFTER_MAX_MS)
}

/** Open seats that become bots when the game starts (fill_on_start layouts, e.g. Checkers, Castle). */
export function botsAtStart(l: LobbyInfo): number {
  if (l.layout.bots !== 'fill_on_start') return 0
  return l.seats.reduce((n, team) => n + team.filter((s) => s.name === null).length, 0)
}

export interface LobbyStartButton { enabled: boolean; label: string; confirm: boolean; note: string }

/** The host's Start: greyed during the start grace or when the start rule refuses (the server's text, e.g. Chonk's
 * "Teams must be even: add a bot to Red."), "Fill with bots" for uneven CTF teams, and with open seats that become bots
 * the first click only asks "Start with 1 bot?" (a second click starts). The server checks everything again. */
export function lobbyStartButton(l: LobbyInfo, confirming: boolean): LobbyStartButton {
  if (l.state !== 'open') return { enabled: false, label: 'Starting…', confirm: false, note: '' }
  if (l.start_in > 0) {
    return { enabled: false, label: `Start (${Math.ceil(l.start_in)})`, confirm: false,
      note: 'Waiting a moment so everyone can pick a seat.' }
  }
  if (l.refusal) return { enabled: false, label: 'Start', confirm: false, note: l.refusal }
  if (l.watch_bots) {
    // a seat grid (Castle, feedback 2026-12-19 step 3) plays only the bots the host placed; fill_on_start fills every seat
    const note = l.layout.bots === 'seat' ? 'Nobody is seated: the bots you placed play and you watch.'
      : 'Nobody is seated: every seat is a bot and you watch.'
    return { enabled: true, label: 'Watch bots', confirm: false, note }
  }
  if (l.fill) {
    return { enabled: true, label: 'Fill with bots', confirm: false,
      note: 'The teams are uneven: bots fill the smaller teams, then the game starts.' }
  }
  const open = botsAtStart(l)
  const bots = `${open} bot${open === 1 ? '' : 's'}`
  if (open > 0 && confirming) return { enabled: true, label: `Start with ${bots}?`, confirm: false, note: `Open seats are played by bots.` }
  return { enabled: true, label: 'Start', confirm: open > 0, note: open > 0 ? `Waiting for friends? Or start with ${bots}.` : '' }
}

/** Seated humans per team. */
export function humansPerTeam(l: LobbyInfo): number[] {
  return l.seats.map((team) => team.filter((s) => s.name !== null && !s.bot).length)
}

/** Seated bots per team. */
export function botsPerTeam(l: LobbyInfo): number[] {
  return l.seats.map((team) => team.filter((s) => s.name !== null && s.bot).length)
}

/** "2 humans + 1 bot", "1 bot", "3 humans": one side of the team hint (bots count: Of Fire and Fang 4b live check). */
function sideText(humans: number, bots: number): string {
  const h = `${humans} human${humans === 1 ? '' : 's'}`, b = `${bots} bot${bots === 1 ? '' : 's'}`
  return humans && bots ? `${h} + ${b}` : bots ? b : humans ? h : '0'
}

/** Non-blocking hint when teams have different numbers of people (game-designer D5, same text as the arcade lobby):
 * "3 humans vs 3 bots: the bots' side is weaker." Seated bots count in the numbers (a side with only a bot is not
 * "0"). Empty with one team, equal humans, or while Start is refused / filling, and for 1-seat sides (Checkers 1v1:
 * "you vs the bot" is not a weaker team). */
export function lobbyTeamHint(l: LobbyInfo): string {
  if (l.refusal || l.fill || l.layout.bots === 'none') return ''
  if (l.seats.every((team) => team.length <= 1)) return ''
  const h = humansPerTeam(l), b = botsPerTeam(l)
  if (h.length < 2 || h.every((n) => n === h[0])) return ''
  const lo = h.indexOf(Math.min(...h))
  const side = h[lo] === 0 ? "the bots' side" : `${l.layout.teams[lo] ?? 'that side'} (more bots)`
  return `${h.map((n, t) => sideText(n, b[t])).join(' vs ')}: ${side} is weaker.`
}

/** A game's own lobby advice (Of Fire and Fang step 6 round 3, game-designer N12): vampire players against a bot
 * village at Normal or Hard meet a lit huddle that never leaves the light before creatures arrive, so the lobby says
 * so. Empty otherwise. */
export const FANG_TURTLE_HINT = 'Bots turtle: try Easy, or wait for creatures.'
export const FANG_NAME = 'Of Fire and Fang'
export function lobbyGameHint(l: LobbyInfo): string {
  // the lobby's game_id is the matchmaker app id (a number as text), never the arcade slug: match the game's name
  if (l.game_name !== FANG_NAME) return ''
  const skill = String(l.settings?.bot_skill ?? 'normal')
  if (skill === 'easy') return ''
  const v = l.layout.teams.indexOf('Vampires'), h = l.layout.teams.indexOf('Humans')
  if (v < 0 || h < 0) return ''
  return humansPerTeam(l)[v] > 0 && humansPerTeam(l)[h] === 0 ? FANG_TURTLE_HINT : ''
}

/** The host's bots stepper (count layouts, e.g. Bling: at most 8 - seated humans; the server sends the limit). */
export function botsStepper(l: LobbyInfo): { value: number; min: number; max: number } {
  return { value: l.bots, min: 0, max: Math.max(l.bots, l.bots_limit) }
}

/** "Lobby 1/2" for the game page's lobby rows. */
export function lobbyRowLabel(r: { state: string; players: { count: number; max: number } }): string {
  return r.state === 'open' ? `Lobby ${r.players.count}/${r.players.max}` : 'Starting…'
}

/** The games grid (feedback c1d71611, index.css `.v2-games-grid`): the column count the CSS gives at a viewport width.
 * The CSS is the truth; this mirrors it for tests (a test checks the numbers match the stylesheet). */
// mainPad: .nexin-main's 2.5rem padding (1rem on phones, <= 640 px) around the page
export const GAMES_GRID = { mainPad: 40, mainPadPhone: 16, phoneAt: 640, pageMax: 1840, pagePad: 24, gap: 12, minCol: 300,
  maxCols: 5, twoAt: 700, gridAt: 1100 }
export function gamesGridColumns(viewport: number): number {
  const g = GAMES_GRID
  if (viewport < g.twoAt) return 1
  if (viewport < g.gridAt) return 2
  const main = viewport - 2 * (viewport <= g.phoneAt ? g.mainPadPhone : g.mainPad)
  const content = Math.min(main, g.pageMax) - 2 * g.pagePad
  const col = Math.max(g.minCol, (content - (g.maxCols - 1) * g.gap) / g.maxCols - 1)
  return Math.max(1, Math.floor((content + g.gap) / (col + g.gap)))
}

/** "Join a game" strip polling (tech L4e): every 5 s while visible, paused while hidden (the caller stops), 30 s after
 * a 429 (or its Retry-After, if longer). Never faster than 5 s. */
export const OPEN_POLL_MS = 5000
export const OPEN_BACKOFF_MS = 30000
export function openNextPollMs(throttled: boolean, retryAfterMs: number | null = null): number {
  if (!throttled) return OPEN_POLL_MS
  return Math.max(OPEN_BACKOFF_MS, retryAfterMs ?? 0)
}

/** One strip card's text: the id Join opens (`/join/<id>`), the host's name and the free seats. */
export function openCard(r: OpenSession): { id: string; host: string | null; seatsLeft: number } {
  const id = r.kind === 'lobby' ? r.lobby_id : r.session_id
  const host = r.kind === 'lobby' ? r.host : (r.roster?.find((p) => p.host)?.name ?? null)
  return { id, host, seatsLeft: Math.max(0, r.players.max - r.players.count) }
}
