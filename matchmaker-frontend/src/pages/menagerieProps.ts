// Props the Mixamo characters hold (owner: the archer needs an arrow she actually draws; the wizard gets a staff
// that belongs in his hands). Built in code: a gnarled staff with a glowing crystal, and arrows (wooden shaft,
// iron broadhead, three fletchings) that are nocked, drawn and loosed in time with the "Shooting Arrow" clip.
import * as THREE from 'three'

export type PropKind = 'staff' | 'skullstaff' | 'arrows' | 'greatsword' | 'axe' | 'pistol' | 'drain'

/** Weapons held rigidly in the fist (their grip follows the hand's knuckles, see gripFrame). */
export const RIGID: PropKind[] = ['greatsword', 'axe', 'pistol']

const steel = () => new THREE.MeshStandardMaterial({ color: '#b9bec4', roughness: 0.32, metalness: 0.65 })
const darkSteel = () => new THREE.MeshStandardMaterial({ color: '#4a4d52', roughness: 0.45, metalness: 0.6 })
const leather = () => new THREE.MeshStandardMaterial({ color: '#3a2618', roughness: 0.9 })
const walnut = () => new THREE.MeshStandardMaterial({ color: '#5a3a22', roughness: 0.7 })

/**
 * The fist's frame from four hand bones (world positions): +y runs out of the top of the fist (pinky knuckle ->
 * index knuckle: the line a gripped handle follows), +z along the back of the hand (wrist -> knuckles: where a blade's
 * edge or a barrel points), origin in the palm. Weapons are modelled in this frame, so no per-weapon calibration.
 */
export function gripFrame(wrist: THREE.Vector3, index: THREE.Vector3, middle: THREE.Vector3, pinky: THREE.Vector3) {
  const y = index.clone().sub(pinky).normalize()
  const fwd = middle.clone().sub(wrist)
  const z = fwd.sub(y.clone().multiplyScalar(fwd.dot(y))).normalize()
  const x = new THREE.Vector3().crossVectors(y, z)
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
  const origin = wrist.clone().lerp(middle, 0.7).addScaledVector(index.clone().add(pinky).multiplyScalar(0.5).sub(middle), 0.3)
  return { origin, q }
}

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

/** A war axe: 85 cm ash haft, a bearded iron head with its bit facing +z. Grip a third of the way up. */
export function makeAxe(): THREE.Group {
  const g = new THREE.Group()
  const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.021, 0.85, 10), walnut()); haft.position.y = 0.22
  const bit = new THREE.Shape()
  bit.moveTo(0, -0.035); bit.lineTo(0.06, -0.05); bit.quadraticCurveTo(0.17, -0.13, 0.19, -0.03)
  bit.quadraticCurveTo(0.2, 0.07, 0.17, 0.11); bit.quadraticCurveTo(0.1, 0.05, 0.05, 0.04); bit.lineTo(0, 0.04); bit.closePath()
  const head = new THREE.Mesh(new THREE.ExtrudeGeometry(bit, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1 })
    .translate(0, 0, -0.009).rotateY(-Math.PI / 2), darkSteel())
  head.position.y = 0.58
  const poll = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.07, 0.05), darkSteel()); poll.position.set(0, 0.58, -0.02)
  g.add(haft, head, poll)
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

/** A 75 cm arrow along +z: its nock at the origin, the head at +z. */
export function makeArrow(): THREE.Group {
  const g = new THREE.Group()
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.72, 6).rotateX(Math.PI / 2).translate(0, 0, 0.36),
    new THREE.MeshStandardMaterial({ color: '#a07a4e', roughness: 0.7 }))
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.05, 4).rotateX(Math.PI / 2).translate(0, 0, 0.745),
    new THREE.MeshStandardMaterial({ color: '#5d6166', roughness: 0.35, metalness: 0.8 }))
  const fletch = new THREE.MeshStandardMaterial({ color: '#7a1f1a', roughness: 0.9, side: THREE.DoubleSide })
  for (let k = 0; k < 3; k++) {
    // a feather along the shaft near the nock (z 0.05..0.15), standing out radially from it
    const vane = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 0.1).translate(0.011, 0, 0).rotateX(Math.PI / 2).translate(0, 0, 0.1), fletch)
    vane.rotation.z = (k / 3) * Math.PI * 2
    g.add(vane)
  }
  g.add(shaft, head)
  g.traverse((o) => { o.castShadow = true })
  return g
}

/** When the arrow shows and how it's held, from the hand-gap curve of Mixamo's "Shooting Arrow" (5 s). */
export const ARROW_TIMING = { appear: 0.95, nocked: 1.45, earliestRelease: 3.6, flight: 42 }

