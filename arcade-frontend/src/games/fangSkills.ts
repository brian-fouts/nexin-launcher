// Of Fire and Fang, villager skills on the client (docs/arcade/of-fire-and-fang.md "Numbers (VS)" items 5 to 9, step 20;
// docs/tech VS-R7, R8, R23, R24). Pure logic, no DOM and no three.js: the kept fields of the human view (skills, titles,
// jobs given by hand, the forge), the panel's bars and lines, the forge's words, stock and choice, and the first-meeting
// lines. Humans only: `take` with side false forgets everything, whatever the view holds.
import { TITLES } from "../art/fangTitles";
import { WEAPONS, type Weapon } from "./fangLogic";
import type { ShopDef, ShopItem } from "./shopLogic";
import { ABOUT, LABEL, armKey, armOf, costLine, edgeWidth, forgeStand, shortfall, type BuildingRow, type Kind, type Village } from "./fangVillage";

/** The skills in the wire's order (fang_skills.SKILLS; the shared fixture holds them equal), and what the panel calls them. */
export const SKILLS = ["lumberjack", "mason", "hunter", "carpenter", "blacksmith", "bow", "sword", "axe", "pike"] as const;
export type Skill = typeof SKILLS[number];
export const SKILL_LABEL: Record<Skill, string> = { lumberjack: "Lumberjack", mason: "Mason", hunter: "Hunter", carpenter: "Carpenter", blacksmith: "Blacksmith",
  bow: "Bow", sword: "Sword", axe: "Axe", pike: "Pike" };
/** The glyph beside each bar (fangIcons FANG_ICON). */
export const SKILL_ICON = { lumberjack: "lumberjack", mason: "mason", hunter: "hunter", carpenter: "carpenter", blacksmith: "blacksmith",
  bow: "archer", sword: "swordfighter", axe: "axefighter", pike: "pikefighter" } as const;
/** Where a title and "Master" come in, percent: the bar's two marks. */
export const TITLE_AT = 30, MASTER_AT = 80;

/** A title code (1-9, 11-19 a master's) as its place in the label atlas, or -1. */
export const titleIndex = (code: number): number => (code >= 1 && code <= 9 ? code - 1 : code >= 11 && code <= 19 ? code - 2 : -1);
/** "Carpenter", "Master Carpenter", "" for none. */
export const titleText = (code: number): string => TITLES[titleIndex(code)] ?? "";
/** "Anna the carpenter" in a sentence; the name alone without a title. */
export const named = (name: string, code: number | undefined): string => {
  const t = titleText(code ?? 0).toLowerCase();
  return t ? `${name} the ${t}` : name;
};

/** `fo`: what the village's forges make, what lies ready, how many of the choice are kept, what is on the anvil. */
export interface ForgeNow { make: Weapon; rack: Record<Weapon, number>; cap: number; begun: Weapon | null; pct: number; smith: number }
/** The weapons in `fo`'s order (fang_forge.ORDER). */
export const FORGE_ORDER = ["bow", "sword", "axe", "pike"] as const satisfies readonly Weapon[];

/** The human view's kept fields: each comes on its own beat, the last one stays. */
export class Crew {
  readonly skills = new Map<number, number[]>(); // uid -> nine percents
  readonly titles = new Map<number, number>(); // uid -> title code
  readonly byHand = new Set<number>();
  /** `me.fr`: who Free (Z) would set free for this player now. */
  readonly frees = new Set<number>();
  forge: ForgeNow | null = null;
  /** Bumped when anything kept has changed. */
  version = 0;

  /** One view. `human`: this client plays on the humans' side; else nothing is kept, even from a view that has it. */
  take(g: { sk?: unknown; ti?: unknown; bh?: unknown; fo?: unknown; me?: { fr?: unknown } | null }, human: boolean) {
    if (!human) {
      if (this.skills.size || this.titles.size || this.byHand.size || this.frees.size || this.forge) this.version++;
      this.skills.clear(); this.titles.clear(); this.byHand.clear(); this.frees.clear(); this.forge = null;
      return;
    }
    const nums = (v: unknown): v is number[] => Array.isArray(v) && v.every((x) => typeof x === "number");
    if (nums(g.sk)) {
      this.skills.clear();
      for (let i = 0; i + 1 < g.sk.length;) {
        const uid = g.sk[i++], mask = g.sk[i++], s = new Array<number>(SKILLS.length).fill(0);
        for (let k = 0; k < SKILLS.length; k++) if (mask & (1 << k)) s[k] = g.sk[i++] ?? 0;
        this.skills.set(uid, s);
      }
      this.version++;
    }
    if (nums(g.ti)) {
      this.titles.clear();
      for (let i = 0; i + 1 < g.ti.length; i += 2) if (titleIndex(g.ti[i + 1]) >= 0) this.titles.set(g.ti[i], g.ti[i + 1]);
      this.version++;
    }
    if (nums(g.bh)) { this.byHand.clear(); for (const u of g.bh) this.byHand.add(u); this.version++; }
    if (nums(g.me?.fr)) { this.frees.clear(); for (const u of g.me.fr) this.frees.add(u); }
    if (nums(g.fo) && g.fo.length >= 9) {
      const f = g.fo, w = (i: number) => FORGE_ORDER[i];
      this.forge = { make: w(f[0]) ?? "bow", rack: { bow: f[1], sword: f[2], axe: f[3], pike: f[4] }, cap: f[5], begun: w(f[6]) ?? null, pct: f[7], smith: f[8] };
      this.version++;
    }
  }
}

