// What the Tender's page needs on top of one creature alone (docs/art/nexin-siege.md "Bug Hunt", step A8): the others it
// mends, and the pack of 15 in which it must be found at a glance. Four packs of three draw calls, as in the game.
import type * as THREE from 'three'
import { CreaturePack, loadMoundjaw, loadPlateback, loadScuttler, loadSlinger, type CreatureArt } from './siegeCreaturePack'
import { MEND_AT } from './siegeTender'
import { drive, packPlace, spread, type Mover } from './siegeNestScript'

/** the ones it goes round to: where they stand, where they face, how near it comes (m from middle to middle) */
export const HURT = [{ kind: 'slinger', x: -2.1, z: 3.1, a: 0.9, near: MEND_AT.slinger }, { kind: 'moundjaw', x: 1.9, z: 2.7, a: -0.7, near: MEND_AT.moundjaw }, { kind: 'scuttler', x: 0.1, z: 5.2, a: 2.4, near: MEND_AT.scuttler }, { kind: 'plateback', x: 4.2, z: 5.0, a: 2.2, near: MEND_AT.plateback }] as const
/** s with each, and of those s on its way, the rest it mends */
export const TEND_S = 6.4, WALK_S = 2.2
/** 15 of them: one Tender, three Slingers, a Moundjaw, a Plateback, nine Scuttlers */
export const CROWD = ['tender', 'slinger', 'slinger', 'slinger', 'moundjaw', 'plateback', ...Array.from({ length: 9 }, () => 'scuttler')] as readonly string[]
/** the Tender's own place in the crowd: it changes, so it isn't always the one in the middle */
export const placeOf = (i: number): number => (i * 7 + 4) % CROWD.length

/** Which one it is with at `t`, and how long already. */
export function tending(t: number): { n: number; u: number } { const n = Math.floor(t / TEND_S); return { n, u: t - n * TEND_S } }
/** where it stands to mend the n-th, and toward what it turns; each time from another side */
export function besideHurt(n: number): { x: number; z: number; a: number } { const q = HURT[n % HURT.length], w = n * 1.9 + 0.8; return { x: q.x - Math.sin(w) * q.near, z: q.z - Math.cos(w) * q.near, a: w } }

export class TendCast {
  private arts: CreatureArt[] = []; private packs = new Map<string, CreaturePack>()
  private movers: Mover[] = CROWD.map(() => ({ x: 0, z: 0, vx: 0, vz: 0, face: 0 }))
  async load(root: THREE.Object3D, far: boolean): Promise<void> {
    const all = await Promise.all([loadScuttler(), loadSlinger(), loadMoundjaw(), loadPlateback()]); this.arts = all
    for (const [i, k] of ['scuttler', 'slinger', 'moundjaw', 'plateback'].entries()) { const p = new CreaturePack(all[i]); if (far) p.nearMost = 0; p.warm(4); root.add(p.root); this.packs.set(k, p) }
  }
  clear(): void { for (const p of this.packs.values()) p.clear(); this.movers.forEach((m, i) => { const g = packPlace(placeOf(i), 0); Object.assign(m, { x: g.x, z: g.z, vx: 0, vz: 0, face: i }) }) }
  /** the four that wait, standing where they are */
  wait(): void { for (const [i, h] of HURT.entries()) this.packs.get(h.kind)?.set(`h${i}`, { x: h.x, y: h.z, vx: 0, vy: 0, a: Math.PI / 2 - h.a }) }
  /** the crowd moves on; answers the Tender's place */
  crowd(t: number, dt: number): Mover {
    this.movers.forEach((m, i) => { const g = packPlace(placeOf(i), t); drive(m, dt, g.x * 1.15, g.z * 1.25, Math.min(3.4, g.top), true) }); spread(this.movers, dt); spread(this.movers, dt)
    CROWD.forEach((k, i) => { const m = this.movers[i]; if (i) this.packs.get(k)?.set(`c${i}`, { x: m.x, y: m.z, vx: m.vx, vy: m.vz, a: Math.PI / 2 - m.face }) }); return this.movers[0]
  }
  /** the middle of the crowd: what the camera looks at */
  middle(): { x: number; z: number } { let x = 0, z = 0; for (const m of this.movers) { x += m.x / CROWD.length; z += m.z / CROWD.length } return { x, z } }
  update(dt: number): void { for (const p of this.packs.values()) p.update(dt) }
  dispose(): void { for (const p of this.packs.values()) p.dispose(); for (const a of this.arts) { for (const g of [a.near, a.far, a.shadow]) g.dispose(); a.map.dispose(); a.normal.dispose() } }
}
