// Nexin Siege, Bug Hunt (docs/arcade/nexin-siege-bug-hunt.md): what the page knows of it, without a picture (tested alone, on a piece of a real
// match the server recorded: siegeHunt.fixture.json). Which stage it is, what stands on the map and how whole it is, and the creatures: shown as
// people are, three steps behind on the way they really went (siegeWorld.ts Others), with what each was doing at that moment.
import { KERB, type MapFile, type SiegeMap } from "./siegeMapLogic";
import type { TeamCol } from "./hudLogic";
import { OWN, clock, plain, type Line, type Person } from "./siegeHudLogic";
import { CAMP } from "./siegeHudLogic";
import { BUILD_REACH } from "./siegeGear";
import { DT } from "./siegeMoveLogic";
import { Others, type Foe, type Man } from "./siegeWorld";

export interface HuntRules { mode: "hunt"; time: number; stages: [number, string][] }
/** The rules of this match if it is a Bug Hunt. */
export const huntRules = (rules: any): HuntRules | null => (rules?.mode === "hunt" ? rules : null);

/** by the number in a row: how wide a shot finds it, and what the news of a death calls it (the server's siege_hunt_data.KINDS) */
export const CREATURE_KINDS: Record<number, { key: string; name: string; r: number; weapon: number }> = { 1: { key: "scuttler", name: "Scuttler", r: 0.4, weapon: 32 } };
/** what a creature does, as the server tells it */
export const WALKS = 0, CLIMBS = 1, WARNS = 2, STRIKES = 3, SETTLES = 4, GNAWS = 5;
export const READY = 0, PUSH = 1, DIG = 2, SURGE = 3, QUIET = 4;
/** steps a creature takes to climb out; s the surge digs; m round an ammo crate where it sells */
export const CLIMB = 30, DIG_S = 15, CRATE_M = 2;
/** creatures seen last somewhere that are still shown there, at most: the picture has room for 48 in all, 40 of them alive */
export const GHOSTS = 8;

type HuntMode = { nests: string[]; holes: string[]; foot: Record<string, [number, number]>; pillars?: [number, number][] };
type HuntFile = MapFile & { names?: Record<string, [number, number]> };
const modeOf = (f: MapFile) => f.mode as unknown as HuntMode;
const footOf = (f: MapFile, name: string): [number, number] => modeOf(f).foot[name.split(" ")[1] ?? name] ?? [1, 1];

/** The cells each thing of the map's that feet stop at stands on. The holes of a surge are none: one walks over them. */
export function stands(f: MapFile): Record<string, [number, number][]> {
  const out: Record<string, [number, number][]> = {};
  for (const [name, [mx, my]] of Object.entries((f as HuntFile).names ?? {})) {
    if (name.includes(" hole")) continue;
    const [w, h] = footOf(f, name), x = Math.floor(mx), y = Math.floor(my), x0 = x - (w >> 1), y0 = y - (h >> 1), cells: [number, number][] = [];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) cells.push([x0 + i, y0 + j]);
    out[name] = cells;
  }
  return out;
}
/** They stop feet and wheels on this page too, from the start. Before anything is built. */
export function lay(m: SiegeMap, f: MapFile): void { for (const cells of Object.values(stands(f))) for (const [x, y] of cells) m.put(x, y, KERB); }

export interface Stage { at: number; kind: number; name: string; /** the step it ends at, -1: open */ ends: number; nest: string | null; /** mouths shut, by bit */ shut: number; open: boolean; broken: boolean;
  holes: string[]; /** % of the surge still to beat, -1 */ left: number }
/** The server's `m`: [stage, kind, end, nest, bits, holes, left, strength]. */
export function stageOf(m: readonly number[], rules: HuntRules, f: MapFile): Stage {
  const [at, kind, ends, nest, bits, holes, left] = m, mode = modeOf(f);
  return { at, kind, name: rules.stages[at]?.[1] ?? "", ends, nest: nest >= 0 ? mode.nests[nest] : null, shut: bits & 7, open: (bits & 8) > 0, broken: (bits & 16) > 0, holes: mode.holes.filter((_, i) => holes >> i & 1), left };
}
export const shutOf = (bits: number): number => (bits & 1) + (bits >> 1 & 1) + (bits >> 2 & 1);

export interface Place { name: string; kind: "generator" | "mouth" | "core" | "hole" | "crate"; side: string; x: number; y: number; r: number; /** 0 to 1, and whether it can be hurt */ health: number; open: boolean }
const list = (names: readonly string[]): string => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0] ?? "");

