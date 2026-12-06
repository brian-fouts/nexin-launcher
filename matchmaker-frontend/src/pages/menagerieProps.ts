// Props the Mixamo characters hold (owner: the archer needs an arrow she actually draws; the wizard gets a staff
// that belongs in his hands). Built in code: a gnarled staff with a glowing crystal, and arrows (wooden shaft,
// iron broadhead, three fletchings) that are nocked, drawn and loosed in time with the "Shooting Arrow" clip.
import * as THREE from 'three'

export type PropKind = 'staff' | 'skullstaff' | 'arrows' | 'greatsword' | 'axe' | 'pistol'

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
  g.add(barrel, stock, grip, butt, lock, hammer)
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
    const vane = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 0.1).translate(0.011, 0, 0.08).rotateX(0), fletch)
    vane.geometry.rotateX(Math.PI / 2)
    vane.geometry.translate(0, 0, 0.16)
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

  constructor(private kind: PropKind, private bone: (name: string) => THREE.Object3D | null, private world: () => THREE.Object3D | null,
    staffHand = 'RightHand') {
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
    this.upright.copy(want)
  }

  /** Per frame, after the mixer: follow the hands; `clip` is the playing one-shot ('shoot' drives the arrow). */
  update(dt: number, clip: { name: string; time: number } | null) {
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
      this.staff.quaternion.copy(q).multiply(this.staffOffset)
      this.staff.quaternion.slerp(this.upright, 0.75)
      const crystal = this.staff.getObjectByName('glow') as THREE.PointLight
      const casting = !!clip && clip.name !== 'hit' && clip.name !== 'die'
      crystal.intensity = THREE.MathUtils.lerp(crystal.intensity, casting ? 3.5 : 0.6, Math.min(1, dt * 6))
    }
    if (this.weapon && w) this.updateWeapon(w)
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
    this.flying = this.flying.filter((f) => {
      if (f.age < 6) return true
      f.obj.removeFromParent()
      return false
    })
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
    this.arrow?.removeFromParent()
    this.flying.forEach((f) => f.obj.removeFromParent())
  }
}
