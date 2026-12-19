// Props the Mixamo characters hold (owner: the archer needs an arrow she actually draws; the wizard gets a staff
// that belongs in his hands). Built in code: a gnarled staff with a glowing crystal, and arrows (wooden shaft,
// iron broadhead, three fletchings) that are nocked, drawn and loosed in time with the "Shooting Arrow" clip.
import * as THREE from 'three'
import { darkSteel, gripFrame, leather, makeAxe, makeDagger, steel, walnut } from './handWeapon'
import type { LongGun } from './longGuns'
import { makeArrow } from './arrowProp'

/** `longgun`: a two-handed swappable gun (longGuns.ts, the Gunner); the actor attaches it (`longGun`). */
export type PropKind = 'staff' | 'skullstaff' | 'arrows' | 'greatsword' | 'axe' | 'dagger' | 'pistol' | 'drain' | 'longgun'

/** Weapons held rigidly in the fist (their grip follows the hand's knuckles, see gripFrame). */
export const RIGID: PropKind[] = ['greatsword', 'axe', 'dagger', 'pistol']

export { gripFrame, makeAxe, makeDagger } from './handWeapon'
export { makeArrow } from './arrowProp'

/** A two-handed great sword: 1.05 m blade with a fuller, crossguard, leather grip, pommel. Grip at the origin. */
export function makeGreatSword(): THREE.Group {
  const g = new THREE.Group()
  const shape = new THREE.Shape()
  shape.moveTo(-0.028, 0); shape.lineTo(0.028, 0); shape.lineTo(0.022, 0.95); shape.lineTo(0, 1.05); shape.lineTo(-0.022, 0.95); shape.closePath()
  const blade = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.004, bevelSegments: 1 })
    .translate(0, 0, -0.003).rotateY(Math.PI / 2), steel())
  blade.position.y = 0.17
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.3), darkSteel()); guard.position.y = 0.16
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.017, 0.3, 10), leather()); grip.position.y = 0
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), darkSteel()); pommel.position.y = -0.17
  g.add(blade, guard, grip, pommel)
  g.traverse((o) => { o.castShadow = true })
  return g
}

/** A flintlock pistol (the one gun among our characters): walnut stock and grip, iron barrel along +z. */
export function makePistol(): THREE.Group {
  const g = new THREE.Group()
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.26, 10).rotateX(Math.PI / 2), darkSteel())
  barrel.position.set(0, 0.06, 0.12)
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.03, 0.2), walnut()); stock.position.set(0, 0.045, 0.06)
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.12, 0.04).translate(0, -0.03, 0), walnut()); grip.rotation.x = -0.35
  const butt = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), darkSteel()); butt.position.set(0, -0.09, -0.03)
  const lock = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.03, 0.05), darkSteel()); lock.position.set(0.016, 0.055, 0.02)
  const hammer = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.03, 0.012), darkSteel()); hammer.position.set(0.016, 0.08, -0.005); hammer.rotation.x = -0.5
  const muzzle = new THREE.Object3D(); muzzle.name = 'muzzle'; muzzle.position.set(0, 0.06, 0.26)
  g.add(barrel, stock, grip, butt, lock, hammer, muzzle)
  g.traverse((o) => { o.castShadow = true })
  return g
}

const UP = new THREE.Vector3(0, 1, 0)

