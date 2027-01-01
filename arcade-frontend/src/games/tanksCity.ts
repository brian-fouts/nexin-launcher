// Nexin Tanks: cities as the page knows them (docs/arcade/nexin-tanks.md "Buildings", "Items"), without a canvas: what stands
// on the screen, what blocks a tank, and what the mayor can build where. The server decides; this only answers sooner.
import type { Box, Ground, Site } from "./tanksDrive";

export const BUILD = 6, BAY = 2;
export type Kind = "centre" | "house" | "research" | "factory" | "hospital";
export interface Building { id: number; kind: Kind; item: string | null; x: number; y: number; team: number; housed: boolean; done: boolean; stock: number }
export interface Placed { id: number; kind: "turret" | "wall" | "mine" | "dfg" | "bomb"; x: number; y: number; team: number; type: number; works: boolean; target: number; hurt: number; w: number; h: number }
export const hasBay = (k: Kind) => k === "centre" || k === "factory" || k === "hospital";
/** What stops tanks and shots: all of a building, or all but its bay. */
export const solidOf = (b: { kind: Kind; x: number; y: number }): Box => [b.x, b.y, BUILD, BUILD - (hasBay(b.kind) ? BAY : 0)];
export const ITEM_NAMES: Record<string, string> = { laser: "Laser", medkit: "Medkit", dfg: "DFG", bomb: "Bomb", orb: "Orb", rocket: "Rocket", base: "Turret", plasma: "Plasma turret", sleeper: "Sleeper turret", wall: "Wall", mine: "Mine" };
export const ITEM_DOES: Record<string, string> = {
  laser: "Your gun. Fires until your tank is destroyed", medkit: "Repairs your tank anywhere", dfg: "Hidden. Holds a rival tank for 3 s", bomb: "5 s fuse. Destroys a building",
  orb: "Drop it on a rival's command centre: the whole city is gone", rocket: "Your strongest shot. Fires before the laser", base: "Shoots rivals near your buildings", plasma: "Hits harder and lasts longer", sleeper: "Hidden until it shoots", wall: "Blocks tanks and shots", mine: "Hidden. Blows up under rivals" };
/** The keys of what you carry, in the order of the tiles. */
export const ITEM_KEYS: readonly [string, string][] = [["laser", "Space"], ["rocket", "Space"], ["medkit", "1"], ["bomb", "2"], ["mine", "3"], ["dfg", "4"], ["wall", "5"], ["base", "6"], ["plasma", "7"], ["sleeper", "8"], ["orb", "9"]];

const LETTER = { t: "turret", w: "wall", m: "mine", d: "dfg" } as const;
export class Things {
  readonly buildings = new Map<number, Building>(); readonly placed = new Map<number, Placed>();
  private solid: [number, Box][] = []; private fixed: [number, Box][] = [];
  constructor(walls: readonly Box[] = []) { this.fixed = walls.map((w, i) => [i - walls.length, w]); this.sort(); }