// ------------------------------------------------------------------------------------------------- the panel (item 5)
export interface SkillBar { icon: string; label: string; pct: number }
export const BAR_ROWS = 5;
/** One villager's bars: every skill above 0, highest first, at most five. */
export function skillBars(s: readonly number[] | undefined): SkillBar[] {
  if (!s) return [];
  return SKILLS.map((k, i) => ({ icon: SKILL_ICON[k], label: SKILL_LABEL[k], pct: s[i] ?? 0, i })).filter((b) => b.pct > 0)
    .sort((a, b) => b.pct - a.pct || a.i - b.i).slice(0, BAR_ROWS).map(({ icon, label, pct }) => ({ icon, label, pct }));
}
/** Several villagers' titles counted, most first: "2 Carpenters, 1 Mason"; null with none. */
export function titleCount(ids: Iterable<number>, titles: ReadonlyMap<number, number>): string | null {
  const n = new Map<number, number>();
  for (const id of ids) { const c = titles.get(id); if (c) n.set(c, (n.get(c) ?? 0) + 1); }
  const parts = [...n].sort((a, b) => b[1] - a[1] || b[0] - a[0]).map(([c, k]) => `${k} ${titleText(c)}${k === 1 ? "" : "s"}`);
  return parts.join(", ") || null;
}
/** What the panel shows of the picked villagers: one: its title and bars; several: the titles counted. */
export interface CrewPanel { title: string | null; bars: SkillBar[] | null; count: string | null; byHand: boolean }
export function crewPanel(ids: ReadonlySet<number>, crew: Crew): CrewPanel | null {
  if (!ids.size) return null;
  if (ids.size > 1) return { title: null, bars: null, count: titleCount(ids, crew.titles), byHand: false };
  const [id] = ids;
  return { title: titleText(crew.titles.get(id) ?? 0) || null, bars: skillBars(crew.skills.get(id)), count: null, byHand: crew.byHand.has(id) };
}
export const NO_SKILL = "No skill yet: the longer one job, the faster.";
export const BY_HAND = "Keeps the job you gave. Free (Z) ends it.";

// --------------------------------------------------------------------------------------------------- Free (item 8)
/** How many of the picked ones Free would set free (Crew.frees, the server's own rule): the tile's count, dim at 0. */
export const freeTile = (ids: Iterable<number>, frees: ReadonlySet<number>) => {
  let n = 0;
  for (const id of ids) if (frees.has(id)) n++;
  return { n, cost: n ? `${n}` : "", dim: !n };
};
export const freeLine = (n: number) => (n ? `Free again, back to the village's work: ${n} villager${n === 1 ? "" : "s"}` : "Nobody picked has an order to end.");

// --------------------------------------------------------------------------------------------------- the forge (item 7)
/** A finished forge as this side remembers it. */
export const isForge = (r: BuildingRow) => r.kind === "forge" && r.stage >= 3 && r.hp > 0;
export const forges = (rows: readonly BuildingRow[]) => rows.filter(isForge);
/** The finished forge under a map point: its footprint, and `up` m past its north edge, where the ground lies that a
 *  click on its roof meets. */
