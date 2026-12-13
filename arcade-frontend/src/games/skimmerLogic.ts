// Skimmer Skirmish, the DOM-free part (docs/arcade/skimmer-skirmish.md, plan step 3): physics constants (the server's
// SKIMMER_PHYS via skimmerPhys.fixture.json, T7), the game zoom, input -> command with a sequence number (N4),
// interpolation into reused buffers (C4), the death screen text, HUD values and the arena chunks
// (C1, C2). No fog (owner 2026-12-12: "no fog of war in this game").
import { moveVector } from "../util";

/** The server's SKIMMER_PHYS (arcade-backend/arcade/games/skimmer.py); the test checks it equals the JSON fixture. */
export const PHYS = {
  tile: 32, tick: 30, speed: 240, carrier: 2 / 3, carry: 200, cap: 480, radius: 12,
} as const;
/** A ship's speed (px/s): 240, or 2/3 of it carrying a flag (the server's speed_of). */
export const shipSpeed = (carrier: boolean) => PHYS.speed * (carrier ? PHYS.carrier : 1);

export const TEAM_NAMES = ["Ember", "Verdigris", "Indigo", "Ochre"];
/** Team dyes (docs/art/skimmer-skirmish.md "Team dyes"): about 20 points of lightness apart, readable in greyscale. */
export const DYES = ["#a83a2a", "#93c07a", "#26306a", "#e6cc78"];
/** The arcane fringe colour per team (a lighter tint of the dye) and the neutral magic core. */
export const FRINGE = ["#ff8a6a", "#c8f0a8", "#8c9cff", "#fff0b0"];
export const MAGIC = "#cfefff";
/** The neutral banner (step 9: index 2 in the view's banners, `fl: 2` on its carrier): ivory, no team's dye. */
export const NEUTRAL = 2;
export const NEUTRAL_DYE = "#efe8d8";
export const bannerDye = (t: number) => (t === NEUTRAL ? NEUTRAL_DYE : DYES[t] ?? "#888");

/** The camera shows this many tiles top to bottom (the zoom follows the canvas height), so players see about the same
 *  amount of arena; at 16:9 that is 42.7 x 24 tiles, what the server's BOT_SCREEN gives bots. v2 (owner 2026-12-13):
 *  the arena is a platform floating in space, so past its edge the screen shows space (the galaxy), never a bar. */
export const VIEW_TILES_H = 24;
/** Skimmer's camera toggle key: V (kept from v1; Q is the special selector). */
export const CAMERA_KEY = "v";
/** The hull sprite's length at zoom 1 (art brief "Scale": 30 x 16 px). */
export const HULL_LEN = 30;

export function gameZoom(canvasH: number): number {
  return Math.max(0.3, canvasH / (VIEW_TILES_H * PHYS.tile));
}

/** What the camera covers in world px (the whole canvas: no letterbox, owner rule). */
export function viewRect(cx: number, cy: number, canvasW: number, canvasH: number, zoom: number,
  out = { x: 0, y: 0, w: 0, h: 0 }) {
  const w = canvasW / zoom, h = canvasH / zoom;
  out.x = cx - w / 2; out.y = cy - h / 2; out.w = w; out.h = h;
  return out;
}

/** The free camera (V) pans its centre over the platform only (the follow camera is never clamped: it is your ship). */
export function panCamera(x: number, y: number, worldW: number, worldH: number,
  out: [number, number] = [0, 0]): [number, number] {
  out[0] = Math.min(worldW, Math.max(0, x));
  out[1] = Math.min(worldH, Math.max(0, y));
  return out;
}

// ------------------------------------------------------------------------------------------------ space (v2 step 5)
/** The galaxy behind the platform (tech V6): at most 3 layers, far to near, each a square canvas of `size` px (<= 1024)
 *  built once and drawn as a repeating pattern that moves at `f` x the camera (parallax: far layers barely move). */
export const GALAXY_LAYERS = [
  { kind: "stars", f: 0.04, size: 1024, seed: 11 },
  { kind: "nebula", f: 0.12, size: 1024, seed: 23 },
  { kind: "near", f: 0.3, size: 512, seed: 37 },
] as const;
/** World px of the chunk margin round the platform: its rim and drop shadow are baked into the chunks (V6). */
export const PLATFORM_MARGIN = 48;
/** The rim's width and the drop shadow's offset (world px). */
export const PLATFORM_RIM = 6;
export const PLATFORM_SHADOW = 22;

