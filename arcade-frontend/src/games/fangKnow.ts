// Of Fire and Fang step 7, per-player knowledge on the HUD (art brief 7.1 / 7.2; cto K1-K4, CL3). Everything here
// comes from the player's own server view: live enemy rows and the last-known list `k` ([id, kind, x, y, seconds ago]).
// Edge plaques sit on the canvas edge only (an on-screen last-known spot puts its plaque on the top edge at its x,
// pointing down), never over the play view; the bell, reports and missing / back notices are info-slot lines. No
// rings, particles, glows or pulses; no plaque for the bell (it has no position). Pure logic + one draw function;
// the emblem Path2D objects are built once.
import { COMPASS_DIRS, MARKER_EMBLEM, MARKER_PLAQUE, MARKER_STROKE, MARKER_STYLE, compassGlyph, type MarkerKind } from "./fangIcons";
import type { HintLook } from "./hud";
import { named, titleText } from "./fangSkills";

export const PLAQUE_W = 30;
export const PLAQUE_H = 36;
export const PLAQUE_INSET = 12; // the tip this far in from the edge
export const PLAQUE_MARGIN = 12; // clear of the top bar and the bottom panel
export const PLAQUE_GAP = 4;
export const PLAQUE_MAX = 6;
export const MERGE_DEG = 10;
export const FADE_S = 0.15;
export const SWAP_S = 0.3;
export const INFO_HOLD_MS = 8000; // an info line (bell, report, missing, back) holds the hint slot this long

/** Unit kinds (fangLogic KIND order: hero, vampire, villager, creature, stag, hind, soldier). */
const VAMPIRE = 1;
const HUMAN_KINDS = new Set([0, 2, 6]);
export type KnowRow = [number, number, number, number, number];
export const SECTOR_WORDS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

export interface PlaqueWant { id: number; kind: MarkerKind; x: number; y: number; dist: number }
/** `down`: an on-screen last-known spot's plaque on the top edge, its tip pointing down at the spot's x. */
export interface Plaque { id: number; kind: MarkerKind; x: number; y: number; edge: "left" | "right" | "top" | "bottom"; down: boolean }

/** What the HUD may mark for this player: off-screen live vampires (humans) and every last-known entry of the kind
 *  the art brief names (vampires for humans, heroes / townspeople for vampires). `live`: [id, kind, x, y] enemy rows. */
export function plaqueWants(side: number, live: ArrayLike<[number, number, number, number]>, known: readonly KnowRow[] | undefined,
  hx: number, hy: number): PlaqueWant[] {
  const out: PlaqueWant[] = [];
  if (side === 0) {
    for (let i = 0; i < live.length; i++) {
      const [id, kind, x, y] = live[i];
      if (kind === VAMPIRE) out.push({ id, kind: "vampireLive", x, y, dist: Math.hypot(x - hx, y - hy) });
    }
  }
  for (const [id, kind, x, y] of known ?? []) {
    if (side === 0 ? kind !== VAMPIRE : !HUMAN_KINDS.has(kind)) continue;
    out.push({ id, kind: side === 0 ? "vampireLast" : "humanLast", x, y, dist: Math.hypot(x - hx, y - hy) });
  }
  return out;
}

/** Where the plaques go (canvas CSS px). `screen(x, y)`: a map point's canvas px; w x h the canvas. A live thing on
 *  screen gets none; a last-known spot on screen sits on the top edge at its x; off screen on the edge toward it. The
 *  nearest PLAQUE_MAX, one per kind within MERGE_DEG (the nearer wins), stacked PLAQUE_GAP apart along an edge. */
