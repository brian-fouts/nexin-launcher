// Of Fire and Fang step 6 review, round 2: the let-go's toe dip (-3.5 cm at the drag -> release join) is the
// cross-fade's, not a clip's: the release's toes stay >= 1.2 cm every frame, the drag's >= 2.9, but a per-joint slerp
// between the two folds the legs and dips them up to 5 cm under the ground, depending on the drag's phase. While a
// cross-fade runs, the model is raised over its root just enough to keep the lowest toe TOE_CLEAR up; once the fade is
// over the raise eases back to 0 (no drop). The re-grab's fades (the release backward, into the drag) get the same, and
// so does the whole grab (`hold`): played backward and slowed, the release's stand-to-crouch takes a toe under the ground.
import * as THREE from 'three'

/** The clips' own lowest toe (the release): what the fade is held to. */
export const TOE_CLEAR = 0.012
/** How fast the raise eases back once the fade is over (m/s). */
export const LIFT_EASE = 0.4

/** What it raises: a CharacterActor (its root, the raise of its model, whether a cross-fade runs). */
export interface Liftable {
  readonly object: THREE.Object3D
  readonly lift: number
  setLift(y: number): void
  readonly blending: boolean
}

const P = new THREE.Vector3()

export class ToeLift {
  private toes: THREE.Object3D[] = []
  private of: THREE.Object3D | null = null

  /** The lowest toe joint over the root (m, without the raise). Infinity without toes. */
  lowest(a: Liftable): number {
    if (this.of !== a.object) {
      this.of = a.object
      this.toes = []
      a.object.traverse((o) => { if (/ToeBase$/.test(o.name)) this.toes.push(o) })
    }
    if (!this.toes.length) return Infinity
    a.object.updateMatrixWorld(true)
    let low = Infinity
    for (const t of this.toes) low = Math.min(low, P.setFromMatrixPosition(t.matrixWorld).y)
    return low - a.object.position.y - a.lift
  }

  /** Per frame, after the mixer: raises the model while a fade (or `hold`: a move that needs it) dips the toes, eases
   *  the raise out after. */
  step(a: Liftable, dt: number, hold = false): number {
    const low = this.lowest(a)
    const want = (hold || a.blending) && low < TOE_CLEAR ? TOE_CLEAR - low : 0
    const y = want >= a.lift ? want : Math.max(want, a.lift - LIFT_EASE * dt)
    if (y !== a.lift) { a.setLift(y); a.object.updateMatrixWorld(true) }
    return y
  }
}
