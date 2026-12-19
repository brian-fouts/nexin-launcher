// What a Castle Squabble building is, for the HUD's selection panel and tile hover (owner, 2026-12-09: "i dont need that
// to say click to build or spawns every. i need you to tell me what it is"). DOM-free so it is tested.
// Owner 2026-12-10 (brief "Roster: ground/air, melee/ranged, weapons", "HUD info text"): every text is generated from the
// unit's data (castle.py UNITS: fly, range, hits, atk, splash, weapon, armor, vs_air), never written per unit.
import type { Selection } from "./hudLogic";
import type { Fx } from "./types";

export interface BuildingSpec { label: string; cost: number; unit: string | null; income: number }
export interface UnitSpec { name?: string; atk: string; armor: string; range: number; fly?: boolean; vs_air?: number;
  splash?: number; hits: string[]; weapon?: string;
  /** castle.py UNITS: the Harpy shrieks (slows nearby foes' attacks) when no enemy flier is near (plan step 3a) */
  shriek?: boolean }
/** castle.py TOWER (only what the text reads). */
export interface TowerSpec { atk: string; vs_air?: number; step: number }
/** What the server sends with the specs (castle.py static: TOWER, MATRIX); the local mirrors stand in without it. */
export interface InfoCtx { tower?: TowerSpec; matrix?: Record<string, Record<string, number>> }

/** castle.py MELEE: a reach up to this is hand to hand. */
export const MELEE = 60;
/** castle.py MATRIX (the server sends it; this mirror is the fallback): what each damage type is strong against (>= 1.25). */
export const MATRIX: Record<string, Record<string, number>> = {
  normal: { light: 1.0, medium: 1.5, heavy: 1.0, fort: 0.6 },
  pierce: { light: 1.5, medium: 0.75, heavy: 1.0, fort: 0.35 },
  magic: { light: 1.25, medium: 0.75, heavy: 2.0, fort: 0.35 },
  siege: { light: 0.5, medium: 0.6, heavy: 1.0, fort: 2.0 },
};

const plural = (n: string) => (n.endsWith("s") ? n : /[^aeiou]y$/.test(n) ? `${n.slice(0, -1)}ies` : `${n}s`); // Harpy -> Harpies
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The weapon words (brief): blades/claws, "arrows (pierce)" / "hooves (pierce)", magic / "fire (magic)", siege. */
export function weaponWord(u: Pick<UnitSpec, "atk" | "weapon">): string {
  const w = u.weapon ?? u.atk;
  return (u.atk === "pierce" || u.atk === "magic") && w !== u.atk ? `${w} (${u.atk})` : w;
}

/** "land only", "air only" or "land & air" from `hits`. */
export function hitsWord(hits: string[]): string {
  const g = hits.includes("ground"), a = hits.includes("air");
  return g && a ? "land & air" : a ? "air only" : "land only";
}

/** A damage type is "strong vs" an armour it deals at least this much to (the 1.5 / 2.0 counters of the MATRIX). */
export const STRONG = 1.5;

/** A unit is "weak to" a damage type that deals at least this much to its armour (magic vs heavy). */
export const WEAK = 2.0;

/** The "Strong vs" clause, from the data: a flier that hits land only punishes armies with no ranged; an air-only one
 *  beats dragons (and, if it shrieks, slows nearby foes' attacks; else it is useless without enemy fliers); siege is for buildings; otherwise the armour its damage type is
 *  strong against (MATRIX >= STRONG), plus fliers when it hits air harder (vs_air > 1). */
export function strongVs(u: UnitSpec, matrix = MATRIX): string {
  const g = u.hits.includes("ground"), a = u.hits.includes("air");
  if (u.fly && g && !a) return "Beats melee-only foes."; // brief: "Punishes armies with no ranged." (4 lines)
  if (a && !g) return u.shriek ? "Beats dragons; shrieks slow foes' attacks." : "Beats dragons; useless if no enemy fliers.";
  // brief "The Troll returns": a ground melee unit with a splash smashes crowds; its weakness is the damage type that
  // deals >= WEAK to its armour
  if (!u.fly && u.range <= MELEE && u.splash) {
    const weak = Object.keys(matrix).filter((k) => (matrix[k]?.[u.armor] ?? 0) >= WEAK);
    return `Smashes crowds${weak.length ? `; weak to ${weak.join(", ")}` : ""}.`;
  }
  const row = matrix[u.atk] ?? {};
  // (brief: "Strong vs buildings; needs an escort." ran to 4 lines: shortened, per the brief's 3-line rule)
  if ((row.fort ?? 0) >= STRONG) return "Razes buildings; escort it.";
  const vs = ["light", "medium", "heavy"].filter((k) => (row[k] ?? 0) >= STRONG);
  if (a && (u.vs_air ?? 1) > 1) return `Strong vs ${[...vs, "fliers"].join(", ")}.`;
  return vs.length ? `Strong vs ${vs.join(", ")} armor.` : "";
}