export function placePlaques(wants: readonly PlaqueWant[], screen: (x: number, y: number) => [number, number],
  w: number, h: number, avoid: readonly (readonly [number, number])[] = []): Plaque[] {
  const sorted = [...wants].sort((a, b) => a.dist - b.dist);
  const cx = w / 2, cy = h / 2;
  const kept: { p: Plaque; ang: number }[] = [];
  for (const wt of sorted) {
    if (kept.length >= PLAQUE_MAX) break;
    const [sx, sy] = screen(wt.x, wt.y);
    const on = sx >= 0 && sx <= w && sy >= 0 && sy <= h;
    if (on && wt.kind === "vampireLive") continue; // you see it
    const ang = Math.atan2(sy - cy, sx - cx);
    if (kept.some((k) => k.p.kind === wt.kind && Math.abs(angDiff(k.ang, ang)) <= (MERGE_DEG * Math.PI) / 180)) continue;
    let p: Plaque;
    if (on) p = { id: wt.id, kind: wt.kind, x: sx, y: PLAQUE_MARGIN + PLAQUE_H, edge: "top", down: true };
    else {
      const dx = sx - cx, dy = sy - cy;
      const kx = dx === 0 ? Infinity : (dx > 0 ? w - cx : cx) / Math.abs(dx);
      const ky = dy === 0 ? Infinity : (dy > 0 ? h - cy : cy) / Math.abs(dy);
      if (kx <= ky) p = { id: wt.id, kind: wt.kind, x: dx > 0 ? w - PLAQUE_INSET : PLAQUE_INSET, y: cy + dy * kx, edge: dx > 0 ? "right" : "left", down: false };
      else p = { id: wt.id, kind: wt.kind, x: cx + dx * ky, y: dy > 0 ? h - PLAQUE_INSET : PLAQUE_INSET, edge: dy > 0 ? "bottom" : "top", down: false };
    }
    kept.push({ p, ang });
  }
  const out = kept.map((k) => k.p);
  for (const edge of ["left", "right", "top", "bottom"] as const) stack(out.filter((p) => p.edge === edge), edge, w, h);
  if (avoid.length) clearOf(out, avoid, w, h);
  return out;
}

/** Audit 2026-12-20 #6: clear of a plaque's body by this many px, the things it must not sit on (a torch's screen
 *  spot, the home / ally edge arrows). */
export const AVOID_PAD = 14;

/** A plaque's body box [x0, y0, x1, y1] (canvas px): from its tip PLAQUE_H inward, PLAQUE_W across. */
export function plaqueBox(p: Plaque): [number, number, number, number] {
  const hw = PLAQUE_W / 2;
  if (p.down) return [p.x - hw, p.y - PLAQUE_H, p.x + hw, p.y];
  if (p.edge === "left") return [p.x, p.y - hw, p.x + PLAQUE_H, p.y + hw];
  if (p.edge === "right") return [p.x - PLAQUE_H, p.y - hw, p.x, p.y + hw];
  if (p.edge === "top") return [p.x - hw, p.y, p.x + hw, p.y + PLAQUE_H];
  return [p.x - hw, p.y - PLAQUE_H, p.x + hw, p.y];
}

const hits = (b: [number, number, number, number], q: readonly [number, number], pad: number) =>
  q[0] >= b[0] - pad && q[0] <= b[2] + pad && q[1] >= b[1] - pad && q[1] <= b[3] + pad;
const overlaps = (a: [number, number, number, number], b: [number, number, number, number]) =>
  a[0] < b[2] + PLAQUE_GAP && b[0] < a[2] + PLAQUE_GAP && a[1] < b[3] + PLAQUE_GAP && b[1] < a[3] + PLAQUE_GAP;

/** Slides each plaque that sits on an avoid point along its edge to the nearest spot clear of every avoid point and
 *  every other plaque (inside the edge's margins); with no such spot it stays where it was. */
function clearOf(ps: Plaque[], avoid: readonly (readonly [number, number])[], w: number, h: number) {
  for (const p of ps) {
    if (!avoid.some((q) => hits(plaqueBox(p), q, AVOID_PAD))) continue;
    const vertical = p.edge === "left" || p.edge === "right";
    const lo = PLAQUE_MARGIN + PLAQUE_W / 2, hi = (vertical ? h : w) - PLAQUE_MARGIN - PLAQUE_W / 2;
    const at = vertical ? p.y : p.x;
    const ok = (v: number) => {
      const t: Plaque = vertical ? { ...p, y: v } : { ...p, x: v };
      const b = plaqueBox(t);
      return !avoid.some((q) => hits(b, q, AVOID_PAD)) && !ps.some((o) => o !== p && overlaps(b, plaqueBox(o)));
    };
    for (let d = 4; d <= (vertical ? h : w); d += 4) {
      const v = [at - d, at + d].find((c) => c >= lo && c <= hi && ok(c));
      if (v !== undefined) { if (vertical) p.y = v; else p.x = v; break; }
      if (at - d < lo && at + d > hi) break;
    }
  }
}

