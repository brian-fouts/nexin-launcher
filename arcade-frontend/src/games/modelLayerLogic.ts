// The WebGL-free parts of modelLayer.ts and who is who in Shroom World and Bounty Hunters (owner: "all pc and npc art
// must be one of the models from the menagerie. all hazards must be either monsters themselves or created by
// monsters").
import type { RosterEntry } from "../td/render/horde";

export type ModelDraw = { key: string; kind: string; x: number; y: number; heading?: number; speed?: number; fight?: boolean;
  tint?: string | null };

/** Stable small numbers for string keys (Horde keys its characters by number). */
export class IdTable {
  private map = new Map<string, number>();
  get(key: string): number {
    let id = this.map.get(key);
    if (id === undefined) { id = this.map.size + 1; this.map.set(key, id); }
    return id;
  }
}

/** Facing from motion (radians, 0 = +x); standing still keeps the last facing; new: facing down the screen. */
export function faceFrom(prev: { x: number; y: number; heading: number } | undefined, x: number, y: number): number {
  if (!prev) return Math.PI / 2;
  const dx = x - prev.x, dy = y - prev.y;
  return Math.hypot(dx, dy) < 0.05 ? prev.heading : Math.atan2(dy, dx);
}

// ---------------------------------------------------------------- Shroom World (world units: a tile is 32)
/** The heroes the players are (by colour slot), and the monsters behind every hazard. */
export const HEROES = ["swordsman", "knight", "pirate", "ganfaul"];
export const SHROOM_ROSTER: Record<string, RosterEntry> = {
  swordsman: { model: "swordsman", name: "Paladin", gait: "run", height: 46, attack: "slash" },
  knight: { model: "knight", name: "Knight", gait: "run", height: 47 },
  pirate: { model: "pirate", name: "Gunslinger", gait: "run", height: 46, attack: "shoot" },
  ganfaul: { model: "ganfaul", name: "Wizard", gait: "run", height: 47, attack: "cast" },
  mutant: { model: "mutant", name: "The Mutant", gait: "walk", height: 54 },
  nightshade: { model: "nightshade", name: "Nightshade", gait: "walk", height: 52, attack: "cast" },
  troll: { model: "troll", name: "Troll", gait: "walk", height: 66 },
  archer: { model: "archer", name: "Erika the archer", gait: "walk", height: 48, attack: "shoot" },
  "fire-dragon": { model: "fire-dragon", name: "Fire dragon", gait: "fly", height: 96, attack: "fly", rate: 1, altitude: 40 },
};

/** What to draw for a Shroom World snapshot: every living player as their hero, every hazard's monster. */
export function shroomCast(g: { lvl: { i: number }; pl: any[]; en: any[] }): ModelDraw[] {
  const out: ModelDraw[] = [];
  for (const p of g.pl) if (p.al) out.push({ key: `p:${p.id}`, kind: HEROES[p.c % HEROES.length], x: p.x, y: p.y, heading: p.a });
  g.en.forEach((e, i) => {
    const key = `${g.lvl.i}:${i}`;
    if (e.k === "patrol" || e.k === "pack")
      e.p.forEach(([x, y]: number[], j: number) => out.push({ key: `${key}:${j}`, kind: "mutant", x, y, heading: e.f?.[j] }));
    else if (e.k === "chase") out.push({ key, kind: "nightshade", x: e.p[0][0], y: e.p[0][1] });
    else if (e.k === "spin") out.push({ key, kind: "troll", x: e.c[0], y: e.c[1], heading: Math.PI / 2, fight: true });
    else if (e.k === "boom") {
      const kind = e.by === "fire-dragon" ? "fire-dragon" : "archer";
      const [sx, sy] = e.s ?? e.h;
      out.push({ key, kind, x: sx, y: sy, heading: Math.atan2(e.h[1] - sy, e.h[0] - sx), speed: 0,
        fight: kind === "archer" ? (e.fz ?? 0) > 0.35 || !!e.bl : !!e.bl });
    }
  });
  return out;
}

/** Fire dragons breathing onto their spots right now: Tower Defense's flame jet from the post to the spot, the spot
 *  burning (breathFx.ts). */
export function shroomBreaths(en: any[]): import("./breathFxLogic").Breath[] {
  const out: import("./breathFxLogic").Breath[] = [];
  en.forEach((e, i) => {
    if (e.k !== "boom" || e.by !== "fire-dragon" || !e.bl) return;
    const [sx, sy] = e.s ?? e.h;
    out.push({ id: 1000 + i, x: sx, z: sy, x2: e.h[0], z2: e.h[1], frost: false, p: 0.4, r: e.r * 0.8 });
  });
  return out;
}

// ---------------------------------------------------------------- Bounty Hunters (world units: a hunter's radius is 16)
// the rogue assassin (owner: "it should look like a rogue assassin"): the Menagerie's Ninja with a dagger, knife stab clip
export const BOUNTY_ROSTER: Record<string, RosterEntry> = {
  ninja: { model: "ninja", name: "Ninja assassin", gait: "run", height: 76, weapon: { kind: "dagger", metres: 1.8 } },
};

/** Hunters (and their decoys) as ninja assassins (whose is whose: a ring in their colour on the 2D layer); `st` = mid-stab. */
export function bountyCast(hunters: any[]): ModelDraw[] {
  return hunters.map((h) => ({ key: `h:${h.id}`, kind: "ninja", x: h.x, y: h.y, heading: h.a, fight: !!h.st }));
}
