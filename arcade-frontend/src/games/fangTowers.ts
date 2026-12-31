// Of Fire and Fang: who stands on a watchtower is drawn up on its platform (owner 2026-12-31: "archers should be in the
// watchtowers not under them"). The server puts a posted bowman on the tower's own middle, where nobody can walk, so the
// spot alone tells; a body is never lifted. DOM- and scene-free: fangScene and fang.ts ask for the height.
import type { CutBox } from "./fangBuildingCut";

/** The platform's top above the tower's foot (m): art/fangBuildings.ts `watchtower`. */
export const DECK_M = 5.8;
/** This near the middle of a tower (m) is on it. */
const ON_M = 0.4;

/** The height of the platform at scene x, z, or null: no tower's middle is there. */
export function deckAt(boxes: readonly CutBox[], x: number, z: number): number | null {
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.tower && b.top - b.y0 > DECK_M && Math.abs((b.x0 + b.x1) / 2 - x) <= ON_M && Math.abs((b.z0 + b.z1) / 2 - z) <= ON_M) return b.y0 + DECK_M;
  }
  return null;
}

/** How far behind a raised body (map metres north) the ground lies that the cursor points at: `up` metres above the
 *  ground, seen by a camera `cam.up` over and `cam.back` behind it. */
export const pickShift = (up: number, cam: { up: number; back: number }) => (up * cam.back) / cam.up;
