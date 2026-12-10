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

/** What a castle sprite was last rendered with (P3: it is re-rendered only when one of these changes, or a few times a
 *  second while it smokes or burns). `t`: when, ms. */
export type CastleLook = { stage: number; burning: boolean; color: string; px: number; t: number };
/** Re-renders a second at most while a castle smokes (stage ≥ 2) or burns (its smoke and fire move). */
export const CASTLE_FX_HZ = 10;
/** Does it smoke or burn (moving smoke and fire: re-rendered at CASTLE_FX_HZ)? */
export const castleAnimated = (stage: number, burning: boolean) => burning || stage >= 2;

/** Should the castle be rendered again (P3)? Yes for the first render, a new stage, burning flag, colour or size, and
 *  at most CASTLE_FX_HZ a second while animated; otherwise the cached canvas is drawn. */
export function castleNeedsRender(prev: CastleLook | null, next: Omit<CastleLook, "t">, now: number): boolean {
  if (!prev) return true;
  if (prev.stage !== next.stage || prev.burning !== next.burning || prev.color !== next.color || prev.px !== next.px) return true;
  return castleAnimated(next.stage, next.burning) && now - prev.t >= 1000 / CASTLE_FX_HZ - 0.5;
}
