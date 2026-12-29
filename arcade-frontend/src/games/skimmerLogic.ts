// Skimmer Skirmish, the DOM-free part (docs/arcade/skimmer-skirmish.md, plan step 3): physics constants (the server's
// SKIMMER_PHYS via skimmerPhys.fixture.json, T7), the game zoom, input -> command with a sequence number (N4),
// interpolation into reused buffers (C4), the death screen text, HUD values and the arena chunks
// (C1, C2). No fog (owner 2026-12-12: "no fog of war in this game").
import { moveVector } from "../util";
import { playArea } from "./chonkFitLogic";
import { arrowLine } from "./killFeed";

/** The server's SKIMMER_PHYS (arcade-backend/arcade/games/skimmer.py); the test checks it equals the JSON fixture. */
export const PHYS = {
  tile: 32, tick: 30, speed: 96, carrier: 0.55, carry: 56, cap: 480, radius: 12,
  // power-ups mode: the speed boost's factor; a gravity well pulls at pull_centre px/s in its middle, pull_rim at pull_radius
  boost: 1.6, pull_radius: 160, pull_centre: 200, pull_rim: 40,
} as const;
/** A ship's speed (px/s): 96 (owner rule 25: 60% slower than v2), or 0.55 of it carrying a flag (the server's speed_of). */
export const shipSpeed = (carrier: boolean) => PHYS.speed * (carrier ? PHYS.carrier : 1);

export const TEAM_NAMES = ["Red", "Green", "Blue", "Yellow"]; // owner 2026-12-13: green vs red (space, no fantasy names)
/** Team dyes (docs/art/skimmer-skirmish.md palette: the ships' body tones, skimmerArt TEAMS), Red, Green, Blue, Yellow. */
export const DYES = ["#e8343a", "#39e46a", "#3b8cff", "#ffd23a"];
/** The arcane fringe colour per team (a lighter tint of the dye) and the neutral magic core. */
export const FRINGE = ["#ff9a8c", "#a8f0b0", "#a9c4ff", "#fff0a8"];
export const MAGIC = "#cfefff";
/** The neutral banner (step 9: index 2 in the view's banners, `fl: 2` on its carrier): ivory, no team's dye. */
export const NEUTRAL = 2;
export const NEUTRAL_DYE = "#efe8d8";
export const bannerDye = (t: number) => (t === NEUTRAL ? NEUTRAL_DYE : DYES[t] ?? "#888");

/** Owner rule 17: every screen shows the same world area, 270,000 world px² (at 16:9 that is 693 x 390 world px, what
 *  the server's BOT_SCREEN gives bots), whatever its size or shape; the view fills the canvas (no letterbox). v2 (owner
 *  2026-12-13): the arena is a platform floating in space, so past its edge the screen shows space, never a bar. */
export const VIEW_AREA = 270000;
/** A laser (and ricochet) streak's length behind its head (world px, owner rule 17). */
export const STREAK = 38;
/** The hull sprite's length at zoom 1 (art brief "Scale": 30 x 16 px). */
export const HULL_LEN = 30;

/** CSS px per world px for a map canvas of w x h CSS px (the canvas above the bottom HUD): sqrt(w h / VIEW_AREA).
 *  Feedback 2dfc95d4 (CTO G6): never more map than the server's view box (VIEW_AREA at the aspect clamped to
 *  ASPECT_MIN..ASPECT_MAX), so every click on the drawn map is a grenade the server lets land there. A canvas shaped
 *  past the clamp zooms in on that box until it fills the canvas (no letterbox; the box's far sides are cropped). */
export function gameZoom(canvasW: number, canvasH: number): number {
  const w = Math.max(1, canvasW), h = Math.max(1, canvasH);
  const a = Math.min(ASPECT_MAX, Math.max(ASPECT_MIN, w / h));
  return Math.max(0.05, w / Math.sqrt(VIEW_AREA * a), h / Math.sqrt(VIEW_AREA / a));
}

/** What the camera covers in world px (the whole canvas: no letterbox, owner rule). */
export function viewRect(cx: number, cy: number, canvasW: number, canvasH: number, zoom: number,
  out = { x: 0, y: 0, w: 0, h: 0 }) {
  const w = canvasW / zoom, h = canvasH / zoom;
  out.x = cx - w / 2; out.y = cy - h / 2; out.w = w; out.h = h;
  return out;
}

// ------------------------------------------------------------------------------------------------ watcher camera
/** A watcher's free camera (owner 2026-12-13: "arc should support watchers that have free motion of the camera.
 *  watchers can see the entire map"). Pan with WASD / arrows (one screen width a second) or a mouse drag; the wheel
 *  zooms (one notch = x1.2) between the whole map on screen and the players' zoom (never closer: the baked platform
 *  chunks are made for that zoom), about the point under the cursor; it starts on the whole map. The view's centre
 *  stays on the platform. Pure: tested. */
export class FreeCam {
  x = 0; y = 0; zoom = 1; ready = false;
  private aw = 1; private ah = 1; private cw = 1; private ch = 1; private zMin = 0.05; private zMax = 1;
  /** Each frame: the arena (world px), the canvas (CSS px) and the players' zoom there. */
  frame(arenaW: number, arenaH: number, canvasW: number, canvasH: number, playerZoom: number) {
    this.aw = Math.max(1, arenaW); this.ah = Math.max(1, arenaH);
    this.cw = Math.max(1, canvasW); this.ch = Math.max(1, canvasH);
    this.zMax = playerZoom;
    this.zMin = Math.min(playerZoom, this.cw / this.aw, this.ch / this.ah);
    if (!this.ready) { this.ready = true; this.x = this.aw / 2; this.y = this.ah / 2; this.zoom = this.zMin; }
    this.clamp();
  }
  /** Keys held: (mx, my) in -1..1, for dt seconds. */
  pan(mx: number, my: number, dt: number) {
    const v = this.cw / this.zoom; // one screen width a second
    this.x += mx * v * dt; this.y += my * v * dt;
    this.clamp();
  }
  /** A drag by (dx, dy) CSS px: the map follows the pointer. */
  drag(dx: number, dy: number) {
    this.x -= dx / this.zoom; this.y -= dy / this.zoom;
    this.clamp();
  }
  /** Wheel notches (+ = out) at canvas point (sx, sy): the world point under it stays put. */
  wheel(notches: number, sx: number, sy: number) {
    const wx = this.x + (sx - this.cw / 2) / this.zoom, wy = this.y + (sy - this.ch / 2) / this.zoom;
    this.zoom = Math.min(this.zMax, Math.max(this.zMin, this.zoom * Math.pow(1.2, -notches)));
    this.x = wx - (sx - this.cw / 2) / this.zoom; this.y = wy - (sy - this.ch / 2) / this.zoom;
    this.clamp();
  }
  /** Jump the centre to a world point (a minimap click). */
  look(wx: number, wy: number) { this.x = wx; this.y = wy; this.clamp(); }
  private clamp() {
    this.zoom = Math.min(this.zMax, Math.max(this.zMin, this.zoom));
    this.x = Math.min(this.aw, Math.max(0, this.x)); this.y = Math.min(this.ah, Math.max(0, this.y));
  }
}

// ------------------------------------------------------------------------------------------------ view boxes + minimap
// Owner rule 22: the camera always follows your ship (no free camera); the server sends full data only for your screen
// (VIEW_AREA at your map canvas's aspect, clamped) + VIEW_MARGIN. Owner rule 23: around it, the influence box (the
// screen grown by half a screen on every side) arrives as minimap dots, drawn in the bottom HUD's minimap.
export const ASPECT_MIN = 0.5;
export const ASPECT_MAX = 3.0; // desktop map canvases run 2.2-2.94 wide (open-work 2026-12-14 step 6)
export const VIEW_MARGIN = 96;
/** Minimap dot kinds (the server's DOT_*): [kind, team, tile x, tile y]. */
export const DOT = { ship: 0, flag: 1, missile: 2, grenade: 3 } as const;

/** The map canvas at a winW x winH window: the window less the site header and the HUD (50.75 + 40 + 194 = 284.75 px
 *  tall); no HUD over the map. The zoom and the aspect sent are taken on it. */
export function mapCanvas(winW: number, winH: number): [number, number] {
  return playArea(winW, winH);
}

/** The aspect the server is told (map canvas w / h), clamped as the server clamps it. */
export function clampAspect(w: number, h: number): number {
  const a = w / h;
  if (!Number.isFinite(a) || a <= 0) return 16 / 9;
  return Math.round(Math.min(ASPECT_MAX, Math.max(ASPECT_MIN, a)) * 100) / 100;
}

/** The influence box around (cx, cy): 2 x the VIEW_AREA screen at `aspect`, centred (owner rule 23). */
export function influenceBox(cx: number, cy: number, aspect: number,
  out = { x: 0, y: 0, w: 0, h: 0 }): { x: number; y: number; w: number; h: number } {
  const w = 2 * Math.sqrt(VIEW_AREA * aspect), h = 2 * Math.sqrt(VIEW_AREA / aspect);
  out.x = cx - w / 2; out.y = cy - h / 2; out.w = w; out.h = h;
  return out;
}

/** World -> minimap px for a box drawn into an mw x mh minimap (fit inside, centred): px = ox + x s. */
export function minimapFit(box: { x: number; y: number; w: number; h: number }, mw: number, mh: number,
  out = { s: 1, ox: 0, oy: 0 }): { s: number; ox: number; oy: number } {
  const s = Math.min(mw / box.w, mh / box.h);
  out.s = s;
  out.ox = (mw - box.w * s) / 2 - box.x * s;
  out.oy = (mh - box.h * s) / 2 - box.y * s;
  return out;
}

