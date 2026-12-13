import { describe, expect, it } from 'vitest'
import {
  canMove, isSafeRedirect, parseMessage, rematchButton, sideMessage, startMessage, statusText, websocketUrl, type GameView,
} from './protocol'

const base: GameView = {
  role: 'player', me: 'A', myColor: 'black', players: { black: 'A', red: 'B' }, phase: 'playing', lobby: null,
  state: 'in_progress',
  board: [], currentTurn: 'black', mustContinue: null, validMoves: [], result: null, rematch: null, watchers: 0,
}
const loc = { protocol: 'https:', host: 'game.loki-console.com' }

describe('websocketUrl', () => {
  it('uses the ticket and session from the page URL, same origin', () => {
    expect(websocketUrl(loc, new URLSearchParams('ticket=t1&session_id=s1'))).toBe(
      'wss://game.loki-console.com/ws/checkers/?ticket=t1&session_id=s1')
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
    expect(canMove({ ...base, phase: 'lobby' })).toBe(false)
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
  it('lobby messages: side is exactly the colour, start carries nothing else (F2)', () => {
    expect(JSON.parse(sideMessage('red'))).toEqual({ type: 'side', side: 'red' })
    expect(JSON.parse(startMessage())).toEqual({ type: 'start' })
  })
  it('parses a lobby state message', () => {
    const lobby = { seats: { black: { name: 'A', you: true, host: true }, red: null }, host: true, startIn: 2.5 }
    const msg = parseMessage(JSON.stringify({ ...base, type: 'state', phase: 'lobby', lobby }))
    expect(msg?.type === 'state' && msg.phase === 'lobby' && msg.lobby?.startIn).toBe(2.5)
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
})
