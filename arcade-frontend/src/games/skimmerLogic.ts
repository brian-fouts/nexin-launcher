// Skimmer Skirmish, the DOM-free part (docs/arcade/skimmer-skirmish.md, plan step 3): physics constants (the server's
// SKIMMER_PHYS via skimmerPhys.fixture.json, T7), the game zoom, input -> command with a sequence number (N4),
// interpolation into reused buffers (C4), the chasm fall look, the death screen text, HUD values and the arena chunks
// (C1, C2). No fog (owner 2026-12-12: "no fog of war in this game").
import { moveVector } from "../util";

/** The server's SKIMMER_PHYS (arcade-backend/arcade/games/skimmer.py); the test checks it equals the JSON fixture. */
export const PHYS = {
  tile: 32, tick: 30, thrust: 480, drag: 2, max_speed: 450, radius: 12, carrier_thrust: 0.75, current: 400,
} as const;

export const TEAM_NAMES = ["Ember", "Verdigris", "Indigo", "Ochre"];
/** Team dyes (docs/art/skimmer-skirmish.md "Team dyes"): about 20 points of lightness apart, readable in greyscale. */
export const DYES = ["#a83a2a", "#93c07a", "#26306a", "#e6cc78"];
/** The arcane fringe colour per team (a lighter tint of the dye) and the neutral magic core. */
export const FRINGE = ["#ff8a6a", "#c8f0a8", "#8c9cff", "#fff0b0"];
export const MAGIC = "#cfefff";

/** The camera shows at most this many tiles top to bottom (the zoom follows the canvas height), so players see about
 *  the same amount of arena; at 16:9 that is 42.7 x 24 tiles, what the server's BOT_SCREEN gives bots. A canvas wider
 *  than the arena at that zoom zooms in further so the arena covers it (owner rule: no unused screen space). */
export const VIEW_TILES_H = 24;
/** Skimmer's camera toggle key: C opens the Loadout (step 7), so the camera is V. */
export const CAMERA_KEY = "v";
/** The hull sprite's length at zoom 1 (art brief "Scale": 30 x 16 px). */
export const HULL_LEN = 30;

export function gameZoom(canvasH: number, canvasW = 0, worldW = 0, worldH = 0): number {
  const cover = Math.max(worldW > 0 ? canvasW / worldW : 0, worldH > 0 ? canvasH / worldH : 0);
  return Math.max(0.3, canvasH / (VIEW_TILES_H * PHYS.tile), cover);
}

/** What the camera covers in world px (the whole canvas: no letterbox, owner rule). */
export function viewRect(cx: number, cy: number, canvasW: number, canvasH: number, zoom: number) {
  const w = canvasW / zoom, h = canvasH / zoom;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/** The camera centre: on the skiff, kept inside the arena (centred on an arena smaller than the screen). */
export function clampCamera(x: number, y: number, worldW: number, worldH: number, viewW: number, viewH: number): [number, number] {
  const cx = viewW >= worldW ? worldW / 2 : Math.min(worldW - viewW / 2, Math.max(viewW / 2, x));
  const cy = viewH >= worldH ? worldH / 2 : Math.min(worldH - viewH / 2, Math.max(viewH / 2, y));
  return [cx, cy];
}

// ------------------------------------------------------------------------------------------------ input (N4)
export interface Command { mx: number; my: number; ax: number; ay: number; fire: 0 | 1; seq: number }

/** Builds the input packets: WASD -> a normalised thrust (8-way), the aim point in world px, fire held, and an
 *  increasing seq (wraps below 2^31) that the server echoes back for prediction (step 6). */
export class InputSeq {
  seq = 0;
  command(keys: Set<string>, aimX: number, aimY: number, fire: boolean): Command {
    this.seq = this.seq >= 2 ** 31 - 1 ? 1 : this.seq + 1;
    const [x, y] = moveVector(keys);
    const m = Math.hypot(x, y);
    return { mx: m > 0 ? round2(x / m) : 0, my: m > 0 ? round2(y / m) : 0, ax: Math.round(aimX), ay: Math.round(aimY), fire: fire ? 1 : 0, seq: this.seq };
  }
}
const round2 = (v: number) => Math.round(v * 100) / 100;

// ------------------------------------------------------------------------------------------------ interpolation (C4)
export interface SkiffView { id: string; tm: number; x: number; y: number; vx: number; vy: number; hd: number; a: number; hp: number; sh?: number; fl?: number; fa?: number }
export interface SkiffDraw { id: string; tm: number; x: number; y: number; hd: number; a: number; hp: number; sh: boolean; fl: number; fa: number; live: boolean }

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
    for (const d of this.pool.values()) d.live = false;
    this.list.length = 0;
    for (let i = 0; i < b.length; i++) {
      const nb = b[i];
      let na: SkiffView | undefined;
      for (let j = 0; j < a.length; j++) if (a[j].id === nb.id) { na = a[j]; break; }
      let d = this.pool.get(nb.id);
      if (!d) { d = { id: nb.id, tm: 0, x: 0, y: 0, hd: 0, a: 0, hp: 0, sh: false, fl: -1, fa: 0, live: true }; this.pool.set(nb.id, d); }
      const f = na && !(nb.fa && !na.fa) ? t : 1;
      const from = na ?? nb;
      d.tm = nb.tm; d.hp = nb.hp; d.sh = !!nb.sh; d.fl = nb.fl ?? -1;
      d.x = from.x + (nb.x - from.x) * f;
      d.y = from.y + (nb.y - from.y) * f;
      d.hd = lerpA(from.hd, nb.hd, f);
      d.a = lerpA(from.a, nb.a, f);
      d.fa = (from.fa ?? 0) + ((nb.fa ?? 0) - (from.fa ?? 0)) * f;
      d.live = true;
      this.list.push(d);
    }
    if (this.pool.size > 64) for (const [k, d] of this.pool) if (!d.live) this.pool.delete(k);
    return this.list;
  }
}