/** A tapered, slightly crooked wooden staff, 1.75 m, its origin at the grip; +y points to the crystal. */
export function makeStaff(variant: 'wizard' | 'necro' = 'wizard'): THREE.Group {
  const g = new THREE.Group()
  const wood = new THREE.MeshStandardMaterial({ color: '#4b3828', roughness: 0.85, metalness: 0 })
  const shaft = new THREE.CylinderGeometry(0.018, 0.026, 1.75, 10, 24)
  const p = shaft.attributes.position
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    // a gentle bend plus knots
    const knot = 1 + 0.18 * Math.max(0, Math.sin(y * 23)) ** 8
    p.setXYZ(i, p.getX(i) * knot + Math.sin(y * 2.1) * 0.025, y, p.getZ(i) * knot + Math.sin(y * 3.3 + 1) * 0.015)
  }
  shaft.computeVertexNormals()
  const s = new THREE.Mesh(shaft, wood)
  s.position.y = 0.875 - 0.55 // grip 0.55 m above the foot
  g.add(s)
  // three twisted prongs cradling the crystal
  const top = 0.875 - 0.55 + 0.875
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, top - 0.04, 0),
      new THREE.Vector3(Math.cos(a) * 0.05, top + 0.06, Math.sin(a) * 0.05),
      new THREE.Vector3(Math.cos(a + 0.6) * 0.045, top + 0.16, Math.sin(a + 0.6) * 0.045),
      new THREE.Vector3(Math.cos(a + 1.1) * 0.012, top + 0.22, Math.sin(a + 1.1) * 0.012),
    ])
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.008, 6), wood))
  }
  const necro = variant === 'necro'
  // the necromancer's staff carries a skull with green witch-light in its eyes instead of a crystal
  const crystal = necro
    ? new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10).scale(0.9, 1, 1.1), new THREE.MeshStandardMaterial({ color: '#d8cfb8', roughness: 0.75, emissive: '#3dff6a', emissiveIntensity: 0.25 }))
    : new THREE.Mesh(new THREE.OctahedronGeometry(0.04, 0).scale(1, 1.6, 1),
      new THREE.MeshStandardMaterial({ color: '#8fd6ff', emissive: '#3aa8ff', emissiveIntensity: 1.6, roughness: 0.15, metalness: 0.1 }))
  crystal.position.y = top + 0.11
  crystal.name = 'crystal'
  g.add(crystal)
  if (necro) {
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.05), crystal.material); jaw.position.set(0, top + 0.06, 0.02); g.add(jaw)
  }
  const light = new THREE.PointLight(necro ? '#5dff7a' : '#6cc4ff', 0.6, 2.5)
  light.position.y = top + 0.11
  light.name = 'glow'
  g.add(light)
  g.traverse((o) => { o.castShadow = true })
  return g
}

/**
 * When the arrow shows and how it's held, in clip seconds of Mixamo's "Shooting Arrow" (5 s), measured on Erika's
 * hand bones (owner 2026-12-19: the arrow was never seen). `fullDraw`: the string is back (the hand gap holds at
 * ~90-100% of its full-draw width until the release); `release`: the drawing hand flies back off the string (the gap
 * grows again and the hands start down). The old gap rule loosed at ~4.45 s, after the hands had dropped.
 */
export const ARROW_TIMING = { appear: 0.95, nocked: 1.45, fullDraw: 2.8, release: 3.95 }
/** Gravity on a loosed arrow (m/s^2). */
export const ARROW_GRAVITY = 9.8
/** Arrows one archer leaves in the ground (tech A2): a volley's four; the next Shoot or Volley clears them. */
export const MAX_ARROWS = 4
/**
 * Where the arrow goes in (owner 2026-12-19, "stick in steeper": a real-size arrow lying nearly flat 8 m off was a
 * 3-pixel speck): lofted on an upward arc so it drops in `angle` degrees from the ground, entering `dist` m ahead of
 * her feet (along her bow's aim), `pen` m of its 0.77 m (nock to point, arrowProp) in the ground; the shaft and
 * fletching stand out of it. A volley's arrows go in a little apart (`spread`: [ahead, to the side] m, by arrow).
 */
export const ARROW_STICK = { dist: 5, angle: 38, pen: 0.12, length: 0.77,
  spread: [[0, 0], [0.35, 0.25], [-0.3, -0.2], [0.15, -0.35]] as const }
/** Nock to where the shaft enters the ground (m): the part that shows. */
export const ARROW_SHOWS = ARROW_STICK.length - ARROW_STICK.pen

/**
 * The velocity that carries the nock from `nock` on an arc so the arrow (its nose along its flight) goes into the
 * ground (y = `floor`) at ARROW_STICK.angle, entering `dist` ahead of `feet` along unit horizontal `aim` and `side` m
 * across it. Into `out`. Pure ballistics: x = vx t, y = h + vy t - g t^2 / 2, landing slope
 * vy - g t = -vx tan(angle).
 */
