// Of Fire and Fang step 6 review: how the Menagerie's vampire moves to and with a body lying on the ground, where his
// clips don't carry him. Kneel to feed after a drag: from the let-go crouch straight into the drink, his hips carried
// on to where the drink puts his mouth on the body's neck (it lay 50 cm past his mouth; he stood up and knelt again).
// Drag body again on a body he let go of: a short turn / shuffle onto the spot, then the grab (the release backward),
// his hands held on its wrists as they close (it jumped 1.5 m into his hands). Allocation-free per frame.
import * as THREE from 'three'
import { RootPin, smooth, type XZ } from './menagerieRootPin'
import { handAnchor, handBones, type Hands } from './fangDragMath'

/** What it moves: a CharacterActor (the root it walks, the object it draws, its heading). */
export interface Mover {
  readonly position: THREE.Vector3
  readonly object: THREE.Object3D
  readonly headingNow: number
  move(o: { speed: number; heading?: number }): void
}

/** The turn / shuffle onto the grab's spot: at most this far (m; farther, no grab) and this quick. */
export const SHUFFLE_MAX = 1
const SHUFFLE_SPEED = 0.8 // m/s
const TURN_SPEED = 2.5 // rad/s
const P = new THREE.Vector3(), D: XZ = { x: 0, z: 0 }

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

export class BodyMoves {
  readonly pin = new RootPin()
  private bone: 'hips' | 'hands' = 'hips'
  /** graph states the pin lives through (it ends on any other) */
  private keep: readonly string[] = []
  private of: THREE.Object3D | null = null
  private hips: THREE.Object3D | null = null
  private hands: Hands | null = null
  private walk: { fx: number; fz: number; tx: number; tz: number; h: number; t: number; dur: number; done: () => void } | null = null

  private bonesOf(o: THREE.Object3D) {
    if (this.of === o) return
    this.of = o
    this.hips = null
    o.traverse((b) => { if (!this.hips && /Hips$/.test(b.name)) this.hips = b })
    this.hands = handBones(o)
  }

  /** The hips (world x / z) into `out`; null without hips. */
  hipsAt(a: Mover, out: XZ): XZ | null {
    this.bonesOf(a.object)
    if (!this.hips) return null
    a.object.updateMatrixWorld(true)
    P.setFromMatrixPosition(this.hips.matrixWorld)
    out.x = P.x; out.z = P.z
    return out
  }

  /** Holds the hips where they are and carries them to `to` over `dur` s, through the graph states `keep`. */
  pinHips(a: Mover, to: XZ, dur: number, keep: readonly string[]): boolean {
    const from = this.hipsAt(a, { x: 0, z: 0 })
    if (!from) return false
    this.bone = 'hips'
    this.keep = keep
    this.pin.start(from, to, dur)
    return true
  }

  /** Holds the hand anchor on `at` from `delay` s on, for `dur` s (eased in over `ease`): the grab's hands. */
  pinHands(a: Mover, at: XZ, dur: number, delay: number, ease: number) {
    this.bonesOf(a.object)
    if (!this.hands) return
    this.bone = 'hands'
    this.keep = []
    this.pin.start(at, at, dur, ease, delay)
  }

  /** A graph state was entered: a pin not meant to live through it ends. */
  entered(state: string) { if (this.pin.active && this.bone === 'hips' && !this.keep.includes(state)) this.pin.stop() }

  /** Any button: everything under way stops where it is (a shuffle's promise resolves false). */
  stop() {
    this.pin.stop()
    const w = this.walk
    this.walk = null
    w?.done()
  }

  get busy(): boolean { return this.pin.active || this.walk !== null }

  /**
   * Turns and shuffles him onto (x, z) facing `heading` (radians, 0 = +z): resolves true once there, false when
   * stopped first or the spot is farther than SHUFFLE_MAX.
   */
  shuffle(a: Mover, x: number, z: number, heading: number): Promise<boolean> {
    this.stop()
    const d = Math.hypot(x - a.position.x, z - a.position.z), turn = Math.abs(wrap(heading - a.headingNow))
    if (d > SHUFFLE_MAX) return Promise.resolve(false)
    a.move({ speed: 0, heading })
    if (d < 0.02 && turn < 0.05) { // there already (Drop body, then Drag body): no pause
      a.position.x = x; a.position.z = z
      return Promise.resolve(true)
    }
    const dur = Math.min(1, Math.max(0.25, d / SHUFFLE_SPEED, turn / TURN_SPEED))
    return new Promise((resolve) => {
      const w = { fx: a.position.x, fz: a.position.z, tx: x, tz: z, h: heading, t: 0, dur, done: () => {} }
      w.done = () => resolve(w.t >= w.dur) // stopped early: false
      this.walk = w
    })
  }

  /** Per frame, after the creature's mixer: the shuffle and the pin move his root. */
  step(a: Mover, dt: number) {
    const w = this.walk
    if (w) {
      w.t += dt
      const k = smooth(w.t / w.dur)
      a.position.x = w.fx + (w.tx - w.fx) * k
      a.position.z = w.fz + (w.tz - w.fz) * k
      a.object.position.x = a.position.x; a.object.position.z = a.position.z
      if (w.t >= w.dur) { this.walk = null; a.object.quaternion.setFromAxisAngle(UP, w.h); w.done() }
    }
    if (!this.pin.active) return
    this.bonesOf(a.object)
    a.object.updateMatrixWorld(true)
    if (this.bone === 'hips' && this.hips) P.setFromMatrixPosition(this.hips.matrixWorld)
    else if (this.bone === 'hands' && this.hands) handAnchor(this.hands, P)
    else { this.pin.stop(); return }
    const d = this.pin.step(dt, P, D)
    a.position.x += d.x; a.position.z += d.z
    a.object.position.x += d.x; a.object.position.z += d.z
    a.object.updateMatrixWorld(true)
  }
}
const UP = new THREE.Vector3(0, 1, 0)
