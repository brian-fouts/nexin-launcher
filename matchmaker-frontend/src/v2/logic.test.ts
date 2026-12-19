import { describe, expect, it } from 'vitest'
import type { LobbyInfo, SessionInfo } from './api'
import {
  aliasError, botsAtStart, botsStepper, defaultSettings, lobbyNextPollMs, lobbyPollMs, parseRetryAfter, lobbyRowLabel, lobbyStartButton, lobbyTeamHint, lobbyGameHint, FANG_TURTLE_HINT,
  canRejoin, isMine, PLAYING, sessionButtons, settingsError, YOU_ARE_IN,
} from './logic'

const s = (actions: Partial<SessionInfo['actions']>): SessionInfo => ({
  session_id: 's', state: 'in_progress', settings: {}, players: { count: 1, max: 2 }, watchers: { count: 0, max: 10 },
  watchers_allowed: true, actions: { resume: false, join: false, watch: false, full: false, ...actions },
})
const kinds = (r: ReturnType<typeof sessionButtons>) => r.buttons.map((b) => `${b.kind}${b.disabled ? '(off)' : ''}`)

describe('sessionButtons', () => {
  it('free seat: Join + Watch', () => {
    expect(kinds(sessionButtons(s({ join: true, watch: true }), true, 'creatable'))).toEqual(['join', 'watch'])
  })
  it('your seat (spec §15): Rejoin, also from the old `resume` key alone', () => {
    const r = sessionButtons(s({ rejoin: true, resume: true, watch: true }), true, 'creatable')
    expect(kinds(r)).toEqual(['rejoin', 'watch'])
    expect(r.buttons[0].label).toBe('Rejoin')
    expect(r.status).toBeNull()
    expect(kinds(sessionButtons(s({ resume: true }), true, 'creatable'))).toEqual(['rejoin'])
    expect(kinds(sessionButtons(s({ rejoin: false, resume: false, join: true }), true, 'creatable'))).toEqual(['join'])
  })
  it('connected (you have the game open): the chip stays, Rejoin becomes "Playing" (live check 7e4295be)', () => {
    const open = { ...s({ rejoin: true, resume: true, watch: true }), you_are_in: true, connected: true }
    const r = sessionButtons(open, true, 'creatable')
    expect(kinds(r)).toEqual(['watch'])
    expect(r.status).toBe(PLAYING)
    expect(isMine(open)).toBe(true)
    expect(canRejoin(open)).toBe(false)
    expect(canRejoin({ ...open, connected: false })).toBe(true)
    // the server's own answer for a connected player (rejoin false, never full): still Playing, no Join
    const srv = { ...s({ rejoin: false, resume: false, full: false }), you_are_in: true, connected: true }
    expect(sessionButtons(srv, true, 'creatable')).toEqual({ buttons: [], status: PLAYING })
  })
  it("isMine: you_are_in, else actions.rejoin, else resume; the chip text", () => {
    expect(isMine({ ...s({}), you_are_in: true })).toBe(true)
    expect(isMine({ ...s({ resume: true }), you_are_in: false })).toBe(false)
    expect(isMine(s({ rejoin: true }))).toBe(true)
    expect(isMine(s({ resume: true }))).toBe(true)
    expect(isMine(s({}))).toBe(false)
    expect(YOU_ARE_IN).toBe("You're in this game")
  })
  it('full: (Full) + Watch, no Join', () => {
    const r = sessionButtons(s({ full: true, watch: true }), true, 'creatable')
    expect(kinds(r)).toEqual(['watch'])
    expect(r.status).toBe('Full')
  })
  it('singleton full says Server is full', () => {
    expect(sessionButtons(s({ full: true }), true, 'singleton').status).toBe('Server is full')
  })
  it('no identity: Join disabled with a hint, Watch still works', () => {
    const r = sessionButtons(s({ join: false, watch: true }), false, 'creatable')
    expect(kinds(r)).toEqual(['join(off)', 'watch'])
    expect(r.buttons[0].hint).toBe('Pick a name to play')
  })
  it('watchers not allowed or at limit: no Watch', () => {
    expect(kinds(sessionButtons(s({ join: true, watch: false }), true, 'creatable'))).toEqual(['join'])
  })
})