/** Everything that stands on the map for this match, and how whole it is as far as this page knows. */
export class Places {
  readonly all = new Map<string, Place>();
  readonly generator: Place;
  constructor(private f: MapFile) {
    const at = stands(f);
    for (const [name, [x, y]] of Object.entries((f as HuntFile).names ?? {})) {
      const kind = (name.split(" ")[1] ?? name) as Place["kind"], cells = at[name], w = footOf(f, name);
      const mid = kind === "crate" ? [x, y] : cells ? [cells[0][0] + w[0] / 2, cells[0][1] + w[1] / 2] : [x + 0.5, y + 0.5];
      this.all.set(name, { name, kind, side: name.split(" ")[0], x: mid[0], y: mid[1], r: Math.min(...w) / 2 - 0.2, health: 1, open: kind === "mouth" || kind === "generator" });
    }
    this.generator = this.all.get("generator")!;
  }
  /** Rows of an update that are about places: [id, kind 20 to 22, x, y, 0, ours, 100 or 0 while it is closed, health %]. */
  told(rows: readonly number[][] | undefined): void {
    for (const r of rows ?? []) {
      if (r[1] < 20 || r[1] > 22) continue;
      const p = [...this.all.values()].find((q) => q.kind !== "crate" && q.kind !== "hole" && Math.abs(q.x - r[2] / 100) < 0.6 && Math.abs(q.y - r[3] / 100) < 0.6); if (!p) continue;
      p.health = r[7] / 100; p.open = r[6] > 0;
    }
  }
  /** What everybody hears of the stage: mouths that are shut and the core of this nest, and that the nests before it are broken. */
  stage(s: Stage, rules: HuntRules): void {
    const mode = modeOf(this.f), done = rules.stages.slice(0, s.at).filter(([k]) => k === PUSH).length;
    for (const nest of mode.nests.slice(0, done)) for (const p of this.all.values()) if (p.side === nest && (p.kind === "mouth" || p.kind === "core")) p.health = 0;
    if (!s.nest) return;
    for (let i = 0; i < 3; i++) if (s.shut >> i & 1) this.all.get(`${s.nest} mouth ${i + 1}`)!.health = 0;
    const core = this.all.get(`${s.nest} core`)!; core.open = s.open || s.broken; if (s.broken) core.health = 0;
  }
  /** What your shots end at here. */
  foes(s: Stage | null): Foe[] { const out: Foe[] = []; if (s?.nest) for (const p of this.all.values()) if (p.side === s.nest && (p.kind === "mouth" || p.kind === "core") && p.health > 0) out.push({ x: p.x, y: p.y, r: p.r, thing: true }); return out; }
  /** Did a shot that ended at (x, y) hit a mouth or a core? */
  near(x: number, y: number): boolean { for (const p of this.all.values()) if ((p.kind === "mouth" || p.kind === "core") && Math.hypot(p.x - x, p.y - y) < p.r + 0.5) return true; return false; }
  /** What the small map shows: the generator, and what this stage is about. */
  marks(s: Stage | null): Place[] {
    return [...this.all.values()].filter((p) => p.kind === "generator" || (s?.nest === p.side && ((p.kind === "mouth" && p.health > 0) || (p.kind === "core" && p.open && p.health > 0))) || (p.kind === "hole" && !!s?.holes.includes(p.side)));
  }
  /** Is there an ammo crate to buy at? */
  crate(x: number, y: number): boolean { for (const p of this.all.values()) if (p.kind === "crate" && (p.x - x) ** 2 + (p.y - y) ** 2 <= CRATE_M ** 2) return true; return false; }
  /** What an engineer could repair from here. */
  job(x: number, y: number): { name: string; done: number; health: number } | undefined {
    const g = this.generator, [w, h] = footOf(this.f, "generator"), d = Math.hypot(x - g.x, y - g.y) - (Math.max(w, h) / 2 - 0.3);
    return g.health > 0 && g.health < 1 && d <= BUILD_REACH ? { name: "Generator", done: 1, health: g.health } : undefined;
  }
  /** s the surge has been digging at its holes, and whether they are open. */
  dug(s: Stage | null, t: number): { holes: readonly string[]; dug: number; open: boolean } {
    return s?.kind === SURGE ? { holes: s.holes, dug: DIG_S, open: true } : s?.kind === DIG ? { holes: s.holes, dug: Math.max(0.01, Math.min(DIG_S, DIG_S - (s.ends * DT - t))), open: false } : { holes: [], dug: 0, open: false };
  }
}