/** A bolt flies straight at constant speed: where it is `dt` seconds after its snapshot. */
export function boltAt(b: number[], dt: number): [number, number] {
  return [b[1] + b[3] * dt, b[2] + b[4] * dt];
}

// ------------------------------------------------------------------------------------------------ the chasm fall
/** The fall over FALL_TIME (art brief): the hull tips 30 degrees toward the side it went over, shrinks to 0.4x and
 *  darkens to the chasm colour; its shadow fades out first (gone at half way). p: 0..1 through the fall. */
export function fallLook(p: number) {
  const q = Math.min(1, Math.max(0, p));
  return { scale: 1 - 0.6 * q, tilt: (Math.PI / 6) * q, dark: q, shadow: Math.max(0, 1 - 2 * q), alpha: q < 0.85 ? 1 : (1 - q) / 0.15 };
}

// ------------------------------------------------------------------------------------------------ death screen + HUD
export interface Cause { by: string | null; bt: number; w: string; own?: boolean }
export type Causes = Record<string, { name: string; counter: string }>;

/** The death screen: who sank you and with what ("Ann's arcane bolt", "fell into a chasm"), and the counter line. */
export function deathText(c: Cause | undefined | null, causes: Causes | undefined): { title: string; counter: string } {
  if (!c) return { title: "Your skiff went down", counter: "" };
  const info = causes?.[c.w];
  const name = info?.name ?? c.w;
  const counter = info?.counter ?? "";
  if (c.w === "chasm") return { title: "You fell into a chasm", counter };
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
  const b = `${teams[e.tm]} banner`;
  switch (e.e) {
    case "taken": return `${e.who} took the ${b}`;
    case "dropped": return `${e.who} dropped the ${b}`;
    case "returned": return e.who ? `${e.who} returned the ${b}` : `The ${b} went home`;
    case "captured": return `${e.who} captured the ${b}!`;
    default: return "";
  }
}

/** The once-per-match carrier hints (step 9's pieces send them). */
export const HINTS: Record<string, string> = {
  portal: "Banner carriers can't use portal stones: take the long way home.",
  current: "A banner carrier can't climb a ley current: find another way.",
};

// ------------------------------------------------------------------------------------------------ arena chunks (C1, C2)
/** World px per chunk side; at chunk scale <= 2 a chunk canvas is <= 1024 px (C1). */
export const CHUNK = 512;

export function chunkRects(worldW: number, worldH: number, size = CHUNK) {
  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (let y = 0; y < worldH; y += size) for (let x = 0; x < worldW; x += size) out.push({ x, y, w: Math.min(size, worldW - x), h: Math.min(size, worldH - y) });
  return out;
}

/** The chunk canvases' px per world px: the screen's (zoom x DPR), at most 2, and small enough that all chunks
 *  together stay under the C2 budget (48 MB at 4 bytes a pixel). */
export function chunkScale(worldW: number, worldH: number, want: number, budgetBytes = 48e6): number {
  return Math.max(0.25, Math.min(want, 2, Math.sqrt(budgetBytes / 4 / (worldW * worldH))));
}

/** A cheap stable per-tile hash (0..1) for stone variation. */
export function tileHash(x: number, y: number, k = 0): number {
  let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