describe('settings', () => {
  const schema = [
    { key: 'speed', label: 'Speed', type: 'choice' as const, choices: ['slow', 'fast'] },
    { key: 'turns', label: 'Turns', type: 'number' as const, min: 10, max: 20, default: 12 },
    { key: 'timer', type: 'boolean' as const },
  ]
  it('defaults', () => {
    expect(defaultSettings(schema)).toEqual({ speed: 'slow', turns: 12, timer: false })
  })
  it('validation', () => {
    expect(settingsError(schema, { speed: 'slow', turns: 12 })).toBeNull()
    expect(settingsError(schema, { speed: 'slow', turns: 99 })).toBe('Turns must be at most 20')
    expect(settingsError(schema, { speed: 'warp', turns: 12 })).toBe('Pick a Speed')
  })
})

describe('aliasError', () => {
  it('requires 1-24 characters', () => {
    expect(aliasError('  ')).toBe('Pick a name')
    expect(aliasError('x'.repeat(25))).toBe('Names are at most 24 characters')
    expect(aliasError(' Brian ')).toBeNull()
  })
})

const L = (humans: number[][], over: Partial<LobbyInfo> = {}, layout: Partial<LobbyInfo['layout']> = {}): LobbyInfo => ({
  lobby_id: 'l', game_id: 'g', game_name: 'G', state: 'open', settings: {}, watchers_allowed: true,
  layout: { teams: humans.map((_, t) => `T${t}`), per_team: humans.map((t) => t.length), seats: humans.flat().length,
    bots: 'seat', bots_max: 8, min_humans: 1, even_teams: false, fill_button: false, auto_start_when_full: false, ...layout },
  // 1 = human, 2 = bot, 0 = open
  seats: humans.map((team, t) => team.map((c, i) => ({ team: t, seat: i, name: c === 0 ? null : c === 2 ? 'Bot' : `P${t}${i}`,
    host: false, bot: c === 2, you: false }))),
  standing: [], bots: 0, bots_limit: 0, host: 'P00', you: { host: true, seated: true }, start_in: 0, refusal: null,
  fill: false, full: false, message: null, session_id: null, watch: false, go: null, ...over,
})