  clear() { this.buildings.clear(); this.placed.clear(); this.sort(); }
  /** What the server says is new or changed (`rows`), and what left the screen or is gone. */
  view(rows: readonly any[][] | undefined, gone: readonly number[] | undefined, stat: { kinds: Kind[]; items: string[] }) {
    if (!rows && !gone) return;
    for (const id of gone ?? []) { this.buildings.delete(id); this.placed.delete(id); }
    for (const r of rows ?? []) {
      // a bomb and a building both start with "b"; a building's third field is its kind, and it has more of them
      if (r[1] === "b" && r.length > 5) { this.buildings.set(r[0], { id: r[0], kind: stat.kinds[r[2]], item: r[3] < 0 ? null : stat.items[r[3]], x: r[4], y: r[5], team: r[6], housed: !!(r[7] & 1), done: !!(r[7] & 2), stock: r[8] }); continue; }
      const p: Placed = { id: r[0], kind: r[1] === "b" ? "bomb" : LETTER[r[1] as keyof typeof LETTER], x: r[2], y: r[3], team: r[4], type: 0, works: true, target: 0, hurt: 0, w: 0, h: 0 };
      if (p.kind === "turret") { p.type = r[5]; p.works = !!r[6]; p.target = r[7]; p.hurt = r[8]; p.w = p.h = 2; }
      else if (p.kind === "wall") { p.w = r[5]; p.h = r[6]; p.hurt = r[7]; } else if (p.kind !== "bomb") p.works = !!r[5];
      this.placed.set(p.id, p);
    }
    this.sort();
  }
  private sort() {
    this.solid = [...this.fixed];
    for (const b of this.buildings.values()) this.solid.push([b.id, solidOf(b)]);
    for (const p of this.placed.values()) if (p.w) this.solid.push([p.id, [p.x - p.w / 2, p.y - p.h / 2, p.w, p.h]]);
    this.solid.sort((a, b) => a[0] - b[0]); // the server's order
  }
  /** Solid boxes within `r` of a place, in the order the server drives against them. */
  around(x: number, y: number, r: number): Box[] {
    const out: Box[] = [];
    for (const [, b] of this.solid) if (x > b[0] - r && x < b[0] + b[2] + r && y > b[1] - r && y < b[1] + b[3] + r) out.push(b);
    return out;
  }
}

interface At { id: number; x: number; y: number }
/** Which of `works` have housing: each house gives to the closest first (tanks_city.py share_houses). */
export function shareHouses(houses: readonly At[], works: readonly At[], per: number, reach: number): Set<number> {
  const pairs: [number, number, number][] = [];
  for (const h of houses) for (const w of works) { const d = Math.hypot(h.x - w.x, h.y - w.y); if (d <= reach) pairs.push([d, w.id, h.id]); }
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const out = new Set<number>();
  for (;;) {
    const room = new Map(houses.map((h) => [h.id, 1])), need = new Map(works.filter((w) => !out.has(w.id)).map((w) => [w.id, per])), last = new Map<number, number>();
    for (const [d, w, h] of pairs) {
      const n = need.get(w) ?? 0, r = room.get(h)!; if (n <= 1e-9 || r <= 1e-9) continue;
      const k = Math.min(n, r); room.set(h, r - k); need.set(w, n - k); last.set(w, d);
    }
    const short = [...need].filter(([, n]) => n > 1e-9).map(([w]) => w);
    if (!short.length) return new Set(need.keys());
    const fed = short.filter((w) => last.has(w));
    if (!fed.length) return new Set([...need.keys()].filter((w) => !short.includes(w)));
    const lack = (w: number) => Math.round(need.get(w)! * 1e6);
    out.add(fed.reduce((a, b) => (lack(b) - lack(a) || last.get(b)! - last.get(a)! || b - a) > 0 ? b : a));
  }
}

/** Your own city, from the server's `own`. */
export interface Own { inc: number; known: Set<string>; off: Set<string>; orbable: boolean; asks: [number, string][]; succ: number; bots: boolean; b: { id: number; kind: Kind; item: string | null; x: number; y: number; housed: boolean; done: boolean; tenths: number }[] }
export const ownOf = (o: any, stat: { kinds: Kind[]; items: string[] }): Own => ({
  inc: o.inc, known: new Set(o.known.map((i: number) => stat.items[i])), off: new Set(o.off.map((i: number) => stat.items[i])), orbable: !!o.orbable, asks: o.asks, succ: o.succ, bots: o.bots !== false,
  b: o.b.map((r: number[]) => ({ id: r[0], kind: stat.kinds[r[1]], item: r[2] < 0 ? null : stat.items[r[2]], x: r[3], y: r[4], housed: !!(r[5] & 1), done: !!(r[5] & 2), tenths: r[6] })) });

