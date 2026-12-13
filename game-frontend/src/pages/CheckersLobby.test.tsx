import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { lobbyModel } from '../game/lobby'
import type { LobbyView } from '../game/protocol'
import { CheckersLobby } from './CheckersLobby'

const noop = () => {}
const hostLobby: LobbyView = { seats: { black: { name: 'Ann', you: true, host: true }, red: null }, host: true, startIn: 0 }

function render(lobby: LobbyView, role: 'player' | 'watcher', waitMs = 0, confirming = false) {
  return renderToStaticMarkup(
    <CheckersLobby model={lobbyModel(lobby, role)} waitMs={waitMs} confirming={confirming}
      onSide={noop} onStart={noop} onBack={noop} />,
  )
}

describe('CheckersLobby', () => {
  it('host: seats, crown, open seat, Start; no board in the lobby', () => {
    const html = render(hostLobby, 'player')
    expect(html).toContain('Ann 👑 (you)')
    expect(html).toContain('Open (a bot if you start)')
    expect(html).toContain('Start game')
    expect(html).toContain('Sit here')
    expect(html).not.toContain('<canvas')
  })
  it('host during the grace: Start greyed out with the countdown', () => {
    const html = render(hostLobby, 'player', 2000)
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Start game \(2\)<\/button>/)
  })
  it('host confirming: "Start with 1 bot?" and a way back', () => {
    const html = render(hostLobby, 'player', 0, true)
    expect(html).toContain('Start with 1 bot?')
    expect(html).toContain('Wait for a player')
  })
  it('non-host: no Start, waits for the host', () => {
    const html = render({ seats: { black: { name: 'Ann', you: false, host: true }, red: { name: 'Bo', you: true, host: false } },
      host: false, startIn: 0 }, 'player')
    expect(html).not.toContain('Start game')
    expect(html).toContain('Waiting for the host to start')
    expect(html).toContain('Bo (you)')
    expect(html).not.toContain('Sit here')
  })
  it('watcher: read-only (no Start, no Sit here)', () => {
    const html = render({ ...hostLobby, host: false, seats: { black: { name: 'Ann', you: false, host: true }, red: null } }, 'watcher')
    expect(html).not.toContain('Start game')
    expect(html).not.toContain('Sit here')
    expect(html).toContain('You&#x27;re watching')
    expect(html).toContain('>Open<')
  })
  it('names are text, never markup', () => {
    const html = render({ ...hostLobby, seats: { black: { name: '<img src=x>', you: true, host: true }, red: null } }, 'player')
    expect(html).not.toContain('<img')
  })
  it('no share or invite control for host, guest or watcher (owner rule: sharing is the launcher only)', () => {
    const guest: LobbyView = { seats: { black: { name: 'Ann', you: false, host: true }, red: { name: 'Bo', you: true, host: false } },
      host: false, startIn: 0 }
    for (const html of [render(hostLobby, 'player'), render(hostLobby, 'player', 0, true), render(guest, 'player'),
      render({ ...hostLobby, host: false }, 'watcher')]) {
      expect(html).not.toMatch(/invite|share|copy link|link copied/i)
    }
  })
})
