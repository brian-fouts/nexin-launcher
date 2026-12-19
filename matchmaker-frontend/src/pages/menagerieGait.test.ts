import { describe, expect, it } from 'vitest'
import { clipSpeed, plantedSpeed, slip, type FootSample } from './menagerieGait'
import { DIRECTIONAL_GAITS, gaitAxis } from './menagerieGait'
import * as THREE from 'three'
import { aimDirection, castAim, gripFrame, keepAboveGround, makeArrow, STAFF_REACH } from './menagerieProps'
import { warpRate } from './menagerieCharacter'
import { ARROW_TIMING } from './menagerieProps'
import { ARCHER_WARP } from './menagerieLogic'

/** A foot walking at `v` m/s with a cycle of `T` s: planted (y=0) for 60% of it, sliding back from +L/2 to -L/2. */
function foot(v: number, T: number, phase = 0): FootSample[] {
  const stance = 0.6 * T, L = v * stance
  return Array.from({ length: 61 }, (_, i) => {
    const t = (i / 60) * T, u = ((t / T + phase) % 1) * T
    return u < stance ? { t, y: 0, z: L / 2 - v * u } : { t, y: 0.12 * Math.sin((Math.PI * (u - stance)) / (T - stance)), z: -L / 2 + (L * (u - stance)) / (T - stance) }
  })
}

describe('gait speed from the planted foot', () => {
  it('reads the ground speed of a walk', () => expect(plantedSpeed(foot(1.4, 1.1))).toBeCloseTo(1.4, 2))
  it('a slow shuffle (the zombie) is slower than a brisk walk', () => {
    expect(clipSpeed(foot(0.55, 1.6), foot(0.55, 1.6, 0.5))).toBeCloseTo(0.55, 2)
  })
  it('a foot that never plants says nothing', () => {
    expect(plantedSpeed([{ t: 0, y: 1, z: 0 }, { t: 0.1, y: 1.2, z: -0.1 }, { t: 0.2, y: 1.5, z: -0.2 }], 0.03)).toBeGreaterThanOrEqual(0)
    expect(clipSpeed([], [])).toBe(0)
  })
})

describe('arrow release', () => {
  // Erika's hands in Mixamo "Shooting Arrow" (live archer.glb, 2026-12-19): the hand gap holds at full draw from 2.8 s,
  // the drawing hand flies off the string at ~3.95 s (the gap grows again, both hands start down by 4.1 s)
  it('looses at the end of the full draw, before the hands drop', () => {
    expect(ARROW_TIMING.fullDraw).toBe(2.8)
    expect(ARROW_TIMING.release).toBeGreaterThan(3.9); expect(ARROW_TIMING.release).toBeLessThan(4.05)
  })
})

describe('foot slip', () => {
  it('is zero when the body moves at the planted foot speed', () => expect(slip(foot(1.4, 1.1), 1.4)).toBeCloseTo(0, 6))
  it('grows when the pace is wrong (the old fixed 1.3 m/s on a 0.35 m/s zombie shuffle)', () => {
    expect(slip(foot(0.35, 1.6), 1.3)).toBeGreaterThan(0.5)
  })
})

describe('grip frame', () => {
  // a right fist held out in front, knuckles forward (+z), index knuckle on top
  const wrist = new THREE.Vector3(0, 1, 0), middle = new THREE.Vector3(0, 1, 0.09)
  const index = new THREE.Vector3(0, 1.02, 0.09), pinky = new THREE.Vector3(0, 0.96, 0.09)
  const f = gripFrame(wrist, index, middle, pinky)
  it('a sword held in it points up out of the top of the fist', () => {
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(f.q)
    expect(up.y).toBeGreaterThan(0.99)
  })
  it('its edge (or a barrel) faces where the knuckles point', () => {
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(f.q)
    expect(fwd.z).toBeGreaterThan(0.99)
  })
  it('the grip sits in the palm, between wrist and knuckles', () => {
    expect(f.origin.z).toBeGreaterThan(0.03)
    expect(f.origin.z).toBeLessThan(0.09)
  })
})