export type Why = "research" | "have" | "coins" | "full" | null;
export const costOf = (stat: any, kind: Kind, item: string | null): number => (item === "orb" ? stat.orbCost[kind] : stat.cost[kind]);
/** Why the mayor can't build this now, whatever the place. */
export function whyNot(own: Own, stat: any, coins: number, kind: Kind, item: string | null): Why {
  if (kind === "house" && own.b.filter((b) => b.kind === "house").length >= stat.limits.house) return "full";
  if (kind === "factory" && !own.known.has(item!)) return "research";
  if (kind === "research" && stat.needs[item!] && !own.known.has(stat.needs[item!])) return "research";
  if ((kind === "research" || kind === "factory") && own.b.some((b) => b.kind === kind && b.item === item)) return "have";
  return coins < costOf(stat, kind, item) ? "coins" : null;
}

const cross = (a: Box, b: Box) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
/** What stands in the way of a building with its corner here, as far as this page can see; "" when there is room.
 *  `blocked`: boxes with what they are. */
export function inTheWay(own: Own, stat: any, map: Ground, site: Site, blocked: readonly [string, Box][], x: number, y: number): string {
  const n = BUILD, me: Box = [x, y, n, n], r = stat.reach;
  if (x < site[0] - r || y < site[1] - r || x + n > site[0] + r || y + n > site[1] + r) return "Too far from your centre";
  if (own.b.some((b) => cross(me, [b.x, b.y, n, n]))) return "Another building is here";
  const hit = blocked.find(([, b]) => cross(me, b)); if (hit) return hit[0];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const g = map.at(x + i + 0.5, y + j + 0.5); if (g) return g === 1 ? "Lava here" : "Rock here"; }
  return "";
}

/** The corner of the building whose middle is nearest to (x, y): buildings stand on a grid lined up with the command centre. */
export const onGrid = (site: Site, grid: number, x: number, y: number): { x: number; y: number } => {
  const at = (v: number, c: number) => c - BUILD / 2 + Math.round((v - c) / grid) * grid;
  return { x: at(x, site[0]), y: at(y, site[1]) };
};

/** What a building here would do to the housing: would it have some itself, and which others would lose theirs. */
export function housingIf(own: Own, stat: any, kind: Kind, x: number, y: number): { has: boolean; lose: number[] } {
  const works = own.b.filter((b) => b.kind !== "centre" && b.kind !== "house").map((b) => ({ id: b.id, x: b.x, y: b.y })), houses = own.b.filter((b) => b.kind === "house").map((b) => ({ id: b.id, x: b.x, y: b.y }));
  (kind === "house" ? houses : works).push({ id: -1, x, y });
  const got = shareHouses(houses, works, stat.houses, stat.houseRange);
  return { has: kind === "house" || got.has(-1), lose: own.b.filter((b) => b.kind !== "centre" && b.kind !== "house" && b.housed && !got.has(b.id)).map((b) => b.id) };
}

/** Why something you asked for didn't happen, in words. */
export const NO: Record<string, string> = {
  room: "No room there", far: "Too far from your buildings", limit: "Your city has as many of these as it may have", coins: "Not enough coins", research: "Research it first", have: "Your city already has one",
  small: "That city is too small to orb yet", centre: "Drop it on a rival's command centre",
  full: "No more houses allowed", healthy: "Your tank isn't damaged", carry: "You can't carry more of these", empty: "Nothing on the bay yet", taken: "Somebody just started that city" };
/** Why somebody is in the main menu. */
export const newsLine = (n: [string, string] | null): string => {
  if (!n) return "";
  const [k, who] = n;
  return ({ orbed: who ? `${who} dropped an orb on your command centre. Your city is gone.` : "Your city was orbed.", wiped: who ? `${who} destroyed your team's last tank. Your city is gone.` : "Your team's last tank was destroyed. Your city is gone.", left: "Your city is gone.", fired: "The mayor removed you from the city.",
    declined: "The mayor said no.", silent: "The mayor didn't answer.", wait: "Wait a moment before you ask that city again.", full: "That city is full.", gone: "That city is gone." } as Record<string, string>)[k] ?? "";
};

