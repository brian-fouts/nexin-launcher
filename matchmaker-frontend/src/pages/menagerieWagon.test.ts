import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { ALL, FIRST, PLAYER_COLORS, VEHICLES, WAGON, buttons, startCreature, wagonHeading } from './menagerieLogic'
import { WagonActor } from './menagerieWagon'
import { WAGON_CLIPS, WAGON_HEIGHT, WAGON_LENGTH, WAGON_RIG, stretched } from '../castle/catapultWagonLogic'
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from 'node:fs'

// a wagon without its kit (no WebGL, no .glb in tests): the fleet draws nothing, the actor's state still runs
const make = () => new (WagonActor as unknown as new (at: THREE.Vector3, c: string) => WagonActor)(new THREE.Vector3(9, 0, 0), PLAYER_COLORS[1])

describe('Menagerie: Castle Squabble art (owner 2026-12-10)', () => {
  it('the wagon is longer than the kit, same height (owner: "id make it longer"), like Castle Squabble\'s', () => {
    expect(WAGON_LENGTH).toBeGreaterThanOrEqual(1.3)
    expect(WAGON_HEIGHT).toBe(44)
    expect(stretched(-0.62)).toBeCloseTo(-0.62 * WAGON_LENGTH)
  })
  it('lists the Catapult Wagon and Erika as Castle Squabble units', () => {
    const wagon = ALL.find((c) => c.id === 'catapult-wagon')!
    expect(VEHICLES).toContain(wagon)
    expect(wagon).toMatchObject({ vehicle: 'wagon', colors: true, role: 'Castle Squabble: Catapult Wagon' })
    const archer = ALL.find((c) => c.id === 'archer')!
    expect(archer.model).toBe('archer')
    expect(archer.role).toContain('Castle Squabble: Archer') // the bowman unit (the `archer` unit is the centaur)
  })
  it('the wagon gets the same buttons as the others: walk, stand still, attack, hit, die (its four clips)', () => {
    const a = make()
    const b = buttons(a.gaits, a.actions, VEHICLES[0].labels)
    expect(b.map((x) => x.label)).toEqual(['Walk', 'Stand still', 'Throw boulder', 'Hit', 'Die'])
    expect(WAGON_CLIPS).toEqual(['move', 'attack', 'hit', 'die'])
  })
  it('?pick=<id> opens the page on that creature (review links), anything else on the first', () => {
    expect(startCreature('?pick=catapult-wagon').id).toBe('catapult-wagon')
    expect(startCreature('?pick=archer&detail=low').id).toBe('archer')
    expect(startCreature('?pick=nope')).toBe(FIRST)
    expect(startCreature('')).toBe(FIRST)
  })
  it('player colours are the arcade palette (10, unique)', () => {
    expect(PLAYER_COLORS).toHaveLength(10)
    expect(new Set(PLAYER_COLORS).size).toBe(10)
    for (const c of PLAYER_COLORS) expect(c).toMatch(/^#[0-9a-f]{6}$/)
  })
  it('the wagon is drawn at the game scale (a grunt is 80 units, 1.8 m) and rolls at its game speed', () => {
    expect(WAGON.metres * 80).toBeCloseTo(1.8)
    expect(WAGON.speed / WAGON.metres).toBeCloseTo(45) // castle.py UNITS catapult speed
    expect(WAGON_HEIGHT * WAGON.metres).toBeGreaterThan(0.8)
  })
  it('headings: the Menagerie faces +z at 0; the game measures from +x', () => {
    expect(wagonHeading(0)).toBeCloseTo(Math.PI / 2)
    expect(wagonHeading(Math.PI / 2)).toBeCloseTo(0)
  })
  it('walks along its heading, dies (refusing moves), and stands again', async () => {
    vi.useFakeTimers()
    const a = make()
    const seen: string[] = []
    a.on('death', () => seen.push('death'))
    a.on('actionStart', (e) => seen.push('start ' + e.name))
    a.on('actionEnd', (e) => seen.push('end ' + e.name))
    a.move({ speed: WAGON.speed, heading: 0 })
    a.update(1)
    expect(a.position.z).toBeCloseTo(WAGON.speed)
    const hit = a.play('hit')
    await vi.runAllTimersAsync()
    expect(await hit).toBe('done')
    const throwIt = a.play('attack')
    await vi.runAllTimersAsync()
    expect(await throwIt).toBe('done')
    expect(await a.play('die')).toBe('done')
    expect(await a.play('attack')).toBe('refused')
    const z = a.position.z
    a.move({ speed: 1, heading: 0 })
    a.update(1)
    expect(a.position.z).toBe(z) // a wreck doesn't roll
    expect(await a.play('stand')).toBe('done')
    a.move({ speed: 1, heading: 0 })
    a.update(1)
    expect(a.position.z).toBeCloseTo(z + 1)
    expect(seen).toEqual(['start hit', 'end hit', 'start attack', 'end attack', 'death'])
    vi.useRealTimers()
  })
})

describe("Menagerie: the wagon in the game's light (owner 2026-12-11)", () => {
  it('the Menagerie lights its scene with WAGON_RIG, the rig the game draws its wagons under (they cannot drift)', () => {
    const src = readFileSync(new URL('./menagerieScene.ts', import.meta.url), 'utf8') as string
    expect(src).toContain('new THREE.DirectionalLight(WAGON_RIG.sun.color, WAGON_RIG.sun.intensity)')
    expect(src).toContain('new THREE.HemisphereLight(WAGON_RIG.sky.color, WAGON_RIG.sky.ground, WAGON_RIG.sky.intensity)')
    expect(src).not.toMatch(/toneMappingExposure/) // three's default, 1
    expect(WAGON_RIG.exposure).toBe(1)
  })
})
