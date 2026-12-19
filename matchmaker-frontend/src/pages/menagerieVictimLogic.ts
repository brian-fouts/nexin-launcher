// When the Menagerie's victim body shows and how far it keeps from the creature's legs (owner 2026-12-19: the body lay
// inside the vampire's legs on Stand still). Pure, so the button switching is tested without three.js or a model.
import { RELEASE_S } from './menagerieLogic'

export type VictimKind = 'feed' | 'drag' | 'cover' | 'drop'

/**
 * Which body (if any) is on show. Only a feed / drag / cover button's clip shows it: the clip's end, any other button,
 * a gait or Stand still, a look change or a new creature hides it at once.
 */
export class VictimShow {
  kind: VictimKind | null = null
  private button: string | null = null
  constructor(private buttons: Record<string, VictimKind>) {}
  /** A button's clip started (another button replacing a victim clip hides the body). */
  start(button: string): VictimKind | null {
    this.kind = this.buttons[button] ?? null
    this.button = this.kind ? button : null
    return this.kind
  }
  /** A button's clip ended: the body goes with it (a late end from a replaced clip changes nothing). A drop's body
   *  stays lying where it fell (its clip is shorter than the let-go) until the next control. */
  end(button: string): VictimKind | null {
    if (button === this.button && this.kind !== 'drop') this.hide()
    return this.kind
  }
  /** Any other control (a gait, Stand still, a look, a new creature). */
  hide() { this.kind = null; this.button = null }
}

/** Space kept between the creature's legs and the body (m): bone centres, so a limb's thickness on both sides. */
export const LEG_CLEAR = 0.25

/**
 * How far to push the body ahead (m, along the creature's facing) so it never reaches into the creature's legs:
 * `legs` are the creature's leg bones and `body` the body's bones, each as its distance ahead of the creature.
 */
export function clearShift(legs: readonly number[], body: readonly number[], clear = LEG_CLEAR): number {
  if (!legs.length || !body.length) return 0
  return Math.max(0, Math.max(...legs) + clear - Math.min(...body))
}

/** F6 A3: whether the body is in the hands (the dragged pose at the hand anchor) or lying on the ground, `t` s into a
 *  `kind` clip: a drag / hold always in the hands; a cover / drop lets go at RELEASE_S; a feed lies from the start. */
export function heldAt(kind: VictimKind, t: number): boolean {
  if (kind === 'drag') return true
  if (kind === 'cover' || kind === 'drop') return t < RELEASE_S[kind]
  return false
}

/** How far back along the hands' path (m) the dragged body's feet trail: about half a body. */
export const TRAIL = 0.6

/**
 * Which way (unit x/z) a dragged body's feet point: toward where the hands were TRAIL m back along their path
 * (`trail`, oldest first, newest = the hands now), so it swings behind on a turn; `facing` (the dragger's facing,
 * unit x/z) until the hands have moved that far, blended in over the first TRAIL m.
 */
export function trailDir(trail: readonly [number, number][], facing: [number, number], back = TRAIL): [number, number] {
  const n = trail.length
  let walked = 0, x = facing[0], z = facing[1]
  if (n >= 2) {
    const [hx, hz] = trail[n - 1]
    for (let i = n - 2; i >= 0; i--) {
      walked += Math.hypot(trail[i][0] - trail[i + 1][0], trail[i][1] - trail[i + 1][1])
      if (walked >= back || i === 0) {
        const dx = trail[i][0] - hx, dz = trail[i][1] - hz, d = Math.hypot(dx, dz)
        if (d > 1e-6) { const k = Math.min(1, walked / back); x = facing[0] * (1 - k) + (dx / d) * k; z = facing[1] * (1 - k) + (dz / d) * k }
        break
      }
    }
  }
  const d = Math.hypot(x, z) || 1
  return [x / d, z / d]
}