describe('staff casting (owner: the staff angles forward as the spell leaves it)', () => {
  it('swings forward through the wind-up, holds at the release, settles back by the end', () => {
    expect(castAim(0, 1, 2.3)).toBe(0)
    expect(castAim(1, 1, 2.3)).toBe(1)
    expect(castAim(1.2, 1, 2.3)).toBe(1)
    expect(castAim(2.3, 1, 2.3)).toBeCloseTo(0, 5)
    expect(castAim(0.5, 1, 2.3)).toBeGreaterThan(0)
  })
  it('a bolt is aimed forward and up, a ring forward and down at the ground', () => {
    const f = new THREE.Vector3(0, 0, 1)
    const bolt = aimDirection(f, 'bolt'), ring = aimDirection(f, 'ring')
    expect(bolt.z).toBeGreaterThan(0.6); expect(bolt.y).toBeGreaterThan(0.3)
    expect(ring.z).toBeGreaterThan(0.5); expect(ring.y).toBeLessThan(-0.4)
  })
})

describe('staff stays above the ground (owner: raise the dead smashed the staff through the floor)', () => {
  const f = new THREE.Vector3(0, 0, 1)
  const ends = (d: THREE.Vector3, grip: number) => [grip + d.y * STAFF_REACH.head, grip - d.y * STAFF_REACH.foot]
  it('a ring cast from a crouch tilts the staff up until its head clears the floor', () => {
    const ring = aimDirection(f, 'ring'), grip = 0.7
    expect(Math.min(...ends(ring, grip))).toBeLessThan(0) // the bug: the head ends up underground
    const safe = keepAboveGround(ring, grip)
    expect(Math.min(...ends(safe, grip))).toBeGreaterThanOrEqual(0.039)
    expect(safe.length()).toBeCloseTo(1, 6)
    expect(safe.z).toBeGreaterThan(0.5) // still points forward at the spell
  })
  it('an upright staff held low keeps its foot out of the floor', () => {
    const safe = keepAboveGround(new THREE.Vector3(0, 1, 0), 0.4)
    expect(Math.min(...ends(safe, 0.4))).toBeGreaterThanOrEqual(0.039)
  })
  it('leaves a staff that already clears the ground alone', () => {
    const d = aimDirection(f, 'ring')
    expect(keepAboveGround(d, 2).equals(d)).toBe(true)
  })
})

describe('archer shot timing (owner: about one arrow a second; 2026-12-19: the full draw held long enough to see)', () => {
  it('plays the 5 s clip from the reach for the quiver in under two seconds', () => {
    let t = 0.9, wall = 0
    while (t < 5) { const dt = 1 / 120; t += dt * warpRate(ARCHER_WARP, t); wall += dt }
    expect(wall).toBeGreaterThan(1.5)
    expect(wall).toBeLessThan(2)
  })
  it('no warp means normal speed', () => expect(warpRate(undefined, 3)).toBe(1))
})

describe('dragon breath colours', () => {
  it('fire starts white-hot and ends as dark smoke; frost stays pale', async () => {
    const { breathColor } = await import('./menagerieBreath')
    const [r0, g0, b0] = breathColor('fire', 0), [r1, g1] = breathColor('fire', 1)
    expect(r0 + g0 + b0).toBeGreaterThan(2.5); expect(r1 + g1).toBeLessThan(0.5)
    const [ri, gi, bi] = breathColor('frost', 0.5)
    expect(bi).toBeGreaterThanOrEqual(ri); expect(gi).toBeGreaterThan(0.6)
  })
})

describe('dragon breath aim (owner: attacks from the air)', () => {
  it('from 4 m up it points forward and down, reaching the ground ahead', async () => {
    const { breathAim } = await import('./menagerieBreath')
    const d = breathAim(new THREE.Vector3(0, 0, 1), 4)
    expect(d.y).toBeLessThan(-0.4); expect(d.z).toBeGreaterThan(0.7)
    expect((4 / -d.y) * d.z).toBeCloseTo(6.4, 1) // lands 1.6 x height ahead
  })
  it('a lunging dragon breathes along its heading even when its head tips back', async () => {
    const { BreathRig } = await import('./menagerieBreath')
    const world = new THREE.Group()
    const neck = new THREE.Object3D(); neck.position.set(0, 4, 0)
    const jaw = new THREE.Object3D(); jaw.position.set(0, 3, -0.3) // the jaw below and slightly behind the neck
    world.add(neck, jaw); world.updateMatrixWorld(true)
    const rig = new BreathRig('fire', neck, jaw, () => world, 1, () => new THREE.Vector3(0, 0, 1))
    rig.update(0.016, false) // aims (and places its light) without spawning sprites, which need a canvas
    const light = (rig as unknown as { light: THREE.PointLight }).light
    expect(light.position.z).toBeGreaterThan(jaw.position.z + 0.3) // ahead (+z), not behind
  })
})

