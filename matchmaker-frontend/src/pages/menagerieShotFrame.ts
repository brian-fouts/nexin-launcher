// The Menagerie camera shows an archer's arrows where they land (owner 2026-12-19: arrows not drawn; "the camera
// perspective is overhead and offset. the direction the character is facing can be any direction"). While she draws
// the camera stays on her (the arrow on the string reads up close). When she looses (art-director 2026-12-19: the glide
// starts at the release), the look-at glides (ease in and out, never a jump) at the same distance to where the arrows
// come down, arriving as they go in, so they fill a good part of the frame; it holds there, then glides back to her.
// Only a loosed arrow arms it (never Stand still or old arrows); any wheel or drag
// by the user cancels it at once: the look-at glides back to her (same ease), keeping the user's new zoom and angle.
// It never changes the camera's distance or angle.
import * as THREE from 'three'

/** Seconds of each glide (to the arrows, back to her). */
export const SHOT_EASE = 1
/** Seconds the view stays on the arrows after it gets there (the last loosed arrow's glide). */
export const SHOT_HOLD = 2.2
/** Look this high above the arrows (m): they sit just below the middle of the frame. */
export const SHOT_LOOK_Y = 0.25
/** Longest frame step it takes (s): a hitch never turns into a jump. */
const MAX_DT = 1 / 30

const smooth = (u: number) => u * u * (3 - 2 * u)

export class ShotFrame {
  /** What it has added to the camera and target so far (the user's own view is the rest). */
  private shift = new THREE.Vector3()
  private from = new THREE.Vector3()
  private to = new THREE.Vector3()
  private v = new THREE.Vector3()
  private u = 1 // glide progress, 1 = arrived
  private hold = 0
  private onArrows = false
  private seen = -1 // the archer's loosed-arrow count already handled (-1: not yet read, old arrows never arm it)

  /**
   * Per frame, after the camera follow. `shots`: arrows loosed so far (PropRig.loosedCount); `spot`: the middle of where
   * this shot's arrows go in (null: none). Moves `target` and `camera` by the same amount (no allocation).
   */
  step(dt: number, shots: number, spot: THREE.Vector3 | null, camera: THREE.Camera, target: THREE.Vector3) {
    dt = Math.min(Math.max(dt, 0), MAX_DT)
    if (this.seen < 0) this.seen = shots
    if (shots !== this.seen) {
      this.seen = shots
      if (spot) { // glide from wherever it is now to look at the arrows
        this.from.copy(this.shift)
        this.to.set(spot.x, spot.y + SHOT_LOOK_Y, spot.z).sub(target).add(this.shift) // target minus shift: her own look-at
        this.u = 0
        this.hold = SHOT_HOLD
        this.onArrows = true
      }
    }
    if (this.u >= 1 && this.onArrows && (this.hold -= dt) <= 0) { // back to her
      this.onArrows = false
      this.from.copy(this.shift)
      this.to.set(0, 0, 0)
      this.u = 0
    }
    if (this.u >= 1) return
    this.u = Math.min(1, this.u + dt / SHOT_EASE)
    this.v.copy(this.shift)
    this.shift.lerpVectors(this.from, this.to, smooth(this.u))
    this.v.subVectors(this.shift, this.v)
    target.add(this.v)
    camera.position.add(this.v)
  }

  /** The user wheeled or dragged: no more holding on the arrows; the look-at glides back to her from where it is (the
   *  glide moves camera and target together, so the user's zoom and angle stay theirs). Verifier 2026-12-19: zeroing
   *  the shift here froze the look-at ~8 m from her and she walked off screen. */
  cancel() {
    this.hold = 0
    this.onArrows = false
    if (this.shift.lengthSq() < 1e-12) { this.shift.set(0, 0, 0); this.u = 1; return }
    this.from.copy(this.shift)
    this.to.set(0, 0, 0)
    this.u = 0
  }

  /** A new creature (fresh camera): nothing shifted, its loosed arrows read afresh. */
  reset() { this.shift.set(0, 0, 0); this.u = 1; this.hold = 0; this.onArrows = false; this.seen = -1 }

  /** Gliding to or from the arrows, or holding on them. */
  get busy(): boolean { return this.onArrows || this.u < 1 }
}