export function loftVelocity(nock: THREE.Vector3, aim: THREE.Vector3, feet: THREE.Vector3, floor: number, out: THREE.Vector3,
  dist: number = ARROW_STICK.dist, side = 0): THREE.Vector3 {
  const th = THREE.MathUtils.degToRad(ARROW_STICK.angle), c = Math.cos(th), sn = Math.sin(th), tn = Math.tan(th)
  // the nock's end point: the entry point backed off along the shaft
  const ex = feet.x + aim.x * (dist - ARROW_SHOWS * c) - aim.z * side, ez = feet.z + aim.z * (dist - ARROW_SHOWS * c) + aim.x * side
  const dx = ex - nock.x, dz = ez - nock.z, D = Math.max(0.5, Math.hypot(dx, dz))
  const h = nock.y - (floor + ARROW_SHOWS * sn), g = ARROW_GRAVITY
  const t = Math.sqrt(Math.max(0.02, 2 * (D * tn - h) / g))
  const vx = D / t, vy = g * t - (D * tn) / t
  return out.set((dx / D) * vx, vy, (dz / D) * vx)
}

type Flying = { obj: THREE.Object3D; vel: THREE.Vector3; age: number; stuck: boolean }

/**
 * Keeps the props in the character's hands. `hand(name)` gives a bone (mixamorig<Name>); `clip()` the playing
 * one-shot clip and its time.
 */
/** A staff caster's spells: which clip throws a bolt and which sends a ring over the ground. */
export type Spells = Record<string, 'bolt' | 'ring' | 'drain'>

/** Life drain colour (owner: Bloodreaver's life drain glows green). */
export const DRAIN_COLOR = '#5dff7a'

/**
 * Where a life-drain wisp is at `u` (0 = leaving the victim, 1 = reaching the drainer), spiralling around the straight
 * line between them: wide at first, tight as it arrives (owner: green and glowing particles while life draining).
 */
export function drainPath(u: number, from: THREE.Vector3, to: THREE.Vector3, phase: number, radius = 0.45, turns = 1.5): THREE.Vector3 {
  const k = Math.min(1, Math.max(0, u))
  const line = to.clone().sub(from)
  const p = from.clone().addScaledVector(line, k * k * (3 - 2 * k)) // eases out of the victim, into the drainer
  const dir = line.clone().normalize()
  const side = new THREE.Vector3().crossVectors(dir, UP)
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0)
  side.normalize()
  const up = new THREE.Vector3().crossVectors(side, dir).normalize()
  const a = phase + k * turns * Math.PI * 2, r = radius * (1 - k)
  return p.addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r)
}

/**
 * How far the staff has swung from upright to its casting angle (0..1) at time t of a cast whose spell leaves at
 * `release`: it comes forward through the wind-up, holds through the release, then settles back by the clip's end.
 */
export function castAim(t: number, release: number, duration: number): number {
  const s = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
  if (t < release) return s(t / Math.max(0.05, release * 0.85))
  const hold = release + 0.3
  return t < hold ? 1 : 1 - s((t - hold) / Math.max(0.05, duration - hold))
}

/** The staff's casting line: up and forward for a bolt, down and forward at the ground for a ring. */
export function aimDirection(facing: THREE.Vector3, spell: 'bolt' | 'ring'): THREE.Vector3 {
  return facing.clone().setY(0).normalize().addScaledVector(UP, spell === 'bolt' ? 0.6 : -0.75).normalize()
}

/** How far the staff reaches from the grip: the prong tips above it, the foot below it (see makeStaff). */
export const STAFF_REACH = { head: 0.875 - 0.55 + 0.875 + 0.22, foot: 0.55 }

/** Tilts the staff's axis `dir` (unit, grip toward head) just enough that neither the head nor the foot goes below
 * `floor` (world y, plus a small margin), keeping its heading. Owner: raise the dead smashed the staff through the
 * ground: the ring aim points it down and forward, and the crouching cast brings the hand low. */
export function keepAboveGround(dir: THREE.Vector3, gripY: number, floor = 0, margin = 0.04): THREE.Vector3 {
  const clear = gripY - floor - margin
  const lo = Math.max(-1, -clear / STAFF_REACH.head), hi = Math.min(1, clear / STAFF_REACH.foot)
  const y = lo > hi ? (lo + hi) / 2 : THREE.MathUtils.clamp(dir.y, lo, hi)
  if (y === dir.y) return dir.clone()
  const flat = new THREE.Vector3(dir.x, 0, dir.z)
  if (flat.lengthSq() < 1e-8) flat.set(0, 0, 1)
  return flat.normalize().multiplyScalar(Math.sqrt(1 - y * y)).setY(y)
}

