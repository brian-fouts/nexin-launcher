// When the Menagerie's victim body shows and how far it keeps from the creature's legs (owner 2026-12-19: the body lay
// inside the vampire's legs on Stand still). Pure, so the button switching is tested without three.js or a model.

export type VictimKind = 'feed' | 'drag' | 'cover'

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
  /** A button's clip ended: the body goes with it (a late end from a replaced clip changes nothing). */
  end(button: string): VictimKind | null {
    if (button === this.button) this.hide()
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
