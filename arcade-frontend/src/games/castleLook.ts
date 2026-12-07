// Castle Squabble's castles look like Tower Defense's (owner): how one looks at a given health. Pure (tested).

/** Damage stage (Tower Defense castle.ts setStage, 0 intact .. 4 ruined) for the fraction of health left. */
export function castleStage(frac: number): number {
  if (frac > 0.8) return 0;
  if (frac > 0.6) return 1;
  if (frac > 0.4) return 2;
  if (frac > 0.2) return 3;
  return 4;
}

/** On fire near the end, as in Tower Defense below 5 lives (and once it's down). */
export const castleBurning = (frac: number) => frac <= 0.25;

/** The castle model spans about ±HALF world units (Castle Kit, r = 16); the sprite shows ±VIEW (room for smoke). */
export const CASTLE_HALF = 11;
export const CASTLE_VIEW = 22;

/** Sprite size in game units for a castle drawn with game radius `r` (the old square was 2r across). */
export const spriteSize = (r: number) => 2 * r * (CASTLE_VIEW / CASTLE_HALF);
