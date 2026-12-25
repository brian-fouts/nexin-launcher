// Nexin Nebula: which hulls and guns this page may show, and what each gun does before the server says so. A hull whose art
// isn't finished is never offered, never drawn, and neither is what its guns fire (owner: no dev graphics).
import { NEBULA_SHOP_KEYS } from "../art/nebulaHudArt";
import { HULL_ART } from "../art/nebulaModels";

/** What of this match can be shown: the hulls and the guns. `all`: nothing is left out. */
export interface Shown { hulls: ReadonlySet<string>; guns: ReadonlySet<string>; all: boolean }
export function showable(stat: any, art: ReadonlySet<string> = HULL_ART): Shown {
  const every = Object.keys(stat.classes), hulls = every.filter((c) => art.has(c));
  return { hulls: new Set(hulls), guns: new Set(["arm", ...hulls.flatMap((c) => (stat.classes[c].guns ?? Object.keys(stat.weapons)) as string[])]), all: hulls.length === every.length };
}
/** The hulls the shop's row offers: those with finished art and pictures of the hull and its better gun. None when there is
 *  nothing but the Scout: then there is no row. */
export function offered(stat: any, art: ReadonlySet<string> = HULL_ART, pictures: readonly string[] = NEBULA_SHOP_KEYS): string[] {
  const out = Object.keys(stat.classes).filter((c) => art.has(c) && [c, stat.classes[c].guns?.[1]].every((k) => !k || pictures.includes(k)));
  return out.length > 1 && out[0] === "scout" ? out : []; // and there must be a way back into the Scout
}

/** What is left to pay for a hull or a gun: gold paid in towards it (`me.paid`) stays with it. */
export const leftToPay = (id: string, me: any, stat: any): number => (stat.classes[id] ?? stat.weapons[id]).price - (me.paid?.[id] ?? 0);

export interface Load { speed: number; range: number; r: number; blast: number }
/** What a gun fires at this charge (nebula_math.shot_at): charged plasma grows evenly from the hull's own base gun. */
export function shotAt(stat: any, cls: string, w: string, share = 1): Load {
  const g = stat.weapons[w], a = w === "charged" ? stat.weapons[stat.classes[cls]?.guns[0]] : null;
  const at = (k: keyof Load): number => { const v = g[k] ?? 0; return a && share < 1 ? (a[k] ?? 0) + (v - (a[k] ?? 0)) * share : v; };
  return { speed: at("speed"), range: at("range"), r: at("r"), blast: at("blast") };
}
/** The blast of a shot seen with hit radius `r` (0: it has the gun's own). */
export function blastOf(stat: any, w: string, r: number): number {
  const g = stat.weapons[w]; if (!g?.blast) return 0;
  if (!r || r >= g.r) return g.blast;
  const cls = Object.keys(stat.classes).find((c) => stat.classes[c].guns.includes(w)), a = cls && stat.weapons[stat.classes[cls].guns[0]];
  return a && g.r > a.r ? a.blast + ((g.blast - a.blast) * Math.max(0, r - a.r)) / (g.r - a.r) : g.blast;
}
/** Seconds from a shot until the gun is ready again, or can charge again (nebula_math.reload_of). */
export const reloadOf = (g: any): number => 1 / g.rate - (g.charge ?? 0);
/** How far a shell flies before it bursts: as far as you aim, from the ship's edge to the gun's range. `aim` null: the mouse
 *  hasn't said, so all the way. */
export const shellFlight = (aim: number | null, r: number, range: number): number => (aim === null ? range : Math.max(r, Math.min(range, aim)));
