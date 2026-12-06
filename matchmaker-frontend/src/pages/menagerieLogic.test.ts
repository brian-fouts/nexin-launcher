import { describe, expect, it } from 'vitest'
import { ALL, MONSTERS, buttons, defaultGait, label, startDetail } from './menagerieLogic'

describe('menagerie', () => {
  it('lists the Tower Defense monsters first, as real animals', () => {
    expect(MONSTERS.map((m) => m.id)).toEqual(['grunt', 'runner', 'swarm', 'brute'])
    expect(MONSTERS.map((m) => m.species)).toEqual(['boar', 'wolf', 'rat', 'bear'])
    expect(ALL[0]).toBe(MONSTERS[0])
  })
  it('has unique ids', () => {
    expect(new Set(ALL.map((c) => c.id)).size).toBe(ALL.length)
  })
  it('walk comes first and is the default; Die is last and called Die', () => {
    const b = buttons(['trot', 'walk', 'gallop'], ['idle', 'jump', 'death', 'attack', 'howl'])
    expect(b[0]).toEqual({ kind: 'gait', verb: 'walk', label: 'Walk' })
    expect(b.find((x) => x.kind === 'still')).toBeTruthy()
    expect(b[b.length - 1]).toEqual({ kind: 'action', verb: 'death', label: 'Die' })
    expect(b.map((x) => x.verb)).not.toContain('idle')
    expect(b.map((x) => x.label)).toContain('Howl')
    expect(defaultGait(['trot', 'walk'])).toBe('walk')
    expect(defaultGait(['crawl', 'hop'])).toBe('crawl')
  })
  it('names verbs for people', () => {
    expect(label('standup')).toBe('Stand up (hind legs)')
    expect(label('eat')).toBe('Eat')
  })
  it('detail comes from the address, high by default', () => {
    expect(startDetail('')).toBe('high')
    expect(startDetail('?detail=low')).toBe('low')
    expect(startDetail('?detail=ultra')).toBe('high')
  })
})