let glowTex: THREE.Texture | null = null
function glowTexture(): THREE.Texture {
  if (glowTex) return glowTex
  const c = document.createElement('canvas'); c.width = c.height = 64
  const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.6)'); r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r; g.fillRect(0, 0, 64, 64)
  glowTex = new THREE.CanvasTexture(c)
  return glowTex
}
const glow = (color: string, size: number) => {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }))
  sp.scale.setScalar(size)
  return sp
}

type Fx = { obj: THREE.Object3D; age: number; life: number; tick: (f: Fx, dt: number) => void }

export class PropRig {
  private staff: THREE.Group | null = null
  private weapon: THREE.Group | null = null
  private weaponHand = 'Right'
  private staffHand: THREE.Object3D | null = null
  private staffOffset = new THREE.Quaternion()
  private upright = new THREE.Quaternion()
  private arrow: THREE.Group | null = null
  private loosed = false
  private flying: Flying[] = []
  /** The button press (`run`) the arrows in the ground belong to: a new Shoot or Volley clears them (A2). */
  private shotRun = -1
  /** The middle of this shot's arrows in the ground, and how many arrows have stuck so far (the Menagerie camera moves
   *  to them on each new landing only, menagerieShotFrame.ts). */
  private spot = new THREE.Vector3()
  private hasSpot = false
  private landed = 0
  private tmp = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), d: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() }
  private static readonly KICK_AXIS = new THREE.Vector3(1, 0, 0)
  private fx: Fx[] = []
  private released = new Map<string, number>() // per staff spell: when the casting hand reaches furthest forward
  private cast: { name: string; fired: boolean } | null = null
  spells: Spells = {}
  /** Pistol: button -> the clip times (s) a shot goes off (muzzle flash, smoke, kick); repeats when the clip loops. */
  shots: Record<string, number[]> = {}
  private shotClock: { name: string; t: number } | null = null
  private kick = 0
  /** Kind `longgun`: the gun in both hands (set by the actor once the gun file is loaded). */
  longGun: LongGun | null = null

  constructor(private kind: PropKind, private bone: (name: string) => THREE.Object3D | null, private world: () => THREE.Object3D | null,
    staffHand = 'RightHand', private facing: () => THREE.Vector3 = () => new THREE.Vector3(0, 0, 1),
    private ground: () => number = () => 0) {
    if (kind === 'staff' || kind === 'skullstaff') {
      this.staffHand = bone(staffHand)
      this.staff = makeStaff(kind === 'skullstaff' ? 'necro' : 'wizard')
    }
    if (RIGID.includes(kind)) {
      this.weaponHand = staffHand.startsWith('Left') ? 'Left' : 'Right'
      this.weapon = kind === 'greatsword' ? makeGreatSword() : kind === 'axe' ? makeAxe() : kind === 'dagger' ? makeDagger() : makePistol()
    }
  }

  /** Call once, in the rest (idle) pose: the staff stands upright in the hand, tipped a little forward. */
  calibrate(forward: THREE.Vector3) {
    this.longGun?.calibrate()
    const h = this.staffHand
    if (!h || !this.staff) return
    h.updateWorldMatrix(true, false)
    h.matrixWorld.decompose(this.tmp.a, this.tmp.q, this.tmp.s)
    const want = new THREE.Quaternion().setFromUnitVectors(UP, UP.clone().addScaledVector(forward, 0.12).normalize())
    this.staffOffset.copy(this.tmp.q).invert().multiply(want)
  }

  /** Crowd mode: the staff's glow light goes dark (dozens of point lights would make every shader heavy). */
  crowd() {
    const g = this.staff?.getObjectByName('glow')
    if (g) g.visible = false
    for (const o of [this.staff, this.weapon]) o?.traverse((m) => { m.castShadow = false })
  }

  /** The staff hand's bone (to measure each spell's release time from the clip). */
  get castingHand(): THREE.Object3D | null { return this.staffHand }

  setRelease(clip: string, t: number) { this.released.set(clip, t) }

  /** Per frame, after the mixer: follow the hands; `clip` is the playing one-shot ('shoot' drives the arrow). */
  update(dt: number, clip: { name: string; time: number; duration?: number; button?: string; run?: number } | null, dead = false) {
    if (this.longGun) { this.longGun.update(dt, clip, dead); return }
    const { a, b, q, s } = this.tmp
    const w = this.world()
    if (this.staff && this.staffHand && w) {
      if (!this.staff.parent) w.add(this.staff)
      this.staffHand.matrixWorld.decompose(a, q, s)
      // grip at the palm: a little past the wrist toward the fingers
      const mid = this.bone(this.staffHand.name.replace('mixamorig', '').replace('Hand', 'HandMiddle1'))
      if (mid) a.lerp(mid.getWorldPosition(b), 0.6)
      this.staff.position.copy(a)
      // held, but kept mostly upright: a wizard raises and presents his staff, he doesn't level it like a rifle
      // (owner). The hand's swing still tips it a little.
      const facing = this.facing()
      this.upright.setFromUnitVectors(UP, UP.clone().addScaledVector(facing, 0.12).normalize())
      this.staff.quaternion.copy(q).multiply(this.staffOffset)
      this.staff.quaternion.slerp(this.upright, 0.75)
      // casting: the staff swings forward onto the spell's line, so the spell visibly leaves its head (owner)
      const named = clip ? this.spells[clip.name] : undefined
      const spell = named === 'drain' ? undefined : named
      const crystal = this.staff.getObjectByName('glow') as THREE.PointLight
      if (clip && spell) {
        const rel = this.released.get(clip.name) ?? (clip.duration ?? 2) * 0.45
        const dir = aimDirection(facing, spell)
        this.staff.quaternion.slerp(new THREE.Quaternion().setFromUnitVectors(UP, dir), castAim(clip.time, rel, clip.duration ?? 2))
        if (!this.cast || this.cast.name !== clip.name) this.cast = { name: clip.name, fired: false }
        if (!this.cast.fired && clip.time >= rel && w) {
          this.cast.fired = true
          this.staff.updateMatrixWorld(true)
          const head = this.staff.getObjectByName('crystal')!.getWorldPosition(new THREE.Vector3())
          this.loose(spell, head, dir, facing, w)
          crystal.intensity = 12
        }
      } else this.cast = null
      // never through the floor: tilt the staff back up until both ends clear the ground
      const axis = UP.clone().applyQuaternion(this.staff.quaternion)
      const safe = keepAboveGround(axis, a.y, this.ground())
      if (!safe.equals(axis)) this.staff.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(axis, safe))
      crystal.intensity = THREE.MathUtils.lerp(crystal.intensity, spell ? 3.5 : 0.6, Math.min(1, dt * 4))
    }
    if (this.kind === 'drain' && w) this.updateDrain(dt, !!clip && this.spells[clip.name] === 'drain', w)
    if (this.weapon && w) {
      this.updateWeapon(w)
      const key = clip?.button ?? clip?.name
      const times = key ? this.shots[key] : undefined
      if (clip && key && times) {
        const prev = this.shotClock?.name === key && this.shotClock.t <= clip.time ? this.shotClock.t : -1
        for (const t of times) if (t > prev && t <= clip.time) this.fire(w)
        this.shotClock = { name: key, t: clip.time }
      } else this.shotClock = null
      // recoil: the barrel kicks up and settles (no rifle-style body recoil: the hands stay on target)
      this.kick = Math.max(0, this.kick - dt * 7)
      if (this.kick > 0) this.weapon.quaternion.multiply(q.setFromAxisAngle(PropRig.KICK_AXIS, -0.45 * this.kick))
    }
    if (this.kind === 'arrows' && w) this.updateArrow(clip, w)
    for (const f of this.flying) {
      f.age += dt
      if (!f.stuck) {
        f.vel.y -= ARROW_GRAVITY * dt
        f.obj.position.addScaledVector(f.vel, dt)
        f.obj.lookAt(a.copy(f.obj.position).add(f.vel))
        // sticks once the shaft is in up to ARROW_SHOWS from the nock: backed off along its line to exactly there
        const dir = b.copy(f.vel).normalize(), floor = this.ground()
        const entry = f.obj.position.y + dir.y * ARROW_SHOWS
        if (entry <= floor && dir.y < -1e-3) {
          f.obj.position.addScaledVector(dir, -(floor - entry) / -dir.y)
          f.stuck = true; this.landed++; this.spotFromArrows()
        }
      }
    }
    // ticks may push new fx (a bolt's trail): those wait for the next frame; then compact in place (A3: no new arrays)
    const fx = this.fx, n = fx.length
    for (let i = 0; i < n; i++) { const f = fx[i]; f.age += dt; f.tick(f, dt) }
    let k = 0
    for (let i = 0; i < fx.length; i++) {
      const f = fx[i]
      if (i < n && f.age >= f.life) { f.obj.removeFromParent(); continue }
      fx[k++] = f
    }
    fx.length = k
  }

  private drainGlow: { light: THREE.PointLight; aura: THREE.Sprite; hands: THREE.Sprite[] } | null = null
  private drainSpawn = 0

  /** Life drain (owner): while the clip plays, green glowing wisps stream from the victim's spot into the drainer's
   * chest and hands, and the drainer glows green; it fades when the clip ends. */
  private updateDrain(dt: number, active: boolean, w: THREE.Object3D) {
    const chest = this.bone('Spine2') ?? this.bone('Spine1') ?? this.bone('Hips')
    if (!chest) return
    if (!this.drainGlow) {
      const light = new THREE.PointLight(DRAIN_COLOR, 0, 6), aura = glow(DRAIN_COLOR, 2.2)
      const hands = ['LeftHand', 'RightHand'].map(() => glow(DRAIN_COLOR, 0.45))
      ;(aura.material as THREE.SpriteMaterial).opacity = 0
      for (const h of hands) (h.material as THREE.SpriteMaterial).opacity = 0
      w.add(light, aura, ...hands)
      this.drainGlow = { light, aura, hands }
    }
    const g = this.drainGlow, at = chest.getWorldPosition(new THREE.Vector3())
    const k = Math.min(1, dt * (active ? 5 : 2.5)), want = active ? 1 : 0
    const level = THREE.MathUtils.lerp((g.aura.material as THREE.SpriteMaterial).opacity / 0.55, want, k)
    g.light.position.copy(at); g.light.intensity = 7 * level
    g.aura.position.copy(at); g.aura.scale.setScalar(2.2 * (0.9 + 0.1 * Math.sin(performance.now() / 90)))
    ;(g.aura.material as THREE.SpriteMaterial).opacity = 0.55 * level
    ;['LeftHand', 'RightHand'].forEach((n, i) => {
      const h = this.bone(n)
      if (h) g.hands[i].position.copy(h.getWorldPosition(new THREE.Vector3()))
      ;(g.hands[i].material as THREE.SpriteMaterial).opacity = 0.9 * level
    })
    if (!active) { this.drainSpawn = 0; return }
    // the victim stands about two metres in front, at chest height
    const victim = at.clone().addScaledVector(this.facing().setY(0).normalize(), 2.3)
    this.drainSpawn += dt * 55
    for (; this.drainSpawn >= 1; this.drainSpawn--) {
      const from = victim.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, (Math.random() - 0.3) * 0.9, (Math.random() - 0.5) * 0.7))
      const hand = this.bone(Math.random() < 0.5 ? 'LeftHand' : 'RightHand')
      const to = Math.random() < 0.6 || !hand ? at.clone() : hand.getWorldPosition(new THREE.Vector3())
      const wisp = glow(DRAIN_COLOR, 0.12 + Math.random() * 0.14), phase = Math.random() * Math.PI * 2
      const life = 0.55 + Math.random() * 0.35
      wisp.position.copy(from); w.add(wisp)
      this.fx.push({ obj: wisp, age: 0, life, tick: (f) => {
        const u = f.age / f.life
        wisp.position.copy(drainPath(u, from, to, phase))
        ;(wisp.material as THREE.SpriteMaterial).opacity = Math.min(1, u * 5) * (1 - u * 0.6)
      } })
    }
  }

  private get spellColor() { return this.kind === 'skullstaff' ? '#5dff7a' : '#7cc8ff' }

  /** The spell leaves the staff's head: a bolt along the staff's line, or a ring where it points at the ground. */
  private loose(spell: 'bolt' | 'ring', head: THREE.Vector3, dir: THREE.Vector3, facing: THREE.Vector3, w: THREE.Object3D) {
    const color = this.spellColor
    const flash = glow(color, 0.9); flash.position.copy(head); w.add(flash)
    this.fx.push({ obj: flash, age: 0, life: 0.35, tick: (f) => { (flash.material as THREE.SpriteMaterial).opacity = 1 - f.age / f.life; flash.scale.setScalar(0.9 + f.age * 4) } })
    if (spell === 'bolt') {
      const bolt = new THREE.Group()
      bolt.add(new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' })), glow(color, 0.7))
      const light = new THREE.PointLight(color, 4, 5); bolt.add(light)
      bolt.position.copy(head); w.add(bolt)
      const vel = facing.clone().setY(0).normalize().multiplyScalar(14) // flies level toward the target
      this.fx.push({ obj: bolt, age: 0, life: 1.4, tick: (f, dt) => {
        bolt.position.addScaledVector(vel, dt)
        const trail = glow(color, 0.35); trail.position.copy(bolt.position); w.add(trail)
        this.fx.push({ obj: trail, age: 0, life: 0.4, tick: (t) => { (trail.material as THREE.SpriteMaterial).opacity = 0.8 * (1 - t.age / t.life) } })
        if (f.age > 1.2) light.intensity = 4 * (1.4 - f.age) / 0.2
      } })
    } else {
      // where the staff points at the ground
      const k = head.y / Math.max(0.2, -dir.y)
      const at = head.clone().addScaledVector(dir, k).setY(0.03)
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))
      ring.position.copy(at); w.add(ring)
      const light = new THREE.PointLight(color, 5, 6); light.position.copy(at).setY(0.5); w.add(light)
      this.fx.push({ obj: light, age: 0, life: 1.6, tick: (f) => { light.intensity = 5 * (1 - f.age / f.life) } })
      this.fx.push({ obj: ring, age: 0, life: 1.6, tick: (f) => {
        ring.scale.setScalar(0.2 + f.age * 2.6)
        ;(ring.material as THREE.MeshBasicMaterial).opacity = 1 - f.age / f.life
      } })
      for (let i = 0; i < 14; i++) { // wisps of the dead rising
        const wisp = glow(color, 0.25), a = (i / 14) * Math.PI * 2, r = 0.4 + Math.random() * 1.6
        wisp.position.set(at.x + Math.cos(a) * r, 0.05, at.z + Math.sin(a) * r); w.add(wisp)
        const up = 0.8 + Math.random() * 1.2
        this.fx.push({ obj: wisp, age: 0, life: 1.4 + Math.random() * 0.6, tick: (f, dt) => {
          wisp.position.y += up * dt
          ;(wisp.material as THREE.SpriteMaterial).opacity = 1 - f.age / f.life
        } })
      }
    }
  }

  /** One pistol shot: a flash and a puff of smoke at the muzzle, and the gun kicks. */
  private fire(w: THREE.Object3D) {
    const m = this.weapon?.getObjectByName('muzzle')
    if (!m) return
    this.weapon!.updateMatrixWorld(true)
    const at = m.getWorldPosition(new THREE.Vector3())
    const flash = glow('#ffcf7a', 0.5); flash.position.copy(at); w.add(flash)
    const light = new THREE.PointLight('#ffb35c', 6, 4); light.position.copy(at); w.add(light)
    this.fx.push({ obj: flash, age: 0, life: 0.08, tick: (f) => { (flash.material as THREE.SpriteMaterial).opacity = 1 - f.age / f.life } })
    this.fx.push({ obj: light, age: 0, life: 0.08, tick: (f) => { light.intensity = 6 * (1 - f.age / f.life) } })
    const smoke = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: '#bdb6aa', transparent: true, depthWrite: false, opacity: 0.5 }))
    smoke.position.copy(at); smoke.scale.setScalar(0.12); w.add(smoke)
    this.fx.push({ obj: smoke, age: 0, life: 1.2, tick: (f, dt) => {
      smoke.position.y += 0.25 * dt; smoke.scale.setScalar(0.12 + f.age * 0.5)
      ;(smoke.material as THREE.SpriteMaterial).opacity = 0.5 * (1 - f.age / f.life)
    } })
    this.kick = 1
  }

  private updateWeapon(w: THREE.Object3D) {
    const h = this.weaponHand, get = (n: string) => this.bone(h + n)
    const wrist = get('Hand'), index = get('HandIndex1'), middle = get('HandMiddle1'), pinky = get('HandPinky1') ?? get('HandRing1')
    if (!wrist || !index || !middle || !pinky || !this.weapon) return
    if (!this.weapon.parent) w.add(this.weapon)
    const p = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3())
    const f = gripFrame(p(wrist), p(index), p(middle), p(pinky))
    this.weapon.position.copy(f.origin)
    this.weapon.quaternion.copy(f.q)
  }

  private updateArrow(clip: { name: string; time: number; run?: number } | null, w: THREE.Object3D) {
    const { a, b, c, d, q } = this.tmp
    const shooting = clip?.name === 'shoot'
    const t = clip?.time ?? 0
    // a new Shoot or Volley (a new button press) clears the arrows the last one left in the ground (A2)
    if (shooting && clip.run !== undefined && clip.run !== this.shotRun) { this.shotRun = clip.run; this.clearArrows() }
    if (!shooting || t < ARROW_TIMING.appear) {
      this.arrow?.removeFromParent()
      this.arrow = null
      this.loosed = false
      return
    }
    if (this.loosed) return
    if (!this.arrow) { this.arrow = makeArrow(); w.add(this.arrow) }
    const rh = this.bone('RightHand'), lh = this.bone('LeftHand'), rf = this.bone('RightHandIndex1'), lf = this.bone('LeftHandMiddle1')
    if (!rh || !lh) return
    const nock = rh.getWorldPosition(a)
    if (rf) nock.lerp(rf.getWorldPosition(c), 0.7)
    if (t < ARROW_TIMING.nocked) {
      // pulled from the quiver: held by the nock, pointing up and back over the shoulder
      this.arrow.position.copy(nock)
      this.arrow.quaternion.copy(rh.getWorldQuaternion(q))
      return
    }
    const grip = lh.getWorldPosition(b)
    if (lf) grip.lerp(lf.getWorldPosition(c), 0.4)
    // on the string: nock at the drawing hand, the shaft resting on the bow hand
    this.arrow.position.copy(nock)
    this.arrow.lookAt(grip)
    if (t >= ARROW_TIMING.release) {
      this.loosed = true
      // lofted along the bow's aim (flattened) so it drops in steeply ARROW_STICK.dist ahead of her feet
      const aim = c.subVectors(grip, nock).setY(0)
      if (aim.lengthSq() < 1e-8) aim.copy(this.facing()).setY(0)
      aim.normalize()
      const feet = (this.bone('Hips') ?? lh).getWorldPosition(d)
      const k = this.flying.length % ARROW_STICK.spread.length, [ahead, side] = ARROW_STICK.spread[k]
      const vel = loftVelocity(nock, aim, feet, this.ground(), new THREE.Vector3(), ARROW_STICK.dist + ahead, side) // one per shot
      this.flying.push({ obj: this.arrow, vel, age: 0, stuck: false })
      this.arrow = null
      // a volley leaves its four; never more (the oldest goes)
      while (this.flying.length > MAX_ARROWS) this.flying.shift()!.obj.removeFromParent()
    }
  }

  /** Arrows in flight or in the ground: removed from the scene (their geometry and materials are shared, A1). */
  private clearArrows() {
    for (const f of this.flying) f.obj.removeFromParent()
    this.flying.length = 0
    this.hasSpot = false
  }

  /** An arrow stuck: the spot is the middle of the arrows in the ground. */
  private spotFromArrows() {
    let n = 0
    this.spot.set(0, 0, 0)
    for (const f of this.flying) if (f.stuck) { this.spot.add(f.obj.position); n++ }
    if (n) { this.spot.divideScalar(n).setY(0); this.hasSpot = true }
  }

  /** Where this archer's arrows land or lie (ground), or null with no shot (the Menagerie camera frames it). */
  shotSpot(out: THREE.Vector3): THREE.Vector3 | null { return this.hasSpot ? out.copy(this.spot) : null }

  /** Arrows of this archer that have stuck in the ground since she was made (counts up, never resets). */
  get landings(): number { return this.landed }

  /** Live arrows of this archer: the one on the string plus those flying or stuck (tests, A2). */
  get arrowCount(): number { return this.flying.length + (this.arrow ? 1 : 0) }

  /** A one-shot ran to its end (shots after the last frame still go off). */
  finish(button: string, run: number, duration: number) { this.longGun?.finish(button, run, duration) }

  dispose() {
    this.longGun?.dispose()
    this.staff?.removeFromParent()
    this.weapon?.removeFromParent()
    this.fx.forEach((f) => f.obj.removeFromParent())
    this.arrow?.removeFromParent()
    this.clearArrows()
  }
}