export function forgeAt(rows: readonly BuildingRow[], x: number, y: number, slack = 0.3, up = 1.6): number | null {
  for (const r of rows) if (isForge(r) && x >= r.x0 - slack && x <= r.x1 + slack && y >= r.y0 - slack && y <= r.y1 + up) return r.bid;
  return null;
}
export const SMITH_FIRST = "Pick a villager, then click the forge to work it.";
/** fx "smith" (to the player who ordered it): a new smith in an old one's place. */
export const smithLine = (e: { n?: string; o?: string }): string | null => (e.n && e.o ? `${e.n} takes the forge from ${e.o}.` : null);
const plural = (w: Weapon, n: number) => `${n} ${w}${n === 1 ? "" : "s"}`;
/** The village's row while a forge stands (or stood): ["Forge: bow 40%", "ready: 2 bows, 1 axe"]. */
export function forgeRow(f: ForgeNow): [string, string] {
  const ready = FORGE_ORDER.filter((w) => f.rack[w] > 0).map((w) => plural(w, f.rack[w])).join(", ");
  return [f.begun ? `Forge: ${f.begun} ${f.pct}%` : f.smith ? "Forge: at rest" : "Forge: nobody works it", ready ? `ready: ${ready}` : "none ready"];
}

type Rect = { x0: number; y0: number; x1: number; y1: number };
/** The server's words for a forge without room before it, and for a building on a smith's spot (REFUSALS). */
export const FORGE_FRONT = "No room to work there: turn the forge", FORGE_YARD = "The forge needs this spot: build elsewhere";
/** What the ghost knows of a smith's spot (VS-R15), before the click: `kind` on footprint `r` at facing `f` among the known
 *  buildings and the map's rocks and trunks. The server judges the click. */
