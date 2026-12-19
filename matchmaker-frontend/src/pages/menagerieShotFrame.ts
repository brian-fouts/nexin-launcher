// The Menagerie camera frames an archer's shot (owner 2026-12-19: arrows not drawn; "the camera perspective is
// overhead and offset. the direction the character is facing can be any direction"). Whatever way she faces and
// wherever the camera has been orbited to, while she shoots (and a little after) the camera eases to look between
// her and where her arrows land, and backs off just enough that both fit; then eases back. Keeps the camera's
// direction and the user's zoom (it only adds a shift and an extra distance, and takes them back out).
import * as THREE from 'three'

/** Metres of ground kept around her and the arrows' spot. */
export const SHOT_MARGIN = 1.6
/** Seconds the frame stays on the arrows after the shot (they can be seen stuck in the ground). */
export const SHOT_HOLD = 2.5
/** Ease rate (1/s). */
const RATE = 3

export class ShotFrame {
  private shift = new THREE.Vector3()
  private extra = 0
  private hold = 0
  private last = new THREE.Vector3()
  private want = new THREE.Vector3()
  private v = new THREE.Vector3()

  /**
   * Per frame, after the camera follow. `archer`: her ground position; `spot`: where her arrows land or lie (null:
   * none); `active`: she is shooting or standing still. Moves `target` and `camera` (no allocation).
   */
  step(dt: number, archer: THREE.Vector3, spot: THREE.Vector3 | null, active: boolean, camera: THREE.PerspectiveCamera, target: THREE.Vector3) {
    if (spot && active) { this.hold = SHOT_HOLD; this.last.copy(spot) } else if (!spot) this.hold = 0
    else this.hold = Math.max(0, this.hold - dt)
    let wantExtra = 0
    const base = camera.position.distanceTo(target) - this.extra
    if (this.hold > 0) {
      // look at the middle of her and the spot (on the ground plane the follow already holds)
      this.want.set((this.last.x - archer.x) / 2, 0, (this.last.z - archer.z) / 2)
      const half = Math.hypot(this.want.x, this.want.z) + SHOT_MARGIN
      const tv = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), t = Math.min(tv, tv * camera.aspect)
      wantExtra = Math.max(0, (half * 1.25) / t - base)
    } else this.want.set(0, 0, 0)
    const k = 1 - Math.exp(-dt * RATE)
    this.v.copy(this.shift)
    this.shift.lerp(this.want, k)
    this.v.subVectors(this.shift, this.v)
    target.add(this.v)
    camera.position.add(this.v)
    const extra = this.extra + (wantExtra - this.extra) * k, d = extra - this.extra
    this.extra = extra
    this.v.subVectors(camera.position, target)
    if (this.v.lengthSq() > 1e-12) camera.position.addScaledVector(this.v.normalize(), d)
  }

  /** A new creature: no shift, no extra distance. */
  reset() { this.shift.set(0, 0, 0); this.extra = 0; this.hold = 0 }
}