/** The minimap's colour for a map cell: walls, bounce walls, low walls, floor; open space is left empty (null). */
export function minimapCell(ch: string): string | null {
  if (ch === "~") return null;
  if (ch === "#") return "#8b93a3";
  if (ch === "%") return "#7fd4ff";
  if (ch === "o") return "#4b5262";
  return "#2a2f3a";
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

/** Bytes of every offscreen canvas (4 per px): the low-memory total (V6b). */
export const OFFSCREEN_BUDGET = 64e6;
/** V6b (CTO 2026-12-13): the offscreen budget by navigator.deviceMemory (unknown counts as 8 GB): >= 4 GB total 96 MB
 *  = arena chunks <= 56 MB + everything else <= 40 MB; below 4 GB total 64 MB = chunks 28 MB + the rest <= 36 MB. */
export function offscreenBudget(deviceMemory?: number): { total: number; chunks: number; rest: number } {
  return deviceMemory === undefined || !(deviceMemory < 4)
    ? { total: 96e6, chunks: 56e6, rest: 40e6 } : { total: 64e6, chunks: 28e6, rest: 36e6 };
}
/** The largest chunk canvas side (px). */
export const CHUNK_PX = 1024;
export const layerBytes = () => GALAXY_LAYERS.reduce((a, l) => a + l.size * l.size * 4, 0);

// ------------------------------------------------------------------------------------------------ input (N4)
export interface Command { mx: number; my: number; ax: number; ay: number; fire: 0 | 1; fire2: 0 | 1; seq: number;
  /** special presses so far (every one is a shot; the server fires what is new) */ n2: number;
  /** lasers drawn so far, and whether the next is on its way (skimmer.py `_marks`; the client fills them in) */ n1?: number; more?: 0 | 1 }

/** Builds the input packets: WASD -> a normalised thrust (8-way), the aim point in world px, fire held, and an
 *  increasing seq (wraps below 2^31) that the server echoes back for prediction (step 6). */
export class InputSeq {
  seq = 0;
  command(keys: Set<string>, aimX: number, aimY: number, fire: boolean, fire2 = false, n2 = 0): Command {
    this.seq = this.seq >= 2 ** 31 - 1 ? 1 : this.seq + 1;
    const [x, y] = moveVector(keys);
    const m = Math.hypot(x, y);
    return { mx: m > 0 ? round2(x / m) : 0, my: m > 0 ? round2(y / m) : 0, ax: Math.round(aimX), ay: Math.round(aimY),
      fire: fire ? 1 : 0, fire2: fire2 ? 1 : 0, seq: this.seq, n2 };
  }
}
const round2 = (v: number) => Math.round(v * 100) / 100;

// ------------------------------------------------------------------------------------------------ interpolation (C4)
export interface SkiffView { id: string; tm: number; x: number; y: number; vx: number; vy: number; hd: number; a: number; hp?: number; hl?: number; sh?: number; fl?: number; fa?: number; pn?: number; ar?: number; ds?: number }
export interface SkiffDraw { id: string; tm: number; x: number; y: number; vx: number; vy: number; hd: number; a: number; hp: number; hl: number; sh: boolean; fl: number; fa: number; live: boolean;
  /** waiting in the holding pen: no shot touches it */
  pn?: boolean;
  /** power-ups mode: armor up, weapons disabled, and when its armor ended (the blend's `now`; death takes it in silence) */
  ar?: boolean; ds?: boolean; arEnd?: number }

const lerpA = (a: number, b: number, t: number) => {
  const d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + d * t;
};

/** Skiffs blended between two snapshots into objects that are reused frame to frame (no per-frame allocation once
 *  every skiff has been seen). A skiff only in the newer snapshot appears there; one gone from it is dropped. */
const PHYS_HP = 100;
/** The art's team ids by team index (skimmerArt TEAMS). */
const SPARK_TEAMS = ["red", "green", "blue", "yellow"];
/** The FX-atlas spark frame for a hit (team index: that team's colour, else neutral) or a named one ("fire"), if the
 *  atlas has it; "" = no atlas, draw the plain particle. */
export function sparkKey(frames: Record<string, unknown> | undefined, tm: number | string | undefined): string {
  if (!frames) return "";
  const k = "spark." + (typeof tm === "string" ? tm : SPARK_TEAMS[tm ?? -1] ?? "neutral");
  return frames[k] ? k : typeof tm !== "string" && frames["spark.neutral"] ? "spark.neutral" : "";
}
/** A hull as the server's 0-4 level: hp * 4 // max (CTO fix 3). */
export const hullLevel = (hp: number, max = PHYS_HP) => Math.max(0, Math.min(4, Math.floor((hp * 4) / max)));

export class SkiffBlender {
  private pool = new Map<string, SkiffDraw>();
  readonly list: SkiffDraw[] = [];
  blend(a: SkiffView[], b: SkiffView[], t: number, now = 0): SkiffDraw[] {
    for (let i = 0; i < this.list.length; i++) this.list[i].live = false; // only last frame's are live (C4: no iterator)
    this.list.length = 0;
    for (let i = 0; i < b.length; i++) {
      const nb = b[i];
      let na: SkiffView | undefined;
      for (let j = 0; j < a.length; j++) if (a[j].id === nb.id) { na = a[j]; break; }
      let d = this.pool.get(nb.id);
      if (!d) { d = { id: nb.id, tm: 0, x: 0, y: 0, vx: 0, vy: 0, hd: 0, a: 0, hp: 0, hl: 4, sh: false, fl: -1, fa: 0, live: true }; this.pool.set(nb.id, d); }
      // a teleporter jump (or a respawn) snaps to the new spot instead of sliding across the map (V2); so does any
      // move into or out of the pen, however short (FB2: never smoothed)
      const f = na && !na.pn === !nb.pn && Math.abs(nb.x - na.x) + Math.abs(nb.y - na.y) < PREDICT.snapPx ? t : 1;
      const from = na ?? nb;
      // CTO fix 3: others come as a 0-4 level (hl); your own exact hull is cut to the same level
      d.tm = nb.tm; d.hp = nb.hp ?? 0; d.hl = nb.hl ?? hullLevel(nb.hp ?? PHYS_HP); d.sh = !!nb.sh; d.fl = nb.fl ?? -1;
      d.x = from.x + (nb.x - from.x) * f;
      d.y = from.y + (nb.y - from.y) * f;
      d.vx = (from.vx ?? 0) + ((nb.vx ?? 0) - (from.vx ?? 0)) * f;
      d.vy = (from.vy ?? 0) + ((nb.vy ?? 0) - (from.vy ?? 0)) * f;
      d.hd = lerpA(from.hd, nb.hd, f);
      d.a = lerpA(from.a, nb.a, f);
      d.fa = 0; // v2: no falls
      d.pn = !!nb.pn;
      if (d.ar && !nb.ar && na?.ar && !nb.pn) d.arEnd = now;
      d.ar = !!nb.ar; d.ds = !!nb.ds;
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

/** A grenade row [id, x, y, vx, vy, tm, tx, ty] dt s after its snapshot: like boltAt, but never past its landing
 *  point (tx, ty), where the server bursts it (owner 2026-12-13: it was drawn flying on past the spot, then "snapping
 *  back ... a second before impact"). */
export function grenadeAt(f: number[], dt: number, out: { x: number; y: number }): { x: number; y: number } {
  const v = Math.hypot(f[3], f[4]);
  if (f.length < 8 || v <= 0) return boltAt(f, dt, out);
  const left = Math.hypot(f[6] - f[1], f[7] - f[2]);
  const go = Math.min(Math.max(0, dt) * v, left);
  out.x = f[1] + f[3] / v * go;
  out.y = f[2] + f[4] / v * go;
  return out;
}

// ------------------------------------------------------------------------------------------------ death screen + HUD
export interface Cause { by: string | null; bt: number; w: string; own?: boolean; sl?: number; gv?: number }
/** Power-ups mode: a grenade while an enemy's gravity well held you. */
export const WELL_COUNTER = "A gravity grenade held you: fly outward as it lands.";
/** Step 8 (rule 41): a laser that came through a firing slit gets its own death line and counter. */
export const SLIT_COUNTER = "lob a grenade just past the slit";
/** Your own death through a slit, on the HUD's message line (short: the pen line in the bottom panel has the rest). */
export const SLIT_NOTE = "Slit shot: lob a grenade";
export { MSG_CHARS } from "./killFeed";
/** Short weapon words for the kill feed. */
const KILL_WORD: Record<string, string> = { bolt: "laser", ricochet: "bounce", seeker: "missile", grenade: "grenade" };

/** A kill-feed line that fits MSG_CHARS: "Ann → Hugo (bounce)" (killFeed.arrowLine). */
export function killLine(by: string | null | undefined, v: string, w: string): string {
  return arrowLine(by, v, ` (${KILL_WORD[w] ?? w})`, " destroyed");
}
export type Causes = Record<string, { name: string; counter: string }>;

/** The death screen: who destroyed you and with what ("Ann's laser"), and the counter line. */
export function deathText(c: Cause | undefined | null, causes: Causes | undefined): { title: string; counter: string } {
  if (!c) return { title: "Your ship was destroyed", counter: "" };
  const info = causes?.[c.w];
  const name = info?.name ?? c.w;
  const counter = info?.counter ?? "";
  if (c.own) return { title: `Destroyed by your own ${name}`, counter };
  if (c.sl) return { title: `Killed by ${c.by ? `${c.by}'s` : "a"} ${name} through a firing slit: ${SLIT_COUNTER}`, counter: "" };
  if (c.gv) return { title: `Destroyed by ${c.by ? `${c.by}'s` : "a"} ${name}. ${WELL_COUNTER}`, counter: "" };
  if (c.by) return { title: `Destroyed by ${c.by}'s ${name}`, counter };
  if (c.w === "gas") return { title: `Destroyed by ${name}`, counter };
  return { title: `Destroyed by a ${name}`, counter };
}

/** Owner 2026-12-13: "the holding pen needs to show how much time is left until the player is released": the
 *  countdown on the pen line (whole seconds, rounded up). Then the pen is open and you leave with your first move (owner
 *  2026-12-26: "you do not spawn until you move"). */
export function penText(rs: number): string {
  const n = Math.ceil(Math.max(0, rs) - 1e-9);
  return n > 0 ? `Released in ${n}` : "Move to launch";
}


/** The pen's message line: why you are there (a fresh start has no cause: you weren't destroyed). */
export function penTitle(c: Cause | undefined | null, causes: Causes | undefined): { title: string; counter: string } {
  return c ? deathText(c, causes) : { title: "In your holding pen", counter: "" };
}

/** Your own ship's state from the view's `me` (FB2): "down" at the death spot for 2 s (`dn`), then "pen", or "alive". */
export interface OwnShip { alive: boolean; dn?: number; x: number; y: number }
/** FB2: the prediction runs only while you are alive and your row is in the snapshot; down or in the pen it stays
 *  stopped (a respawn is the server's to show). */
export const predicts = (me: OwnShip | null | undefined, hasRow: boolean): boolean => !!me && me.alive && !me.dn && hasRow;
/** FB2 + owner rule 22: the camera centre for your own ship: down, the death spot from `me` (no ship is drawn there);
 *  else your drawn ship (pen or alive), else the server's spot. Written into `out` (C4). */
export function ownCamera(me: OwnShip, mine: { x: number; y: number } | undefined, out: { x: number; y: number }) {
  const p = !me.dn && mine ? mine : me;
  out.x = p.x; out.y = p.y;
  return out;
}

export function manaFrac(mana: number, max: number): number {
  return max > 0 ? Math.min(1, Math.max(0, mana / max)) : 0;
}

/** Shots the mana bar holds now. */
export const shotsLeft = (mana: number, cost: number) => (cost > 0 ? Math.floor(mana / cost) : 0);

/** Time left in the fixed 10-minute match (owner rule 26: no sudden death). */
export function clockText(t: number): string {
  const s = Math.max(0, Math.ceil(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Deathmatch (owner What's next 2026-12-13): every ship for itself, first to the kill limit. The server sends the
 *  score as [your kills, the best of the rest] (a watcher: [the top, the next]), and shows you as team 0, all else 1. */
export const DEATHMATCH = "deathmatch";
export function dmScoreText(score: number[], limit: number, watching: boolean): string {
  return watching ? `Top ${score[0]}  ·  Next ${score[1]}  ·  first to ${limit}`
    : `You ${score[0]}  ·  Leader ${score[1]}  ·  first to ${limit}`;
}

export function scoreText(score: number[], teams: string[] = TEAM_NAMES): string {
  return score.map((v, i) => `${teams[i]} ${v}`).join("  ·  ");
}

/** A banner event as a feed line (names are plain text: shown with textContent). */
export function flagLine(e: { e: string; tm: number; who?: string | null }, teams: string[] = TEAM_NAMES): string {
  const b = e.tm === NEUTRAL ? "neutral flag" : `${teams[e.tm]} flag`;
  switch (e.e) {
    case "back": return `The ${b} is back on its stand`;
    case "taken": return `${e.who} took the ${b}`;
    case "dropped": return `${e.who} dropped the ${b}`;
    case "returned": return e.who ? `${e.who} returned the ${b}` : `The ${b} went home`;
    case "captured": return `${e.who} captured the ${b}!`;
    default: return "";
  }
}

/** Step 9 (3-4 teams) message line, <= MSG_CHARS: team names, not pilots ("Blue took Red's flag", "Yellow scored on
 *  Green"); your team's deeds in brass ("good"), your flag taken or scored in rust ("warn"). `by` is the acting team
 *  (server event field). */
export function teamFlagLine(e: { e: string; tm: number; by?: number | null }, teams: string[], mine: number | null): HudLine {
  const owner = teams[e.tm] ?? "?", by = e.by != null ? teams[e.by] ?? "?" : null;
  let text = "";
  switch (e.e) {
    case "taken": text = `${by} took ${owner}'s flag`; break;
    case "dropped": text = `${owner}'s flag dropped`; break;
    case "captured": text = `${by} scored on ${owner}`; break;
    case "returned": text = by ? `${owner} returned its flag` : `${owner}'s flag went home`; break;
  }
  const kind: HudLine["kind"] = mine == null ? "normal" : e.by === mine && e.e !== "dropped" ? "good"
    : e.tm === mine && (e.e === "taken" || e.e === "captured") ? "warn" : "normal";
  return { text, kind };
}

/** The scoreboard head for 3-4 teams: one `Name score` per team, in team order, each in its dye (HUD board slot). */
export function teamScoreParts(score: number[], teams: string[] = TEAM_NAMES): { text: string; color: string }[] {
  return score.map((v, i) => ({ text: `${teams[i]} ${v}`, color: DYES[i] ?? "#ccc" }));
}

/** The goal plaque's character budget (label + value): .hud-goal is 190 px at every window size, 10 px padding a side and
 *  a 6 px label/value gap leave 164 px; 12 px serif at a conservative ~6.7 px a character (the live 1280 shot measured
 *  ~5.5) = 24, so nothing is cut off with "..." (live verify 2026-12-14: "Most captures in 10 minutes: a."). */
export const GOAL_CHARS = 24;
/** The 3-4 team goal plaque (step 9 brief: `hud.goal`); any enemy flag scores (the rules page says so). */
export const TEAMS_GOAL = { label: "Most flags in 10 min", value: "wins" };

/** The top bar's goal plaque for a mode and team count, or null when the mode has none (deathmatch, 2-team flags):
 *  3-4 team flags name the rule, switches the hold time. Fits GOAL_CHARS. */
export function goalPlaque(mode: string | undefined, teams: number, switches = 3, holdT = 0): { label: string; value: string } | null {
  if (mode === SWITCHES) return { label: `Hold ${switches} switches for`, value: `${holdT} s` };
  if (mode === DEATHMATCH || teams <= 2) return null;
  return TEAMS_GOAL;
}

/** Whether pen team `t` is live: 3 teams leave Yellow's pen island on Spoke Station, drawn grey. */
export const penLive = (t: number, nteams: number) => t < nteams;

/** Pen marks (TileGrid.pen = 1 + team): `[` Red, `]` Green, `{` Blue, `}` Yellow (skimmer_maps TEAM_PENS). */
export const PEN_CHARS = "[]{}";

// ------------------------------------------------------------------------------------------------ Switches (step 7)
export const SWITCHES = "switches";
/** The countdown's message key: one line, replaced in place once a second, ahead of the queue while it runs. */
export const HOLD_KEY = "sw-hold";
/** Every switch claim line shares this key: a newer claim replaces an unread older one, and the countdown starting or
 *  stopping drops it (a claim line read 19 s late is wrong news). */
export const CLAIM_KEY = "sw-claim";
export interface HudLine { text: string; kind: "normal" | "warn" | "good" }

/** A switch's short name on the message line: its compass letters ("south-west" -> "SW", "north" -> "N"). */
export const switchShort = (nm?: string) => (nm ? nm.split("-").map((w) => (w[0] ?? "").toUpperCase()).join("") : "");

/** A switch claim as a message-line entry (<= MSG_CHARS): "Green took SW", or when it stopped the other team's
 *  countdown "Green retook SE: halted". Good news for your team, a warning for theirs. */
export function switchClaimLine(e: { tm: number; nm?: string; stop?: boolean }, teams: string[], myTeam: number | null): HudLine {
  const who = teams[e.tm] ?? "A team", c = switchShort(e.nm);
  const kind = myTeam == null ? "normal" : e.tm === myTeam ? "good" : "warn";
  return { text: e.stop ? `${who} retook ${c || "it"}: halted` : `${who} took ${c || "a switch"}`, kind };
}

/** The hold countdown line from the view's `ht` ([team, seconds left]), <= MSG_CHARS: "We hold 3/3: win in 23 s"
 *  (brass) for the holding team, "Red 3/3: retake, 23 s" (rust) for the other; a watcher's is plain. Whole
 *  seconds, rounded up, so the text changes once a second. */
export function holdLine(ht: number[], teams: string[], myTeam: number | null, n: number): HudLine {
  const [tm, left] = ht, s = Math.max(0, Math.ceil(left - 1e-6)), who = teams[tm] ?? "A team";
  if (myTeam == null) return { text: `${who} ${n}/${n}: wins in ${s} s`, kind: "normal" };
  return tm === myTeam ? { text: `We hold ${n}/${n}: win in ${s} s`, kind: "good" }
    : { text: `${who} ${n}/${n}: retake, ${s} s`, kind: "warn" };
}

/** The board's head in Switches: switches held per team ("Red 2  ·  Green 1 switches"). */
export function switchScoreText(score: number[], teams: string[] = TEAM_NAMES): string {
  return `${scoreText(score, teams)} switches`;
}

// ------------------------------------------------------------------------------------------------ arena chunks (C1, C2)
/** World px per chunk side; at chunk scale <= 2 a chunk canvas is <= 1024 px (C1). */
export const CHUNK = 512;

export function chunkRects(worldW: number, worldH: number, size = CHUNK) {
  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (let y = 0; y < worldH; y += size) for (let x = 0; x < worldW; x += size) out.push({ x, y, w: Math.min(size, worldW - x), h: Math.min(size, worldH - y) });
  return out;
}

/** The chunk canvases' px per world px (V6b): the screen's (zoom x DPR), at most 3, and small enough that all chunks
 *  (with their 2 px overlaps, 3% headroom) stay under the chunk budget, so a bigger arena lowers its own scale. */
export function chunkScale(worldW: number, worldH: number, want: number, chunkBytes = offscreenBudget().chunks): number {
  return Math.max(0.25, Math.min(want, 3, Math.sqrt((chunkBytes * 0.97) / 4 / (worldW * worldH))));
}
/** World px per chunk at scale `s`: CHUNK, or less so a chunk canvas stays <= CHUNK_PX. */
export const chunkSize = (s: number) => Math.min(CHUNK, Math.floor(CHUNK_PX / s) - 4);
/** Total bytes of the chunk canvases for a worldW x worldH platform at scale `s` (as buildChunks makes them). */
export function chunkBytes(worldW: number, worldH: number, s: number): number {
  let b = 0;
  const pad = 2 / s;
  for (const r of chunkRects(worldW, worldH, chunkSize(s)))
    b += Math.ceil(Math.min(r.w + pad, worldW - r.x) * s) * Math.ceil(Math.min(r.h + pad, worldH - r.y) * s) * 4;
  return b;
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
/** C6: at most 30 replayed ticks (1 s: a network hiccup on top of the round trip; feedback bb7292bd); a gap under 64 px is smoothed out (gone in ~100 ms), 64 px or more snaps. */
export const PREDICT = { maxReplay: 30, frameTicks: 10, smoothMs: 100, snapPx: 64, history: 64, rttSamples: 16 } as const;
/** A release's held offset settles onto the server at this speed (px/s, a quarter of full speed): once the server has
 *  stopped too, and on the next start, so the drawn ship never lurches (v2 step 7, the verifier's release gap). */
export const SETTLE_PXS = 60;
/** Hitching, cause 1 (owner 8872185d): the replay count flips between two values, so views put your ship one tick's travel
 *  ahead or behind along its flight, again and again. Such a gap is held: the drawn ship doesn't move for it until it has
 *  lasted this many views, then it is given back at EASE_PXS (an eighth of full speed: not seen). */
export const HOLD_VIEWS = 5, EASE_PXS = 12;

/** The arena's tiles as flat arrays (the server's Arena.solid / Arena.low; V3: ships are blocked by both, shots only
 *  by solid). */
/** The server's tile legend for the map pieces (skimmer_maps.py): ley currents push along their arrow. */
export const CURRENT_CHARS = ">^<v";
export const CURRENT_DIRS: readonly (readonly [number, number])[] = [[1, 0], [0, -1], [-1, 0], [0, 1]];
export const PORTAL_CHARS = "pqrw";

/** Owner rule 37: a wall bar's thickness (px) and the most a ship moves between wall checks: as the server. */
export const WALL_W = 6, SUBSTEP = 8;
const trc = { t: 0, nx: 0, ny: 0 };
/** skimmer.seg_rect_entry: where (x1, y1) + t (dx, dy), t in 0..1, enters a rect: into `trc`, false when it misses. */
function segRectEntry(x1: number, y1: number, dx: number, dy: number, rx: number, ry: number, rw: number, rh: number): boolean {
  let t0 = -Infinity, t1 = Infinity, ax = -Infinity, ay = -Infinity;
  if (Math.abs(dx) < 1e-12) { if (x1 < rx || x1 > rx + rw) return false; } else {
    let a = (rx - x1) / dx, b = (rx + rw - x1) / dx;
    if (a > b) { const q = a; a = b; b = q; }
    ax = a; t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return false;
  }
  if (Math.abs(dy) < 1e-12) { if (y1 < ry || y1 > ry + rh) return false; } else {
    let a = (ry - y1) / dy, b = (ry + rh - y1) / dy;
    if (a > b) { const q = a; a = b; b = q; }
    ay = a; t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return false;
  }
  if (t1 < 0 || t0 > 1) return false;
  const sx = dx > 0 ? 1 : dx < 0 ? -1 : 0, sy = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  if (t0 < 0) { trc.t = 0; trc.nx = Math.abs(dx) >= Math.abs(dy) ? -sx : 0; trc.ny = Math.abs(dy) > Math.abs(dx) ? -sy : 0; return true; }
  trc.t = t0;
  if (Math.abs(ax - ay) < 1e-9) { trc.nx = -sx; trc.ny = -sy; } else if (ax > ay) { trc.nx = -sx; trc.ny = 0; } else { trc.nx = 0; trc.ny = -sy; }
  return true;
}

/** One-way walls (owner What's next 2026-12-13; skimmer_maps.GATES): the letter is the way shots cross. Ships never
 *  cross one (owner rule 40). */
export const GATE_CHARS = "ENSW";
export const GATE_DIRS: readonly (readonly [number, number])[] = [[1, 0], [0, -1], [0, 1], [-1, 0]];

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
    this.gate = new Uint8Array(this.rows * this.cols);
    for (let y = 0; y < this.rows; y++) for (let x = 0; x < this.cols; x++) {
      const ch = grid[y][x], i = y * this.cols + x;
      if (ch === "#") this.solid[i] = 1;
      else if (ch === "%") { this.solid[i] = 1; this.ward[i] = 1; }
      else if (ch === "o" || ch === "~") this.low[i] = 1; // "~" open space (step-4 legend): ships no, shots yes
      else if (PEN_CHARS.includes(ch)) this.pen[i] = 1 + PEN_CHARS.indexOf(ch);
      else if (GATE_CHARS.includes(ch)) this.gate[i] = GATE_CHARS.indexOf(ch) + 1;
      else { const k = CURRENT_CHARS.indexOf(ch); if (k >= 0) this.cur[i] = k + 1; }
    }
    // owner rule 37: each wall tile's thin bars (skimmer.wall_bars): up to 2 rects (x, y, w, h) per tile
    this.bars = new Float64Array(this.rows * this.cols * 8);
    this.nbars = new Uint8Array(this.rows * this.cols);
    const T = this.tile, h = WALL_W / 2;
    const sol = (x: number, y: number) => x >= 0 && x < this.cols && y >= 0 && y < this.rows &&
      (this.solid[y * this.cols + x] === 1 || this.gate[y * this.cols + x] > 0); // a one-way wall joins the line
    for (let y = 0; y < this.rows; y++) for (let x = 0; x < this.cols; x++) {
      const i = y * this.cols + x;
      if (!this.solid[i]) continue;
      const mx = (x + 0.5) * T, my = (y + 0.5) * T;
      const x0 = sol(x - 1, y) ? x * T : mx - h, x1 = sol(x + 1, y) ? (x + 1) * T : mx + h;
      const y0 = sol(x, y - 1) ? y * T : my - h, y1 = sol(x, y + 1) ? (y + 1) * T : my + h;
      const across = x1 - x0 > WALL_W, down = y1 - y0 > WALL_W;
      let n = 0;
      const put = (a: number, b: number, c: number, d: number) => { const o = 8 * i + 4 * n++; this.bars[o] = a; this.bars[o + 1] = b; this.bars[o + 2] = c; this.bars[o + 3] = d; };
      if (across || !down) put(x0, my - h, x1 - x0, WALL_W);
      if (down) put(mx - h, y0, WALL_W, y1 - y0);
      this.nbars[i] = n;
    }
    for (let i = 0; i < this.rows * this.cols; i++) {
      if (!this.gate[i]) continue;
      const x = i % this.cols, y = Math.floor(i / this.cols), d = GATE_DIRS[this.gate[i] - 1], o = 8 * i;
      if (d[0]) { this.bars[o] = (x + 0.5) * T - h; this.bars[o + 1] = y * T; this.bars[o + 2] = WALL_W; this.bars[o + 3] = T; }
      else { this.bars[o] = x * T; this.bars[o + 1] = (y + 0.5) * T - h; this.bars[o + 2] = T; this.bars[o + 3] = WALL_W; }
      this.nbars[i] = 1;
    }
  }
  /** Is a move (mx, my) through tile i against its one-way wall? */
  gateAgainst(i: number, mx: number, my: number): boolean {
    const g = this.gate[i];
    return g > 0 && GATE_DIRS[g - 1][0] * mx + GATE_DIRS[g - 1][1] * my < 0;
  }
  /** One-way walls: 0 none, else 1 + the index in GATE_CHARS. Their bar (skimmer.gate_bar) is the tile's one rect. */
  readonly gate: Uint8Array;
  /** Each wall tile's bars: rect k of tile i at bars[8 i + 4 k ..] (x, y, w, h); nbars[i] of them. */
  readonly bars: Float64Array;
  readonly nbars: Uint8Array;
  /** Is the point inside a wall's bar (or off the platform)? */
  inWall(x: number, y: number): boolean {
    const cx = Math.floor(x / this.tile), cy = Math.floor(y / this.tile);
    if (cx < 0 || cx >= this.cols || cy < 0 || cy >= this.rows) return true;
    const i = cy * this.cols + cx, B = this.bars;
    for (let k = 0; k < this.nbars[i]; k++) {
      const o = 8 * i + 4 * k;
      if (x >= B[o] && x <= B[o] + B[o + 2] && y >= B[o + 1] && y <= B[o + 1] + B[o + 3]) return true;
    }
    return false;
  }
  /** (`back`: the segment is followed against the shot's flight, which counts for one-way walls.)
   *  skimmer.Arena.trace: the DDA over the tiles the segment crosses (start tile included), testing each wall tile's
   *  bars. Fills `out` (t 0..1, the face normal) and returns true at the first bar or the platform's edge. */
  trace(x1: number, y1: number, x2: number, y2: number, out: { t: number; nx: number; ny: number }, shot = true, back = false): boolean {
    const T = this.tile, dx = x2 - x1, dy = y2 - y1;
    let cx = Math.floor(x1 / T), cy = Math.floor(y1 / T);
    const ex = Math.floor(x2 / T), ey = Math.floor(y2 / T);
    let sx = 0, sy = 0, tdx = Infinity, tdy = Infinity, tmx = Infinity, tmy = Infinity;
    if (dx > 0) { sx = 1; tdx = T / dx; tmx = ((cx + 1) * T - x1) / dx; } else if (dx < 0) { sx = -1; tdx = -T / dx; tmx = (cx * T - x1) / dx; }
    if (dy > 0) { sy = 1; tdy = T / dy; tmy = ((cy + 1) * T - y1) / dy; } else if (dy < 0) { sy = -1; tdy = -T / dy; tmy = (cy * T - y1) / dy; }
    const n = Math.abs(ex - cx) + Math.abs(ey - cy), B = this.bars;
    let tIn = 0, last = -1;
    for (let k = 0; k <= n; k++) {
      if (cx < 0 || cx >= this.cols || cy < 0 || cy >= this.rows) {
        out.t = tIn; out.nx = last === 0 ? -sx : 0; out.ny = last === 1 ? -sy : 0; return true;
      }
      const i = cy * this.cols + cx;
      // a one-way wall: a rail to sight; a shot passes it going its way
      const nb = this.gate[i] && shot && !this.gateAgainst(i, back ? -dx : dx, back ? -dy : dy) ? 0 : this.nbars[i];
      if (nb) {
        let bt = Infinity, bnx = 0, bny = 0;
        for (let r = 0; r < nb; r++) {
          const o = 8 * i + 4 * r;
          if (segRectEntry(x1, y1, dx, dy, B[o], B[o + 1], B[o + 2], B[o + 3]) && trc.t < bt) { bt = trc.t; bnx = trc.nx; bny = trc.ny; }
        }
        if (bt <= 1) { out.t = bt; out.nx = bnx; out.ny = bny; return true; }
      }
      if (k === n) break;
      if (tmx < tmy) { tIn = tmx; last = 0; tmx += tdx; cx += sx; } else { tIn = tmy; last = 1; tmy += tdy; cy += sy; }
      if (tIn > 1) return false;
    }
    return false;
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

/** The gravity wells of a view that can pull your ship (power-ups mode), in fixed buffers (C4). `age` is a tick's place
 *  after that view (0 = the first): a well pulls it iff arm <= age < arm + left (tech PW3). */
export class Wells {
  static readonly MAX = 8; // the server's cap per room
  n = 0;
  private readonly x = new Float64Array(Wells.MAX);
  private readonly y = new Float64Array(Wells.MAX);
  private readonly from = new Float64Array(Wells.MAX);
  private readonly to = new Float64Array(Wells.MAX);
  dx = 0; dy = 0; d2 = 0; // the last find(): from the ship to the well

  /** A view's `gw` rows [id, x, y, side, warning ticks, pull ticks], the oldest first; your own side's never pull you. */
  set(rows: readonly (readonly number[])[] | undefined, side: number | undefined) {
    this.n = 0;
    if (rows) for (let i = 0; i < rows.length && this.n < Wells.MAX; i++) {
      const w = rows[i];
      if (w[3] === side) continue;
      this.x[this.n] = w[1]; this.y[this.n] = w[2]; this.from[this.n] = w[4]; this.to[this.n++] = w[4] + w[5];
    }
  }
  /** The one well that pulls a ship at (x, y) in tick `age`: the nearest (equally near: the oldest). False: none. */
  find(x: number, y: number, age: number): boolean {
    this.d2 = PHYS.pull_radius * PHYS.pull_radius;
    let hit = false;
    for (let i = 0; i < this.n; i++) {
      if (age < this.from[i] || age >= this.to[i]) continue;
      const dx = this.x[i] - x, dy = this.y[i] - y, d2 = dx * dx + dy * dy;
      if (d2 < this.d2) { this.d2 = d2; this.dx = dx; this.dy = dy; hit = true; }
    }
    return hit;
  }
}
const PULL_K = (PHYS.pull_centre - PHYS.pull_rim) / PHYS.pull_radius;

/** One tick of the server's Game.move (+ _slide), no momentum (V1): v = speed x input + the conveyor's carry under
 *  the centre (+ the pull of the nearest of `wells`, if any acts in tick `age`), capped at PHYS.cap, then the wall slide on the ship mask (nearest wall face first, as the server). The
 *  velocity is only an output (no state carries over). Mutates `b`. */
const near = new Float64Array(6 * 32); // (d2, cy, cx, k, rect index or -1) per touching rect: C4, no allocation per tick
export function moveSkiff(b: Body, mx: number, my: number, speed: number, grid: TileGrid, wells?: Wells | null, age = 0): void {
  const CAP = PHYS.cap;
  let vx = speed * mx, vy = speed * my;
  const c = grid.currentAt(b.x, b.y);
  if (c >= 0) { vx += PHYS.carry * CURRENT_DIRS[c][0]; vy += PHYS.carry * CURRENT_DIRS[c][1]; }
  if (wells && wells.n && wells.find(b.x, b.y, age)) { // skimmer._pw_pull
    const r = Math.sqrt(wells.d2);
    if (r >= 1e-9) {
      const k = Math.min((PHYS.pull_centre - PULL_K * r) * DT, r) / r;
      vx += (wells.dx * k) / DT; vy += (wells.dy * k) / DT;
    }
  }
  const m = Math.hypot(vx, vy);
  if (m > CAP) { vx = (vx / m) * CAP; vy = (vy / m) * CAP; }
  b.vx = vx; b.vy = vy;
  // owner rule 37: sub-steps of at most SUBSTEP px, so a thin wall bar is never crossed in one step (as the server)
  const tx = b.x + vx * DT, ty = b.y + vy * DT;
  const n = Math.max(1, Math.ceil(Math.hypot(tx - b.x, ty - b.y) / SUBSTEP));
  const sx = (tx - b.x) / n, sy = (ty - b.y) / n;
  for (let i = 0; i < n; i++) slideStep(b, b.x + sx, b.y + sy, grid);
}

/** Insertion into `near` (entries 0..n-1 sorted) by (d2, cy, cx, k), the server's tuple order. */
function insertNear(n: number, d2: number, cy: number, cx: number, k: number, o: number): void {
  let j = n;
  while (j > 0) {
    const q = 6 * (j - 1), pd = near[q], pcy = near[q + 1], pcx = near[q + 2], pk = near[q + 3];
    if (pd < d2 || (pd === d2 && (pcy < cy || (pcy === cy && (pcx < cx || (pcx === cx && pk < k)))))) break;
    for (let z = 0; z < 6; z++) near[6 * j + z] = near[q + z];
    j--;
  }
  near[6 * j] = d2; near[6 * j + 1] = cy; near[6 * j + 2] = cx; near[6 * j + 3] = k; near[6 * j + 4] = o; near[6 * j + 5] = 0;
}

function slideStep(b: Body, nx: number, ny: number, grid: TileGrid): void {
  const R = PHYS.radius, T = grid.tile, B = grid.bars;
  for (let it = 0; it < 2; it++) { // a corner can need two pushes
    let hit = false, n = 0;
    const tx0 = Math.floor((nx - R) / T), ty0 = Math.floor((ny - R) / T);
    const tx1 = Math.floor((nx + R) / T), ty1 = Math.floor((ny + R) / T);
    for (let cy = ty0; cy <= ty1; cy++) for (let cx = tx0; cx <= tx1; cx++) {
      if (!grid.blocksShip(cx, cy)) {
        const gi = cx >= 0 && cx < grid.cols && cy >= 0 && cy < grid.rows ? cy * grid.cols + cx : -1;
        // a one-way wall's bar stops ships both ways (owner rule 40; skimmer._slide_step): shots only cross it
        if (gi < 0 || !grid.gate[gi] || n >= 32) continue;
        const o = 8 * gi;
        const qx = Math.min(Math.max(nx, B[o]), B[o] + B[o + 2]) - nx, qy = Math.min(Math.max(ny, B[o + 1]), B[o + 1] + B[o + 3]) - ny;
        insertNear(n++, qx * qx + qy * qy, cy, cx, 0, o);
        continue;
      }
      const inside = cx >= 0 && cx < grid.cols && cy >= 0 && cy < grid.rows;
      const ti = inside ? cy * grid.cols + cx : -1, nb = inside ? grid.nbars[ti] : 0;
      for (let k = 0; k < Math.max(1, nb) && n < 32; k++) {
        const o = 8 * ti + 4 * k;
        const rx = nb ? B[o] : cx * T, ry = nb ? B[o + 1] : cy * T, rw = nb ? B[o + 2] : T, rh = nb ? B[o + 3] : T;
        const qx = Math.min(Math.max(nx, rx), rx + rw) - nx, qy = Math.min(Math.max(ny, ry), ry + rh) - ny;
        const d2 = qx * qx + qy * qy;
        insertNear(n++, d2, cy, cx, k, nb ? o : -1);
      }
    }
    for (let i = 0; i < n; i++) {
      const cy = near[6 * i + 1], cx = near[6 * i + 2], o = near[6 * i + 4];
      if (o >= 0) circleRectPush(nx, ny, R, B[o], B[o + 1], B[o + 2], B[o + 3]);
      else circleRectPush(nx, ny, R, cx * T, cy * T, T, T);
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

/** Hitching, cause 2 (owner 8872185d): a view that comes late stopped everyone else for a frame or two, then they jumped.
 *  While none is there, a ship flies on along its last velocity, at most COAST_MS, and stops at walls. Drawing only. */
export const COAST_MS = 50;
const flown = { x: 0, y: 0, vx: 0, vy: 0 };
export function coast(s: Body, ms: number, grid: TileGrid): void {
  const t = Math.min(COAST_MS, ms) / 1000;
  if (!(t > 0) || (!s.vx && !s.vy)) return;
  flown.x = s.x; flown.y = s.y; flown.vx = s.vx; flown.vy = s.vy;
  const n = Math.max(1, Math.ceil((Math.hypot(s.vx, s.vy) * t) / SUBSTEP));
  for (let i = 0; i < n; i++) slideStep(flown, flown.x + (s.vx * t) / n, flown.y + (s.vy * t) / n, grid);
  s.x = flown.x; s.y = flown.y;
}

const TURN = 10; // rad/s, the server's hull turn rate toward the input

/** Predicts your own skiff (C4: fixed buffers, nothing allocated per frame or per snapshot).
 *  - `input()` records each command sent (seq, input) and when, for the round trip. Letting go of the keys stops the
 *    drawn ship on that frame (V2): the tick in flight is not drawn on, and the few px it would have added stay an
 *    offset that holds while you stand still (fading once you move again, unseen while moving).
 *  - `advance()` runs fixed 1/30 s ticks from frame time with the last sent input, keeping the last 64 in a ring.
 *  - `reconcile()` restarts from the server's state and replays the ticks it hasn't applied: the last round trip's
 *    worth (the server state is RTT behind what you pressed) and any newer input (C6). The drawn position stays continuous:
 *    the gap becomes an offset that fades in ~100 ms, unless it is 64 px or more (then it snaps: a teleporter jump).
 *  Power-ups mode: the view's boost, wells and spawn shield carry how many ticks they last; `age` counts the ticks since
 *  that view, replayed or new, so both agree on what still runs, and a late view stretches nothing (PW3, PW4). */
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
  private soft = false; // the offset left by a release: it settles at SETTLE_PXS, never in one lurch
  private held = false; private heldFor = 0; private heldSign = 0; // a one-tick gap along the flight (HOLD_VIEWS)
  private releaseSeq = -1; // the input that released the keys (the server stops on it)
  private ticks = 0;
  private from = 0; // FB3: the first history tick that may be replayed (stop() moves it up to `ticks`)
  private readonly hmx = new Float64Array(PREDICT.history);
  private readonly hmy = new Float64Array(PREDICT.history);
  private readonly hseq = new Int32Array(PREDICT.history);
  private readonly sentAt = new Float64Array(PREDICT.history);
  private readonly sentSeq = new Int32Array(PREDICT.history).fill(-1);
  private readonly rtt = new Float64Array(PREDICT.rttSamples);
  private rttN = 0;
  private lastAck = -1;
  private inMx = 0; private inMy = 0; private inSeq = 0;
  private readonly wells = new Wells();
  private age = 0; private boost = 0; private shield = 0; // the next tick's place after the view; ticks each lasts from it
  private pulled = false; // the last tick was in a well

  /** Is a well at work on your ship: did it pull the last tick, or will it the next? Then letting go of the keys doesn't
   *  stop you, and no offset is kept for standing still or flying straight (PW6). */
  private inWell(): boolean {
    return this.wells.n > 0 && (this.pulled || (this.age >= this.shield && this.wells.find(this.x, this.y, this.age)));
  }

  input(seq: number, mx: number, my: number, now: number) {
    if (this.active && !mx && !my && (this.inMx || this.inMy) && !this.inWell()) { // released: the drawn ship stops right here
      const dx = this.drawX(), dy = this.drawY();
      this.px = this.x; this.py = this.y; this.phd = this.hd;
      this.ox = dx - this.x; this.oy = dy - this.y;
      this.rest = true; this.soft = true; this.releaseSeq = seq;
    } else if (mx || my) { this.rest = false; this.releaseSeq = -1; }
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

  /** Off (down, in the pen, spectating). FB3: the history is cleared too (`from` moves up to now), so no tick from
   *  before the stop (a held W at death) can be replayed onto the spawn. */
  stop() {
    if (this.active) this.from = this.ticks;
    this.active = false; this.ox = this.oy = 0; this.rest = false; this.soft = false; this.releaseSeq = -1;
    this.held = false; this.heldFor = 0;
    this.wells.n = 0; this.boost = 0; this.shield = 0; this.pulled = false;
  }

  /** After a view: is the offset only a tick's travel along the flight? Then it is held (and counted). */
  private hold() {
    const mx = this.x - this.px, my = this.y - this.py, m = Math.hypot(mx, my);
    const along = m > 0 ? (this.ox * mx + this.oy * my) / m : 0, side = m > 0 ? Math.abs(this.ox * my - this.oy * mx) / m : 0;
    this.held = !this.rest && !this.soft && !this.inWell() && m > 0.5 && side < 1 && Math.abs(along) <= m + 0.5; // 0.5: rows are rounded
    const sign = this.held && Math.abs(along) > 0.5 ? Math.sign(along) : 0;
    this.heldFor = sign && sign === this.heldSign ? this.heldFor + 1 : sign ? 1 : 0;
    this.heldSign = sign;
  }

  private tick(mx: number, my: number, speed: number, grid: TileGrid) {
    const open = this.wells.n > 0 && this.age >= this.shield; // your spawn shield keeps wells off (PW5)
    this.pulled = open && this.wells.find(this.x, this.y, this.age);
    moveSkiff(this, mx, my, this.age < this.boost ? speed * PHYS.boost : speed, grid, open ? this.wells : null, this.age);
    this.age++;
    if (mx || my) {
      const want = Math.atan2(my, mx);
      const turn = ((((want - this.hd + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
      this.hd += Math.max(-TURN * DT, Math.min(TURN * DT, turn));
    }
  }

  /** Frame time in: fixed ticks out (at most 10 a frame; after a longer stall the next snapshot catches up).
   *  `speed`: shipSpeed (the boost is added here, tick by tick). */
  advance(dtSec: number, grid: TileGrid, speed: number) {
    if (this.inWell()) { this.rest = this.soft = this.held = false; this.releaseSeq = -1; } // any offset fades normally
    if (this.rest && Math.hypot(this.ox, this.oy) > PHYS.cap * DT) this.rest = false; // past a tick: settle it (still gently)
    if (!this.rest && this.soft) { // a release's offset: a gentle constant-speed settle
      const m = Math.hypot(this.ox, this.oy), k = m > 0 ? Math.max(0, m - SETTLE_PXS * dtSec) / m : 0;
      this.ox *= k; this.oy *= k;
      if (k === 0) this.soft = false;
    } else if (this.held && Math.hypot(this.x - this.px, this.y - this.py) > 0.5) { // (stopped by a wall: as any gap)
      if (this.heldFor >= HOLD_VIEWS) {
        const m = Math.hypot(this.ox, this.oy), k = m > 0 ? Math.max(0, m - EASE_PXS * dtSec) / m : 0;
        this.ox *= k; this.oy *= k;
      }
    } else if (!this.rest) {
      const k = Math.exp((-dtSec * 1000) / (PREDICT.smoothMs / 4)); // ~2% of a gap left after 100 ms
      this.ox *= k; this.oy *= k;
    }
    this.acc += dtSec;
    for (let n = 0; this.acc >= DT && n < PREDICT.frameTicks; n++) {
      const i = this.ticks % PREDICT.history;
      this.hmx[i] = this.inMx; this.hmy[i] = this.inMy; this.hseq[i] = this.inSeq;
      this.ticks++;
      this.acc -= DT;
      // FB3: while off (down, in the pen) the inputs you send are still recorded, nothing moves: the first snapshot
      // after the spawn replays only those the server hasn't applied (a W held through the pen), never a pre-stop one
      if (!this.active) continue;
      this.px = this.x; this.py = this.y; this.phd = this.hd;
      this.tick(this.inMx, this.inMy, speed, grid);
    }
    if (this.acc >= DT) this.acc = 0;
  }

  /** Ticks to replay (FB3): every tick run with an input newer than the echoed one (the server has not applied those,
   *  however late they are: capping them at the usual round trip undid your turn during a hiccup, feedback bb7292bd),
   *  plus the echoed input's own ticks up to one round trip's worth (they started half a round trip before the
   *  server's). None from before the last stop(), at most `maxReplay` (C6). */
  private replayCount(ack: number): number {
    let unacked = 0, newer = 0;
    const lo = Math.max(this.from, this.ticks - PREDICT.history);
    for (let i = this.ticks - 1; i >= lo; i--) {
      const q = this.hseq[i % PREDICT.history];
      if (q < ack) break;
      unacked++;
      if (q > ack) newer = unacked;
    }
    const rtt = this.rttMs();
    const n = rtt >= 0 ? Math.max(newer, Math.min(Math.round((rtt / 1000) * PHYS.tick), unacked)) : unacked;
    return Math.min(n, PREDICT.maxReplay);
  }

  /** A snapshot of your skiff: the server's position/velocity (N4: `seq` = the last input it processed). Power-ups mode:
   *  me.pw (your boost and spawn shield, ticks left), me.tm (your side) and `gw`, the same view's wells. */
  reconcile(me: { x: number; y: number; vx: number; vy: number; seq: number; tm?: number; pw?: { b?: number; sh?: number } },
    hd: number, now: number, grid: TileGrid, speed: number, gw?: readonly (readonly number[])[]) {
    if (me.seq !== this.lastAck) {
      const k = me.seq % PREDICT.history;
      if (this.sentSeq[k] === me.seq) this.rtt[this.rttN++ % PREDICT.rttSamples] = now - this.sentAt[k];
      this.lastAck = me.seq;
    }
    const was = this.active;
    const dx0 = this.drawX(), dy0 = this.drawY();
    this.x = me.x; this.y = me.y; this.vx = me.vx; this.vy = me.vy; this.hd = hd;
    this.px = this.x; this.py = this.y; this.phd = this.hd;
    this.wells.set(gw, me.tm);
    this.boost = me.pw?.b ?? 0; this.shield = me.pw?.sh ?? 0; this.age = 0; this.pulled = false;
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
      if (this.gap < PREDICT.snapPx) { this.ox = ex; this.oy = ey; } else { this.rest = false; this.soft = false; }
    } else this.gap = 0;
    this.hold();
    // the server has stopped on your release: the drawn ship settles onto it while you stand still
    if (this.rest && this.releaseSeq >= 0 && me.seq >= this.releaseSeq && !me.vx && !me.vy) { this.rest = false; this.releaseSeq = -1; }
  }

  private f() { return Math.min(1, this.acc / DT); }
  drawX() { return this.px + (this.x - this.px) * this.f() + this.ox; }
  drawY() { return this.py + (this.y - this.py) * this.f() + this.oy; }
  drawHd() {
    const d = ((((this.hd - this.phd + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
    return this.phd + d * this.f();
  }
}

// ------------------------------------------------------------------------------------------------ bolts (v2 step 7, V4)
/** A bolt as drawn. Position at time t (ms): base + v (t - tb) + off x fade, the offset fading linearly over FADE_MS
 *  (so the first drawn point is the drawn muzzle and the bolt converges onto the server's path without a jump). */
export interface DrawnBolt {
  id: number; // the server's id (-1: predicted, not adopted yet)
  seq: number; // the input seq that fired it (own bolts)
  own: boolean; tm: number;
  bx: number; by: number; tb: number; vx: number; vy: number;
  ox: number; oy: number; tf: number;
  rx: number; ry: number; // the server row's velocity: another one is a bounce
  x: number; y: number; // drawn position this frame
  fx0: number; fy0: number; // where it was first drawn (the muzzle): the streak's tail never reaches back past it
  /** where the wall clip starts: a point on the shooter's side of every wall it has met (the newest server row's
   *  point, or the firing ship's centre before the server confirms). Owner 2026-12-13 ("laser collision is bad. it
   *  sometimes goes through walls"): clipping from the bolt's own extrapolated spot let it fly past a wall until the
   *  next snapshot, and a muzzle pressed past a 6 px wall started beyond it. */
  ax: number; ay: number;
  dx: number; dy: number; // drawn flight direction this frame (reflected at a bounce wall face before the server says)
  seen: boolean; on: boolean;
  mine: boolean; // you fired it
  /** your bolt reached an enemy's drawn hull: not drawn any more (verify fix 2); the server still decides the hit, and
   *  the entry stays until its row goes so the server bolt is never re-drawn */
  spent: boolean;
  /** `spent` on an allied hull at (sx, sy) (allied ships block allied shots): undone once the server's bolt is well past
   *  that spot after all, since the ally was drawn a moment behind */
  ally: boolean; sx: number; sy: number;
  out: boolean; // it has left the muzzle (ships stacked on the shooter are looked at once, there)
  /** when the server's row went (ms, 0 = still there): it flies on for up to BOLT_LINGER_MS to the hull or wall that
   *  ended it, since the row goes a whole view before the bolt is drawn reaching it (owner 2026-12-16: "i absolutely
   *  cannot just be declared dead while it looks like the kill shot hasn't connected yet") */
  tg: number;
}
/** How long a bolt the server dropped keeps flying (ms): one view (67 ms) plus the timeline's slack, so the bolt that
 *  hit reaches the hull it hit. It stops at the first hull or wall it meets on the way. */
export const BOLT_LINGER_MS = 150;
/** The hull radius a drawn own bolt stops at (world px; the server's skiff radius). */
export const BOLT_HULL_R = 12;
export const BOLT_FADE_MS = 100;
/** A predicted bolt the server never confirms (it refused the shot) goes after this long. */
export const BOLT_ORPHAN_MS = 700;
/** The laser's real rhythm (ms): the server fires on whole ticks, the first one after the cooldown (0.2 s: every 7th). */
export const laserGapMs = (cd: number) => ((Math.floor(cd * PHYS.tick + 1e-6) + 1) * 1000) / PHYS.tick;
/** A server laser no mark belongs to takes over one you were shown only if they fly the same way (rad). */
const SAME_WAY = 0.1;
const SEQ_MATCH = 8; // inputs (at most 50 ms each) between the predicted and the server's firing seq

/** Does the segment (x0, y0)-(x1, y1) pass within r of (cx, cy)? */
export function segCircle(x0: number, y0: number, x1: number, y1: number, cx: number, cy: number, r: number): boolean {
  const vx = x1 - x0, vy = y1 - y0, l2 = vx * vx + vy * vy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((cx - x0) * vx + (cy - y0) * vy) / l2)) : 0;
  const dx = x0 + vx * t - cx, dy = y0 + vy * t - cy;
  return dx * dx + dy * dy <= r * r;
}

/** Own bolts are predicted at the drawn muzzle the moment you fire and adopt the server bolt carrying that seq; every
 *  other bolt starts at its shooter's drawn muzzle. Exactly one drawn bolt per shot; pooled (C4). */
export class BoltTracker {
  readonly list: DrawnBolt[] = [];
  private pool: DrawnBolt[] = [];
  private seen = new Set<number>();
  /** the server fires your lasers along the marks of the ones drawn here, and says which (stat.shot_marks) */
  marks = false;
  /** lasers drawn at once so far (`n1` in the packets) */
  shown = 0;
  /** the server fired one that was not drawn here (the energy looked spent): until it is back or you let go, your
   *  lasers are drawn from the server's rows, not one here and one there */
  private behind = false;

  private take(): DrawnBolt {
    const b = this.pool.pop() ?? { id: -1, seq: 0, own: false, tm: 0, bx: 0, by: 0, tb: 0, vx: 0, vy: 0, ox: 0, oy: 0, tf: 0, rx: 0, ry: 0, x: 0, y: 0, fx0: 0, fy0: 0, ax: 0, ay: 0, dx: 1, dy: 0, seen: false, on: true, mine: false, spent: false, ally: false, sx: 0, sy: 0, out: false, tg: 0 };
    b.on = true; b.ox = b.oy = 0; b.seen = false; b.mine = false; b.spent = false; b.ally = false; b.out = false; b.tg = 0;
    this.list.push(b);
    return b;
  }
  private drop(i: number) { const b = this.list[i]; b.on = false; this.list.splice(i, 1); this.pool.push(b); }
  clear() { while (this.list.length) this.drop(this.list.length - 1); this.seen.clear(); }

  /** You fired (predicted): a bolt from the drawn muzzle `m` toward the aim at `speed` px/s. (cx, cy): your drawn
   *  ship's centre, where its wall clip starts (the muzzle may be past a wall the hull is against). */
  fire(seq: number, mx: number, my: number, dirX: number, dirY: number, speed: number, tm: number, now: number,
    cx = mx, cy = my): DrawnBolt {
    const d = Math.hypot(dirX, dirY) || 1, b = this.take();
    b.id = -1; b.seq = seq; b.own = true; b.mine = true; b.tm = tm;
    b.bx = mx; b.by = my; b.tb = now; b.vx = (dirX / d) * speed; b.vy = (dirY / d) * speed; b.tf = now;
    b.x = mx; b.y = my; b.fx0 = mx; b.fy0 = my; b.ax = cx; b.ay = cy;
    // a few ms late (the page's timer): the next one is still due on the server's rhythm
    const due = this.lastFire + this.gap;
    this.lastFire = now >= due && now - due < 50 ? due : now;
    this.shown++;
    return b;
  }

  /** This frame's server bolts: rows [id, x, y, vx, vy, tm, seq?] placed `since` s after their snapshot. `shooter`
   *  finds the drawn muzzle for a new bolt (null: none, start on the server path). `ghost`: your own ship while the
   *  server already has it dead (WalkingDead); returns whether an enemy bolt reached its hull this frame. */
  sync(rows: number[][], since: number, now: number, shooter: (row: number[], out: { x: number; y: number }) => boolean,
    grid?: TileGrid | null, hulls?: ArrayLike<{ x: number; y: number; tm: number; fa?: number; id?: string; pn?: boolean }>,
    ghost?: { x: number; y: number; tm: number } | null, meId?: string): boolean {
    let touched = false;
    for (const b of this.list) b.seen = false;
    const m = { x: 0, y: 0 };
    for (const r of rows) {
      const sx = r[1] + r[3] * since, sy = r[2] + r[4] * since;
      let b = this.list.find((x) => x.id === r[0]);
      if (!b && r.length > 6) { // your own: adopt the predicted bolt with the nearest seq
        let best: DrawnBolt | undefined, bd = SEQ_MATCH + 1;
        if (this.marks) {
          for (const p of this.list) if (p.id < 0 && (r[6] ? p.seq === r[6]
            : (p.vx * r[3] + p.vy * r[4]) / ((Math.hypot(p.vx, p.vy) * Math.hypot(r[3], r[4])) || 1) > Math.cos(SAME_WAY))) { best = p; break; }
          if (!best && !r[6]) this.behind = true;
        } else for (const p of this.list) if (p.id < 0 && Math.abs(p.seq - r[6]) < bd) { bd = Math.abs(p.seq - r[6]); best = p; }
        if (best) {
          b = best; b.id = r[0];
          // onto the server's line, keeping the predicted clock: base = the drawn point's projection on that line
          const px = this.posX(b, now), py = this.posY(b, now), sp = Math.hypot(r[3], r[4]) || 1;
          const ux = r[3] / sp, uy = r[4] / sp, along = (px - r[1]) * ux + (py - r[2]) * uy;
          b.rx = r[3]; b.ry = r[4];
          // (the line you fired along is exact, a row is rounded: if they are the same line, yours stays)
          if (Math.abs((px - r[1]) * uy - (py - r[2]) * ux) > 1 || Math.abs(b.vx * uy - b.vy * ux) > 1) {
            b.bx = r[1] + ux * along; b.by = r[2] + uy * along; b.tb = now; b.vx = r[3]; b.vy = r[4];
            b.ox = px - b.bx; b.oy = py - b.by; b.tf = now;
          }
        }
      }
      if (!b) { // someone else's (or an own bolt nobody predicted): from the shooter's drawn muzzle
        b = this.take();
        b.id = r[0]; b.seq = r.length > 6 ? r[6] : 0; b.own = false; b.mine = r.length > 6; b.tm = r[5];
        b.bx = sx; b.by = sy; b.tb = now; b.vx = r[3]; b.vy = r[4]; b.tf = now;
        b.fx0 = sx; b.fy0 = sy;
        if (shooter(r, m)) { b.ox = m.x - sx; b.oy = m.y - sy; b.fx0 = m.x; b.fy0 = m.y; }
      } else if (!b.own || b.rx !== r[3] || b.ry !== r[4]) {
        if (b.own && grid) { // a bounce, drawn already (your bolt is ahead of the server): onto the server's new line where it is
          const x1 = this.posX(b, now), y1 = this.posY(b, now);
          clipShot(grid, b.ax, b.ay, x1, y1, clipOut, { vx: b.vx, vy: b.vy });
          const sp = Math.hypot(r[3], r[4]) || 1, ux = r[3] / sp, uy = r[4] / sp;
          const along = (clipOut.x - r[1]) * ux + (clipOut.y - r[2]) * uy;
          b.bx = r[1] + ux * along; b.by = r[2] + uy * along;
          b.ox = along > 0 ? clipOut.x - b.bx : 0; b.oy = along > 0 ? clipOut.y - b.by : 0; b.tf = now;
        } else { b.own = false; b.bx = sx; b.by = sy; }
        b.tb = now; b.vx = b.rx = r[3]; b.vy = b.ry = r[4];
      }
      b.seen = true;
      b.tg = 0;
      if (b.ally && (r[1] - b.sx) * b.vx + (r[2] - b.sy) * b.vy > (2 * BOLT_HULL_R + 2) * Math.hypot(b.vx, b.vy)) b.ally = b.spent = false; // the server let it by
      b.ax = r[1]; b.ay = r[2]; // the server's point: its bolts never pass a wall
      if (b.own) { // on its own line: rounded, every row would decide anew on which side of a wall's corner it passes
        const v2 = b.vx * b.vx + b.vy * b.vy || 1, k = ((r[1] - b.bx) * b.vx + (r[2] - b.by) * b.vy) / v2, x = b.bx + b.vx * k, y = b.by + b.vy * k;
        if (Math.hypot(x - r[1], y - r[2]) < 1.5) { b.ax = x; b.ay = y; }
      }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i];
      if (b.id >= 0 && !b.seen) { // the server's bolt is gone (a hit, a wall or its range): on to what ended it
        if (!b.tg) b.tg = now;
        if (b.spent || now - b.tg > BOLT_LINGER_MS) this.drop(i);
      }
      else if (b.id < 0 && now - b.tb > BOLT_ORPHAN_MS) this.drop(i); // never confirmed
    }
    for (const b of this.list) {
      const lx = b.x, ly = b.y;
      b.x = this.posX(b, now); b.y = this.posY(b, now);
      const sp = Math.hypot(b.vx, b.vy) || 1;
      b.dx = b.vx / sp; b.dy = b.vy / sp;
      if (grid) { // art round 1 (c): the head stops at a wall face, reflects at a bounce wall face, never draws inside
        clipShot(grid, b.ax, b.ay, b.x, b.y, clipOut, b);
        b.x = clipOut.x; b.y = clipOut.y;
        if (clipOut.hit === 2) { b.dx = clipOut.dx; b.dy = clipOut.dy; } // on the leg before or after the bounce: that leg's way
        if (b.tg && clipOut.hit) b.spent = true; // a gone bolt met its wall: it ends there (the server's puff or bounce)
      }
      // walking dead: an enemy bolt reaching your doomed ship's hull is the moment you are shown dead; it ends there
      if (ghost && b.tm !== ghost.tm && !b.spent && segCircle(lx, ly, b.x, b.y, ghost.x, ghost.y, BOLT_HULL_R)) {
        b.spent = true; touched = true;
      }
      // verify fix 2: your bolt ends at the first enemy hull it crosses this frame (no flying on past it); so does a
      // bolt the server dropped (it hit that hull)
      if ((b.mine || b.tg) && !b.spent && hulls) {
        for (let i = 0; i < hulls.length; i++) {
          const h = hulls[i];
          if ((h.fa ?? 0) > 0 || h.pn) continue;
          if (h.tm === b.tm) { // an ally blocks it like a wall
            if (b.mine && h.id === meId) continue;
            const stop = b.id < 0 && !b.out && this.stacked(b, h, i, hulls, meId) // at the muzzle: only the front ship of a stack fires
              || (h.x - lx) * b.dx + (h.y - ly) * b.dy > 0 && segCircle(lx, ly, b.x, b.y, h.x, h.y, BOLT_HULL_R);
            if (stop) { b.spent = b.ally = true; b.sx = b.x; b.sy = b.y; break; }
            continue;
          }
          if (segCircle(lx, ly, b.x, b.y, h.x, h.y, BOLT_HULL_R)) { b.spent = true; break; }
        }
        b.out = true;
      }
    }
    return touched;
  }
  /** Is your muzzle inside ally `h` (hull `i`) that is ahead of you? Exactly level: the ship that joined first fires
   *  (the hulls come in join order). The server's rule (`_ally_at_muzzle`). */
  private stacked(b: DrawnBolt, h: { x: number; y: number }, i: number, hulls: ArrayLike<{ id?: string }>, meId?: string): boolean {
    if (Math.hypot(h.x - b.fx0, h.y - b.fy0) >= BOLT_HULL_R + 3) return false;
    const along = (h.x - b.ax) * b.dx + (h.y - b.ay) * b.dy;
    if (Math.abs(along) > 0.5) return along > 0;
    for (let k = 0; k < i; k++) if (hulls[k].id === meId) return false;
    return true;
  }
  /** Your weapons are disabled: the lasers drawn here that the server never fired go (`rows`: the newest view's bolts; one
   *  it did fire stays), and none is owed. */
  disable(rows: number[][]) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const b = this.list[i];
      if (b.id < 0 && !rows.some((r) => r.length > 6 && Math.abs(r[6] - b.seq) <= (this.marks ? 0 : SEQ_MATCH))) this.drop(i);
    }
    this.behind = false;
  }
  /** The server says an ally blocked your shot of input `seq` at the muzzle: it never was a bolt. */
  blocked(seq: number) {
    if (this.marks && !seq) return; // not one of those drawn here
    let at = -1, bd = this.marks ? 1 : SEQ_MATCH + 1;
    this.list.forEach((p, i) => { if (p.id < 0 && Math.abs(p.seq - seq) < bd) { bd = Math.abs(p.seq - seq); at = i; } });
    if (at >= 0) this.drop(at);
  }
  private fade(b: DrawnBolt, now: number) { return Math.max(0, 1 - (now - b.tf) / BOLT_FADE_MS); }
  private posX(b: DrawnBolt, now: number) { return b.bx + (b.vx * (now - b.tb)) / 1000 + b.ox * this.fade(b, now); }
  private posY(b: DrawnBolt, now: number) { return b.by + (b.vy * (now - b.tb)) / 1000 + b.oy * this.fade(b, now); }
  /** Your next shot may be predicted: the local cooldown is over and the energy the server reported, less the
   *  shots still unconfirmed, pays for it (so a refused shot is rare and only ever a single bolt). */
  ready(now: number, cdMs: number, mana: number, cost: number): boolean {
    this.gap = cdMs;
    return this.dueIn(now) <= 0 && this.paid(mana, cost);
  }
  /** ms until your next laser may go. */
  dueIn(now: number) { return this.lastFire + this.gap - now; }
  /** Does the energy pay for one more (on top of those not confirmed yet)? */
  paid(mana: number, cost: number) {
    return mana - cost * this.pending() >= cost && !(this.behind && mana < 4 * cost);
  }
  /** You let go of the button. */
  release() { this.behind = false; }
  private gap = 0;
  lastFire = -1e9;
  /** Predicted bolts not confirmed yet (their mana is spent client side). */
  pending() { let n = 0; for (const b of this.list) if (b.id < 0) n++; return n; }
}

// ------------------------------------------------------------------------------------------------ walking dead
/** After the render clock reaches the view your death came in, how long a dropped bolt still has to land (ms):
 *  BOLT_LINGER_MS, so it is never cut short. */
export const WALKING_DEAD_LINGER_MS = BOLT_LINGER_MS;
/** Never hold your death back longer than this (ms from the view's arrival), whatever the network does. */
export const WALKING_DEAD_MAX_MS = 800;

/** Owner 2026-12-16: "even if im already dead as far as the server is concerned, i still need to see the kill shots
 *  complete on my end ... a walking dead state that is just from the perspective of the person that is dead".
 *  Your own ship is drawn ahead (prediction) and the shots at it ~100 ms behind (interpolation), so the view saying you
 *  died arrives while the killing shot is still short of you on screen. From that view on, your ship stays where you
 *  last saw it and the death (its events, the pen line, the HUD) is held back until the shot visibly lands: an enemy
 *  bolt reaches your hull once the render clock is past the view before your death, or the render clock is
 *  WALKING_DEAD_LINGER_MS past your death's view (missiles, grenades, shrapnel: their views carry the impact), or
 *  WALKING_DEAD_MAX_MS went by. Only you see it; the server's rules don't change. */
export class WalkingDead {
  on = false;
  /** your ship as last drawn alive (the ghost) */
  readonly ship: SkiffDraw = { id: "", tm: 0, x: 0, y: 0, vx: 0, vy: 0, hd: 0, a: 0, hp: 0, hl: 4, sh: false, fl: -1, fa: 0, live: true };
  /** the held views' events, oldest first, played when the shot lands */
  held: any[] = [];
  private t0 = 0;
  private from = 0; // the render-clock stamp of the view before your death's
  private stamp = 0; // ... and of your death's view

  /** Your death's view arrived at `now` (ms), stamped `stamp` on the render clock, the view before it `from`;
   *  `last`: your ship as drawn on the last frame. */
  start(now: number, stamp: number, from: number, last: SkiffDraw, events: any[]) {
    this.on = true; this.t0 = now; this.stamp = stamp; this.from = from;
    Object.assign(this.ship, last);
    this.ship.vx = this.ship.vy = 0; // it stops where it was (the server stopped it)
    this.held = events.slice();
  }
  /** A later view while you're held: its events wait behind the death's (they happened after it). */
  hold(events: any[]) { for (const e of events) this.held.push(e); }
  /** Is it time to show the death? `rt`: the render clock (now - the interpolation delay); `touched`: an enemy bolt
   *  reached your hull this frame. */
  due(now: number, rt: number, touched: boolean): boolean {
    if (!this.on) return false;
    return (touched && rt >= this.from) || rt >= this.stamp + WALKING_DEAD_LINGER_MS || now - this.t0 >= WALKING_DEAD_MAX_MS;
  }
  /** Ends it; returns the held events to play now. */
  end(): any[] {
    this.on = false;
    const ev = this.held;
    this.held = [];
    return ev;
  }
}

// ------------------------------------------------------------------------------------------------ specials (owner rules 14-21)
/** Q cycles the selected special (owner rule 18: the mouse wheel too; anywhere, no loadout). Never a WASD key. */
export const SELECT_KEY = "q";
/** FB5 (feedback 8d570529): F drops the flag you carry (an edge: one press, one `drop: 1`; never fires or moves). */
export const DROP_KEY = "f";
/** The HUD hint while you carry a flag (the bottom panel's hint slot, never on the map). */
export const DROP_HINT = "F: drop flag";
/** Owner 3e65ed4f: you score only with your own flag at home, so while it is away the hint says why nothing happens. */
export const FLAG_GONE_HINT = `Your flag is gone: get it back to score \u00b7 ${DROP_HINT}`;
/** The hint while you carry: `flags` are the view's rows, `tm` your team (a map without a flag of yours: the drop key only). */
export function carryHint(flags: readonly { tm: number; st: string }[], tm: number): string {
  for (const f of flags) if (f.tm === tm) return f.st === "home" ? DROP_HINT : FLAG_GONE_HINT;
  return DROP_HINT;
}
/** The server's static `specials` table: shown name, refire gap, regen per charge, max charges, strength / weakness. */
export interface SpecialInfo { name: string; cd: number; regen?: number; max?: number; strength: string; weak: string }
export interface SpecialRow {
  id: string; name: string; strength: string; weak: string; held: boolean; icon: string;
  /** charges now, the most it holds, the refill bar toward the next charge (0..1) */
  n: number; max: number; fill: number;
}
/** A glyph per special for the selector strip (generic ids: a reskin changes only the server's text). Owner rule 21: no
 *  mines. */
export const SPECIAL_ICON: Record<string, string> = { ricochet: "⟁", seeker: "➶", grenade: "✹" };

/** The strip's tiles, one per special in the server's order, with your charges (`ch`) and refill bars (`rf`), both in
 *  the server's special_ids order (me.ch / me.rf). */
export function specialRows(ids: string[] | undefined, specials: Record<string, SpecialInfo> | undefined, held: string | undefined,
  ch?: number[], rf?: number[]): SpecialRow[] {
  if (!ids || !specials) return [];
  return ids.filter((id) => specials[id]).map((id) => {
    const s = specials[id], i = ids.indexOf(id);
    const max = s.max ?? 1, n = Math.max(0, Math.min(max, ch?.[i] ?? 0));
    return { id, name: cap(s.name), strength: s.strength, weak: s.weak, held: id === held, icon: SPECIAL_ICON[id] ?? "✦",
      n, max, fill: n >= max ? 1 : Math.max(0, Math.min(1, rf?.[i] ?? 0)) };
  });
}
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** A strip tile's look: "n/max", the selection highlight, dimmed at 0 charges, the refill bar (owner rules 18-20). */
export function stripTile(r: SpecialRow): { cost: string; on: boolean; dim: boolean; fill: number } {
  return { cost: `${r.n}/${r.max}`, on: r.held, dim: r.n === 0, fill: r.fill };
}

/** The special `step` places after `held` in the server's order (Q and wheel down: +1; wheel up: -1), wrapping. */
export function nextSpecial(ids: string[] | undefined, held: string | undefined, step = 1): string | null {
  if (!ids || !ids.length) return null;
  const i = held ? ids.indexOf(held) : -1;
  if (i < 0) return ids[step > 0 ? 0 : ids.length - 1];
  return ids[(((i + step) % ids.length) + ids.length) % ids.length];
}
// ------------------------------------------------------------------------------------------------ power-ups (feedback 140fa5ba)
/** static.pw: the spots [x, y, touch px], the ids the views' rows number into, the server's POWER table (times in ticks). */
export interface PowerStatic {
  spots: number[][]; ids: string[];
  n: Record<string, { time: number; max?: number; factor?: number; hull?: number; off?: number; life?: number; speed?: number }>;
}
/** me.pw, only what you have: boost ticks, [armor, ticks], [hull still to give, ticks], weapons [id, charges, refill 0..1,
 *  ticks], disabled ticks, spawn shield ticks. */
export interface PowerMe { b?: number; a?: number[]; h?: number[]; w?: number[][]; ds?: number; sh?: number }
/** The short names of the 3 x 2 tiles (44 px of room), and the timed weapons in their fixed places. */
export const POWER_TILE: Record<string, string> = { ricochet: "Bouncy", seeker: "Missile", grenade: "Grenade", emp: "EMP", gas: "Gas", gravity: "Gravity" };
export const TIMED = ["emp", "gas", "gravity"] as const;
/** Server ticks (30 a second) as the whole seconds shown. */
export const tickSecs = (ticks: number) => Math.ceil(ticks / 30);

/** Your row of a timed weapon, if you have it. */
export function timedRow(id: string, pw: PowerStatic | undefined, me: PowerMe | undefined): number[] | undefined {
  const i = pw ? pw.ids.indexOf(id) : -1;
  return i < 0 ? undefined : me?.w?.find((w) => w[0] === i);
}
/** What Q, the wheel and the tiles go through: the specials, then the timed weapons you have. */
export function cycleIds(ids: string[] | undefined, pw: PowerStatic | undefined, me: PowerMe | undefined): string[] | undefined {
  return ids && pw && me?.w?.length ? [...ids, ...TIMED.filter((id) => timedRow(id, pw, me))] : ids;
}
/** The timed weapons you have, as strip rows with the seconds left. */
export function timedRows(pw: PowerStatic, me: PowerMe | undefined, held: string | undefined): (SpecialRow & { secs: number })[] {
  return TIMED.flatMap((id) => {
    const w = timedRow(id, pw, me);
    if (!w) return [];
    const max = pw.n[id]?.max ?? 1;
    return [{ id, name: POWER_TILE[id], strength: "", weak: "", held: id === held, icon: "", n: w[1], max, fill: w[1] >= max ? 1 : w[2], secs: tickSecs(w[3]) }];
  });
}
/** The hint row's part: why nothing fires, then how long your boosts last. "" with none. */
export function powerHint(me: PowerMe | undefined): string {
  if (!me) return "";
  const part = (label: string, ticks: number | undefined) => (ticks ? `${label} ${tickSecs(ticks)} s` : "");
  return [part("Weapons disabled", me.ds), part("Speed", me.b), part("Armor", me.a?.[1]), part("Health", me.h?.[1])].filter(Boolean).join(" \u00b7 ");
}
/** The message lines on taking a power-up: what it does, then (a weapon) how to select it. Two lines, because the message
 *  line has room for 24 characters in a 1280 px window. */
export function takenLines(id: string, pw: PowerStatic): string[] {
  const n = pw.n[id];
  if (!n) return [];
  const select = "Wheel or Q to select it", secs = tickSecs(n.time);
  switch (id) {
    case "speed": return [`Speed: ${Math.round(((n.factor ?? 1) - 1) * 100)}% faster, ${secs} s`];
    case "armor": return [`Armor: stops ${n.hull} damage`];
    case "health": return [`Health: up to ${n.hull} hull`];
    case "emp": return [`EMP: weapons off for ${tickSecs(n.off ?? 0)} s`, select];
    case "gas": return [`Gas: hurts for ${tickSecs(n.life ?? 0)} s`, select];
    case "gravity": return [`Gravity: pulls ships in`, select];
  }
  return [];
}
/** A gas or gravity canister in flight, from the newest view's rows [id, x, y, vx, vy, side, landing x, y, kind]: where it was
 *  first seen, and when it left there by the page's clock (`now` in s; kept unless a view moves it by more than 0.05 s). */
export interface Canister { id: number; x0: number; y0: number; x1: number; y1: number; v: number; t0: number; side: number; kind: number; seen: boolean }
export class Canisters {
  readonly list: Canister[] = Array.from({ length: 24 }, () => ({ id: -1, x0: 0, y0: 0, x1: 0, y1: 0, v: 0, t0: 0, side: 0, kind: 0, seen: false }));
  feed(rows: number[][] | undefined, now: number) {
    for (const c of this.list) c.seen = false;
    for (const r of rows ?? []) {
      let c = this.list.find((o) => o.id === r[0]);
      const fresh = !c;
      if (!c) {
        c = this.list.find((o) => o.id < 0);
        if (!c) continue;
        c.id = r[0]; c.x0 = r[1]; c.y0 = r[2];
      }
      c.x1 = r[6]; c.y1 = r[7]; c.side = r[5]; c.kind = r[8]; c.v = Math.hypot(r[3], r[4]); c.seen = true;
      const t0 = now - (c.v > 0 ? Math.hypot(r[1] - c.x0, r[2] - c.y0) / c.v : 0);
      if (fresh || Math.abs(t0 - c.t0) > 0.05) c.t0 = t0;
    }
    for (const c of this.list) if (!c.seen) c.id = -1; // it opened, or left your screen
  }
}
/** How far along its lob a canister is (0..1; it waits at its landing point for the view that opens it). */
export function lobAt(c: Canister, now: number): number {
  const len = Math.hypot(c.x1 - c.x0, c.y1 - c.y0);
  return len > 0 ? Math.max(0, Math.min(1, (now - c.t0) * c.v / len)) : 1;
}

/** The message line on a pick: what the special is good at and what counters it. */
export const pickLine = (r: { name: string; strength: string; weak: string }) => `${r.name}: ${r.strength} Countered by: ${r.weak}`;

/** Mouse wheel -> selection steps (owner rule 18: "scroll wheel should cycle between the special weapons"): one step
 *  per notch (a line-mode notch, or 100 px of pixel-mode scroll; a trackpad's small deltas add up), wheel down = next. */
export class WheelSteps {
  static readonly NOTCH_PX = 100;
  private acc = 0;
  feed(deltaY: number, deltaMode = 0): number {
    if (deltaMode === 1) { this.acc = 0; return Math.sign(deltaY); } // lines: one notch per event
    if (deltaMode === 2) { this.acc = 0; return Math.sign(deltaY); } // pages
    if (Math.sign(deltaY) !== Math.sign(this.acc)) this.acc = 0;
    this.acc += deltaY;
    let n = 0;
    while (this.acc >= WheelSteps.NOTCH_PX) { this.acc -= WheelSteps.NOTCH_PX; n++; }
    while (this.acc <= -WheelSteps.NOTCH_PX) { this.acc += WheelSteps.NOTCH_PX; n--; }
    return Math.max(-1, Math.min(1, n)); // a fast flick still moves one tile per event
  }
}

// ------------------------------------------------------------------------------------------------ message line (v2 step 6)
/** The server's message-line events (`msg`, m = ...) as text: the old popups and tips. */
export const MSG_TEXT: Record<string, string> = {
  portal: "Flag carriers can't use teleporters: take the long way home.",
  current: "A flag carrier can't push against a conveyor: find another way.",
};

/** A missile's spot `dt` s after its snapshot (it flies straight at `speed` px/s). Row: [id, x, y, a, tm]. */
export function wispAt(w: number[], dt: number, speed: number, out: { x: number; y: number }) {
  out.x = w[1] + Math.cos(w[3]) * speed * dt;
  out.y = w[2] + Math.sin(w[3]) * speed * dt;
  return out;
}

/** A grenade burst's 16 shrapnel streaks (owner rule 14): piece k leaves at the throw angle + k x 2pi/16 and reaches
 *  r[k] px (to the hull it hit or the wall that stopped it; 0: its full reach, SHRAPNEL_REACH). Writes [x1, y1, x2, y2] per piece into `out`. */
const SHRAPNEL_REACH = 128; // the server's GRENADE reach
export function shrapnelLines(x: number, y: number, a: number, r: number[], out: number[] = []): number[] {
  out.length = 0;
  const n = r.length;
  for (let k = 0; k < n; k++) {
    const t = a + (2 * Math.PI * k) / n;
    const l = r[k] || SHRAPNEL_REACH;
    out.push(x, y, x + Math.cos(t) * l, y + Math.sin(t) * l);
  }
  return out;
}

/** How a shot flies at its row: its velocity, and whether every wall bounces it (a bouncing laser). */
export interface Flight { vx: number; vy: number; bank?: boolean }
const clipOut = { x: 0, y: 0, dx: 1, dy: 0, hit: 0 };
/** A shot's drawn path from (x0, y0) to (x1, y1) through the grid (cell DDA): at a wall face the head stops there
 *  (hit 1); at a bounce wall face ("%") it reflects at the angle of incidence and flies on for the rest of the way
 *  (hit 2; up to 3 bounces). Low walls and space don't stop shots. Writes the head and its unit direction into `out`.
 *  With `f` the direction is the way it flies there. That matters when the drawn moment is before the row's (others are
 *  drawn 100 ms behind): then the path is followed back in time, through the bounce it had not made yet, and it used to
 *  point backwards (owner 8872185d: "lasers fired the wrong direction"). */
export function clipShot(grid: TileGrid, x0: number, y0: number, x1: number, y1: number,
  out = { x: 0, y: 0, dx: 1, dy: 0, hit: 0 }, f?: Flight): { x: number; y: number; dx: number; dy: number; hit: number } {
  const T = grid.tile, EPS = 0.01, fs = f ? Math.hypot(f.vx, f.vy) || 1 : 1;
  let fx = f ? f.vx / fs : 0, fy = f ? f.vy / fs : 0;
  const back = f !== undefined && fx * (x1 - x0) + fy * (y1 - y0) < 0;
  if (f) {
    if (grid.inWall(x0, y0)) {
      // a row's rounded point, a hair inside a bar the shot just left or is about to meet: out by the nearer way along its
      // flight. (Stepping on in both cases took it through the wall for a view, playtest 2026-12-29.)
      for (let d = 0.25; d <= 8; d += 0.25) {
        const s = !grid.inWall(x0 - fx * d, y0 - fy * d) ? -d : !grid.inWall(x0 + fx * d, y0 + fy * d) ? d : 0;
        if (s) { x0 += fx * s; y0 += fy * s; break; }
      }
    }
    out.dx = fx; out.dy = fy;
  }
  let x = x0, y = y0, vx = x1 - x0, vy = y1 - y0;
  let left = Math.hypot(vx, vy);
  out.hit = 0;
  if (left < 1e-9) { out.x = x1; out.y = y1; return out; }
  vx /= left; vy /= left;
  if (grid.inWall(x, y)) { out.x = x1; out.y = y1; if (!f) { out.dx = vx; out.dy = vy; } return out; } // started inside: leave it
  for (let bounces = 0; bounces <= 3 && left > 0;) {
    if (!grid.trace(x, y, x + vx * left, y + vy * left, trc, true, back)) { x += vx * left; y += vy * left; left = 0; break; }
    const d = trc.t * left, nx = trc.nx, ny = trc.ny;
    x += vx * d; y += vy * d; left -= d;
    // the wall tile just behind the face: a bounce wall ("%") reflects, anything else stops the head
    const cx = Math.floor((x - nx * 0.5) / T), cy = Math.floor((y - ny * 0.5) / T);
    if ((!grid.wardAt(cx, cy) && !f?.bank) || bounces >= 3) { out.hit = 1; x -= vx * EPS; y -= vy * EPS; left = 0; break; }
    out.hit = 2;
    if (nx) { vx = -vx; fx = -fx; }
    if (ny) { vy = -vy; fy = -fy; }
    x += vx * EPS; y += vy * EPS;
    bounces++;
  }
  out.x = x; out.y = y; out.dx = f ? fx : vx; out.dy = f ? fy : vy;
  return out;
}

/** Space sounds (docs/art/arcade-sounds.md, plan step 18): each game event's clip (public/sfx/sk2_*.mp3, soft and
 *  harmonic, D minor pentatonic; the owner's Epidemic Sound picks for the specials, hits, score and respawn,
 *  docs/art/sounds-game-start.md A9-A15). "a|b" picks one at random. The 3 specials: ricochet `ric` (its hits use `hit`),
 *  seeker missile `wisp` + `blast`, grenade `toss` + `burst`. */
export const SFX = {
  shot: "sk2_laser1|sk2_laser2|sk2_laser3", ric: "sk2_ric1|sk2_ric2", wisp: "sk2_seeker", toss: "sk2_toss", blast: "sk2_seeker_hit",
  burst: "sk2_burst", kill: "sk2_kill", hit: "sk2_hit", portal: "sk2_portal", pen: "sk2_pen", taken: "sk2_taken",
  returned: "sk2_return", captured: "sk2_capture", belt: "sk2_belt", obelisk: "sk2_obelisk",
  // the owner's own recordings (2026-12-25): the special you switch to, and your hull falling below 25%
  pickRicochet: "skimmer_bouncy", pickSeeker: "skimmer_missile", pickGrenade: "skimmer_grenade", armor: "skimmer_armor_critical",
  // power-ups mode only (SKIMMER_POWER_CLIPS, loaded with the option on): a pick-up, the EMP and its burst, gas, a well
  power: "sk2_power", emp: "sk2_emp", empHit: "sk2_emp_hit", gas: "sk2_gas", well: "sk2_well",
} as const;
export type SfxKey = keyof typeof SFX;

/** The brief's vol per event: [your own, other players'] (others -6 dB); vol = 10^((heard + 20) / 20). */
export const SFX_VOL: Record<SfxKey, readonly [number, number]> = {
  shot: [0.13, 0.06], ric: [0.25, 0.13], wisp: [0.32, 0.16], blast: [0.32, 0.16], toss: [0.25, 0.13], burst: [0.4, 0.2],
  hit: [0.2, 0.1], kill: [0.4, 0.2], captured: [0.63, 0.63], taken: [0.4, 0.4], returned: [0.32, 0.32],
  portal: [0.25, 0.13], pen: [0.25, 0.25], belt: [0.13, 0.13], obelisk: [0.4, 0.4],
  pickRicochet: [0.35, 0], pickSeeker: [0.35, 0], pickGrenade: [0.35, 0], armor: [0.5, 0], // only you hear yours
  power: [0.35, 0.16], emp: [0.25, 0.13], empHit: [0.4, 0.2], gas: [0.32, 0.25], well: [0.4, 0.3],
};
/** Recorded, non-tonal clips: they play with the small random rate spread (the rest are tonal and play exact: a
 *  random detune would move them off the scale). The owner's weapon picks (A9-A11, A14, A15) vary a little each time. */
const SFX_NOISE = new Set<SfxKey>(["blast", "burst", "ric", "wisp", "hit", "emp", "empHit", "gas"]);
/** The play() options for an event: its vol (own or others'), exact unless noise-based, rapid fire >= 60 ms apart. */
export function sfxOpts(key: SfxKey, own: boolean): { vol: number; exact: boolean; gap?: number; group?: string } {
  const o = { vol: SFX_VOL[key][own ? 0 : 1], exact: !SFX_NOISE.has(key) };
  if (key.startsWith("pick")) return { ...o, group: "sk-pick" }; // quick toggles: the newest pick cuts off the last one
  return key === "belt" ? { ...o, gap: 0.5 } : o;
}

/** The sound for switching to special `to` (null: it was selected already, or it has no sound). */
export function pickSfx(from: string | null | undefined, to: string): SfxKey | null {
  if (from === to) return null;
  return to === "ricochet" ? "pickRicochet" : to === "seeker" ? "pickSeeker" : to === "grenade" ? "pickGrenade" : null;
}

/** "Armor critical" plays as your own living ship's hull falls below this part of full, once per fall. */
export const ARMOR_CRITICAL = 0.25;
export function armorCritical(was: { hp: number; alive: boolean } | null | undefined, now: { hp: number; alive: boolean } | null | undefined, max: number): boolean {
  const line = max * ARMOR_CRITICAL;
  return !!was?.alive && !!now?.alive && was.hp >= line && now.hp < line;
}

/** The belt sound plays as your own ship gets onto a conveyor (not every frame it rides one). */
export function beltEntered(wasOn: boolean, nowOn: boolean): boolean {
  return nowOn && !wasOn;
}

/** The status lines' numbers are whole (verifier 2026-12-14: "Hull 71.42065852155536/500"): hull rounds up (a ship
 *  with any hull left never reads 0), energy rounds down (it never promises a shot you can't fire). */
export const hullText = (hp: number, max: number) => `Hull ${Math.ceil(Math.max(0, hp))}/${Math.round(max)}`;
export const energyText = (en: number, max: number) => `Energy ${Math.floor(Math.max(0, en))}/${Math.round(max)}`;

// ------------------------------------------------------------------ bottom panel v3 (feedback batch 1 step 5)
// docs/art/skimmer-skirmish.md "Bottom panel layout v3": the content row is three columns, 1fr | 264px | 1fr with 10 px
// gaps, so the centre box (hull, energy, the 3 special tiles) sits on the panel's centre by construction. Left: the kill
// feed (6 rows) and the pen line; right: minimap then scoreboard, right-aligned. Height never changes (BAR_H 194).
export const SK_PAD = 10, SK_GAP = 10, SK_CENTRE_W = 264, SK_LEFT_MAX = 520, SK_WIDE = 1500, SK_MINI_MIN = 120;
/** The content row's height (BAR_H 194 - 10 top pad - 38 bottom: the hint row) and its vertical tracks in the centre
 *  column: 9 | hull 16 | 6 | energy 16 | 6 | tiles 84 | 9 (= 146; hud.css .cmdbar.sk-bar). */
export const SK_ROW_H = 146;
export const SK_CENTRE_ROWS = [9, 16, 6, 16, 6, 84, 9] as const;
/** Kill feed: 6 rows of 15 px (y 10..100), then 6 px, then the pen line (50 px, at most 3 lines of 16 px). */
export const FEED_ROWS = 6, FEED_ROW_H = 15, PEN_H = 50, PEN_LINES = 3;
/** Scoreboard: a 16 px head + 2 px, then rows of 13 px + 1 px gap. */
export const BOARD_HEAD_H = 16, BOARD_ROW_H = 14;

export interface SkBox { x: number; w: number }
/** The four boxes' x spans (panel px) at a panel `width`: 1280-wide widths below 1500 px, the 1920 widths from there
 *  up. Below 1280 the minimap shrinks first (to 120 px), then the board, so nothing overlaps. */
export function skBarLayout(width: number): { left: SkBox; centre: SkBox; mini: SkBox; board: SkBox } {
  const wide = width >= SK_WIDE;
  const centre = { x: width / 2 - SK_CENTRE_W / 2, w: SK_CENTRE_W };
  const col = Math.max(0, (width - 2 * SK_PAD - 2 * SK_GAP - SK_CENTRE_W) / 2); // each 1fr column
  const left = { x: SK_PAD, w: Math.min(SK_LEFT_MAX, col) };
  let boardW = wide ? 300 : 268;
  const miniW = Math.max(SK_MINI_MIN, Math.min(wide ? 280 : 210, col - boardW - SK_GAP));
  boardW = Math.max(0, Math.min(boardW, col - miniW - SK_GAP));
  const board = { x: width - SK_PAD - boardW, w: boardW };
  return { left, centre, mini: { x: board.x - SK_GAP - miniW, w: miniW }, board };
}

/** The scoreboard's height with `perCol` rows in its fullest column (2 teams / Deathmatch: 2 columns). */
export const boardHeight = (perCol: number) => BOARD_HEAD_H + 2 + perCol * BOARD_ROW_H;

export type FeedKind = "mine" | "death" | "other";
export interface FeedRow { by: string; v: string; tail: string; kind: FeedKind }
/** A kill event as the server sends it (`i`: its event id, FB6). */
export interface KillEvent { i?: number; by?: string | null; kid?: string | null; v?: string; vid?: string; w: string }

/** The kill feed (76da95a4, FB6): the last 6 kills, newest first, each event id once (a kill seen in two views is one
 *  row). Your kills are "mine" (brass), your deaths "death" (rust), the rest "other" (bone). Cause words are the CAUSES
 *  names the pen line uses. No allocation past the 6 rows and a bounded id set. */
export class KillFeed {
  readonly rows: FeedRow[] = [];
  /** Bumped on every new row: the DOM repaints only when it moved (FB6). */
  version = 0;
  private seen = new Set<number>();
  private order: number[] = [];
  push(e: KillEvent, meId: string | null | undefined, causes?: Causes): boolean {
    if (e.i != null) {
      if (this.seen.has(e.i)) return false;
      this.seen.add(e.i); this.order.push(e.i);
      if (this.order.length > 64) this.seen.delete(this.order.shift()!);
    }
    const clean = (n: string) => n.replace(/\s*\(bot\)$/i, "");
    const kind: FeedKind = meId && e.vid === meId ? "death" : meId && e.kid === meId ? "mine" : "other";
    const word = causes?.[e.w]?.name ?? KILL_WORD[e.w] ?? e.w;
    const row = this.rows.length >= FEED_ROWS ? this.rows.pop()! : { by: "", v: "", tail: "", kind: "other" as FeedKind };
    row.by = e.by ? clean(e.by) : ""; row.v = clean(e.v ?? ""); row.tail = e.by ? ` (${word})` : ` destroyed (${word})`;
    row.kind = kind;
    this.rows.unshift(row);
    this.version++;
    return true;
  }
}
