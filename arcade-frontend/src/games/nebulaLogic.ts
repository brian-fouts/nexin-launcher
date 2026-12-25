// Nexin Nebula: what the page works out without drawing (docs/arcade/nexin-nebula.md, docs/art/nexin-nebula.md): the view
// box, the station's states, noses, the log, the hint after a death and every line of the HUD. Only what this release
// contains is ever named.
import { NEBULA_TEAMS } from "../art/nebulaMaterial";
import { HULL_OUTLINES } from "../art/nebulaOutlines";
import { leftToPay, offered } from "./nebulaGuns";
import { diff } from "./nebulaWrap";

/** The world box on screen: as much as the server sends, never stretched, filling any canvas (V1). */
export function viewBox(w: number, h: number, area: number, min: number, max: number, out: { w: number; h: number; k: number }) {
  const r = Math.max(1, w) / Math.max(1, h), a = Math.max(min, Math.min(max, r));
  out.w = Math.sqrt(area * a); out.h = Math.sqrt(area / a);
  if (r > max) out.h = out.w / r; else if (r < min) out.w = out.h * r; // past the limits: less, never stretched
  out.k = Math.max(1, w) / out.w;
  return out;
}

export interface StationRow { o: number; a: number[]; b: number; c: [number, number, number] }
export type Part = "whole" | "worn" | "hurt" | "gone" | "none";
/** What the station looks like, from the last view of it. `ever`: it has been held in this match, as far as this page
 *  knows; `built`: arms that have stood since the last capture. */
export function stationParts(st: StationRow, ever: boolean, built: readonly boolean[], out: Part[]): { orb: "whole" | "worn" | "hurt" | "none"; burnt: boolean; open: boolean } {
  const held = st.o >= 0 && st.b > 0;
  let up = 0; const step = (v: number) => (v > 6 ? "whole" : v > 3 ? "worn" : "hurt"); // tenths of its health
  for (let i = 0; i < 4; i++) {
    const v = st.a[i];
    if (held && v > 0) up++;
    out[i] = held && v > 0 ? step(v) : (held && built[i]) || (!held && ever) ? "gone" : "none";
  }
  return { orb: !held ? "none" : step(st.b), burnt: !held && ever, open: held ? up === 0 : ever };
}

/** Turns `from` towards `to` (radians) by at most `step`. */
export function turn(from: number, to: number, step: number) {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return Math.abs(d) <= step ? to : from + Math.sign(d) * step;
}

