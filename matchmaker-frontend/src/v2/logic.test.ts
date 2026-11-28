import { describe, expect, it } from 'vitest'
import type { SessionInfo } from './api'
import { aliasError, defaultSettings, sessionButtons, settingsError } from './logic'

const s = (actions: Partial<SessionInfo['actions']>): SessionInfo => ({
  session_id: 's', state: 'in_progress', settings: {}, players: { count: 1, max: 2 }, watchers: { count: 0, max: 10 },
  watchers_allowed: true, actions: { resume: false, join: false, watch: false, full: false, ...actions },
})
const kinds = (r: ReturnType<typeof sessionButtons>) => r.buttons.map((b) => `${b.kind}${b.disabled ? '(off)' : ''}`)

describe('sessionButtons', () => {
  it('free seat: Join + Watch', () => {
    expect(kinds(sessionButtons(s({ join: true, watch: true }), true, 'creatable'))).toEqual(['join', 'watch'])
  })
  it('rostered player who left: Resume', () => {
    const r = sessionButtons(s({ resume: true, watch: true }), true, 'creatable')
    expect(kinds(r)).toEqual(['resume', 'watch'])
    expect(r.status).toBeNull()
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