describe('launcher lobby rules', () => {
  it('polls 1.5 s visible, 5 s hidden', () => {
    expect(lobbyPollMs(false)).toBe(1500)
    expect(lobbyPollMs(true)).toBe(5000)
  })
  it('poll back-off: 1.5/3/6/10 s, never under the cadence, Retry-After wins', () => {
    expect([0, 1, 2, 3, 4, 9].map((f) => lobbyNextPollMs(false, f, 0, 0))).toEqual([1500, 1500, 3000, 6000, 10000, 10000])
    expect([0, 1, 2, 3, 4].map((f) => lobbyNextPollMs(true, f, 0, 0))).toEqual([5000, 5000, 5000, 6000, 10000])
    expect(lobbyNextPollMs(false, 0, 1000 + 7000, 1000)).toBe(7000)
    expect(lobbyNextPollMs(true, 0, 1000 + 2000, 1000)).toBe(5000)
  })
  it('parses Retry-After seconds or a date, capped at 60 s', () => {
    expect(parseRetryAfter('7', 0)).toBe(7000)
    expect(parseRetryAfter(' 0 ', 0)).toBe(0)
    expect(parseRetryAfter('3600', 0)).toBe(60000)
    const now = Date.parse('2026-12-13T12:00:00Z')
    expect(parseRetryAfter('Sun, 13 Dec 2026 12:00:20 GMT', now)).toBe(20000)
    expect(parseRetryAfter('Sun, 13 Dec 2026 11:00:00 GMT', now)).toBe(0)
    expect(parseRetryAfter(null, 0)).toBeNull()
    expect(parseRetryAfter('soon', 0)).toBeNull()
  })
  it('Start: grace, refusal, fill, confirm open seats as bots', () => {
    expect(lobbyStartButton(L([[1], [0]], { start_in: 1.2 }), false)).toMatchObject({ enabled: false, label: 'Start (2)' })
    expect(lobbyStartButton(L([[1], [1]], { refusal: 'Teams must be even: add a bot to T1.' }), false))
      .toMatchObject({ enabled: false, note: 'Teams must be even: add a bot to T1.' })
    expect(lobbyStartButton(L([[1, 1, 1], [1, 0, 0]], { fill: true }), false)).toMatchObject({ enabled: true, label: 'Fill with bots', confirm: false })
    const fos = L([[1], [0]], {}, { bots: 'fill_on_start' })
    expect(botsAtStart(fos)).toBe(1)
    expect(lobbyStartButton(fos, false)).toMatchObject({ enabled: true, label: 'Start', confirm: true })
    expect(lobbyStartButton(fos, true)).toMatchObject({ label: 'Start with 1 bot?', confirm: false })
    expect(lobbyStartButton(L([[1, 0, 0]], {}, { bots: 'fill_on_start' }), true).label).toBe('Start with 2 bots?')
    // seat layouts: open seats just don't play, no confirm
    expect(lobbyStartButton(L([[1], [0]]), false)).toMatchObject({ label: 'Start', confirm: false })
    expect(lobbyStartButton(L([[1], [1]], { state: 'starting' }), false)).toMatchObject({ enabled: false, label: 'Starting…' })
  })
  it('Start: Watch bots when the creator stood up in a watch_bots lobby (Castle balance round 2)', () => {
    const empty = L([[0], [0]], { watch_bots: true, you: { host: true, seated: false } }, { bots: 'fill_on_start', watch_bots: true })
    expect(lobbyStartButton(empty, false)).toMatchObject({ enabled: true, label: 'Watch bots', confirm: false })
    // the server's refusal wins (not the creator, no watchers...): greyed with its text
    const refused = L([[0], [0]], { refusal: 'Every seat is empty: sit down first.' }, { bots: 'fill_on_start', watch_bots: true })
    expect(lobbyStartButton(refused, false)).toMatchObject({ enabled: false, note: 'Every seat is empty: sit down first.' })
    expect(lobbyTeamHint(empty)).toBe('')
    // the Castle seat grid (feedback 2026-12-19 step 3): only the placed bots play; an empty side is the server's refusal
    const grid = L([[2], [2]], { watch_bots: true, you: { host: true, seated: false } }, { bots: 'seat', watch_bots: true })
    expect(lobbyStartButton(grid, false)).toMatchObject({ enabled: true, label: 'Watch bots',
      note: 'Nobody is seated: the bots you placed play and you watch.' })
    const oneSide = L([[2], [0]], { refusal: 'Put a player or a bot on T1.' }, { bots: 'seat', watch_bots: true })
    expect(lobbyStartButton(oneSide, false)).toMatchObject({ enabled: false, note: 'Put a player or a bot on T1.' })
  })
  it('team hint: different humans per side, non-blocking text', () => {
    expect(lobbyTeamHint(L([[1, 1, 1], [2, 2, 2]]))).toBe("3 humans vs 3 bots: the bots' side is weaker.")
    expect(lobbyTeamHint(L([[1, 1, 2], [1, 2, 2]]))).toBe('2 humans + 1 bot vs 1 human + 2 bots: T1 (more bots) is weaker.')
    // Of Fire and Fang 4b live check: one bot on the Vampires side is a side, not "0" (bots count)
    expect(lobbyTeamHint(L([[1, 0, 0, 0, 0, 0], [2, 0, 0, 0, 0, 0]]))).toBe("1 human vs 1 bot: the bots' side is weaker.")
    expect(lobbyTeamHint(L([[1, 0, 0], [0, 0, 0]]))).toBe("1 human vs 0: the bots' side is weaker.")
    expect(lobbyTeamHint(L([[1, 2], [1, 2]]))).toBe('')
    expect(lobbyTeamHint(L([[1], [0]]))).toBe('') // Checkers 1v1: you vs the bot is no "weaker side"
    expect(lobbyTeamHint(L([[1], [2]]))).toBe('')
    expect(lobbyTeamHint(L([[1, 1, 1, 0]]))).toBe('')
    expect(lobbyTeamHint(L([[1, 1], [0, 0]], { fill: true }))).toBe('')
  })
  it('bots stepper max follows the server limit (Bling: 8 - humans)', () => {
    expect(botsStepper(L([[1, 1, 1, 1, 1, 0, 0, 0]], { bots: 2, bots_limit: 3 }, { bots: 'count' }))).toEqual({ value: 2, min: 0, max: 3 })
  })
  it('lobby row label', () => {
    expect(lobbyRowLabel({ state: 'open', players: { count: 1, max: 2 } })).toBe('Lobby 1/2')
    expect(lobbyRowLabel({ state: 'starting', players: { count: 2, max: 2 } })).toBe('Starting…')
  })
})