export function smithTrouble(kind: Kind, r: Rect, f: number, rows: readonly BuildingRow[], map: { cell: number; play: number[]; occluders?: Rect[]; trees?: number[][] }): string | null {
  const c = map.cell, cell = (x: number, y: number): Rect => {
    const x0 = map.play[0] + Math.floor((x - map.play[0]) / c) * c, y0 = map.play[1] + Math.floor((y - map.play[1]) / c) * c;
    return { x0, y0, x1: x0 + c, y1: y0 + c };
  };
  const hit = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  for (const b of rows) if (b.kind === "forge") {
    const s = forgeStand((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.f ?? 0);
    if (hit(cell(s.x, s.y), r)) return FORGE_YARD;
  }
  if (kind !== "forge") return null;
  const s = forgeStand((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, f), spot = cell(s.x, s.y);
  if (rows.some((b) => b.hp > 0 && hit(spot, b)) || (map.occluders ?? []).some((o) => hit(spot, o)) ||
    (map.trees ?? []).some((t) => t[0] > spot.x0 && t[0] < spot.x1 && t[1] > spot.y0 && t[1] < spot.y1)) return FORGE_FRONT;
  return null;
}

/** The forge's popover: what the village's forges make next. Opened by a click on a finished forge with nobody picked, or
 *  C; its pictures are the Arm row's. */
export const FORGE_SHOP: ShopDef = {
  title: "The forge makes", key: "c", compactWhenLow: true, edgeWidth, paleHover: true, hint: "Click a weapon: the forge makes it from the next one on",
  items: WEAPONS.map((w) => ({ key: armKey(w), placeholder: { bow: ")", sword: "†", axe: "ᚠ", pike: "↑" }[w] })),
};
/** fang_village.BURN: the wood each light burns a night (the shared fixture holds them equal). */
export const LAMP_BURN: Partial<Record<Kind, number>> = { torch: 2, brazier: 4 };
/** The wood the smith leaves for tonight's finished lights, fallen ones too, until dusk pays it (fang_repair.lamp_wood). */
export const lampWood = (rows: readonly BuildingRow[], phase: string) =>
  phase === "day" ? rows.reduce((n, r) => n + (r.stage >= 3 ? LAMP_BURN[r.kind] ?? 0 : 0), 0) : 0;
/** Its four tiles: how many lie ready, "making" on the weapon at the anvil and "next" on the village's choice while that is
 *  another one; the price of making one is in the tooltip ("4 wood + 2 stone" is wider than a tile). `lamps`: wood the
 *  smith doesn't touch (lampWood), so a price shows as payable only when the smith would pay it. */
export function forgeItems(f: ForgeNow | null, v: Village | null, lamps = 0): ShopItem[] {
  return FORGE_SHOP.items.map((i) => {
    const w = armOf(i.key)!, c: Record<string, number> = FORGE_COST[w], next = f?.make === w, now = f?.begun === w, cap = f?.cap ?? 2;
    const short = v ? shortfall(c, v.stock).map(([k]) => k) : [];
    const no = short.length ? "too little" : v && v.stock.wood - lamps < (c.wood ?? 0) ? "wood kept for the lights" : null;
    const why = no ?? ((f?.rack[w] ?? 0) + (now ? 1 : 0) >= cap ? "when one is taken" : null);
    return { key: i.key, label: LABEL[i.key], level: 0, max: 1, badge: `${f?.rack[w] ?? 0} ready`, cost: 0, price: costLine(c), poor: !!no,
      held: next, mark: now ? "making" : next ? "next" : "", head: next ? `${now ? "Making this" : "Next"}: ${costLine(c)}${why ? `${now ? ". The next: " : ", "}${why}` : ""}` : undefined,
      foot: now ? "On the anvil. Click: keep making this" : `Click: the forge makes this next, ${cap} kept ready`, about: ABOUT[i.key],
      ...(no ? { fullText: `${short.length ? `Now: not enough ${short.join(" and ")}` : `Now: ${no}`}. Click: make this next` } : {}) };
  });
}
/** fang_forge.FORGE_COST (the shared fixture holds them equal). */
export const FORGE_COST: Record<Weapon, Record<string, number>> = { bow: { wood: 8 }, sword: { wood: 4, stone: 2 }, axe: { wood: 4, stone: 2 }, pike: { wood: 8 } };
export const choiceLine = (w: Weapon, begun: Weapon | null = null) => (w === begun ? `The forge goes on making ${w}s.` : `The forge makes ${w}s from the next one on.`);
/** The Arm row with a rack: how many of `w` a click can take for nothing. */
export const rackReady = (f: ForgeNow | null | undefined, w: string | null) => (f && w ? f.rack[w as Weapon] ?? 0 : 0);

// ------------------------------------------------------------------------------------------ first meetings (item 9)
export const FORGE_HINT = "Build a forge (B): any villager can make weapons there, for less.";
export const FORGE_HINT_AFTER_S = 60, FORGE_HINT_QUIET_S = 20;
/** fx "title" (once a match, to the humans alone): the village's first title, with the name, which no view sends. */
export interface FirstTitle { n: string; c: number }
export const firstTitle = (e: { n?: unknown; c?: unknown }): FirstTitle | null =>
  (typeof e.n === "string" && e.n && typeof e.c === "number" && titleIndex(e.c) >= 0 ? { n: e.n, c: e.c } : null);
export const firstTitleLine = ({ n, c }: FirstTitle) => {
  const t = titleText(c).toLowerCase();
  return `${n} is ${/^[aeiou]/.test(t) ? "an" : "a"} ${t} now. The longer one job, the faster.`;
};
/** The three lines, each once a match and never two within 20 s of each other. The forge's waits until nothing new was said
 *  for as long (`shown`: the hint slot's text now; a standing line that stays the same says nothing new). `tick`, once a
 *  frame, gives the line to show, or null. */
export class FirstMeetings {
  private done = new Set<string>();
  private now: { key: string; text: string; ms: number } | null = null;
  private was: string | null = null;
  private quiet = 0; // ms since something new was said
  private said = false;
  /** `sinceDawn`: seconds since this day's dawn, `f` the match's speed factor, `sites` forges being built. */
  tick(h: { title: FirstTitle | null; day: number; phase: string; sinceDawn: number; f: number; forges: number; sites: number; smith: boolean; wood: number; stone: number },
    shown: string | null, ms: number, holdMs = 8000): string | null {
    if (shown !== this.was) { this.was = shown; if (shown !== null) this.quiet = 0; }
    this.quiet += ms;
    if (this.now) {
      if (shown === this.now.text) this.now.ms += ms;
      const over = this.now.key === "forge" ? h.forges + h.sites > 0 : this.now.key === "smith" && h.smith; // the line has done its work
      if (this.now.ms < holdMs && !over) return this.now.text;
      this.now = null; this.quiet = 0;
    }
    const after = (s: number) => this.quiet >= (this.said ? Math.max(s, FORGE_HINT_QUIET_S) : s) * 1000;
    const say = (key: string, text: string) => { this.done.add(key); this.said = true; this.now = { key, text, ms: 0 }; return text; };
    if (h.day > 2) this.done.add("title"); // titles are no news any more (a page loaded late in the match)
    if (h.smith) this.done.add("smith"); // they know how
    if (h.forges || h.sites) this.done.add("forge");
    if (!this.done.has("title") && h.title && after(0)) return say("title", firstTitleLine(h.title));
    if (!this.done.has("smith") && h.forges && after(0)) return say("smith", SMITH_FIRST);
    if (!this.done.has("forge") && h.day >= 2 && h.phase === "day" && h.sinceDawn >= FORGE_HINT_AFTER_S * h.f && h.wood >= 25 && h.stone >= 10 && after(FORGE_HINT_QUIET_S)) return say("forge", FORGE_HINT);
    return null;
  }
}
