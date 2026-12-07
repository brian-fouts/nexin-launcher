import { describe, expect, it } from 'vitest'
import { allowed, cacheMode, gameOrigins, preloadGames } from './preload'

describe('preloader', () => {
  it('finds the sibling games on the real site only', () => {
    expect(gameOrigins({ protocol: 'https:', hostname: 'matchmaker.loki-console.com' })).toContain('https://towerdefense.loki-console.com')
    expect(gameOrigins({ protocol: 'http:', hostname: 'localhost' })).toEqual([])
  })
  it('preloads each game from its own host (no shared arcade host)', () => {
    const origins = gameOrigins({ protocol: 'https:', hostname: 'matchmaker.loki-console.com' })
    for (const g of ['bounty-hunters', 'chonk-sticks', 'castle-squabble', 'bling-my-grunt', 'ice-shenanigans', 'polar-pickup', 'sugar-rush'])
      expect(origins).toContain(`https://${g}.loki-console.com`)
    expect(origins).not.toContain('https://arcade.loki-console.com')
  })
  it('respects Save-Data and slow connections', () => {
    expect(allowed(undefined)).toBe(true)
    expect(allowed({ effectiveType: '4g' })).toBe(true)
    expect(allowed({ saveData: true })).toBe(false)
    expect(allowed({ effectiveType: '2g' })).toBe(false)
  })
  it('revalidates art, trusts hashed bundles', () => {
    expect(cacheMode('/assets/index-abc.js')).toBe('default')
    expect(cacheMode('/textures/grass.jpg')).toBe('no-cache')
  })
  it('fetches every listed file of every game, and survives a game that is down', async () => {
    const asked: string[] = []
    const fake = (async (url: string) => {
      asked.push(url)
      if (url.startsWith('https://down')) throw new Error('offline')
      if (url.endsWith('/preload.json')) return new Response(JSON.stringify({ version: 1, bytes: 30,
        files: [{ url: '/assets/a.js', bytes: 10 }, { url: '/sfx/b.mp3', bytes: 20 }] }))
      return new Response('x')
    }) as typeof fetch
    const seen: number[] = []
    const p = await preloadGames(['https://up.example', 'https://down.example'], (x) => seen.push(x.done), fake)
    expect(p).toMatchObject({ done: 2, total: 2, bytesTotal: 30, finished: true })
    expect(asked).toContain('https://up.example/sfx/b.mp3')
    expect(seen[seen.length - 1]).toBe(2)
  })
})