function angDiff(a: number, b: number) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

/** Clamp along the edge clear of the corners / bars, then push apart so none overlap (PLAQUE_GAP between). */
function stack(ps: Plaque[], edge: Plaque["edge"], w: number, h: number) {
  if (!ps.length) return;
  const vertical = edge === "left" || edge === "right";
  const size = PLAQUE_W; // a plaque's width across its pointing axis
  const lo = PLAQUE_MARGIN + size / 2, hi = (vertical ? h : w) - PLAQUE_MARGIN - size / 2;
  const key = (p: Plaque) => (vertical ? p.y : p.x);
  const set = (p: Plaque, v: number) => { if (vertical) p.y = v; else p.x = v; };
  ps.sort((a, b) => key(a) - key(b));
  let prev = -Infinity;
  for (const p of ps) {
    const v = Math.max(lo, key(p), prev + size + PLAQUE_GAP);
    set(p, v);
    prev = v;
  }
  const over = prev - hi; // pushed past the far end: slide the run back
  if (over > 0) for (let i = ps.length - 1, lim = hi; i >= 0; i--, lim -= size + PLAQUE_GAP) set(ps[i], Math.min(key(ps[i]), lim));
}

/** Per-plaque opacity (FADE_S in / out) and the live -> last-known swap (SWAP_S): no allocation in steady state. */
export class PlaqueFades {
  private a = new Map<number, { alpha: number; kind: MarkerKind; prev: MarkerKind; at: number; p: Plaque | null; last: Plaque }>();

  update(shown: readonly Plaque[], now: number, dt: number) {
    for (const v of this.a.values()) v.p = null;
    for (const p of shown) {
      let v = this.a.get(p.id);
      if (!v) { v = { alpha: 0, kind: p.kind, prev: p.kind, at: -Infinity, p, last: p }; this.a.set(p.id, v); }
      if (v.kind !== p.kind) { v.prev = v.kind; v.kind = p.kind; v.at = now; }
      v.p = p;
      v.last = p;
    }
    for (const [id, v] of this.a) {
      const step = dt / FADE_S;
      v.alpha = v.p ? Math.min(1, v.alpha + step) : Math.max(0, v.alpha - step);
      if (!v.p && v.alpha <= 0) this.a.delete(id);
    }
  }

  /** Each plaque to draw: where (its last place while fading out), its alpha, and the swap mix 0..1. */
  *items(now: number): Generator<{ p: Plaque; alpha: number; kind: MarkerKind; prev: MarkerKind; mix: number }> {
    for (const v of this.a.values()) {
      yield { p: v.last, alpha: v.alpha, kind: v.kind, prev: v.prev, mix: Math.max(0, Math.min(1, (now - v.at) / SWAP_S)) };
    }
  }
}

type Ctx = Pick<CanvasRenderingContext2D, "save" | "restore" | "translate" | "rotate" | "beginPath" | "moveTo" | "lineTo"
  | "closePath" | "fill" | "stroke" | "arc"> & { globalAlpha: number; fillStyle: any; strokeStyle: any; lineWidth: number;
  fill(path?: any, rule?: any): void; stroke(path?: any): void };

const ROT = { right: 0, bottom: Math.PI / 2, left: Math.PI, top: -Math.PI / 2 } as const;
let paths: Record<string, any> | null = null;
function emblemPath(name: keyof typeof MARKER_EMBLEM) {
  if (!paths) {
    paths = {};
    const P = (globalThis as any).Path2D;
    for (const k of Object.keys(MARKER_EMBLEM)) paths[k] = P ? new P((MARKER_EMBLEM as any)[k]) : null;
  }
  return paths[name];
}

/** One iron pennant plaque, tip at (p.x, p.y) pointing off its edge (an on-screen last-known spot: down from the top
 *  edge, so `top` on screen points down), its emblem fading from the old kind to the new over SWAP_S. Paths only. */
