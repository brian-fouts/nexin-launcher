// When the Menagerie's victim body shows and how far it keeps from the creature's legs (owner 2026-12-19: the body lay
// inside the vampire's legs on Stand still). Pure, so the button switching is tested without three.js or a model.
import { RELEASE_S } from './menagerieLogic'

export type VictimKind = 'feed' | 'drag' | 'cover' | 'drop'

/** The grab (step 6 review: Drag body again on a body lying where it fell jumped it 1.5 m into his hands): the release
 *  played backward, he stoops to the body and takes it by the wrists. Not a page button: the scene plays it before the
 *  drag. Its body is a drag's, and stays in the hands when it ends (the drag takes it on). */
export const GRAB = 'hide-grab'

/**
 * Which body (if any) is on show. Only a feed / drag / cover button's clip shows it: the clip's end, any other button,
 * a gait or Stand still, a look change or a new creature hides it at once.
 */
export class VictimShow {
  kind: VictimKind | null = null
  private button: string | null = null
  constructor(private buttons: Record<string, VictimKind>) {}
  /** A button's clip started. Feedback 2026-12-19 (FB12, step 4 review): a body never pops out on another clip: a drag
   *  cut short (a hit, a death) lets go there, and a body lying after a drop or a feed stays lying where it is. A
   *  cover's body goes with another clip (it was being buried). */
  start(button: string): VictimKind | null {
    const k = this.buttons[button] ?? null
    if (!k && (this.kind === 'drag' || this.kind === 'drop' || this.kind === 'feed')) {
      this.kind = this.kind === 'drag' ? 'drop' : this.kind; this.button = null; return this.kind
    }
    this.kind = k
    this.button = this.kind ? button : null
    return this.kind
  }
  /** A button's clip ended (a late end from a replaced clip changes nothing): a fed or dropped body stays lying where
   *  it is (step 4 review: no pop out after the rise); a drag's or a cover's goes with its clip. */
  end(button: string): VictimKind | null {
    if (button === this.button && this.kind !== 'drop' && this.kind !== 'feed' && button !== GRAB) this.hide()
    else if (button === this.button) this.button = null
    return this.kind
  }
  /** Its own clip is playing (a feed drains the body only while it lasts). */
  get active(): boolean { return this.button !== null }
  /** A body that stays out through other clips: in the hands, or lying after a drop or a feed. */
  get stays(): boolean { return this.kind === 'drag' || this.kind === 'drop' || this.kind === 'feed' }
  /** Whether the body stays out when the player presses something that isn't its button: a control (a gait, Stand
   *  still, a look) keeps a body in the hands (the graph lets it go: FB12) or being fed on (he rises from it first:
   *  step 4 review round 2, it jumped 18 cm as he rose); another action keeps a lying one too (round 1: a Claw rake
   *  after a feed popped it out). */
  keepsOn(control: boolean): boolean { return control ? this.kind === 'drag' || (this.kind === 'feed' && this.active) : this.stays }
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

/** The creature stops his walk for a body clip (they are in place; Drag body travels its own path, menagerieDragPath.ts):
 *  round 2, the Menagerie kept walking him forward during Drag body, so the dragged body trailed back under him. */
export function holdsStill(kind: VictimKind | undefined): boolean { return kind === 'drag' || kind === 'drop' || kind === 'cover' }
