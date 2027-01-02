import { describe, expect, it, vi } from 'vitest'
import {
  boardUp, canMove, closeOnPagehide, idleText, isSafeRedirect, parseMessage, rematchButton, screenFor, statusText, websocketUrl,
  type GameView,
} from './protocol'

const base: GameView = {
  role: 'player', me: 'A', myColor: 'black', players: { black: 'A', red: 'B' }, phase: 'playing',
  state: 'in_progress',
  board: [], currentTurn: 'black', mustContinue: null, validMoves: [], result: null, rematch: null, watchers: 0,
}
const loc = { protocol: 'https:', host: 'game.loki-console.com' }

describe('websocketUrl', () => {
  it('uses the ticket and session from the page URL, same origin', () => {
    expect(websocketUrl(loc, new URLSearchParams('ticket=t1&session_id=s1'))).toBe(
      'wss://game.loki-console.com/ws/checkers/?ticket=t1&session_id=s1')
  })
  it('goes to the server that holds this game (?p=), and ignores anything that is not an address', () => {
    expect(websocketUrl(loc, new URLSearchParams('ticket=t&session_id=s&p=10-42-1-5'))).toBe(
      'wss://game.loki-console.com/p/10-42-1-5/ws/checkers/?ticket=t&session_id=s')
    for (const p of ['../x', '10-42-1', 'evil.example', '10-42-1-5/..'])
      expect(websocketUrl(loc, new URLSearchParams({ ticket: 't', p }))).toBe(
        'wss://game.loki-console.com/ws/checkers/?ticket=t')
  })
  it('is null without a ticket (no anonymous play)', () => {
    expect(websocketUrl(loc, new URLSearchParams(''))).toBeNull()
  })
  it('honours an explicit API URL', () => {
    expect(websocketUrl(loc, new URLSearchParams('ticket=t'), 'http://localhost:8001/')).toBe(
      'ws://localhost:8001/ws/checkers/?ticket=t')
  })
})

describe('statusText', () => {
  it('your turn / their turn; never waiting for an opponent (the board shows only after Start)', () => {
    expect(statusText(base)).toBe('Your turn')
    expect(statusText({ ...base, currentTurn: 'red' })).toBe("B's turn")
    expect(statusText({ ...base, players: { black: 'A', red: 'Bot' }, currentTurn: 'red' })).toBe("Bot's turn")
    expect(statusText({ ...base, state: 'waiting' })).not.toMatch(/waiting/i)
    expect(statusText({ ...base, mustContinue: [1, 2] })).toBe('Continue jumping!')
  })
  it('shows the game-over reason; winner sees You won!', () => {
    expect(statusText({ ...base, state: 'complete', result: { reason: 'A won', winner: 'black' } })).toBe('You won!')
    expect(statusText({ ...base, me: 'B', state: 'complete', result: { reason: 'A won', winner: 'black' } })).toBe('A won')
    expect(statusText({ ...base, state: 'complete', result: { reason: 'stalemate', winner: null } })).toBe('stalemate')
  })
  it('watchers see whose move it is', () => {
    expect(statusText({ ...base, role: 'watcher', myColor: null })).toBe('Watching: A (black) to move')
  })
})

describe('canMove', () => {
  it('only the player whose turn it is, while in progress', () => {
    expect(canMove(base)).toBe(true)
    expect(canMove({ ...base, currentTurn: 'red' })).toBe(false)
    expect(canMove({ ...base, role: 'watcher' })).toBe(false)
    expect(canMove({ ...base, state: 'waiting' })).toBe(false)
    expect(canMove({ ...base, phase: 'starting' })).toBe(false)
  })
})

describe('rematchButton', () => {
  const done = { ...base, state: 'complete' as const, result: { reason: 'A won', winner: 'black' } }
  it('propose, then waiting for the proposer and accept for the other player', () => {
    expect(rematchButton(base)).toBeNull()
    expect(rematchButton(done)).toBe('propose')
    expect(rematchButton({ ...done, rematch: { from: 'A', mine: true, expiresAt: 0 } })).toBe('waiting')
    expect(rematchButton({ ...done, rematch: { from: 'A', mine: false, expiresAt: 0 } })).toBe('accept')
    expect(rematchButton({ ...done, role: 'watcher' })).toBeNull()
  })
})

describe('messages and redirects', () => {
  it('parses a starting state message', () => {
    const msg = parseMessage(JSON.stringify({ ...base, type: 'state', phase: 'starting' }))
    expect(msg?.type === 'state' && msg.phase).toBe('starting')
  })
  it('parses server messages, ignores junk', () => {
    expect(parseMessage('{"type":"error","message":"full"}')).toEqual({ type: 'error', message: 'full' })
    expect(parseMessage('nope')).toBeNull()
  })
  it('redirects only to loki-console.com over https', () => {
    expect(isSafeRedirect('https://game.loki-console.com/checkers?ticket=x')).toBe(true)
    expect(isSafeRedirect('https://evil.example.com/')).toBe(false)
    expect(isSafeRedirect('http://game.loki-console.com/')).toBe(false)
    expect(isSafeRedirect('https://loki-console.com.evil.com/')).toBe(false)
  })
  it('follows a rematch to the launcher lobby', () => {
    expect(isSafeRedirect('https://matchmaker.loki-console.com/join/0b6a1f2e-0000-4000-8000-000000000001')).toBe(true)
  })
})

describe('screenFor', () => {
  it('a static Starting... card until everyone is here, then the board; no lobby screen', () => {
    expect(screenFor({ phase: 'starting' })).toBe('starting')
    expect(screenFor({ phase: 'playing' })).toBe('board')
    expect(screenFor({ phase: 'ended' })).toBe('board')
  })
})

describe('closeOnPagehide', () => {
  it('closes the current socket on pagehide and stops listening after unsubscribe', () => {
    const target = new EventTarget()
    const ws = { close: vi.fn() }
    let current: typeof ws | null = ws
    const off = closeOnPagehide(target as unknown as Window, () => current)
    target.dispatchEvent(new Event('pagehide'))
    expect(ws.close).toHaveBeenCalledTimes(1)
    current = null
    target.dispatchEvent(new Event('pagehide'))  // no socket: nothing to close, no error
    current = ws
    off()
    target.dispatchEvent(new Event('pagehide'))
    expect(ws.close).toHaveBeenCalledTimes(1)
  })
})

describe('servers that stop when nobody plays', () => {
  it('says when an idle game ends, and nothing while people play', () => {
    expect(idleText(base)).toBeNull()
    expect(idleText({ ...base, idle: null })).toBeNull()
    expect(idleText({ ...base, idle: 290 })).toBe('Nobody is playing: this game ends in 5 minutes. Click to keep it going.')
    expect(idleText({ ...base, idle: 40, role: 'watcher' })).toBe('Nobody is playing: this game ends in 1 minute.')
    expect(idleText({ ...base, idle: 40, result: { reason: 'A won', winner: 'black' } })).toBeNull()
  })
  it('keeps the board and the result up after the server has gone, not a game that was cut off', () => {
    const over: GameView = { ...base, state: 'complete', phase: 'ended', result: { reason: 'A won', winner: 'black' } }
    expect(boardUp(over, false)).toBe(true)
    expect(boardUp(base, false)).toBe(false)
    expect(boardUp(base, true)).toBe(true)
  })
})
