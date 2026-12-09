// What a Castle Squabble building is, for the HUD's selection panel and tile hover (owner, 2026-12-09: "i dont need that
// to say click to build or spawns every. i need you to tell me what it is"). DOM-free so it is tested.
import type { Selection } from "./hudLogic";

export interface BuildingSpec { label: string; cost: number; unit: string | null; income: number }
export interface UnitSpec { name?: string; atk: string; armor: string; range: number; fly?: boolean; vs_air?: number; splash?: number }

/** What each attack type is good against (the counter table). */
export const STRONG: Record<string, string> = {
  normal: "medium armor (minotaurs, trolls)", pierce: "light armor (centaurs, goblins)",
  magic: "heavy armor (orc grunts)", siege: "buildings and castles",
};

const plural = (n: string) => (n.endsWith("s") ? n : `${n}s`);

/** One or two short sentences: what the building makes or does, and what that is good at. */
export function buildingText(k: string, b: BuildingSpec, u: UnitSpec | null): string {
  if (u) {
    const who = plural(u.name ?? b.unit ?? k);
    if (u.fly) return u.vs_air && u.vs_air > 1 ? `Trains ${who}: fliers that hunt other fliers.` : `Trains ${who}: fliers that burn ground armies.`;
    const how = `${u.range > 60 ? "ranged" : "melee"}${u.splash ? " splash" : ""}`;
    return `Trains ${who}: ${how}, ${u.armor} armor. Strong vs ${STRONG[u.atk] ?? u.atk}.`;
  }
  if (k === "tower") return "Shoots arrows at enemies nearby, fliers too.";
  if (k === "shrine") return "Heals your units nearby.";
  if (k === "bank") return `+${b.income} gold every income. Doesn't fight.`;
  return b.label;
}

/** The panel (260 px wide, 104 px bar): title + at most 3 lines of text, cost included (no rows: they would overflow). */
export function buildingInfo(k: string, b: BuildingSpec, u: UnitSpec | null): Selection {
  return { title: b.label, text: `${buildingText(k, b, u)} ${b.cost} gold.` };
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