export function drawPlaque(g: Ctx, it: { p: Plaque; alpha: number; kind: MarkerKind; prev: MarkerKind; mix: number }) {
  if (it.alpha <= 0) return;
  const { p } = it, hw = PLAQUE_W / 2;
  const style = MARKER_STYLE[it.kind], old = MARKER_STYLE[it.prev];
  g.save();
  g.translate(p.x, p.y);
  const turn = p.down ? Math.PI / 2 : ROT[p.edge];
  g.rotate(turn);
  g.globalAlpha = it.alpha;
  const back = -PLAQUE_H, shoulder = -12;
  g.beginPath(); g.moveTo(back, -hw); g.lineTo(shoulder, -hw); g.lineTo(0, 0); g.lineTo(shoulder, hw); g.lineTo(back, hw); g.closePath();
  g.fillStyle = it.mix < 1 ? old.iron : style.iron; g.fill();
  g.lineWidth = 1; g.strokeStyle = "#000"; g.stroke();
  g.lineWidth = 2;
  g.strokeStyle = MARKER_PLAQUE.bevelHi; g.beginPath(); g.moveTo(back + 2, -hw + 2); g.lineTo(shoulder, -hw + 2); g.lineTo(-2, 0); g.stroke();
  g.strokeStyle = MARKER_PLAQUE.bevelLo; g.beginPath(); g.moveTo(back + 2, hw - 2); g.lineTo(shoulder, hw - 2); g.lineTo(-2, 0); g.stroke();
  g.fillStyle = MARKER_PLAQUE.bevelHi;
  g.beginPath(); g.arc(back + 5, -hw + 6, 1.5, 0, Math.PI * 2); g.arc(back + 5, hw - 6, 1.5, 0, Math.PI * 2); g.fill();
  // the emblem, upright whatever the plaque's edge, 14 x 14 at the plaque's middle
  g.translate(back / 2 - 6, 0);
  g.rotate(-turn);
  g.translate(-7, -7);
  if (it.mix < 1) emblem(g, old, it.alpha * (1 - it.mix));
  emblem(g, style, it.alpha * it.mix);
  g.restore();
}

function emblem(g: Ctx, s: (typeof MARKER_STYLE)[MarkerKind], alpha: number) {
  const path = emblemPath(s.emblem);
  if (!path || alpha <= 0) return;
  g.globalAlpha = alpha * s.alpha;
  if (s.fill) { g.fillStyle = s.tint; g.fill(path, "evenodd"); }
  else { g.lineWidth = MARKER_STROKE; g.strokeStyle = s.tint; g.stroke(path); }
}

// ------------------------------------------------------------------------------------------------ info-slot lines
export interface InfoLine { text: string; look: HintLook }

/** fx "bell" (K4: a direction only, `d` 0-7 clockwise from north, or none for a bell rung by hand). */
export function bellLine(e: { d?: number | null }): InfoLine {
  if (e.d === undefined || e.d === null) return { text: "Bell: rung in the village", look: { tone: "danger" } };
  return { text: `Bell: vampire seen to the ${SECTOR_WORDS[e.d] ?? "north"}`, look: { tone: "danger", svg: compassGlyph(COMPASS_DIRS[e.d] ?? "n") } };
}

/** The bell line after its first 4 s: bone text, the compass kept. */
export const calm = (l: InfoLine): InfoLine => ({ text: l.text, look: { ...l.look, tone: "bone" } });

/** fx "report": a townsperson reached your hero or a bell (bone text). */
export function reportLine(e: { n?: string; kind?: number; ago?: number; at?: string; u?: number }): InfoLine {
  const what = e.kind === VAMPIRE ? "the vampire" : "a creature";
  const ago = Math.max(0, Math.round(e.ago ?? 0));
  return { text: `${e.n ?? "A villager"} saw ${what} ${e.at ?? "nearby"}, ${ago < 1 ? "just now" : `${ago} s ago`}`, look: { tone: "bone" } };
}

/** Who told of a creature: with several watchers the server names one and then another, so the line keeps the first name
 *  while the sight lasts (the next report within SIGHT_MS of the last). */
export const SIGHT_MS = 6000;
export class SightNames {
  private by = new Map<string, { n: string | undefined; at: number }>();
  keep<T extends { n?: string; kind?: number; u?: number }>(e: T, now: number): T {
    const key = reportKey(e), was = this.by.get(key);
    const n = was && now - was.at <= SIGHT_MS ? was.n : e.n;
    if (this.by.size > 200) for (const [k, s] of this.by) if (now - s.at > SIGHT_MS) this.by.delete(k);
    this.by.set(key, { n, at: now });
    return { ...e, n };
  }
}

