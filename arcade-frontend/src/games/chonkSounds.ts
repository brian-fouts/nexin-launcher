/** Chonk Sticks' sounds for its game events (owner's Epidemic picks 2026-12-19, step 10 set 2026-12-20: heavy iron,
 *  chain, meat and bone; docs/art/chonk-sounds.md; credits in public/sfx/CREDITS.txt). "a|b" picks one at random. */
export const CHONK_SFX = {
  throw: "chonk_throw", // the hook leaves (heavy chain)
  hooked: "chonk_hooked", // a hook hit with no catch (gore squelch)
  catch: "chonk_catch1|chonk_catch2", // a catch: hook in, squelch, bone chomp, wet tail, mixed into one clip
  death: "chonk_death", // a chonk dies (deep monster breath)
  // HEADSHOT stays the step 7 clip until a recording of one deep male voice saying exactly "HEADSHOT" is found
  // (none in the Epidemic catalogue on 2026-12-20; docs/art/chonk-sounds.md)
  headshot: "headshot",
  bounce: "chonk_bounce1|chonk_bounce2|chonk_bounce3", // a hook bounces off a wall, a rock or an edge (the wall clang)
  revive: "chonk_revive", // a chonk respawns (healing cast)
  bite: "chonk_bite", // a grapple bites the fountain rim (iron claw into stone)
  snag: "chonk_snag", // a hook catches a snack or a mine (hook into a sack, chain jerk)
  snack: "chonk_snack", // a chonk grabs a power-up (a big creature's bite)
  buy: "chonk_buy", // you buy or upgrade (a heavy coin purse on a counter)
  save: "chonk_save", // a caught chonk dropped off the enemy's chain (heavy chain going slack)
} as const;

/** Shared clips Chonk still plays: the anvil (hook on hook, fountain spark, shield block). */
export const CHONK_SHARED = ["anvil"] as const;

/** Every clip Chonk can play (for the loader and the tests). */
export const CHONK_CLIPS: readonly string[] = [...Object.values(CHONK_SFX).flatMap((g) => g.split("|")), ...CHONK_SHARED];

export interface ChonkPlay { name: string; vol: number; gap?: number; delay?: number; exact?: boolean }

/** Events that stay silent in this step (later briefs may give them sounds). */
const SILENT = new Set(["arm", "grapple", "wall_down", "mine", "totem_down", "disarm"]);

/** How near (world units) a `hit` must be to a `chomp` in the same batch to be that catch's hit. */
const SAME_SPOT = 3;

/** The sounds for one event `e` of `batch` (the events of one update), as play() calls. A catch is one layered clip:
 *  a `hit` beside a `chomp` of the same batch is silent (no double squelch); a deny plays the catch, then the death. */
export function chonkSounds(e: any, batch: readonly any[], myId?: string): ChonkPlay[] {
  if (SILENT.has(e.k)) return [];
  switch (e.k) {
    case "throw": return [{ name: CHONK_SFX.throw, vol: 0.5 }];
    case "hit": {
      const caught = batch.some((o) => o.k === "chomp" && Math.hypot((o.x ?? 0) - (e.x ?? 0), (o.y ?? 0) - (e.y ?? 0)) <= SAME_SPOT);
      return caught ? [] : [{ name: CHONK_SFX.hooked, vol: 0.7 }];
    }
    case "chomp": return [{ name: CHONK_SFX.catch, vol: 0.8 }];
    case "headshot": return [{ name: CHONK_SFX.headshot, vol: 0.8, exact: true }];
    case "kill":
      return e.how === "deny"
        ? [{ name: CHONK_SFX.catch, vol: 0.8 }, { name: CHONK_SFX.death, vol: 0.6, exact: true, delay: 0.15 }]
        : [{ name: CHONK_SFX.death, vol: 0.6, exact: true }];
    case "boing": return [{ name: CHONK_SFX.bounce, vol: 0.45, gap: 0.2 }];
    case "thunk": return [{ name: CHONK_SFX.bounce, vol: 0.3, gap: 0.15 }];
    case "spark": return [{ name: "anvil", vol: 0.55, gap: 0.1 }];
    case "clang": return [{ name: "anvil", vol: 0.7 }];
    case "block": return [{ name: "anvil", vol: 0.4, gap: 0.2 }];
    case "bite": return [{ name: CHONK_SFX.bite, vol: 0.35, gap: 0.1 }];
    case "snag": return [{ name: CHONK_SFX.snag, vol: 0.45 }];
    case "snack": return [{ name: CHONK_SFX.snack, vol: 0.6 }];
    case "buy": return e.pid === myId ? [{ name: CHONK_SFX.buy, vol: 0.5 }] : [];
    case "save": return [{ name: CHONK_SFX.save, vol: 0.55 }];
    case "spawn": return [{ name: CHONK_SFX.revive, vol: 0.5 }];
    default: return [];
  }
}
