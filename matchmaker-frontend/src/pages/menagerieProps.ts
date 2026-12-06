// Props the Mixamo characters hold (owner: the archer needs an arrow she actually draws; the wizard gets a staff
// that belongs in his hands). Built in code: a gnarled staff with a glowing crystal, and arrows (wooden shaft,
// iron broadhead, three fletchings) that are nocked, drawn and loosed in time with the "Shooting Arrow" clip.
import * as THREE from 'three'

export type PropKind = 'staff' | 'arrows'

const UP = new THREE.Vector3(0, 1, 0)

/** A tapered, slightly crooked wooden staff, 1.75 m, its origin at the grip; +y points to the crystal. */
export function makeStaff(): THREE.Group {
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
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.04, 0).scale(1, 1.6, 1),
    new THREE.MeshStandardMaterial({ color: '#8fd6ff', emissive: '#3aa8ff', emissiveIntensity: 1.6, roughness: 0.15, metalness: 0.1 }))
  crystal.position.y = top + 0.11
  crystal.name = 'crystal'
  g.add(crystal)
  const light = new THREE.PointLight('#6cc4ff', 0.6, 2.5)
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
    if (kind === 'staff') {
      this.staffHand = bone(staffHand)
      this.staff = makeStaff()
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
    this.arrow?.removeFromParent()
    this.flying.forEach((f) => f.obj.removeFromParent())
  }
}
