// @ts-ignore: Node builtins (vitest runs in Node)
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { checkersSquares, redJumps, type CheckersBoard } from '../../tools/listing-bake/checkers'

// The listing picture bake (tools/listing-bake, docs/tech/game-listing-pictures.md L3/P3): only code and spec JSON live
// there; models, textures, HDRIs and raw renders stay where they are (private art, the bake's env, /tmp).
const TOOL = new URL('../../tools/listing-bake/', import.meta.url).pathname
const CODE = /\.(ts|py|sh|html|json)$/

function files(dir: string, rel = ''): string[] {
  return (readdirSync(dir + rel) as string[]).filter((f) => f !== '__pycache__').flatMap((f) => // (gitignored)
    statSync(dir + rel + f).isDirectory() ? files(dir, `${rel}${f}/`) : [rel + f])
}

describe('listing bake tool', () => {
  it('holds only code and spec JSON (no models, textures, HDRIs or renders)', () => {
    const all = files(TOOL)
    expect(all).toContain('bake.ts')
    expect(all.filter((f) => !CODE.test(f))).toEqual([])
    for (const f of all) expect(statSync(TOOL + f).size, f).toBeLessThan(64 * 1024)
  })

  it('bakes every mapped game from the spec, with the same alt text', async () => {
    const spec = JSON.parse(readFileSync(TOOL + 'specs/pictures.json', 'utf8') as string) as
      { pictures: Record<string, { game: string; alt: string; seed: number }> }
    const { LISTING } = await import('./listingArt')
    for (const [slug, p] of Object.entries(spec.pictures)) {
      expect(Number.isInteger(p.seed), slug).toBe(true) // fixed seeds: a rebake gives the same picture (P3)
      if (LISTING[p.game]) expect(LISTING[p.game], slug).toEqual({ file: slug, alt: p.alt })
    }
  })

  it('the Checkers picture is a legal position: brief 5 (3x3, dark corners and centre, red bottom-left, black centre, red to jump)', () => {
    const spec = JSON.parse(readFileSync(TOOL + 'specs/pictures.json', 'utf8') as string) as { pictures: Record<string, { board: CheckersBoard }> }
    const b = spec.pictures.checkers.board
    const sq = checkersSquares(b)
    expect(sq.filter((s) => s.dark).map((s) => [s.row, s.col])).toEqual([[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]])
    expect(sq.filter((s) => s.piece)).toEqual([{ row: 0, col: 0, dark: true, piece: 'red' }, { row: 1, col: 1, dark: true, piece: 'black' }])
    expect(redJumps(b)).toEqual([[[0, 0], [1, 1], [2, 2]]])
    // illegal positions are refused
    expect(() => checkersSquares({ red: [[0, 1]], black: [] })).toThrow(/light square/)
    expect(() => checkersSquares({ red: [[0, 0]], black: [[0, 0]] })).toThrow(/two pieces/)
    expect(() => checkersSquares({ red: [[0, 0], [2, 2]], black: [[1, 1]] })).toThrow(/1 or 2/)
    expect(() => checkersSquares({ red: [[3, 1]], black: [] })).toThrow(/off the board/)
  })

  it('Ice Shenanigans is the starfish scene: fixed seed, the pose as bone aims, built by starfish.ts (icon plan step 3)', () => {
    const spec = JSON.parse(readFileSync(TOOL + 'specs/pictures.json', 'utf8') as string) as
      { pictures: Record<string, { kind: string; seed: number; alt: string; pose: Record<string, number[]> }> }
    const p = spec.pictures['ice-shenanigans']
    expect([p.kind, p.seed, p.alt]).toEqual(['scene', 37, 'Goblin face-down in a snowbank'])
    for (const b of ['LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot', 'Neck']) {
      expect(p.pose[b], b).toHaveLength(3)
      expect(Math.hypot(...p.pose[b]), b).toBeGreaterThan(0.5) // a direction, not a zero vector
    }
    expect(p.pose.LeftArm[0]).toBeCloseTo(-p.pose.RightArm[0]) // the X is symmetric in the arms
    const bake = readFileSync(TOOL + 'bake.ts', 'utf8') as string
    expect(bake).toMatch(/'ice-shenanigans': \(cam\) => starfishScene\(/)
    expect(readFileSync(TOOL + 'batchc.ts', 'utf8') as string).not.toMatch(/skatesScene|'ice-shenanigans'/)
    expect(readFileSync(TOOL + 'starfish.ts', 'utf8') as string).toMatch(/\/art\/characters\/game\/goblin\.glb/) // the game's goblin, read in place
  })

  it('Of Fire and Fang lights the vampire with a moon shaft of its own: pale face and hands at 96 px, nothing else (4b)', () => {
    type Shaft = { color: string; intensity: number; angle: number; distance: number; aim: number; az: number; el: number }
    const spec = JSON.parse(readFileSync(TOOL + 'specs/pictures.json', 'utf8') as string) as
      { pictures: Record<string, { vampire: { at: number[] }; hero: { at: number[] }; torch: number[]; vignette: number; vampireMoon: Shaft }> }
    const p = spec.pictures['of-fire-and-fang'], v = p.vampireMoon
    expect(v.angle).toBeLessThanOrEqual(8) // a tight cone: the hero, torch and palisade stay in their own light
    expect(v.aim).toBeGreaterThan(1) // aimed at his chest and face, not his feet
    expect(v.aim).toBeLessThan(1.9)
    expect(v.el).toBeGreaterThan(15) // from above, as the moon
    expect(Math.hypot(p.hero.at[0] - p.vampire.at[0], p.hero.at[2] - p.vampire.at[2])).toBeGreaterThan(v.distance * Math.tan(v.angle * Math.PI / 180) * 3)
    expect(p.vignette).toBe(0.9) // the corners stay as baked
    const fang = readFileSync(TOOL + 'fang.ts', 'utf8') as string
    expect(fang).toMatch(/new THREE\.SpotLight\(v\.color, v\.intensity, v\.distance \+ 1\.2,/) // its reach ends just past him: no ground pool
  })

  it('the bake page is not a build input (vite builds only the app index.html)', () => {
    const cfg = readFileSync(new URL('../../vite.config.ts', import.meta.url).pathname, 'utf8') as string
    expect(cfg).not.toMatch(/listing-bake/)
    expect(cfg).not.toMatch(/rollupOptions[\s\S]*input/)
  })
})