export const TEAM = (i: number) => NEBULA_TEAMS[i]?.name ?? "";
export const clock = (left: number) => { const s = Math.max(0, Math.ceil(left)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

export interface StationLine { text: string; share: number; kind: "open" | "held" | "taking" | "contested"; team: number }
/** The station's line and bar in the bottom panel. */
export function stationLine(st: StationRow | null | undefined, capture: number): StationLine {
  if (!st) return { text: "Not seen yet", share: 0, kind: "open", team: -1 };
  const [by, done, contested] = st.c, of = `${Math.floor(done)} / ${capture} s`;
  if (st.o >= 0 && st.b > 0) {
    const arms = st.a.filter((v) => v > 0).length;
    return { text: arms ? `${TEAM(st.o)} holds it` : `${TEAM(st.o)}'s orb is bare`, kind: "held", team: st.o, // the picture shows the arms
      share: arms ? st.a.reduce((n, v) => n + v, 0) / 40 : st.b / 10 };
  }
  if (contested) return { text: by >= 0 ? `Contested ${of}` : "Contested", share: done / capture, kind: "contested", team: by };
  if (by >= 0 && done > 0) return { text: `${TEAM(by)} capturing ${of}`, share: done / capture, kind: "taking", team: by };
  return { text: "Open", share: 0, kind: "open", team: -1 };
}

export type LineKind = "mine" | "death" | "other";
export interface LogRow { by: string; tail: string; v: string; end: string; kind: LineKind }
export const LOG_ROWS = 6;
const GUN: Record<string, string> = { arm: "arm guns", light: "light guns" };
export const gunName = (w: string, names?: Record<string, { name: string }>) => (names?.[w]?.name ?? GUN[w] ?? w).toLowerCase();
/** The log: newest on top, six rows, station news among the kills. */
export class Log {
  readonly rows: LogRow[] = [];
  version = 0;
  private push(r: LogRow) { this.rows.unshift(r); if (this.rows.length > LOG_ROWS) this.rows.pop(); this.version++; }
  kill(e: { v: number; by: number; tm: number; w: string; g?: number }, me: number, name: (i: number) => string, guns?: Record<string, { name: string }>) {
    const by = e.by >= 0 ? name(e.by) : e.tm >= 0 ? `${TEAM(e.tm)} station` : "";
    this.push({ by, tail: by ? " destroyed " : "", v: name(e.v), end: (by ? ` (${gunName(e.w, guns)})` : " was destroyed") + (e.g ? ` +${e.g}g` : ""), kind: e.v === me ? "death" : e.by === me && me >= 0 ? "mine" : "other" });
  }
  news(text: string, mine: boolean) { this.push({ by: text, tail: "", v: "", end: "", kind: mine ? "mine" : "other" }); }
}
export const stationNews = (e: { k: string; o: number; tm?: number }) =>
  e.k === "take" ? `${TEAM(e.o)} took the station` : e.k === "orb" ? ((e.tm ?? -1) >= 0 ? `${TEAM(e.tm!)} broke ${TEAM(e.o)}'s orb` : `${TEAM(e.o)}'s orb is gone`) : `${TEAM(e.o)} lost a station arm`;

/** When you last flew off your team's station while it was still theirs. Losing the station under you, or going down on it,
 *  isn't leaving it. */
export class Cover {
  private on = false;
  left = -1e9;
  /** `held`: your team has the station now. `onDeck`: you fly over its deck. */
  see(held: boolean, onDeck: boolean, flying: boolean, now: number) {
    if (this.on && held && flying && !onDeck) this.left = now;
    this.on = held && flying && onDeck;
  }
}

/** What the page saw before a death, for the one line under it. */
export interface DeathFacts { gun: string; nearStation: boolean; theirStation: boolean; leftStation: number; foes: number; friends: number; life: number; fromDock: number }
/** Every tip after a death: one for each case below, with the largest numbers it can have (scripts/nebula-lines.mjs measures them). */
export const TIPS = (() => { const f: DeathFacts = { gun: "", nearStation: false, theirStation: false, leftStation: 99, foes: 0, friends: 0, life: 0, fromDock: 0 };
  return () => [{ gun: "arm" }, { leftStation: 0 }, { foes: 10 }, { theirStation: true }, { nearStation: true }, { life: 99 }, {}].map((o) => deathHint({ ...f, ...o })); })();
/** One short line about what just happened (three lines with the longest name at 1024 px, scripts/nebula-lines.mjs): only what the player could know, only what this release has. */
export function deathHint(f: DeathFacts): string {
  if (f.gun === "arm") return "Your guns reach further than the arms: break them from a distance.";
  if (f.leftStation < 4) return "Stay on your station: it covers you.";
  if (f.foes > f.friends + 1) return `${f.foes} against ${f.friends + 1}: go in with your team.`;
  if (f.theirStation) return "Break the arms first, then the orb.";
  if (f.nearStation) return "Hold the open station alone for 15 s.";
  if (f.life > 45) return "Low hull? Dock to repair it.";
  return "Aim ahead, and fly across their fire.";
}

/** Two deaths this close together (s): from then on the message box says when to go home, until you live this long (s). */
export const DEATHS_IN = 30, LIVES_FOR = 60;
export const BREAK_OFF = "Low hull? Break off and dock to repair.";
export class Careful {
  private last = -Infinity;
  on = false;
  /** All in seconds of the page's clock. */
  died(now: number) { if (now - this.last <= DEATHS_IN) this.on = true; this.last = now; }
  /** `flown`: how long this ship has been out of its dock so far. */
  lives(flown: number) { if (flown >= LIVES_FOR) this.on = false; }
}

/** The shut docks at the start: seconds left, how many pilots aren't ready, whether you are. */
export type Docks = [number, number, number];
const docksLine = ([left, missing, ready]: Docks): string =>
  ready ? `You're ready, waiting for ${missing} more. Docks open in ${left} s`
    : missing > 1 ? `Docks open in ${left} s. Ready? Press W, A, S or D` : `Docks open in ${left} s. Press W, A, S or D to start now`;

/** The line under the log. */
export function penLine(me: { st: string; back?: number; by?: [number, string]; gold?: number } | null, name: (i: number) => string, hint: string, guns?: Record<string, { name: string }>, spend = 0, docks?: Docks, careful = false): string {
  if (!me) return docks ? `You are watching this match. Docks open in ${docks[0]} s` : "You are watching this match";
  if (me.st === "dead") {
    const back = Math.ceil(me.back ?? 0);
    if (careful) return `Back in ${back} s. ${BREAK_OFF}`; // who it was is in the log above: with a long name both wouldn't fit
    const who = me.by ? (me.by[0] >= 0 ? `${name(me.by[0])}'s ${gunName(me.by[1], guns)}` : "The station's arm guns") : "";
    return `Back in ${back} s.${who ? ` ${who} got you.` : ""} ${hint}`;
  }
  if (docks) return docksLine(docks);
  if (me.st === "docked" && spend > 0) return `${spend} gold to spend first. W, A, S or D launches you`; // a bare Scout is no match for a full one
  if (me.st === "docked") return "In your dock: W, A, S or D launches you where you aim";
  return careful ? BREAK_OFF : "";
}

/** The message box while you fly and nothing else needs saying: what your gold is for. */
export function garageLine(me: any, stat: any): string {
  const next = nextStep(me, stat); if (!next) return "";
  if (!next.name) return "Your ship carries everything there is";
  if (me.gold < next.cost) return `Next: ${next.name}, ${next.cost} gold`;
  return me.shop ? "" : `${next.name} is within reach: shop in your dock, or on your station while it is quiet`;
}
/** Your gold, when it buys something. */
export function toSpend(me: any, stat: any): number { const n = nextStep(me, stat); return n?.name && me.gold >= n.cost ? me.gold : 0; }
/** The cheapest thing you haven't got; no name: you have it all. null: this match has no shop. */
function nextStep(me: any, stat: any): { name: string; cost: number } | null {
  const P = stat.parts; if (!P || !me || typeof me.gold !== "number") return null;
  let name = "", cost = Infinity;
  ["engine", "shield", "repair"].forEach((k, i) => { const n: number = me.parts[i], c: number = P.prices[n] ?? Infinity; if (c < cost) { cost = c; name = `${P.names[k]} step ${n + 1}`; } });
  const gun = stat.classes[me.cls]?.guns[1], price = stat.weapons[gun] ? leftToPay(gun, me, stat) : Infinity;
  if (!me.up.includes(me.cls) && price < cost) { cost = price; name = stat.weapons[gun].name; }
  for (const c of offered(stat)) if (!me.own.includes(c) && leftToPay(c, me, stat) < cost) { cost = leftToPay(c, me, stat); name = stat.classes[c].name; }
  return { name, cost };
}

export interface BoardRow { i: number; n: string; bot: number; k: number; d: number; team: number; /** what destroying this ship pays, once it pays anything */ b?: number }
/** The scoreboard: a column per team, best first inside it. */
export function boardRows(board: readonly any[], perTeam: number, teams: number): BoardRow[] {
  const cols: BoardRow[][] = Array.from({ length: teams }, () => []);
  for (const [i, n, bot, k, d, b] of board) cols[Math.floor(i / perTeam)]?.push({ i, n, bot, k, d, b, team: Math.floor(i / perTeam) });
  for (const c of cols) c.sort((a, b) => b.k - a.k || a.d - b.d || a.i - b.i);
  const out: BoardRow[] = [];
  for (let r = 0; r < perTeam; r++) for (const c of cols) if (c[r]) out.push(c[r]);
  return out;
}

/** WASD (and nothing else) thrusts. Other layouts' letters come through `code`. */
export const MOVE: Record<string, [number, number]> = { KeyW: [0, -1], KeyA: [-1, 0], KeyS: [0, 1], KeyD: [1, 0] };
/** `stuck`: keys that count only when they are pressed again (they were down when the ship docked). */
export function thrustOf(held: ReadonlySet<string>, out: { x: number; y: number }, stuck?: ReadonlySet<string>) {
  let x = 0, y = 0;
  for (const k of held) { const m = stuck?.has(k) ? undefined : MOVE[k]; if (m) { x += m[0]; y += m[1]; } }
  const n = Math.hypot(x, y) || 1;
  out.x = Math.round((x / n) * 1000) / 1000; out.y = Math.round((y / n) * 1000) / 1000;
  return out;
}

/** When to send (N2): a change of keys or buttons at once, aim at most 20 a second, 2 a second when nothing changes. */
export class Sender {
  private last = -1e9; private lastAim = 0; private count: number[] = [];
  /** 0 = not now. `hard`: keys or buttons changed. */
  due(now: number, hard: boolean, aim: number): boolean {
    while (this.count.length && now - this.count[0] >= 1000) this.count.shift();
    if (this.count.length >= 25) return false;
    const since = now - this.last;
    return hard ? this.count.length < 25 : since >= 50 && this.count.length < 20 && (Math.abs(aim - this.lastAim) > 1e-4 || since >= 400);
  }
  sent(now: number, aim: number) { this.last = now; this.lastAim = aim; this.count.push(now); }
}

/** Which arm's gun fired a shot seen at (x, y) from the station's middle, or -1. */
export function gunOf(rx: number, ry: number, angles: readonly number[], at: number): number {
  let best = -1, bd = 60 * 60;
  for (let i = 0; i < angles.length; i++) { const dx = rx - Math.cos(angles[i]) * at, dy = ry - Math.sin(angles[i]) * at, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
  return best;
}
export const offDeck = (sx: number, sy: number, x: number, y: number) => Math.hypot(diff(sx, x), diff(sy, y));

/** The Scout's outline, nose to tail, one side (tools/nebula/outlines.py). */
const SCOUT = [[20, 0], [11, 4.3], [4, 6.7], [-3, 8.5], [-7, 9.1], [-11.6, 12.5], [-16, 12.5], [-19.9, 4], [-19.9, 0]] as const;
/** How far its hull reaches from the middle in a direction (radians from the nose): where a hit shows, inside the hit circle. */
export function hullEdge(a: number, cls = "scout"): number {
  const big = cls === "scout" ? undefined : HULL_OUTLINES[cls], half = big?.half ?? SCOUT;
  const c = Math.cos(a), s = Math.abs(Math.sin(a)); let far = 0;
  for (let i = 1; i < half.length; i++) {
    const [x0, y0] = half[i - 1], dx = half[i][0] - x0, dy = half[i][1] - y0, d = c * dy - s * dx; if (Math.abs(d) < 1e-9) continue;
    const r = (x0 * dy - y0 * dx) / d, u = (x0 * s - y0 * c) / d; if (u >= -1e-6 && u <= 1 + 1e-6) far = Math.max(far, r);
  }
  return Math.min(big?.r ?? 15, far);
}