/** `c` (VS): the title code of who had one.
 *  fx "missing" / "back": a name, and for missing where the village last saw them (a place word, never a spot: K2). */
export function noticeLine(e: { k: string; n?: string; at?: string; c?: number }): InfoLine | null {
  if (!e.n) return null;
  if (e.k === "missing" && titleText(e.c ?? 0)) return { text: `${named(e.n, e.c)} hasn't come back${e.at ? ` (last seen ${e.at})` : ""}`, look: { tone: "danger" } }; // VS: a craft is missed
  if (e.k === "missing") return { text: e.at ? `${e.n} is missing (last seen ${e.at})` : `${e.n} is missing`, look: { tone: "danger" } };
  if (e.k === "back") return { text: `${e.n} is back`, look: { tone: "brass" } };
  return null;
}

// ------------------------------------------------------------------- audit 2026-12-20 #1: night losses are told
/** fx "taken" (to you only): a townsperson's death you saw, heard (a scream within 30 m) or whose body was found
 *  (`f`). A name and a place word, never a spot (K2). The hint slot's danger tier. */
export function takenLine(e: { n?: string; at?: string; f?: number; c?: number }): InfoLine {
  const who = named(e.n ?? "A villager", e.c), at = e.at ?? "out in the dark";
  return { text: e.f ? `${who} was found dead ${at}` : `${who} was taken ${at}`, look: { tone: "danger" } };
}

/** The losses you learned of from dusk to dawn (fx taken, missing), for the dawn line. */
export class NightLosses {
  private names = new Map<string, string>(); // name -> place word ("" unknown)
  add(name: string | undefined, at: string | undefined) {
    if (!name) return;
    const had = this.names.get(name);
    if (had === undefined || (!had && at)) this.names.set(name, at ?? "");
  }
  get count() { return this.names.size; }
  clear() { this.names.clear(); }
  /** "Last night: 4 villagers lost, 3 east of the village, 1 in the village" (places most first); null with none.
   *  `short` (the plan panel is open): only the first place, "3 east of the village, 1 elsewhere". */
  dawnLine(short = false): InfoLine | null {
    const n = this.names.size;
    if (!n) return null;
    const by = new Map<string, number>();
    for (const at of this.names.values()) by.set(at, (by.get(at) ?? 0) + 1);
    const top = [...by.entries()].sort((a, b) => b[1] - a[1]), parts = top.map(([at, k]) => `${k} ${at || "unaccounted for"}`);
    if (short && parts.length > 1) parts.splice(1, parts.length, `${n - top[0][1]} elsewhere`);
    return { text: `Last night: ${n} villager${n === 1 ? "" : "s"} lost, ${parts.join(", ")}`, look: { tone: "danger" } };
  }
}

// ------------------------------------------------------------------- audit 2026-12-20 #6: the last-known plaque
/** An on-screen last-known vampire plaque goes after this many seconds (the spot is in view: the player can look). */
export const LAST_ON_SCREEN_S = 20;
/** Any last-known vampire plaque goes after this many seconds, and at dawn (the vampire is back in its nest by day). */
export const LAST_STALE_S = 60;
/** The first time a vampire plaque shows, the hint slot says what it means (once a match). */
export const PLAQUE_MEANING = "The iron plaque at the screen edge points to the vampire: filled when seen now, grey where it was last seen";

/** Drops stale last-known vampire rows (humans' view): every one by day, past LAST_STALE_S, or on screen past
 *  LAST_ON_SCREEN_S. `onScreen(x, y)`: the spot is on the canvas. Other kinds pass. */
export function freshKnown(known: readonly KnowRow[], day: boolean, onScreen: (x: number, y: number) => boolean): KnowRow[] {
  return known.filter((r) => r[1] !== VAMPIRE || (!day && r[4] <= LAST_STALE_S && (r[4] <= LAST_ON_SCREEN_S || !onScreen(r[2], r[3]))));
}

/** A sighting's slot key (verifier 2026-12-20): the creature (`u`, the server's id for it), so the same creature seen
 *  again updates its line in place; older servers without `u`: the kind. */
export const reportKey = (e: { u?: number; kind?: number }) => (e.u !== undefined ? `report|u${e.u}` : `report|k${e.kind ?? 0}`);