/** Where a layer's pattern origin sits on screen (CSS px, in (-size, 0]) for camera centre (cx, cy) at `zoom`: it
 *  slides f x the camera's screen motion, wrapped to one tile, so <= 1 fill per layer per frame covers the canvas. */
export function layerOffset(cx: number, cy: number, zoom: number, f: number, size: number,
  out = { x: 0, y: 0 }): { x: number; y: number } {
  const wrap = (v: number) => { const m = v % size; return m > 0 ? m - size : m === 0 ? 0 : m; };
  out.x = wrap(-cx * zoom * f);
  out.y = wrap(-cy * zoom * f);
  return out;
}

/** A small seeded PRNG (mulberry32) for the procedural galaxy: the same sky every load. */
export function seeded(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bytes of every offscreen canvas (4 per px): C2/V6 cap them at 64 MB together. */
export const OFFSCREEN_BUDGET = 64e6;
export const layerBytes = () => GALAXY_LAYERS.reduce((a, l) => a + l.size * l.size * 4, 0);

// ------------------------------------------------------------------------------------------------ input (N4)
export interface Command { mx: number; my: number; ax: number; ay: number; fire: 0 | 1; fire2: 0 | 1; seq: number }

/** Builds the input packets: WASD -> a normalised thrust (8-way), the aim point in world px, fire held, and an
 *  increasing seq (wraps below 2^31) that the server echoes back for prediction (step 6). */
export class InputSeq {
  seq = 0;
  command(keys: Set<string>, aimX: number, aimY: number, fire: boolean, fire2 = false): Command {
    this.seq = this.seq >= 2 ** 31 - 1 ? 1 : this.seq + 1;
    const [x, y] = moveVector(keys);
    const m = Math.hypot(x, y);
    return { mx: m > 0 ? round2(x / m) : 0, my: m > 0 ? round2(y / m) : 0, ax: Math.round(aimX), ay: Math.round(aimY),
      fire: fire ? 1 : 0, fire2: fire2 ? 1 : 0, seq: this.seq };
  }
}
const round2 = (v: number) => Math.round(v * 100) / 100;

// ------------------------------------------------------------------------------------------------ interpolation (C4)
export interface SkiffView { id: string; tm: number; x: number; y: number; vx: number; vy: number; hd: number; a: number; hp: number; sh?: number; fl?: number; fa?: number }
export interface SkiffDraw { id: string; tm: number; x: number; y: number; vx: number; vy: number; hd: number; a: number; hp: number; sh: boolean; fl: number; fa: number; live: boolean }

const lerpA = (a: number, b: number, t: number) => {
  const d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + d * t;
};

/** Skiffs blended between two snapshots into objects that are reused frame to frame (no per-frame allocation once
 *  every skiff has been seen). A skiff only in the newer snapshot appears there; one gone from it is dropped. */
export class SkiffBlender {
  private pool = new Map<string, SkiffDraw>();
  readonly list: SkiffDraw[] = [];
  blend(a: SkiffView[], b: SkiffView[], t: number): SkiffDraw[] {
    for (let i = 0; i < this.list.length; i++) this.list[i].live = false; // only last frame's are live (C4: no iterator)
    this.list.length = 0;
    for (let i = 0; i < b.length; i++) {
      const nb = b[i];
      let na: SkiffView | undefined;
      for (let j = 0; j < a.length; j++) if (a[j].id === nb.id) { na = a[j]; break; }
      let d = this.pool.get(nb.id);
      if (!d) { d = { id: nb.id, tm: 0, x: 0, y: 0, vx: 0, vy: 0, hd: 0, a: 0, hp: 0, sh: false, fl: -1, fa: 0, live: true }; this.pool.set(nb.id, d); }
      // a teleporter jump (or a respawn) snaps to the new spot instead of sliding across the map (V2)
      const f = na && Math.abs(nb.x - na.x) + Math.abs(nb.y - na.y) < PREDICT.snapPx ? t : 1;
      const from = na ?? nb;
      d.tm = nb.tm; d.hp = nb.hp; d.sh = !!nb.sh; d.fl = nb.fl ?? -1;
      d.x = from.x + (nb.x - from.x) * f;
      d.y = from.y + (nb.y - from.y) * f;
      d.vx = (from.vx ?? 0) + ((nb.vx ?? 0) - (from.vx ?? 0)) * f;
      d.vy = (from.vy ?? 0) + ((nb.vy ?? 0) - (from.vy ?? 0)) * f;
      d.hd = lerpA(from.hd, nb.hd, f);
      d.a = lerpA(from.a, nb.a, f);
      d.fa = 0; // v2: no falls
      d.live = true;
      this.list.push(d);
    }
    if (this.pool.size > 64) for (const [k, d] of this.pool) if (!d.live) this.pool.delete(k);
    return this.list;
  }
}

/** A bolt flies straight at constant speed: where it is `dt` seconds after its snapshot, written into `out` (C4: no
 *  tuple per bolt per frame). */
export function boltAt(b: number[], dt: number, out: { x: number; y: number }): { x: number; y: number } {
  out.x = b[1] + b[3] * dt;
  out.y = b[2] + b[4] * dt;
  return out;
}

// ------------------------------------------------------------------------------------------------ the old fall look
/** v1's chasm fall. v2 has no falls (owner 2026-12-13): the server never sends `fa`, so drawSkiff always gets 0 here
 *  (the identity look). Kept only until the art pass reworks drawSkiff (the artist owns that function). */
export interface FallLook { scale: number; tilt: number; dark: number; shadow: number; alpha: number }
export function fallLook(p: number, out: FallLook = { scale: 1, tilt: 0, dark: 0, shadow: 1, alpha: 1 }): FallLook {
  const q = Math.min(1, Math.max(0, p));
  out.scale = 1 - 0.6 * q; out.tilt = (Math.PI / 6) * q; out.dark = q; out.shadow = Math.max(0, 1 - 2 * q);
  out.alpha = q < 0.85 ? 1 : (1 - q) / 0.15;
  return out;
}

// ------------------------------------------------------------------------------------------------ death screen + HUD
export interface Cause { by: string | null; bt: number; w: string; own?: boolean }
export type Causes = Record<string, { name: string; counter: string }>;

/** The death screen: who sank you and with what ("Ann's arcane bolt"), and the counter line. */
export function deathText(c: Cause | undefined | null, causes: Causes | undefined): { title: string; counter: string } {
  if (!c) return { title: "Your skiff went down", counter: "" };
  const info = causes?.[c.w];
  const name = info?.name ?? c.w;
  const counter = info?.counter ?? "";
  if (c.own) return { title: `Sunk by your own ${name}`, counter };
  if (c.by) return { title: `Sunk by ${c.by}'s ${name}`, counter };
  return { title: `Sunk by a ${name}`, counter };
}

export function manaFrac(mana: number, max: number): number {
  return max > 0 ? Math.min(1, Math.max(0, mana / max)) : 0;
}

/** Shots the mana bar holds now. */
export const shotsLeft = (mana: number, cost: number) => (cost > 0 ? Math.floor(mana / cost) : 0);

export function clockText(t: number, sudden: boolean): string {
  if (sudden) return "Sudden death";
  const s = Math.max(0, Math.ceil(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function scoreText(score: number[], teams: string[] = TEAM_NAMES): string {
  return score.map((v, i) => `${teams[i]} ${v}`).join("  ·  ");
}

/** A banner event as a feed line (names are plain text: shown with textContent). */
export function flagLine(e: { e: string; tm: number; who?: string | null }, teams: string[] = TEAM_NAMES): string {
  const b = e.tm === NEUTRAL ? "neutral banner" : `${teams[e.tm]} banner`;
  switch (e.e) {
    case "back": return `The ${b} is back on its stand`;
    case "taken": return `${e.who} took the ${b}`;
    case "dropped": return `${e.who} dropped the ${b}`;
    case "returned": return e.who ? `${e.who} returned the ${b}` : `The ${b} went home`;
    case "captured": return `${e.who} captured the ${b}!`;
    default: return "";
  }
}


// ------------------------------------------------------------------------------------------------ arena chunks (C1, C2)
/** World px per chunk side; at chunk scale <= 2 a chunk canvas is <= 1024 px (C1). */
export const CHUNK = 512;

export function chunkRects(worldW: number, worldH: number, size = CHUNK) {
  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (let y = 0; y < worldH; y += size) for (let x = 0; x < worldW; x += size) out.push({ x, y, w: Math.min(size, worldW - x), h: Math.min(size, worldH - y) });
  return out;
}

/** The chunk canvases' px per world px: the screen's (zoom x DPR), at most 2, and small enough that all chunks
 *  together stay under their budget (v2: the 64 MB offscreen cap less the galaxy layers, V6). */
export function chunkScale(worldW: number, worldH: number, want: number, budgetBytes = OFFSCREEN_BUDGET - layerBytes()): number {
  return Math.max(0.25, Math.min(want, 2, Math.sqrt(budgetBytes / 4 / (worldW * worldH))));
}

/** World px a chunk canvas extends past its right and bottom edge, so neighbours overlap by >= 2 device px at chunk
 *  scale `s` (no 1 px seams where fractional blits meet; the overlap draws the same tiles). */
export const chunkPad = (s: number) => 2 / s;

/** A cheap stable per-tile hash (0..1) for stone variation. */
export function tileHash(x: number, y: number, k = 0): number {
  let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ------------------------------------------------------------------------------------------------ prediction (step 6)
// Own-skiff prediction (tech N4, T7, C4, C6): the client moves your skiff at once with the server's own formulas and
// fixed tick, then on each snapshot restarts from the server's state and replays the inputs it hasn't applied yet.
export const DT = 1 / PHYS.tick;
/** C6: at most 10 replayed ticks; a gap under 64 px is smoothed out (gone in ~100 ms), 64 px or more snaps. */
export const PREDICT = { maxReplay: 10, smoothMs: 100, snapPx: 64, history: 64, rttSamples: 16 } as const;

/** The arena's tiles as flat arrays (the server's Arena.solid / Arena.low; V3: ships are blocked by both, shots only
 *  by solid). */
/** The server's tile legend for the map pieces (skimmer_maps.py): ley currents push along their arrow. */
export const CURRENT_CHARS = ">^<v";
export const CURRENT_DIRS: readonly (readonly [number, number])[] = [[1, 0], [0, -1], [-1, 0], [0, 1]];
export const PORTAL_CHARS = "pqrw";

export class TileGrid {
  readonly cols: number;
  readonly rows: number;
  readonly solid: Uint8Array;
  readonly low: Uint8Array;
  /** holding pens (v2 step 3): 0 none, else 1 + the team; a wall to every living ship */
  readonly pen: Uint8Array;
  /** bounce walls (also solid) and the conveyor per tile (0 none, else 1 + its index in CURRENT_DIRS) */
  readonly ward: Uint8Array;
  readonly cur: Uint8Array;
  constructor(grid: string[], readonly tile: number = PHYS.tile) {
    this.rows = grid.length;
    this.cols = grid[0]?.length ?? 0;
    this.solid = new Uint8Array(this.rows * this.cols);
    this.low = new Uint8Array(this.rows * this.cols);
    this.pen = new Uint8Array(this.rows * this.cols);
    this.ward = new Uint8Array(this.rows * this.cols);
    this.cur = new Uint8Array(this.rows * this.cols);
    for (let y = 0; y < this.rows; y++) for (let x = 0; x < this.cols; x++) {
      const ch = grid[y][x], i = y * this.cols + x;
      if (ch === "#") this.solid[i] = 1;
      else if (ch === "%") { this.solid[i] = 1; this.ward[i] = 1; }
      else if (ch === "o" || ch === "~") this.low[i] = 1; // "~" open space (step-4 legend): ships no, shots yes
      else if (ch === "[" || ch === "]") this.pen[i] = ch === "[" ? 1 : 2;
      else { const k = CURRENT_CHARS.indexOf(ch); if (k >= 0) this.cur[i] = k + 1; }
    }
  }
  /** The conveyor's index (into CURRENT_DIRS) under a point, or -1. */
  currentAt(x: number, y: number): number {
    const cx = Math.floor(x / this.tile), cy = Math.floor(y / this.tile);
    if (cx < 0 || cx >= this.cols || cy < 0 || cy >= this.rows) return -1;
    return this.cur[cy * this.cols + cx] - 1;
  }
  wardAt(cx: number, cy: number): boolean {
    return cx >= 0 && cx < this.cols && cy >= 0 && cy < this.rows && this.ward[cy * this.cols + cx] === 1;
  }
  /** The shot mask: walls (and beyond the platform); a low wall is not one. */
  wall(cx: number, cy: number): boolean {
    return !(cx >= 0 && cx < this.cols && cy >= 0 && cy < this.rows) || this.solid[cy * this.cols + cx] === 1;
  }
  /** The ship mask: walls, low walls, holding pens, and beyond the platform. */
  blocksShip(cx: number, cy: number): boolean {
    return this.wall(cx, cy) || this.low[cy * this.cols + cx] === 1 || this.pen[cy * this.cols + cx] > 0;
  }
  lowAt(x: number, y: number): boolean {
    const cx = Math.floor(x / this.tile), cy = Math.floor(y / this.tile);
    return cx >= 0 && cx < this.cols && cy >= 0 && cy < this.rows && this.low[cy * this.cols + cx] === 1;
  }
}

export interface Body { x: number; y: number; vx: number; vy: number }

const pushed = { x: 0, y: 0, hit: false };
/** base.circle_rect_push: push a circle out of a tile rect, into `pushed`. A centre inside leaves by the nearest side
 *  (ties as Python's min over (d, sx, sy) tuples: left, up, down, right). */
function circleRectPush(x: number, y: number, r: number, rx: number, ry: number, rw: number, rh: number) {
  const nx = x < rx ? rx : x > rx + rw ? rx + rw : x;
  const ny = y < ry ? ry : y > ry + rh ? ry + rh : y;
  const dx = x - nx, dy = y - ny, d2 = dx * dx + dy * dy;
  pushed.hit = false; pushed.x = x; pushed.y = y;
  if (d2 >= r * r) return;
  pushed.hit = true;
  if (d2 === 0) {
    // candidates sorted by (sx, sy): (-1,0) left, (0,-1) up, (0,1) down, (1,0) right; the first smallest d wins
    let d = x - rx, sx = -1, sy = 0;
    if (y - ry < d) { d = y - ry; sx = 0; sy = -1; }
    if (ry + rh - y < d) { d = ry + rh - y; sx = 0; sy = 1; }
    if (rx + rw - x < d) { d = rx + rw - x; sx = 1; sy = 0; }
    pushed.x = x + sx * (d + r); pushed.y = y + sy * (d + r);
    return;
  }
  const d = Math.sqrt(d2);
  pushed.x = nx + (dx / d) * r; pushed.y = ny + (dy / d) * r;
}

/** One tick of the server's Game.move (+ _slide), no momentum (V1): v = speed x input + the conveyor's carry under
 *  the centre, capped at PHYS.cap, then the wall slide on the ship mask (nearest wall face first, as the server). The
 *  velocity is only an output (no state carries over). Mutates `b`. */
const near = new Float64Array(3 * 16); // (d2, cy, cx) per touching tile: C4, no allocation per tick
export function moveSkiff(b: Body, mx: number, my: number, speed: number, grid: TileGrid): void {
  const R = PHYS.radius, T = grid.tile, CAP = PHYS.cap;
  let vx = speed * mx, vy = speed * my;
  const c = grid.currentAt(b.x, b.y);
  if (c >= 0) { vx += PHYS.carry * CURRENT_DIRS[c][0]; vy += PHYS.carry * CURRENT_DIRS[c][1]; }
  const m = Math.hypot(vx, vy);
  if (m > CAP) { vx = (vx / m) * CAP; vy = (vy / m) * CAP; }
  b.vx = vx; b.vy = vy;
  let nx = b.x + vx * DT, ny = b.y + vy * DT;
  for (let it = 0; it < 2; it++) { // a corner can need two pushes
    let hit = false, n = 0;
    const tx0 = Math.floor((nx - R) / T), ty0 = Math.floor((ny - R) / T);
    const tx1 = Math.floor((nx + R) / T), ty1 = Math.floor((ny + R) / T);
    for (let cy = ty0; cy <= ty1; cy++) for (let cx = tx0; cx <= tx1; cx++) {
      if (!grid.blocksShip(cx, cy) || n >= 16) continue;
      const qx = Math.min(Math.max(nx, cx * T), cx * T + T) - nx, qy = Math.min(Math.max(ny, cy * T), cy * T + T) - ny;
      // insertion sort by (d2, cy, cx), the server's tuple order
      const d2 = qx * qx + qy * qy;
      let k = n++;
      while (k > 0) {
        const pd = near[3 * (k - 1)], pcy = near[3 * (k - 1) + 1], pcx = near[3 * (k - 1) + 2];
        if (pd < d2 || (pd === d2 && (pcy < cy || (pcy === cy && pcx < cx)))) break;
        near[3 * k] = pd; near[3 * k + 1] = pcy; near[3 * k + 2] = pcx; k--;
      }
      near[3 * k] = d2; near[3 * k + 1] = cy; near[3 * k + 2] = cx;
    }
    for (let i = 0; i < n; i++) {
      const cy = near[3 * i + 1], cx = near[3 * i + 2];
      circleRectPush(nx, ny, R, cx * T, cy * T, T, T);
      if (!pushed.hit) continue;
      hit = true;
      const ox = pushed.x - nx, oy = pushed.y - ny, d = Math.hypot(ox, oy);
      if (d > 1e-9) {
        const nxn = ox / d, nyn = oy / d, vn = b.vx * nxn + b.vy * nyn;
        if (vn < 0) { b.vx -= vn * nxn; b.vy -= vn * nyn; } // into the wall: that component goes (bounce walls too)
      }
      nx = pushed.x; ny = pushed.y;
    }
    if (!hit) break;
  }
  b.x = nx; b.y = ny;
}

const TURN = 10; // rad/s, the server's hull turn rate toward the input

/** Predicts your own skiff (C4: fixed buffers, nothing allocated per frame or per snapshot).
 *  - `input()` records each command sent (seq, input) and when, for the round trip. Letting go of the keys stops the
 *    drawn ship on that frame (V2): the tick in flight is not drawn on, and the few px it would have added stay an
 *    offset that holds while you stand still (fading once you move again, unseen while moving).
 *  - `advance()` runs fixed 1/30 s ticks from frame time with the last sent input, keeping the last 64 in a ring.
 *  - `reconcile()` restarts from the server's state and replays the ticks it hasn't applied: the last round trip's
 *    worth (the server state is RTT behind what you pressed), at most 10 (C6). The drawn position stays continuous:
 *    the gap becomes an offset that fades in ~100 ms, unless it is 64 px or more (then it snaps: a teleporter jump). */
export class OwnPredictor implements Body {
  active = false;
  x = 0; y = 0; vx = 0; vy = 0; hd = 0;
  /** the smoothing offset (world px) still being faded out */
  ox = 0; oy = 0;
  /** last reconcile: ticks replayed and the gap it found (px), for the perf/net readout and tests */
  replayed = 0; gap = 0;
  private px = 0; private py = 0; private phd = 0;
  private acc = 0;
  private rest = false; // stopped by a key release: the offset holds (V2) until you move or it grows past a tick
  private ticks = 0;
  private readonly hmx = new Float64Array(PREDICT.history);
  private readonly hmy = new Float64Array(PREDICT.history);
  private readonly hseq = new Int32Array(PREDICT.history);
  private readonly sentAt = new Float64Array(PREDICT.history);
  private readonly sentSeq = new Int32Array(PREDICT.history).fill(-1);
  private readonly rtt = new Float64Array(PREDICT.rttSamples);
  private rttN = 0;
  private lastAck = -1;
  private inMx = 0; private inMy = 0; private inSeq = 0;

  input(seq: number, mx: number, my: number, now: number) {
    if (this.active && !mx && !my && (this.inMx || this.inMy)) { // released: the drawn ship stops right here
      const dx = this.drawX(), dy = this.drawY();
      this.px = this.x; this.py = this.y; this.phd = this.hd;
      this.ox = dx - this.x; this.oy = dy - this.y;
      this.rest = true;
    } else if (mx || my) this.rest = false;
    this.inSeq = seq; this.inMx = mx; this.inMy = my;
    const k = seq % PREDICT.history;
    this.sentSeq[k] = seq; this.sentAt[k] = now;
  }

  /** The round trip (ms): the smallest of the last 16 send -> first-echo times; -1 before the first. */
  rttMs(): number {
    const n = Math.min(this.rttN, PREDICT.rttSamples);
    if (!n) return -1;
    let m = Infinity;
    for (let i = 0; i < n; i++) if (this.rtt[i] < m) m = this.rtt[i];
    return m;
  }

  stop() { this.active = false; this.ox = this.oy = 0; this.rest = false; }

  private tick(mx: number, my: number, speed: number, grid: TileGrid) {
    moveSkiff(this, mx, my, speed, grid);
    if (mx || my) {
      const want = Math.atan2(my, mx);
      const turn = ((((want - this.hd + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
      this.hd += Math.max(-TURN * DT, Math.min(TURN * DT, turn));
    }
  }

  /** Frame time in: fixed ticks out (at most 10 a frame; after a longer stall the next snapshot catches up). */
  advance(dtSec: number, grid: TileGrid, speed: number) {
    if (this.rest && Math.hypot(this.ox, this.oy) > PHYS.cap * DT) this.rest = false; // a real correction: fade it
    if (!this.rest) {
      const k = Math.exp((-dtSec * 1000) / (PREDICT.smoothMs / 4)); // ~2% of a gap left after 100 ms
      this.ox *= k; this.oy *= k;
    }
    if (!this.active) return;
    this.acc += dtSec;
    for (let n = 0; this.acc >= DT && n < PREDICT.maxReplay; n++) {
      const i = this.ticks % PREDICT.history;
      this.hmx[i] = this.inMx; this.hmy[i] = this.inMy; this.hseq[i] = this.inSeq;
      this.ticks++;
      this.px = this.x; this.py = this.y; this.phd = this.hd;
      this.tick(this.inMx, this.inMy, speed, grid);
      this.acc -= DT;
    }
    if (this.acc >= DT) this.acc = 0;
  }

  /** Ticks to replay: one round trip's worth (else the ticks sent after the echoed seq), at most 10. */
  private replayCount(ack: number): number {
    const rtt = this.rttMs();
    let n = 0;
    if (rtt >= 0) n = Math.round((rtt / 1000) * PHYS.tick);
    else for (let i = this.ticks - 1; i >= 0 && i >= this.ticks - PREDICT.history; i--) { if (this.hseq[i % PREDICT.history] <= ack) break; n++; }
    return Math.max(0, Math.min(n, PREDICT.maxReplay, this.ticks));
  }

  /** A snapshot of your skiff: the server's position/velocity (N4: `seq` = the last input it processed). */
  reconcile(me: { x: number; y: number; vx: number; vy: number; seq: number }, hd: number, now: number, grid: TileGrid, speed: number) {
    if (me.seq !== this.lastAck) {
      const k = me.seq % PREDICT.history;
      if (this.sentSeq[k] === me.seq) this.rtt[this.rttN++ % PREDICT.rttSamples] = now - this.sentAt[k];
      this.lastAck = me.seq;
    }
    const was = this.active;
    const dx0 = this.drawX(), dy0 = this.drawY();
    this.x = me.x; this.y = me.y; this.vx = me.vx; this.vy = me.vy; this.hd = hd;
    this.px = this.x; this.py = this.y; this.phd = this.hd;
    const n = this.replayCount(me.seq);
    for (let i = this.ticks - n; i < this.ticks; i++) {
      const j = i % PREDICT.history;
      this.px = this.x; this.py = this.y; this.phd = this.hd;
      this.tick(this.hmx[j], this.hmy[j], speed, grid);
    }
    if (n === 0) { // nothing to replay (a LAN-short round trip): the tick before, by velocity, so the draw keeps moving
      this.px = this.x - this.vx * DT; this.py = this.y - this.vy * DT;
    }
    this.replayed = n;
    this.active = true;
    this.ox = this.oy = 0;
    if (was) {
      const ex = dx0 - this.drawX(), ey = dy0 - this.drawY();
      this.gap = Math.hypot(ex, ey);
      if (this.gap < PREDICT.snapPx) { this.ox = ex; this.oy = ey; } else this.rest = false;
    } else this.gap = 0;
  }

  private f() { return Math.min(1, this.acc / DT); }
  drawX() { return this.px + (this.x - this.px) * this.f() + this.ox; }
  drawY() { return this.py + (this.y - this.py) * this.f() + this.oy; }
  drawHd() {
    const d = ((((this.hd - this.phd + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
    return this.phd + d * this.f();
  }
}

// ------------------------------------------------------------------------------------------------ specials (step 7, v2 step 6)
/** The special selector's key (v2 step 6: Q cycles your special at your base or in the holding pen). Never a WASD key. */
export const SELECT_KEY = "q";
/** The server's static `specials` table: shown name, cooldown, and the strength / weakness lines (Rules "Specials"). */
export interface SpecialInfo { name: string; cd: number; strength: string; weak: string }
export interface SpecialRow { id: string; name: string; cd: string; strength: string; weak: string; held: boolean; icon: string }
/** A glyph per special for the selector and the HUD (generic ids: a reskin changes only the server's text). */
export const SPECIAL_ICON: Record<string, string> = { ricochet: "⟁", seeker: "✧", grenade: "⚱", mine: "◈" };

/** The selector's tiles, one per special in the server's order: its strength line and its weakness line. */
export function specialRows(ids: string[] | undefined, specials: Record<string, SpecialInfo> | undefined, held: string | undefined): SpecialRow[] {
  if (!ids || !specials) return [];
  return ids.filter((id) => specials[id]).map((id) => {
    const s = specials[id];
    return { id, name: cap(s.name), cd: `${s.cd} s`, strength: s.strength, weak: s.weak, held: id === held, icon: SPECIAL_ICON[id] ?? "✦" };
  });
}
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** May you change your special now (the server's can_shop, sent as me.shop: at your base or in the pen)? */
export const canPick = (me: { shop?: boolean } | null | undefined) => !!me?.shop;
/** The special after `held` in the server's order (Q), wrapping round. */
export function nextSpecial(ids: string[] | undefined, held: string | undefined): string | null {
  if (!ids || !ids.length) return null;
  const i = held ? ids.indexOf(held) : -1;
  return ids[(i + 1) % ids.length];
}
/** The message line on a pick: what the special is good at and what counters it. */
export const pickLine = (r: { name: string; strength: string; weak: string }) => `${r.name}: ${r.strength} Countered by: ${r.weak}`;
/** The message line when you try to pick away from base / pen (the server refuses it anyway). */
export const PICK_REFUSED = "Change your special at your base or in the holding pen";

// ------------------------------------------------------------------------------------------------ message line (v2 step 6)
/** The server's message-line events (`msg`, m = ...) as text: the old popups and tips. */
export const MSG_TEXT: Record<string, string> = {
  portal: "Banner carriers can't use portal stones: take the long way home.",
  current: "A flag carrier can't push against a conveyor: find another way.",
  trap: "No rune traps near your own banner stand",
};

/** The bottom HUD's one message line (owner 2026-12-13: no popups). Your own killer / cause / counter line holds while
 *  you wait in the pen (nothing overwrites it); other lines queue behind it and show for `ttl` ms each afterwards. */
export class MessageLine {
  private held: string | null = null;
  private cur = "";
  private until = 0;
  private queue: string[] = [];
  constructor(private readonly ttl = 4000, private readonly max = 4) {}
  /** Your own death line: shown at once and held until release(). */
  hold(text: string) { this.held = text; }
  /** You left the pen: the held line goes, queued lines follow. */
  release() { this.held = null; this.until = 0; this.cur = ""; }
  get holding() { return this.held !== null; }
  /** Any other line (kills, captures, picks, refusals): the newest replaces the current one unless a line is held. */
  post(text: string, now: number, urgent = false) {
    if (!text) return;
    if (this.held !== null && !urgent) { this.queue.push(text); while (this.queue.length > this.max) this.queue.shift(); return; }
    this.cur = text; this.until = now + this.ttl;
  }
  /** The text to show now (`suffix`: the pen countdown, after the held line). */
  text(now: number, suffix = ""): string {
    if (this.held !== null) return suffix ? `${this.held} · ${suffix}` : this.held;
    if (now >= this.until) {
      const nx = this.queue.shift();
      if (nx !== undefined) { this.cur = nx; this.until = now + this.ttl; } else this.cur = "";
    }
    return this.cur;
  }
}

/** The HUD's special readout: "ready" or the seconds left. */
export const specialText = (cd: number) => (cd > 0 ? `${cd.toFixed(1)} s` : "ready");

/** A wisp's spot `dt` s after its snapshot (it flies straight between turns at `speed` px/s). Row: [id, x, y, a, tm]. */
export function wispAt(w: number[], dt: number, speed: number, out: { x: number; y: number }) {
  out.x = w[1] + Math.cos(w[3]) * speed * dt;
  out.y = w[2] + Math.sin(w[3]) * speed * dt;
  return out;
}

/** A flask's height above the floor (px) while lobbed: `left` = the share of the 0.5 s throw still to fly (1 -> 0),
 *  a parabola peaking at `peak` px half way; 0 once it lies on the floor. */
export const flaskLift = (left: number, peak = 22) => (left > 0 && left < 1 ? 4 * peak * left * (1 - left) : 0);
