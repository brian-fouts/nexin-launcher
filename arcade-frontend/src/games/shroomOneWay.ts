// Shroom World's one-way checkpoint bands (plan docs/feedback-2026-12-13.md step 10; tech SW15). The server sends each
// band's geometry once per level (static `bd`, arcade-backend escape.Band.view): [fx, fy, near, far, lo, hi]: the
// forward normal (axis-aligned, along the route), the near/far edge lines as s = fx*x + fy*y and the lateral span as
// l = -fy*x + fx*y (world units). The step 7 art (shroomBands.bandForward) takes its forward direction from here.

export type BandGeom = readonly [number, number, number, number, number, number];

/** The forward normal [fx, fy] of the band whose box holds world point (x, y) (a band tile's centre, say), or null. */
export function bandForwardAt(bd: readonly BandGeom[] | undefined, x: number, y: number): [number, number] | null {
  for (const [fx, fy, near, far, lo, hi] of bd ?? []) {
    const s = fx * x + fy * y, l = -fy * x + fx * y;
    if (s >= near && s <= far && l >= lo && l <= hi) return [fx, fy];
  }
  return null;
}

/** The L1 hint-row tip once you have crossed band k of n (shown once, by ShroomTeach). */
export function noWayBackText(k: number, n: number): string {
  return `Checkpoint ${k}/${n}: no way back`;
}

/** The teaching moment for TeachMoments.checkpoint: your crossed band (`cr`, own entry) and the level's bands. */
export function checkpointMoment(cr: number | undefined, bd: readonly BandGeom[] | undefined): string | null {
  return cr && bd?.length ? noWayBackText(cr, bd.length) : null;
}

/** The HUD message line when someone comes back: a checkpoint band revive names the band, a touch names the saver. */
export function reviveText(e: { who: string; by?: string; band?: number }): string {
  if (e.band) return `${e.who} is back at checkpoint ${e.band}${e.by ? ` (${e.by} crossed it)` : ""}`;
  return e.by ? `${e.by} saved ${e.who}!` : `${e.who} is back`;
}