// ------------------------------------------------------------------ the creatures
/** A creature as it is shown now. */
export interface Beast { n: number; kind: number; x: number; y: number; vx: number; vy: number; a: number; state: number; ghost: boolean;
  /** it warns now: once, as soon as that is known and it need not run on any more */ strikes: boolean; /** it leaps now: once */ leaps: boolean;
  /** it comes out of this hole, and how many steps ago it began to */ hole: { name: string; x: number; y: number } | null; climbed: number }
type Past = { s: number; state: number }[];

export class Beasts {
  readonly others: Others;
  private past = new Map<number, Past>(); private told2 = new Map<number, number>(); private was = new Map<number, { warned: boolean; state: number }>();
  constructor(m: SiegeMap, private places: Places) { this.others = new Others(m); }
  /** Rows of an update: [number, x, y, facing, 8 x kind + what it does]. */
  told(s: number, rows: readonly number[][] | undefined, seen: (x: number, y: number) => boolean): void {
    const O = this.others; O.told(s, undefined, (rows ?? []).map((r) => [r[0], r[1], r[2], r[3], r[4] >> 3, 0, 0]), seen);
    for (const r of rows ?? []) {
      const q = O.men.get(r[0])!, state = r[4] & 7; let p = this.past.get(r[0]);
      if (!p || q.way.length < 2) { p = []; this.past.set(r[0], p); this.was.delete(r[0]); }
      if (p.at(-1)?.state !== state) p.push({ s, state }); if (p.length > 8) p.shift();
      this.told2.set(r[0], state);
    }
    const old = [...O.men.values()].filter((q) => q.ghost); // the oldest go first: a Map keeps the order they came in
    for (const q of old.slice(0, Math.max(0, old.length - GHOSTS))) O.gone(q.n);
    for (const n of this.past.keys()) if (!O.men.has(n)) this.drop(n);
  }
  gone(n: number): void { this.others.gone(n); this.drop(n); }
  private drop(n: number): void { this.past.delete(n); this.told2.delete(n); this.was.delete(n); }
  clear(): void { for (const n of [...this.others.men.keys()]) this.gone(n); }
  step(): void { this.others.step(); }
  get size(): number { return this.others.men.size; }

  /** Everyone as shown `part` of a step from now. Call it once a picture: `strikes` and `leaps` are told once. */
  shown(part: number): Beast[] {
    const O = this.others, out: Beast[] = [], t = O.clock + part;
    for (const q of O.men.values()) {
      if (!O.shown(q, part)) continue;
      const p = this.past.get(q.n) ?? [], at = O.at(q, part); let i = p.length - 1; while (i > 0 && p[i].s > t) i--;
      const state = q.ghost ? WALKS : p[i]?.state ?? WALKS, was = this.was.get(q.n) ?? { warned: false, state: -1 }, soon = this.told2.get(q.n) === WARNS && p.at(-1)?.state === WARNS, still = Math.hypot(q.vx, q.vy) <= STAND;
      const strikes = !q.ghost && !was.warned && (state === WARNS || (soon && !still)), leaps = state === STRIKES && was.state !== STRIKES;
      this.was.set(q.n, { warned: strikes || (was.warned && (state === WARNS || state === STRIKES || soon)), state });
      const hole = state === CLIMBS ? this.hole(at) : null;
      out.push({ n: q.n, kind: q.look, ...at, vx: q.ghost || state === CLIMBS ? 0 : q.vx, vy: q.ghost || state === CLIMBS ? 0 : q.vy, a: q.a, state, ghost: q.ghost, strikes, leaps, hole, climbed: hole ? climbed(hole, at) : 0 });
    }
    return out;
  }
  private hole(p: { x: number; y: number }): Place | null { let best: Place | null = null, d = 2.5; for (const q of this.places.all.values()) if (q.kind === "mouth" || q.kind === "hole") { const e = Math.hypot(q.x - p.x, q.y - p.y); if (e < d) { d = e; best = q; } } return best; }
  foes(): Foe[] { const O = this.others, out: Foe[] = []; for (const q of O.men.values()) if (!q.ghost && O.shown(q)) out.push({ ...O.at(q), r: CREATURE_KINDS[q.look]?.r ?? 0.4 }); return out; }
  /** For the small map. */
  dots(): Man[] { return [...this.others.men.values()].filter((q) => !q.ghost); }
}
/** m/s: slower than this it stands (siegeCreatureMotion.ts) */
const STAND = 0.3;
/** Steps since it began to climb: from the hole's middle out to the first cell beside it in the same time. */
const climbed = (h: Place, p: { x: number; y: number }): number => Math.min(CLIMB, CLIMB * Math.max(Math.abs(p.x - h.x), Math.abs(p.y - h.y)) / (h.kind === "mouth" ? 1.5 : 1));