/** Would this building make the city one that rivals can orb? */
export const opensToOrbs = (own: Own, stat: any, kind: Kind, item: string | null): boolean =>
  !own.orbable && ((kind === "research" && item === "orb") || ((kind === "research" || kind === "factory") && own.b.filter((b) => b.kind === "research" || b.kind === "factory").length + 1 >= stat.orbable));

/** The build menu shows only what can be built now; what is merely too dear stays, with its price to save for. */
export const canShow = (why: Why): boolean => why === null || why === "coins";
/** The research that is running, for the build menu's line; "" without any. */
export const underWay = (own: Own): string => own.b.filter((b) => b.kind === "research" && !b.done).map((b) => `${ITEM_NAMES[b.item!]} research ${b.housed ? `${b.tenths * 10}%` : "waits for a house"}`).join(" · ");

/** What a finished research opens, a log line each: its own building, and the next research in the tree. */
export function opened(item: string, stat: { items: string[]; needs: Record<string, string | null> }): string[] {
  const next = stat.items.filter((i) => stat.needs[i] === item).map((i) => ITEM_NAMES[i]);
  return [`${ITEM_NAMES[item]} factory can be built now`, ...(next.length ? [`New research: ${next.join(", ")}`] : [])];
}
/** The next step towards lasers, for somebody without a gun. */
export const noGun = (own: Own | null, factory: boolean, mayor: boolean): string => factory ? "F takes a laser at your laser factory" : !mayor ? "Your city needs a laser factory"
  : own?.known.has("laser") ? "Build your laser factory (B)" : own?.b.some((b) => b.kind === "research" && b.item === "laser") ? "Laser research is running" : "Research lasers first (B)";

export type Plan = { kind: Kind; item: string | null } | "raze";
const KIND_NAMES: Record<Kind, string> = { centre: "Command centre", house: "House", research: "Research", factory: "Factory", hospital: "Hospital" };
export const planName = (p: Plan) => (p === "raze" ? "Tear down" : p.item ? `${ITEM_NAMES[p.item]} ${p.kind}` : KIND_NAMES[p.kind]);
/** The rows of the build list, top to bottom. */
export function offers(own: Own, stat: any, coins: number): Plan[] {
  const items = (stat.items as string[]).filter((i) => !stat.soon.includes(i));
  const all: { kind: Kind; item: string | null }[] = [{ kind: "house", item: null }, { kind: "hospital", item: null }, ...(["research", "factory"] as const).flatMap((kind) => items.map((item) => ({ kind, item })))];
  return [...all.filter((p) => canShow(whyNot(own, stat, coins, p.kind, p.item))), "raze"];
}
/** The line under the build list: what the row under the mouse does, else how the research goes. */
export function doesLine(own: Own, stat: any, p: Plan | null): string {
  if (!p) return underWay(own) || "Pick a building, then click where it goes. One house serves two buildings nearby.";
  if (p === "raze") return "Click one of your buildings to remove it. No coins back. A lost factory takes its items with it.";
  const line = p.kind === "house" ? "Housing for two buildings nearby, closest first" : p.kind === "hospital" ? "Drive onto its bay to be repaired. Needs a house nearby. Build as many as you like"
    : p.kind === "research" ? `${ITEM_DOES[p.item!]}. Costs ${stat.upkeep} coins a second while it stands` : `${ITEM_DOES[p.item!]}. Makes them on its bay, earns ${stat.earns} coins a second`;
  return line + (opensToOrbs(own, stat, p.kind, p.item) ? ". Rivals can orb your city after this" : "");
}
/** Where a list of w by h opens for a mouse at (x, y), inside `area` (left, top, right, bottom). */
export const dropAt = (x: number, y: number, w: number, h: number, area: readonly number[]): { x: number; y: number } =>
  ({ x: Math.max(area[0], Math.min(x, area[2] - w)), y: Math.max(area[1], Math.min(y, area[3] - h)) });