/** Release = the hands snap back together after the full draw: the gap falls below 92% of its peak. */
export function released(peakGap: number, gap: number, t: number): boolean {
  return t >= ARROW_TIMING.earliestRelease && peakGap > 0 && gap < peakGap * 0.92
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
  private peakGap = 0
  private loosed = false
  private flying: Flying[] = []
  private tmp = { a: new THREE.Vector3(), b: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() }
  private fx: Fx[] = []
  private released = new Map<string, number>() // per staff spell: when the casting hand reaches furthest forward
  private cast: { name: string; fired: boolean } | null = null
  spells: Spells = {}
  /** Pistol: button -> the clip times (s) a shot goes off (muzzle flash, smoke, kick); repeats when the clip loops. */
  shots: Record<string, number[]> = {}
  private shotClock: { name: string; t: number } | null = null
  private kick = 0

  constructor(private kind: PropKind, private bone: (name: string) => THREE.Object3D | null, private world: () => THREE.Object3D | null,
    staffHand = 'RightHand', private facing: () => THREE.Vector3 = () => new THREE.Vector3(0, 0, 1)) {
    if (kind === 'staff' || kind === 'skullstaff') {
      this.staffHand = bone(staffHand)
      this.staff = makeStaff(kind === 'skullstaff' ? 'necro' : 'wizard')
    }
    if (RIGID.includes(kind)) {
      this.weaponHand = staffHand.startsWith('Left') ? 'Left' : 'Right'
      this.weapon = kind === 'greatsword' ? makeGreatSword() : kind === 'axe' ? makeAxe() : makePistol()
    }
  }

  /** Call once, in the rest (idle) pose: the staff stands upright in the hand, tipped a little forward. */
  calibrate(forward: THREE.Vector3) {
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
  update(dt: number, clip: { name: string; time: number; duration?: number; button?: string } | null) {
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
      if (this.kick > 0) this.weapon.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.45 * this.kick))
    }
    if (this.kind === 'arrows' && w) this.updateArrow(clip, w)
    for (const f of this.flying) {
      f.age += dt
      if (!f.stuck) {
        f.vel.y -= 9.8 * dt
        f.obj.position.addScaledVector(f.vel, dt)
        f.obj.lookAt(a.copy(f.obj.position).add(f.vel))
        if (f.obj.position.y <= 0.02) { f.obj.position.y = 0.02; f.stuck = true } // sticks in the ground
      }
    }
    for (const f of this.fx) { f.age += dt; f.tick(f, dt) }
    this.fx = this.fx.filter((f) => {
      if (f.age < f.life) return true
      f.obj.removeFromParent()
      return false
    })
    this.flying = this.flying.filter((f) => {
      if (f.age < 6) return true
      f.obj.removeFromParent()
      return false
    })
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

  private updateArrow(clip: { name: string; time: number } | null, w: THREE.Object3D) {
    const { a, b } = this.tmp
    const shooting = clip?.name === 'shoot'
    const t = clip?.time ?? 0
    if (!shooting || t < ARROW_TIMING.appear) {
      this.arrow?.removeFromParent()
      this.arrow = null
      this.peakGap = 0
      this.loosed = false
      return
    }
    if (this.loosed) return
    if (!this.arrow) { this.arrow = makeArrow(); w.add(this.arrow) }
    const rh = this.bone('RightHand'), lh = this.bone('LeftHand'), rf = this.bone('RightHandIndex1'), lf = this.bone('LeftHandMiddle1')
    if (!rh || !lh) return
    const nock = rh.getWorldPosition(a)
    if (rf) nock.lerp(rf.getWorldPosition(new THREE.Vector3()), 0.7)
    const grip = lh.getWorldPosition(b)
    if (lf) grip.lerp(lf.getWorldPosition(new THREE.Vector3()), 0.4)
    const gap = nock.distanceTo(grip)
    if (t < ARROW_TIMING.nocked) {
      // pulled from the quiver: held by the nock, pointing up and back over the shoulder
      this.arrow.position.copy(nock)
      this.arrow.quaternion.copy(rh.getWorldQuaternion(new THREE.Quaternion()))
      return
    }
    this.peakGap = Math.max(this.peakGap, gap)
    // on the string: nock at the drawing hand, the shaft resting on the bow hand
    this.arrow.position.copy(nock)
    this.arrow.lookAt(grip)
    if (released(this.peakGap, gap, t)) {
      this.loosed = true
      const dir = grip.clone().sub(nock).normalize()
      this.flying.push({ obj: this.arrow, vel: dir.multiplyScalar(ARROW_TIMING.flight), age: 0, stuck: false })
      this.arrow = null
    }
  }

  dispose() {
    this.staff?.removeFromParent()
    this.weapon?.removeFromParent()
    this.fx.forEach((f) => f.obj.removeFromParent())
    this.arrow?.removeFromParent()
    this.flying.forEach((f) => f.obj.removeFromParent())
  }
}
