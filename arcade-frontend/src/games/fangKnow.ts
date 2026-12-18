// Of Fire and Fang step 7, per-player knowledge on the HUD (art brief 7.1 / 7.2; cto K1-K4, CL3). Everything here
// comes from the player's own server view: live enemy rows and the last-known list `k` ([id, kind, x, y, seconds ago]).
// Edge plaques sit on the canvas edge only (an on-screen last-known spot puts its plaque on the top edge at its x,
// pointing down), never over the play view; the bell, reports and missing / back notices are info-slot lines. No
// rings, particles, glows or pulses; no plaque for the bell (it has no position). Pure logic + one draw function;
// the emblem Path2D objects are built once.
import { COMPASS_DIRS, MARKER_EMBLEM, MARKER_PLAQUE, MARKER_STROKE, MARKER_STYLE, compassGlyph, type MarkerKind } from "./fangIcons";
import type { HintLook } from "./hud";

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
  w: number, h: number): Plaque[] {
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
  return out;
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
export function reportLine(e: { n?: string; kind?: number; ago?: number; at?: string }): InfoLine {
  const what = e.kind === VAMPIRE ? "the vampire" : "a creature";
  return { text: `${e.n ?? "A villager"} saw ${what} ${e.at ?? "nearby"}, ${Math.max(0, Math.round(e.ago ?? 0))} s ago`, look: { tone: "bone" } };
}

/** fx "missing" / "back": a name, and for missing where the village last saw them (a place word, never a spot: K2). */
export function noticeLine(e: { k: string; n?: string; at?: string }): InfoLine | null {
  if (!e.n) return null;
  if (e.k === "missing") return { text: e.at ? `${e.n} is missing (last seen ${e.at})` : `${e.n} is missing`, look: { tone: "danger" } };
  if (e.k === "back") return { text: `${e.n} is back`, look: { tone: "brass" } };
  return null;
}
