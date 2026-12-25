// Where a sound in the escape games is heard (feedback d6a3f76d: "i hear loud explosions immediately but i don't see
// anything exploding. sound effects need to be localized"; docs/art/README.md "Localized and on screen"): only events
// in the player's view, quieter with distance from their character, panned by where they are on screen. The same
// shape as Of Fire and Fang (fangSound.ts distDb/panOf), in this world's units. Pure (tested); escape.ts plays them.

/** Full volume within this many tiles of the player's character, then half as loud per doubling of the distance. */
export const HEAR_FULL = 4;
/** Silent past this many tiles, even on a screen that shows more. */
export const HEAR_FAR = 24;
/** Tiles past the edge of the screen an event is still heard (a blast reaching into view). */
export const HEAR_MARGIN = 1.5;
/** The widest stereo pan, at the screen's edge. */
export const HEAR_PAN = 0.6;

export type Rect = readonly [number, number, number, number];
export type Heard = { gain: number; pan: number };
type Ev = { k: string; x?: number; y?: number; fx?: number; fy?: number; who?: string; by?: string };

/** How an event at world (x, y) sounds from `ear` with world rect `view` on screen (`T` units a tile); null: not at all. */
export function hear(x: number, y: number, ear: readonly [number, number], view: Rect, T: number): Heard | null {
  const m = HEAR_MARGIN * T;
  if (!(x >= view[0] - m && x <= view[2] + m && y >= view[1] - m && y <= view[3] + m)) return null;
  const d = Math.hypot(x - ear[0], y - ear[1]) / T;
  if (!(d <= HEAR_FAR)) return null;
  const across = ((x - view[0]) / Math.max(1, view[2] - view[0])) * 2 - 1;
  return { gain: d <= HEAR_FULL ? 1 : HEAR_FULL / d, pan: HEAR_PAN * Math.max(-1, Math.min(1, across)) };
}

const FULL: Heard = { gain: 1, pan: 0 };

/**
 * How event `e` sounds. No place (level clear, finish, game over): everywhere. Yours (`me` did it, or it happened to
 * you): always, in full. Anything else by hear(); nothing while `view` is null (a level not drawn yet: no blast of
 * the whole map on load). A teleport is heard at whichever end is louder.
 */
export function hearEvent(e: Ev, me: string | undefined, ear: readonly [number, number], view: Rect | null, T: number): Heard | null {
  if (e.x === undefined || e.y === undefined) return FULL;
  if (me !== undefined && e.k !== "boom" && (e.who === me || e.by === me)) return FULL; // (a boom's `by` is a monster kind)
  if (!view) return null;
  const a = hear(e.x, e.y, ear, view, T);
  const b = e.fx === undefined || e.fy === undefined ? null : hear(e.fx, e.fy, ear, view, T);
  return b && (!a || b.gain > a.gain) ? b : a;
}
