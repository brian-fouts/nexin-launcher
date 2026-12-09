// What a Castle Squabble building is, for the HUD's selection panel and tile hover (owner, 2026-12-09: "i dont need that
// to say click to build or spawns every. i need you to tell me what it is"). DOM-free so it is tested.
import type { Selection } from "./hudLogic";

export interface BuildingSpec { label: string; cost: number; unit: string | null; income: number }
export interface UnitSpec { name?: string; atk: string; armor: string; range: number; fly?: boolean; vs_air?: number; splash?: number; air_only?: boolean }

/** What each attack type is good against (the counter table). */
export const STRONG: Record<string, string> = {
  normal: "medium armor (minotaurs, trolls)", pierce: "light armor (centaurs, goblins)",
  magic: "heavy armor (orc grunts)", siege: "buildings",
};

const plural = (n: string) => (n.endsWith("s") ? n : `${n}s`);

/** Melee or ranged, ground or flying, and what it can attack (owner 2026-12-09: "the tower descriptions need to say:
 *  melee or ranged, ground or flying, whether it can attack land, air, or both"). Melee ground units can't reach fliers
 *  (castle.py can_hit, MELEE 60); ranged units and fliers hit both, except an air-only one (the Gargoyle: air only). */
export function combatLine(u: UnitSpec): string {
  const ranged = u.range > 60;
  const hits = u.air_only ? "hits air only"
    : ranged || u.fly ? (u.vs_air && u.vs_air > 1 ? "hits land & air, best vs air" : u.fly ? "hits land & air, best vs land" : "hits land & air")
    : "hits land only";
  return `${ranged ? "ranged" : "melee"}${u.splash ? " splash" : ""}, ${u.fly ? "flying" : "ground"}, ${hits}`;
}

/** What the building makes or does: the unit's combat line, armor, splash and what it is strong against. An air-only
 *  spawner says it's wasted without enemy fliers (brief "Gargoyle": building one blind is a readable mistake; "Beats
 *  dragons", not the brief's "Strong vs dragons", keeps it to the panel's 3 lines). */
export function buildingText(k: string, b: BuildingSpec, u: UnitSpec | null): string {
  if (u) {
    const who = plural(u.name ?? b.unit ?? k);
    const strong = u.air_only ? " Beats dragons; useless if the enemy has no fliers."
      : u.fly ? "" : ` Strong vs ${STRONG[u.atk] ?? u.atk}.`;
    return `${who}: ${combatLine(u)}. ${cap(u.armor)} armor.${strong}`;
  }
  if (k === "tower") return "Ranged, ground, hits land & air. Shoots arrows at enemies nearby.";
  if (k === "shrine") return "Heals your units nearby, land & air. Doesn't attack.";
  if (k === "bank") return `+${b.income} gold every income. Doesn't attack.`;
  return b.label;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The panel (260 px wide, 104 px bar): title with the cost, then at most 3 lines of text (no rows: they'd overflow). */
export function buildingInfo(k: string, b: BuildingSpec, u: UnitSpec | null): Selection {
  return { title: `${b.label} · ${b.cost} gold`, text: buildingText(k, b, u) };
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