// ------------------------------------------------------------------ the words
/** What the top bar says, all match long. `t`: now, s. At 1280 there is room for 28 letters. */
export function stageLine(s: Stage, rules: HuntRules, _f: MapFile, t: number): Line {
  const left = Math.max(0, Math.ceil(s.ends * DT - t)), from = s.holes.length > 2 ? "all sides" : list(s.holes), next = rules.stages[s.at + 1];
  if (s.kind === PUSH) return s.open || s.broken ? { text: "The core is open: destroy it", kind: "good" } : { text: `${s.nest![0].toUpperCase()}${s.nest!.slice(1)} nest: ${shutOf(s.shut)} of 3 holes shut`, kind: "normal" };
  if (s.kind === DIG) return { text: `Surge in ${left} s: ${from}`, kind: "warn" };
  if (s.kind === SURGE) return { text: `${s.name}, ${from}: ${s.left}%${s.holes.length > 1 ? "" : " left"}`, kind: "warn" };
  return { text: next ? `${next[1]} in ${left} s` : `${s.name}: ${clock(left)}`, kind: "normal" };
}
/** The status box while you have nothing else to do: what to do now. */
export function huntHint(s: Stage | null, cls: string): { title: string; text: string } {
  const text = !s ? "" : s.kind === PUSH ? (s.open ? "Shoot the core of the nest until it breaks" : "Shoot the holes that the creatures climb out of")
    : s.kind === DIG ? "Go back to the generator. It must not break" : s.kind === SURGE ? "Keep the creatures off the generator" : "Get ready. The generator must not break";
  return { title: cls, text };
}
/** How to play this map, on the card while it loads: what differs from the flags' maps comes first. */
export const GUIDE = { controls: [
  "Everybody is on one side here, against creatures that come out of the ground",
  "First shoot the three holes of the nest shut, then its core. Creatures climb out as long as a hole is open",
  "Then the ground begins to shake: you have 15 seconds to get back to the generator in the middle. Creatures come for it. If it breaks, you lose",
  "The top of the screen says what to do next and from which side they come. The small map shows holes and ammo crates",
  "W runs towards your crosshair, S backs up, A and D step sideways. Hold Shift with W to sprint",
  "The mouse aims, the left button shoots. Q or the mouse wheel changes guns, R reloads, G throws a grenade to your cursor, F uses a medkit",
  "A creature crouches before it leaps. Step aside then, and it misses",
  "An engineer's turrets guard the generator, and a medic heals with E",
  "Kills, holes, nests and every wave you hold off pay money",
  ...CAMP.guide],
fun: "Stay a little longer to finish the nest, or run home now? You hear them digging under your boots, and the generator is a long way back." };
/** Somebody that a creature killed, as the log tells it. */
export function beastLine(weapon: number, who: Person | undefined, me: number): Line | null {
  const k = Object.values(CREATURE_KINDS).find((q) => q.weapon === weapon); if (!k || !who) return null;
  return { text: `A ${k.name} got ${who.n === me ? "you" : plain(who.name)}`, kind: "warn" };
}
/** Everybody is on one side: the first `cap` by kills in the left column and the next in the right one, always with you. */
export function crew(people: readonly Person[], me: number, cap: number): TeamCol[] {
  const all = [...people].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.n - b.n), top = all.slice(0, cap * 2), own = all.find((p) => p.n === me);
  if (own && !top.includes(own)) top[top.length - 1] = own;
  const col = (rows: Person[], name: string): TeamCol => ({ name, color: OWN, score: "Kills  Deaths", rows: rows.map((p) => ({ name: plain(p.name), color: OWN, score: `${p.kills}  ${String(p.deaths).padStart(4, "\u2007")}`, me: p.n === me })) });
  return [col(top.slice(0, cap), all.length > 1 ? "Your side" : "You"), ...(top.length > cap ? [col(top.slice(cap), "")] : [])];
}
/** Money for creatures comes with every one of them: one line in the log every five seconds says how much. */
export class Purse {
  private sum = 0; private due = 0;
  add(n: number, t: number): void { if (!this.sum) this.due = t + 5; this.sum += n; }
  take(t: number): number { if (!this.sum || t < this.due) return 0; const n = this.sum; this.sum = 0; return n; }
}