describe('arrow', () => {
  const vanesOf = (a: THREE.Group) => a.children.filter((o) => o.name === 'vane') as THREE.Mesh[]
  it('has its feathers on the shaft, near the nock (they used to float 8 cm off it)', () => {
    const a = makeArrow()
    a.updateMatrixWorld(true)
    const vanes = vanesOf(a)
    expect(vanes).toHaveLength(3)
    for (const v of vanes) {
      const box = new THREE.Box3().setFromObject(v)
      for (const p of [box.min, box.max]) expect(Math.hypot(p.x, p.y)).toBeLessThan(0.025)
      expect(box.min.z).toBeGreaterThan(0.03)
      expect(box.max.z).toBeLessThan(0.2)
    }
  })
  it('has small, swept, barred grey-brown feathers, no red (Shroom World step 8: they read as a pennant)', () => {
    const a = makeArrow()
    const v = vanesOf(a)[0]
    const box = new THREE.Box3().setFromObject(v)
    expect(box.max.z - box.min.z).toBeGreaterThan(0.04); expect(box.max.z - box.min.z).toBeLessThan(0.06) // ~5 cm long
    expect(box.max.x - 0.004).toBeGreaterThan(0.007); expect(box.max.x - 0.004).toBeLessThan(0.011) // ~9 mm tall
    const pos = v.geometry.getAttribute('position'), col = v.geometry.getAttribute('color')
    // swept back: the tallest point is behind the vane's middle
    let top = 0
    for (let i = 1; i < pos.count; i++) if (pos.getX(i) > pos.getX(top)) top = i
    expect(pos.getZ(top)).toBeLessThan((box.min.z + box.max.z) / 2)
    // barred: two colours, the darker one for the bars; neither is red
    const shades = new Set<string>()
    for (let i = 0; i < col.count; i++) {
      const c = new THREE.Color(col.getX(i), col.getY(i), col.getZ(i))
      shades.add(c.getHexString())
      const hsl = c.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace)
      expect(hsl.s).toBeLessThan(0.3) // drab, not a bright dye
    }
    expect([...shades].sort()).toEqual(['4a3f35', '8a7a66'].sort())
  })
  it('stays under 300 triangles', () => {
    let tris = 0
    makeArrow().traverse((o) => {
      const g = (o as THREE.Mesh).geometry
      if (g) tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3
    })
    expect(tris).toBeLessThanOrEqual(300)
  })
})

describe('directional gaits (Flintlock brief AD5)', () => {
  it('moves back, to her left (+x) and to her right (-x) in body space; walk/run stay forward', () => {
    expect(gaitAxis('run')).toEqual([0, 1]); expect(gaitAxis('walk')).toEqual([0, 1])
    expect(gaitAxis('run_back')).toEqual([0, -1]); expect(gaitAxis('walk_back')).toEqual([0, -1])
    expect(gaitAxis('run_left')).toEqual([1, 0]); expect(gaitAxis('walk_left')).toEqual([1, 0])
    expect(gaitAxis('run_right')).toEqual([-1, 0]); expect(gaitAxis('walk_right')).toEqual([-1, 0])
  })
  it('faces heading - offset, so the move direction in the world is the heading', () => {
    for (const [name, off] of Object.entries(DIRECTIONAL_GAITS)) {
      const heading = 0.7, face = heading - off, [bx, bz] = gaitAxis(name)
      // body-space axis turned by the facing yaw (models face +z: world = (x cos + z sin, -x sin + z cos))
      const wx = bx * Math.cos(face) + bz * Math.sin(face), wz = -bx * Math.sin(face) + bz * Math.cos(face)
      expect(wx).toBeCloseTo(Math.sin(heading), 5); expect(wz).toBeCloseTo(Math.cos(heading), 5)
    }
  })
  it('measures a sideways gait along its own axis: a foot planted while the body strafes left slides to -x', () => {
    const [ax, az] = gaitAxis('run_left')
    const foot = Array.from({ length: 10 }, (_, i) => ({ t: i / 30, y: 0, x: 0.3 - i * 0.1, z: 0.05 }))
    const s = foot.map((p) => ({ t: p.t, y: p.y, z: p.x * ax + p.z * az }))
    expect(plantedSpeed(s)).toBeCloseTo(3, 5)
  })
})