describe('Of Fire and Fang lobby hint (step 6 round 3)', () => {
  const F = (humans: number[][], skill?: string) => L(humans, { game_id: '14', game_name: 'Of Fire and Fang', settings: skill ? { bot_skill: skill } : {} }, { teams: ['Humans', 'Vampires'] })
  it('fires on the live lobby payload (registry.lobby_view shape: game_id is the app id, live FAIL 2026-12-18)', () => {
    const live = {
      lobby_id: '6f1c2a4e-0b7d-4a43-9d55-2f0e6c1b9a11', game_id: '14', game_name: 'Of Fire and Fang', state: 'open',
      settings: { speed: 'fast', bot_skill: 'normal' }, watchers_allowed: true,
      layout: { teams: ['Humans', 'Vampires'], per_team: [6, 6], seats: 12, bots: 'seat', bots_max: 11, min_humans: 1,
        even_teams: false, fill_button: false, auto_start_when_full: false, watch_bots: false },
      watch_bots: false,
      seats: [0, 1].map((t) => Array.from({ length: 6 }, (_, i) => ({ team: t, seat: i,
        name: t === 0 && i === 0 ? 'Bot' : t === 1 && i === 0 ? 'brian' : null, host: t === 1 && i === 0, bot: t === 0 && i === 0,
        you: t === 1 && i === 0 }))),
      standing: [], bots: 1, bots_limit: 11, host: 'brian', you: { host: true, seated: true }, start_in: 0,
      refusal: null, fill: false, full: false, message: null,
    } as unknown as LobbyInfo
    expect(lobbyGameHint(live)).toBe(FANG_TURTLE_HINT)
    expect(lobbyGameHint({ ...live, settings: { speed: 'fast', bot_skill: 'easy' } })).toBe('')
  })
  it('a vampire player against bot humans at Normal or Hard is told the bots turtle', () => {
    expect(lobbyGameHint(F([[2, 0], [1, 0]], 'normal'))).toBe(FANG_TURTLE_HINT)
    expect(lobbyGameHint(F([[0, 0], [1, 1]]))).toBe(FANG_TURTLE_HINT) // default skill is normal
    expect(lobbyGameHint(F([[2, 2], [1, 2]], 'hard'))).toBe(FANG_TURTLE_HINT)
  })
  it('no hint at Easy, with a human on the Humans side, without a vampire player, or in other games', () => {
    expect(lobbyGameHint(F([[2, 0], [1, 0]], 'easy'))).toBe('')
    expect(lobbyGameHint(F([[1, 0], [1, 0]], 'normal'))).toBe('')
    expect(lobbyGameHint(F([[1, 0], [2, 0]], 'normal'))).toBe('')
    expect(lobbyGameHint(L([[2, 0], [1, 0]], { settings: { bot_skill: 'normal' } }, { teams: ['Humans', 'Vampires'] }))).toBe('')
  })
})
