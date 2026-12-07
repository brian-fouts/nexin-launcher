// How a Bling My Grunt grunt looks at a player's upgrade levels (owner: "each grunt upgrade must be visually shown as a
// modification to the base character. every upgrade should have, lets say 20 levels"). The base character is the
// Menagerie's Warrok the orc with his axe; every track changes him a little at every level, and the metal changes
// every 5 levels (iron -> bronze -> steel -> gold). WebGL-free (blingDress.ts builds it in three.js).
export type Levels = Record<string, number>;
export const METALS = ["#6f6a63", "#b07a3c", "#c9ced6", "#f2c443"]; // iron, bronze, steel, gold
export const tierOf = (lv: number) => Math.min(3, Math.floor(lv / 5)); // levels 0-4, 5-9, 10-14, 15-20
export const metalOf = (lv: number) => METALS[tierOf(lv)];

export type Look = {
  /** damage: the axe grows (1 -> 1.6) and its head's metal changes */
  axe: { scale: number; metal: string };
  /** splash: the axe head burns brighter (0 -> 1) */
  burn: number;
  /** attack speed: swings faster (1 -> 2.2); from level 10 a second axe in the other fist */
  swing: number; twin: boolean;
  /** armour: shoulder plates grow (0 = none) and from level 10 a helmet, all in the armour's metal */
  plates: number; helmet: boolean; armorMetal: string;
  /** health: the orc himself grows (1 -> 1.3) */
  bulk: number;
  /** regeneration: a green life glow (0 -> 1) */
  glow: number;
  /** move speed: boots (0 = barefoot) in their metal, and a dust trail from level 5 */
  boots: number; bootMetal: string; dust: boolean;
};

export function lookFor(lv: Levels): Look {
  const L = (k: string) => Math.max(0, Math.min(20, lv[k] ?? 0));
  return {
    axe: { scale: 1 + 0.03 * L("damage"), metal: metalOf(L("damage")) },
    burn: L("splash") / 20,
    swing: 1 + 0.06 * L("atk_speed"), twin: L("atk_speed") >= 10,
    plates: L("armor") ? 0.5 + L("armor") / 20 : 0, helmet: L("armor") >= 10, armorMetal: metalOf(L("armor")),
    bulk: 1 + 0.015 * L("health"),
    glow: L("regen") / 20,
    boots: L("move_speed") ? 0.6 + L("move_speed") / 25 : 0, bootMetal: metalOf(L("move_speed")), dust: L("move_speed") >= 5,
  };
}

/** A key that changes whenever the 3D model must be re-dressed (sizes in steps of 2 levels, metals by tier). */
export function dressKey(lv: Levels): string {
  return ["damage", "splash", "atk_speed", "armor", "move_speed"].map((k) => `${k}${Math.floor((lv[k] ?? 0) / 2)}`).join(",");
}