/** `<Units>: <ground|flying> <melee|ranged>, <weapon>[, area]. Hits <...>. <Armor> armor. <Strong vs ...>` */
export function unitText(u: UnitSpec, fallback = "Units", matrix = MATRIX): string {
  const who = plural(u.name ?? fallback);
  const cls = `${u.fly ? "flying" : "ground"} ${u.range > MELEE ? "ranged" : "melee"}`;
  const strong = strongVs(u, matrix);
  return `${who}: ${cls}, ${weaponWord(u)}${u.splash ? ", area" : ""}. Hits ${hitsWord(u.hits)}. ${cap(u.armor)} armor.${strong ? ` ${strong}` : ""}`;
}

/** What the building makes or does. */
export function buildingText(k: string, b: BuildingSpec, u: UnitSpec | null, ctx: InfoCtx = {}): string {
  if (u) return unitText(u, b.unit ?? k, ctx.matrix);
  if (k === "tower") {
    const t = ctx.tower ?? { atk: "pierce", vs_air: 0.5, step: 50 };
    return `Ranged, ground, ${weaponWord({ atk: t.atk, weapon: "arrows" })}. Hits land & air${(t.vs_air ?? 1) < 1 ? " (weak vs air)" : ""}. ` +
      `Vs cheap units. No income; +${t.step} each.`; // brief: "Strong vs cheap light units; no income; each costs 50 more." (4 lines)
  }
  if (k === "shrine") return "Heals your units nearby, land & air. Doesn't attack.";
  if (k === "bank") return `+${b.income} gold every income. Doesn't attack.`;
  return b.label;
}

/** castle.py CASTLE_GUN (the server sends it as `gun`, its bounty share as `gun_bounty`, a unit kill's share as
 *  `bounty_scale`; these mirror it). */
export interface GunSpec { dmg: number; splash?: number }
export const CASTLE_GUN: GunSpec = { dmg: 60, splash: 0 }; // feedback 2026-12-19 trench fix (920d762a): no splash
export const GUN_BOUNTY = 0.5;
export const BOUNTY_SCALE = 1.0;

/** The castle panel's line: "Castle gun: 120 dmg, splash, pays half bounty to your team", the gun's share said
 *  relative to what a unit kill pays (GUN_BOUNTY / BOUNTY_SCALE; "pays bounty" when they're equal). */
export function castleGunText(gun: GunSpec = CASTLE_GUN, share = GUN_BOUNTY, scale = BOUNTY_SCALE): string {
  const r = scale > 0 ? share / scale : 0;
  const pays = Math.abs(r - 1) < 1e-9 ? "" : r === 0.5 ? "half " : `${Math.round(r * 100)}% `;
  return `Castle gun: ${gun.dmg} dmg${gun.splash ? ", splash" : ""}${share > 0 ? `, pays ${pays}bounty to your team` : ""}`;
}

/** A castle-gun shot (a `shot` with `gun`): a heavier shell line, and only if the gun splashes (static `gun.splash`)
 *  an impact ring that peaks at exactly the splash radius (types.ts drawFx grows a ring to 1.3x its r). Since the
 *  trench fix (920d762a) the gun has no splash: no ring. */
export function gunShotFx(e: { x: number; y: number; x2: number; y2: number }, now: number, gun: GunSpec = CASTLE_GUN): Fx[] {
  const fx: Fx[] = [{ kind: "line", x: e.x, y: e.y, x2: e.x2, y2: e.y2, t0: now, life: 220, color: "#ffe8a3", w: 4 }];
  if (gun.splash) fx.push({ kind: "ring", x: e.x2, y: e.y2, r: gun.splash / 1.3, t0: now, life: 450, color: "#ffd166" });
  return fx;
}

/** What `k` costs you now: the Arrow Tower's price rises with every tower you own (the server sends it as
 *  me.prices); everything else costs the table's price. */
export function priceOf(k: string, b: BuildingSpec, prices?: Record<string, number>): number {
  return prices?.[k] ?? b.cost;
}

/** The panel (260 px wide, 104 px bar): title with the cost, then at most 3 lines of text (no rows: they'd overflow). */
export function buildingInfo(k: string, b: BuildingSpec, u: UnitSpec | null, price = b.cost, ctx: InfoCtx = {}): Selection {
  return { title: `${b.label} · ${price} gold`, text: buildingText(k, b, u, ctx) };
}

/** Lines `text` takes at `charW` px a character in a `width` px box (word wrap, a generous width per character). */
export function textLines(text: string, width = 240, charW = 6.6): number {
  let lines = 1, len = 0;
  for (const w of text.split(/\s+/).filter(Boolean)) {
    const add = len ? len + 1 + w.length : w.length;
    if (add * charW > width && len) { lines++; len = w.length; } else len = add;
  }
  return lines;
}
