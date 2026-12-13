import { afterEach, describe, expect, it, vi } from 'vitest'
import { chipText, countdown, isPointerClick, lobbyModel, screenFor, startButton, startClick, waitingNote } from './lobby'
import type { LobbyView } from './protocol'

const host: LobbyView = { seats: { black: { name: 'A', you: true, host: true }, red: null }, host: true, startIn: 0 }
const full: LobbyView = { ...host, seats: { black: host.seats.black, red: { name: 'B', you: false, host: false } } }
const asB: LobbyView = { seats: { black: { name: 'A', you: false, host: true }, red: { name: 'B', you: true, host: false } },
  host: false, startIn: 0 }

describe('lobbyModel', () => {
  it('host on Black, Red open: open seat counted, may sit on the open side', () => {
    const m = lobbyModel(host, 'player')
    expect(m.isHost).toBe(true)
    expect(m.open).toBe(1)
    expect(m.sides.map((s) => s.color)).toEqual(['black', 'red'])
    expect(m.sides[0].player).toEqual({ name: 'A', you: true, host: true })
    expect(m.sides[1].player).toBeNull()
    expect(m.sides.map((s) => s.canSit)).toEqual([false, true])
  })
  it('non-host is not host; nobody may sit on a taken seat', () => {
    const m = lobbyModel(asB, 'player')
    expect(m.isHost).toBe(false)
    expect(m.open).toBe(0)
    expect(m.sides.every((s) => !s.canSit)).toBe(true)
    expect(waitingNote(m)).toBe('Waiting for the host to start…')
  })
  it('watchers see the lobby read-only, even if a host flag came through', () => {
    const m = lobbyModel({ ...host, host: true, seats: { black: { name: 'A', you: false, host: true }, red: null } }, 'watcher')
    expect(m.isHost).toBe(false)
    expect(m.watcher).toBe(true)
    expect(m.sides.every((s) => !s.canSit)).toBe(true)
    expect(waitingNote(m)).toMatch(/watching/)
  })
  it('missing lobby block: two open seats, no host', () => {
    const m = lobbyModel(null, 'player')
    expect(m.open).toBe(2)
    expect(m.isHost).toBe(false)
  })
  it('chips: crown for the host, (you) for you', () => {
    expect(chipText({ name: 'A', you: true, host: true })).toBe('A 👑 (you)')
    expect(chipText({ name: 'B', you: false, host: false })).toBe('B')
  })
})

describe('startButton', () => {
  const open = lobbyModel(host, 'player')
  const both = lobbyModel(full, 'player')
  it('greyed out with a countdown during the start grace', () => {
    const b = startButton(open, 2100, false)
    expect(b.enabled).toBe(false)
    expect(b.label).toBe('Start game (3)')
    expect(startButton(open, 400, false).label).toBe('Start game (1)')
  })
  it('both seats taken: Start game, one click', () => {
    const b = startButton(both, 0, false)
    expect(b).toMatchObject({ enabled: true, label: 'Start game', confirm: false })
    expect(startClick(b, { detail: 1 })).toBe('send')
  })
  it('open seat: first click asks "Start with 1 bot?", second click starts', () => {
    const first = startButton(open, 0, false)
    expect(first).toMatchObject({ enabled: true, label: 'Start game', confirm: true })
    expect(startClick(first, { detail: 1 })).toBe('confirm')
    const second = startButton(open, 0, true)
    expect(second.label).toBe('Start with 1 bot?')
    expect(startClick(second, { detail: 1 })).toBe('send')
  })
  it('a pending confirm does not matter once the seat is filled', () => {
    expect(startButton(both, 0, true).label).toBe('Start game')
  })
  it('only a real pointer click starts: keyboard (detail 0) and disabled buttons are ignored', () => {
    expect(isPointerClick({ detail: 0 })).toBe(false)
    expect(isPointerClick({})).toBe(false)
    expect(startClick(startButton(both, 0, false), { detail: 0 })).toBe('ignore')
    expect(startClick(startButton(both, 1500, false), { detail: 1 })).toBe('ignore')
  })
})

describe('screenFor', () => {
  it('lobby until Start, then the board (also once ended)', () => {
    expect(screenFor({ phase: 'lobby' })).toBe('lobby')
    expect(screenFor({ phase: 'playing' })).toBe('board')
    expect(screenFor({ phase: 'ended' })).toBe('board')
  })
})

describe('countdown', () => {
  afterEach(() => vi.useRealTimers())

  it('ticks about once a second until the grace is over, then leaves no timer', () => {
    vi.useFakeTimers()
    const t0 = Date.now()
    const ticks: number[] = []
    countdown(t0 + 2500, () => Date.now(), () => ticks.push(Date.now() - t0))
    vi.advanceTimersByTime(5000)
    expect(ticks.length).toBe(3)
    expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(2500)
    expect(vi.getTimerCount()).toBe(0)
  })
  it('stop (unmount) clears the pending timer', () => {
    vi.useFakeTimers()
    const onTick = vi.fn()
    const stop = countdown(Date.now() + 3000, () => Date.now(), onTick)
    expect(vi.getTimerCount()).toBe(1)
    stop()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(5000)
    expect(onTick).not.toHaveBeenCalled()
  })
  it('nothing scheduled when Start is already allowed', () => {
    vi.useFakeTimers()
    countdown(Date.now() - 1, () => Date.now(), () => {})
    expect(vi.getTimerCount()).toBe(0)
  })
})
