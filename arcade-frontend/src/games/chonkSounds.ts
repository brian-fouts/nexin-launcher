/** Chonk Sticks' sounds for its game events (owner's Epidemic picks, 2026-12-19; credits in public/sfx/CREDITS.txt).
 *  The bounce file held three impacts: one clip each, picked at random. */
export const CHONK_SFX = {
  throw: "chonk_throw", // the hook leaves (heavy chain)
  hooked: "chonk_hooked", // a hook catches a chonk (gore splat)
  death: "chonk_death", // a chonk dies (deep monster breath)
  bounce: "chonk_bounce1|chonk_bounce2|chonk_bounce3", // a hook bounces off a wall or rock (metal impact)
  revive: "chonk_revive", // a chonk respawns (healing cast)
} as const;
