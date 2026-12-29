// Skimmer Skirmish art on a canvas (docs/art/skimmer-skirmish.md; API note in its "Built" section). Builds the ship
// atlas (<= 2048^2), the FX atlas, the platform sprite canvases and the galaxy layers once at load, bakes arena chunks,
// and draws every live thing with setTransform + drawImage + globalAlpha only: no paths, gradients, filters, blur,
// colour strings or allocations per frame (C4, C5, V6). Time-driven and deterministic (the Menagerie films it).
//
// Camera convention (as the game's): screen px = k * world + (ox, oy); every draw ends on that transform, alpha 1.
import { type Img, toRGBA8, hash } from "./px";
import { COLS, TOKEN_FRAMES, runJob, type Job, type Pic, type Pics } from "./jobs";
import { HULL_PX, SCALE, SHIP_R, TEAMS, NEUTRAL, pieceDir } from "./ships";
import { LASER_LEN, RING_R, CURSOR_PX } from "./fx";
import {
  PS, TILE, BELT, CARRY, BELT_PERIOD, NB8, PORTAL_HUES, beltOffset, conveyorChannel, lipKey, lipSprite, penGrating,
  platesIn, powerPad, railBody, railFooting, railShadow, gateChevrons, N, E, S_, W, DECK, type RailKind, type Sprite,
} from "./platform";
import { GALAXY } from "./galaxy";

export interface Cam { k: number; ox: number; oy: number }
export interface Frame { x: number; y: number; w: number; h: number; ax: number; ay: number; s: number; hx?: number; hy?: number }
/** ms = generation time (in the worker when async), mainMs = main-thread time to make the canvas. */
export interface Atlas { canvas: HTMLCanvasElement; frames: Record<string, Frame>; ms: number; mainMs: number }

let makeCanvas = (): HTMLCanvasElement => document.createElement("canvas");
/** Tests and workers can swap the canvas factory. */
export function setCanvasFactory(f: () => HTMLCanvasElement) { makeCanvas = f; }
/** A canvas of this size from the factory. */
export function sizedCanvas(w: number, h: number): HTMLCanvasElement { const cv = makeCanvas(); cv.width = w; cv.height = h; return cv; }

export function toCanvas(im: Img): HTMLCanvasElement {
  const cv = makeCanvas();
  cv.width = im.w; cv.height = im.h;
  const g = cv.getContext("2d")!;
  g.putImageData(new ImageData(toRGBA8(im) as unknown as ConstructorParameters<typeof ImageData>[0], im.w, im.h), 0, 0);
  return cv;
}

/** Shelf packing (tallest first), 1 px gutters, at most maxW wide. Pure: tested. */
export function pack(sizes: [string, number, number][], maxW = 2048): { w: number; h: number; at: Record<string, [number, number]> } {
  const items = [...sizes].sort((a, b) => b[2] - a[2] || b[1] - a[1]);
  const at: Record<string, [number, number]> = {};
  let x = 0, y = 0, rowH = 0, w = 0;
  for (const [k, iw, ih] of items) {
    if (x + iw > maxW) { x = 0; y += rowH + 2; rowH = 0; }
    at[k] = [x, y]; w = Math.max(w, x + iw); x += iw + 2; rowH = Math.max(rowH, ih);
  }
  return { w, h: y + rowH, at };
}

/** A canvas holding one generated picture. */
export function picCanvas(p: Pic): HTMLCanvasElement {
  const cv = makeCanvas();
  cv.width = p.w; cv.height = p.h;
  cv.getContext("2d")!.putImageData(new ImageData(p.px as unknown as ConstructorParameters<typeof ImageData>[0], p.w, p.h), 0, 0);
  return cv;
}
/** Packs a job's pictures into one atlas canvas (main thread: putImageData only, a few ms). */
export function atlasFromPics(pics: Pics, defS: number, ms = 0, maxW = 2048): Atlas {
  const t0 = performance.now();
  const keys = Object.keys(pics), p = pack(keys.map((k) => [k, pics[k].w, pics[k].h]), maxW);
  const canvas = makeCanvas();
  canvas.width = Math.max(1, p.w); canvas.height = Math.max(1, p.h);
  const g = canvas.getContext("2d")!;
  const frames: Record<string, Frame> = {};
  for (const k of keys) {
    const l = pics[k], [x, y] = p.at[k];
    g.putImageData(new ImageData(l.px as unknown as ConstructorParameters<typeof ImageData>[0], l.w, l.h), x, y);
    frames[k] = { x, y, w: l.w, h: l.h, ax: l.ax, ay: l.ay, s: l.s ?? defS, hx: l.hx, hy: l.hy };
  }
  return { canvas, frames, ms: ms + performance.now() - t0, mainMs: performance.now() - t0 };
}

// ------------------------------------------------------------------------------------------------ the worker
let worker: Worker | null | undefined;
let jobId = 0;
const waiting = new Map<number, (r: { pics: Pics; ms: number }) => void>();
/** Runs a generation job in the art worker (off the main thread); where there is no worker, in place a tick later. */
export function runJobAsync(job: Job): Promise<{ pics: Pics; ms: number }> {
  if (worker === undefined) {
    try {
      worker = typeof Worker === "undefined" ? null : new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
      worker?.addEventListener("message", (e: MessageEvent<{ id: number; pics: Pics; ms: number }>) => { waiting.get(e.data.id)?.(e.data); waiting.delete(e.data.id); });
      worker?.addEventListener("error", () => { worker = null; for (const [id, ok] of waiting) { waiting.delete(id); ok(inPlace(lastJobs.get(id)!)); } });
    } catch { worker = null; }
  }
  if (!worker) return new Promise((ok) => setTimeout(() => ok(inPlace(job)), 0));
  const id = ++jobId;
  lastJobs.set(id, job);
  return new Promise((ok) => { waiting.set(id, (r) => { lastJobs.delete(id); ok(r); }); worker!.postMessage({ id, job }); });
}
const lastJobs = new Map<number, Job>();
function inPlace(job: Job) { const t0 = performance.now(); const pics = runJob(job); return { pics, ms: performance.now() - t0 }; }

/** The ship atlas for these teams (0 red, 1 green, 2 blue, 3 yellow): every layer, state overlay and fragment.
 *  Sync (blocks ~300 ms for two teams): prefer buildShipAtlasAsync in the game. */
export function buildShipAtlas(teams: number[]): Atlas { const r = inPlace({ kind: "ships", teams }); return atlasFromPics(r.pics, SCALE, r.ms); }
export async function buildShipAtlasAsync(teams: number[]): Promise<Atlas> { const r = await runJobAsync({ kind: "ships", teams }); return atlasFromPics(r.pics, SCALE, r.ms); }
/** The FX atlas: shots, explosions, smoke, sparks, the HUD's special icons, the crosshair cursor. */
export function buildFxAtlas(teams: number[]): Atlas { const r = inPlace({ kind: "fx", teams }); return atlasFromPics(r.pics, 4, r.ms); }
export async function buildFxAtlasAsync(teams: number[]): Promise<Atlas> { const r = await runJobAsync({ kind: "fx", teams }); return atlasFromPics(r.pics, 4, r.ms); }

// ------------------------------------------------------------------------------------------------ drawing helpers
function put(g: CanvasRenderingContext2D, at: Atlas, f: Frame | undefined, a: number, b: number, c: number, d: number, e: number, ff: number) {
  if (!f) return;
  const s = f.s;
  g.setTransform(a, b, c, d, e, ff);
  g.drawImage(at.canvas, f.x, f.y, f.w, f.h, -f.ax / s, -f.ay / s, f.w / s, f.h / s);
}
/** Draws a frame at world (x, y), turned by rot, scaled by sc, at alpha. */
export function drawFrame(g: CanvasRenderingContext2D, at: Atlas, key: string, x: number, y: number, rot: number, sc: number, alpha: number, cam: Cam) {
  const f = at.frames[key];
  if (!f || alpha <= 0) return;
  const k = cam.k * sc, co = Math.cos(rot) * k, si = Math.sin(rot) * k;
  g.globalAlpha = alpha > 1 ? 1 : alpha;
  put(g, at, f, co, si, -si, co, cam.k * x + cam.ox, cam.k * y + cam.oy);
  g.globalAlpha = 1;
  g.setTransform(cam.k, 0, 0, cam.k, cam.ox, cam.oy);
}
const frac = (v: number) => v - Math.floor(v);
/** How long the white hull flash shows on a hit (s): one frame at 15-30 fps. */
export const HIT_FLASH = 0.06;
const TAU = Math.PI * 2;

// ------------------------------------------------------------------------------------------------ ships
/** What a ship is doing this frame (seconds; angles in radians, screen y down). No aim cue: aim only places the
 *  muzzle flash (and the game's laser) on the rim. */
export interface ShipPose {
  team: number; x: number; y: number; t: number; phase: number;
  /** move direction, or NaN when no key is held (thruster on/off on the key frame, no fade: V2) */
  move: number;
  /** muzzle flash frame (0, 1) or -1, toward `aim` */
  fire: number; aim: number;
  /** spawn shield seconds left (0 = none) */
  shield: number;
  /** seconds since the last hit (large = none), the side it came from, the shooter's team */
  hitAge: number; hitDir: number; hitTeam: number;
  hp: number;
  /** carried flag's team (-1 none, NEUTRAL_FLAG = neutral) */
  carry: number;
  pen: boolean;
  /** draw the deck shadow (not over space) */
  shadow: boolean;
  /** power-ups (drawn when drawShip gets the power atlas): the armor's four plates on; its weapons are disabled (every
   *  light out); seconds since its armor ended (the plates spring off; 99 = none) */
  armor: boolean; disabled: boolean; armorOff: number;
}
export const NEUTRAL_FLAG = 9;
export function newPose(team = 0): ShipPose {
  return { team, x: 0, y: 0, t: 0, phase: 0, move: NaN, fire: -1, aim: 0, shield: 0, hitAge: 99, hitDir: 0, hitTeam: 0, hp: 100, carry: -1, pen: false, shadow: true, armor: false, disabled: false, armorOff: 99 };
}
const teamKey = (t: number) => TEAMS[t]?.id ?? "red";
// frame keys built once (no string building per frame)
const KEYS = TEAMS.map((tm) => {
  const k = tm.id;
  return {
    hull: k + ".hull", pupil: k + ".pupil", glass: k + ".glass", lights: k + ".lights", core: k + ".core", arm: k + ".arm",
    flash: k + ".flash", dmg1: k + ".dmg1", dmg2: k + ".dmg2", shield: k + ".shield", off: "off." + k, ring: k + ".ring",
    muzzle: [k + ".muzzle0", k + ".muzzle1"], piece: [0, 1, 2, 3].map((q) => `${k}.piece${q}`),
    spark: "spark." + k, laser: "laser." + k, beam: "beam." + k, missile: "missile." + k, light: "light." + k,
  };
});
const RING_KEYS = [...TEAMS.map((t) => t.id + ".ring")];

/** Draws one ship: deck shadow, thruster, hull, live parts (pupil breathing / core pulse and seam chase), damage,
 *  hit flash and sparks, carrier ring and orbiting flag, shield, muzzle flash. `fx` = the FX atlas (sparks, smoke);
 *  `plat` = the platform art (flag token), `pw` = the power-up atlas (armor plates, dark hulls), all optional. */
export function drawShip(g: CanvasRenderingContext2D, at: Atlas, p: ShipPose, cam: Cam, fx?: Atlas, plat?: PlatformArt, pw?: Atlas) {
  const tm = TEAMS[p.team] ? p.team : 0, K = KEYS[tm], fr = at.frames, k = cam.k;
  const e = k * p.x + cam.ox, f = k * p.y + cam.oy, t = p.t + p.phase * 7.3;
  if (p.shadow) { g.globalAlpha = 0.85; put(g, at, fr.shadow, k, 0, 0, k, e + 4 * k, f + 4 * k); }
  if (p.move === p.move) { // thruster opposite the move direction, on the rim
    const a = p.move + Math.PI, co = Math.cos(a), si = Math.sin(a), rr = SHIP_R * 0.98;
    g.globalAlpha = 0.9 + 0.1 * Math.sin(t * 60);
    put(g, at, fr.thrust, co * k, si * k, -si * k, co * k, e + co * rr * k, f + si * rr * k);
  }
  g.globalAlpha = 1;
  const dark = p.disabled ? pw?.frames[K.off] : undefined; // disabled: the hull with every light out, nothing live on it
  put(g, dark ? pw! : at, dark ?? fr[K.hull], k, 0, 0, k, e, f);
  const crit = p.hp < 25, flick = crit ? (hash(Math.floor(t * 14), 3, 9) > 0.35 ? 1 : 0.25) : 1, penK = p.pen ? 0.5 : 1;
  if (p.disabled) { /* no pupil breathing, glint, core or seam lights */ } else if (TEAMS[tm].design === "eye") {
    const br = 1 + 0.06 * Math.sin(t * TAU / 4);
    put(g, at, fr[K.pupil], k * br, 0, 0, k * br, e, f);
    put(g, at, fr[K.glass], k, 0, 0, k, e, f);
    g.globalAlpha = (0.55 + 0.35 * Math.sin(t * TAU / 3)) * penK * flick;
    put(g, at, fr[K.lights], k, 0, 0, k, e, f);
  } else {
    g.globalAlpha = (0.65 + 0.3 * Math.sin(t * TAU / 1.6)) * (p.pen ? 0.7 : 1);
    put(g, at, fr[K.core], k, 0, 0, k, e, f);
    for (let q = 0; q < 4; q++) { // the seam light chases round the cross, 1 rev / 3 s
      const ph = frac(t / 3 - q / 4);
      // damaged: one seam goes dark (the brief's "one dark seam"); critical: the rest flicker
      g.globalAlpha = (0.2 + 0.8 * Math.exp(-ph * 6)) * penK * (p.hp < 50 && q === 1 ? 0.08 : flick);
      const a = q * Math.PI / 2, co = Math.cos(a) * k, si = Math.sin(a) * k;
      put(g, at, fr[K.arm], co, si, -si, co, e, f);
    }
  }
  // hull level look (hullLook): scuffed (< 75), damaged (< 50: scorch), critical (< 25: heavy scorch, embers)
  if (p.hp < 75) { g.globalAlpha = p.hp < 50 ? 1 : 0.55; put(g, at, fr[p.hp < 25 ? K.dmg2 : K.dmg1], k, 0, 0, k, e, f); }
  if (p.hitAge < HIT_FLASH) { g.globalAlpha = 0.8; put(g, at, fr[K.flash], k, 0, 0, k, e, f); } // white hull
  if (p.armor && pw) { g.globalAlpha = 1; put(g, pw, pw.frames.armor, k, 0, 0, k, e, f); }
  if (p.carry >= 0) {
    const rk = p.carry === NEUTRAL_FLAG ? "neutral.ring" : RING_KEYS[p.carry] ?? RING_KEYS[0];
    g.globalAlpha = 0.75 + 0.25 * Math.sin(t * TAU / 0.8);
    put(g, at, fr[rk], k, 0, 0, k, e, f);
  }
  if (p.shield > 0) {
    const last = p.shield < 0.5 ? (Math.floor(p.t * 20) & 1 ? 0.35 : 1) : 1;
    g.globalAlpha = 0.9 * last;
    put(g, at, fr[K.shield], k, 0, 0, k, e, f);
    const a = t * 2.2, co = Math.cos(a) * k, si = Math.sin(a) * k;
    g.globalAlpha = 0.8 * last;
    put(g, at, fr.sheen, co, si, -si, co, e, f);
  }
  if (p.fire >= 0) {
    const co = Math.cos(p.aim), si = Math.sin(p.aim), rr = SHIP_R;
    g.globalAlpha = 1;
    put(g, at, fr[K.muzzle[p.fire ? 1 : 0]], co * k, si * k, -si * k, co * k, e + co * rr * k, f + si * rr * k);
  }
  g.globalAlpha = 1;
  g.setTransform(k, 0, 0, k, cam.ox, cam.oy);
  if (pw && !p.armor && p.armorOff < ARMOR_OFF) drawArmorOff(g, pw, p.x, p.y, p.armorOff, cam);
  if (fx) {
    if (p.hp < 50) { // soot wisps from the scorch: one when damaged, four thick ones when critical, drifting off
      const nw = crit ? 4 : 1, life = crit ? 1.1 : 1.6;
      for (let i = 0; i < nw; i++) {
        const ph = (p.t + i * life / nw + p.phase) / life, u = frac(ph), sd = Math.floor(ph) * 5 + i;
        const a = hash(sd, 2, 5) * TAU, r0 = SHIP_R * (0.3 + 0.5 * hash(sd, 3, 5)), d = u * (crit ? 18 : 12);
        // drift outward and, on the move, stream back behind the ship (left where it was)
        const da = a + 0.6 * (hash(sd, 4, 5) - 0.5), bx = p.move === p.move ? -Math.cos(p.move) * u * 40 : 0, by = p.move === p.move ? -Math.sin(p.move) * u * 40 : 0;
        drawFrame(g, fx, "soot" + (i % 3), p.x + Math.cos(a) * r0 + Math.cos(da) * d + bx, p.y + Math.sin(a) * r0 + Math.sin(da) * d - u * 6 + by, a + u,
          (crit ? 1.0 : 0.8) + u * (crit ? 1.8 : 1.2), (crit ? 0.85 : 0.6) * (1 - u) * Math.min(1, u * 6), cam);
      }
      // sparks from the hull: about every second when damaged, three a second when critical
      const ev = crit ? 3 : 1, ph = (p.t + p.phase * 3.1) * ev, n = Math.floor(ph), u = (ph - n) / ev;
      if (u < 0.28) { const a = hash(n, 1, 77) * TAU; drawSparks(g, fx, "spark.fire", p.x + Math.cos(a) * SHIP_R * 0.8, p.y + Math.sin(a) * SHIP_R * 0.8, a, 1.2, u, 0.28, crit ? 6 : 4, 70, n, cam, 1.5); }
    }
    if (p.hitAge < 0.35) { // the hit: a flare in the shooter's colour at the impact point, a spray of big sparks
      const hk = KEYS[TEAMS[p.hitTeam] ? p.hitTeam : 0], ix = p.x + Math.cos(p.hitDir) * SHIP_R, iy = p.y + Math.sin(p.hitDir) * SHIP_R;
      const q = p.hitAge / 0.35;
      drawFrame(g, fx, hk.light, ix, iy, 0, 2.6 * (1 - q * 0.5), 1 - q, cam);
      drawSparks(g, fx, hk.spark, ix, iy, p.hitDir, 1.1, p.hitAge, 0.35, 12, 140, 1, cam, 2);
      drawSparks(g, fx, "spark.fire", ix, iy, p.hitDir, 0.7, p.hitAge, 0.3, 5, 90, 2, cam, 1.6);
    }
  }
  if (p.carry >= 0 && plat) { // the flag token orbits at r 18, 1 rev / 2 s
    const a = p.t * TAU / 2;
    drawToken(g, plat, p.carry, p.x + Math.cos(a) * 18, p.y + Math.sin(a) * 18, p.t, cam);
  }
}

/** Deterministic spark burst: n sparks round direction dir (spread rad) at speed, age u of life L (s). */
export function drawSparks(g: CanvasRenderingContext2D, fx: Atlas, key: string, x: number, y: number, dir: number, spread: number,
  u: number, L: number, n: number, speed: number, seed: number, cam: Cam, sc = 1) {
  if (u < 0 || u >= L) return;
  const q = u / L;
  for (let i = 0; i < n; i++) {
    const a = dir + (hash(i, seed, 11) - 0.5) * spread * 2, s = speed * (0.5 + 0.5 * hash(i, seed, 12));
    const d = s * u * (1 - 0.4 * q);
    drawFrame(g, fx, key, x + Math.cos(a) * d, y + Math.sin(a) * d, a, sc * (0.6 + 0.6 * (1 - q)), (1 - q) * (1 - q), cam);
  }
}

/** One pooled particle of the game's own particle system as an FX-atlas spark (not a flat square): a glowing streak
 *  along its velocity (vx, vy world px/s), fading over q = age / life (0..1). `key` = a spark frame: `spark.<team>`
 *  (red, green, blue, yellow, neutral) or `spark.fire` (amber debris). sc 1 = a 5 px streak. */
export function drawParticle(g: CanvasRenderingContext2D, fx: Atlas, key: string, x: number, y: number, vx: number, vy: number,
  q: number, cam: Cam, sc = 1.4) {
  if (q < 0 || q >= 1) return;
  const sp = Math.hypot(vx, vy);
  drawFrame(g, fx, key, x, y, Math.atan2(vy, vx), sc * (0.5 + Math.min(1, sp / 120)) * (1 - q * 0.4), (1 - q) * (1 - q * 0.5), cam);
}
/** The FX spark frame for a game colour string, if it is a team colour (else spark.fire). */
export function sparkKey(team: number) { return TEAMS[team] ? "spark." + TEAMS[team].id : "spark.fire"; }

/** The hull look keyed to the server's 0-4 hull level for other ships (4 = full ... 0 = almost dead): pass the result
 *  as pose.hp. 3 scuffed, 2 damaged (scorch, a dark seam, sparks, a wisp of soot), 1-0 critical (heavy scorch, embers,
 *  flickering seam lights, thick soot, frequent sparks). */
export const HULL_LEVEL_HP = [8, 20, 40, 70, 100];
export const hpFromHullLevel = (level: number) => HULL_LEVEL_HP[Math.max(0, Math.min(4, Math.round(level)))];

/** Death: a white flash, a 40 px shockwave ring, the 4 quadrants flying apart along their own directions, tumbling,
 *  sparks and smoke. u = seconds since death (0..0.6; nothing after). */
export const DEATH_TIME = 0.6;
export function drawShipDeath(g: CanvasRenderingContext2D, at: Atlas, fx: Atlas | undefined, team: number, x: number, y: number, u: number, cam: Cam) {
  if (u < 0 || u >= DEATH_TIME) return;
  const tm = TEAMS[team] ? team : 0, K = KEYS[tm], design = TEAMS[tm].design, q = u / DEATH_TIME;
  if (fx) {
    drawFrame(g, fx, "ring", x, y, 0, (20 * q + 4) / RING_R, 0.9 * (1 - q), cam);
    for (let i = 0; i < 4; i++) drawFrame(g, fx, "smoke" + (i % 3), x + Math.cos(i * 1.7) * 6 * q, y + Math.sin(i * 1.7) * 6 * q, i, 0.4 + q * 0.9, 0.5 * (1 - q), cam);
  }
  for (let i = 0; i < 4; i++) {
    const f = at.frames[K.piece[i]];
    if (!f) continue;
    const dir = pieceDir(design, i), dist = 34 * (1 - (1 - q) * (1 - q)), spin = (i & 1 ? 1 : -1) * (2 + i) * u * 3;
    const px = x + (f.hx ?? 0) + Math.cos(dir) * dist, py = y + (f.hy ?? 0) + Math.sin(dir) * dist;
    drawFrame(g, at, K.piece[i], px, py, spin, 1 - 0.25 * q, q < 0.6 ? 1 : 1 - (q - 0.6) / 0.4, cam);
  }
  if (u < 0.12) drawFrame(g, at, K.flash, x, y, 0, 1 + u * 2, 1 - u / 0.12, cam);
  if (fx) drawSparks(g, fx, K.spark, x, y, 0, Math.PI, u, DEATH_TIME, 14, 120, 3, cam);
}

/** The armor's plates springing off, u s after it ended (used up or timed out: the same). 4 drawImage. */
export const ARMOR_OFF = 0.25;
const PLATE = ["plate0", "plate1", "plate2", "plate3"];
export function drawArmorOff(g: CanvasRenderingContext2D, pw: Atlas, x: number, y: number, u: number, cam: Cam) {
  if (u < 0 || u >= ARMOR_OFF) return;
  const q = u / ARMOR_OFF, d = 8 * (1 - (1 - q) * (1 - q));
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; drawFrame(g, pw, PLATE[i], x + Math.cos(a) * d, y + Math.sin(a) * d, 0, 1, q < 0.4 ? 1 : 1 - (q - 0.4) / 0.6, cam); }
}

// ------------------------------------------------------------------------------------------------ shots
/** A laser streak: head at (x, y) flying along `ang`; `flown` = world px since it left the muzzle (the tail never
 *  reaches back past the muzzle: V4). */
export function drawLaser(g: CanvasRenderingContext2D, fx: Atlas, team: number, x: number, y: number, ang: number, flown: number, cam: Cam, behind = 0) {
  const f = fx.frames[KEYS[TEAMS[team] ? team : 0].laser];
  if (!f) return;
  const s = f.s, H = f.ax, len = Math.max(0.5, Math.min(LASER_LEN - behind, flown));
  // source: the stretch of the streak from `behind` to `behind + len` px back from the head (plus the head's glow
  // ahead of it on the front piece); destination: ending at (x, y)
  const front = H - behind * s, sx0 = Math.max(0, H - (behind + len) * s), sx1 = behind > 0 ? front : f.w;
  if (sx1 - sx0 < 1) return;
  const k = cam.k, co = Math.cos(ang) * k, si = Math.sin(ang) * k;
  g.setTransform(co, si, -si, co, k * x + cam.ox, k * y + cam.oy);
  g.drawImage(fx.canvas, f.x + sx0, f.y, sx1 - sx0, f.h, (sx0 - front) / s, -f.ay / s, (sx1 - sx0) / s, f.h / s);
  g.setTransform(k, 0, 0, k, cam.ox, cam.oy);
}
/** One straight piece of a ricochet beam from (x0, y0) to (x1, y1), at alpha. */
export function drawBeam(g: CanvasRenderingContext2D, fx: Atlas, team: number, x0: number, y0: number, x1: number, y1: number, alpha: number, cam: Cam) {
  const f = fx.frames[KEYS[TEAMS[team] ? team : 0].beam];
  if (!f || alpha <= 0) return;
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, k = cam.k, co = dx / L * k, si = dy / L * k;
  g.globalAlpha = alpha;
  g.setTransform(co, si, -si, co, k * x0 + cam.ox, k * y0 + cam.oy);
  g.drawImage(fx.canvas, f.x + 1, f.y, f.w - 2, f.h, 0, -f.ay / f.s, L, f.h / f.s);
  g.globalAlpha = 1;
  g.setTransform(k, 0, 0, k, cam.ox, cam.oy);
}
/** The missile's draw scale (owner 2026-12-13: "missiles should be bigger ... about 25-30% as wide as the ship"):
 *  the 12 x 4 body becomes 24 x 8 world px, 8 / HULL_LEN 30 = 27% of the ship. */
export const MISSILE_SCALE = 2;
/** Seeker missile: body, team nose light, flickering exhaust (the smoke trail is the game's pooled puffs: drawPuff). */
export function drawMissile(g: CanvasRenderingContext2D, fx: Atlas, team: number, x: number, y: number, ang: number, t: number, cam: Cam) {
  const K = KEYS[TEAMS[team] ? team : 0], co = Math.cos(ang), si = Math.sin(ang), S = MISSILE_SCALE;
  drawFrame(g, fx, (Math.floor(t * 30) & 1) ? "exhaust1" : "exhaust0", x - co * 7 * S, y - si * 7 * S, ang, 1.3 * S, 0.95, cam);
  drawFrame(g, fx, K.missile, x, y, ang, S, 1, cam);
  drawFrame(g, fx, K.light, x + co * 6 * S, y + si * 6 * S, 0, 0.75 * S, 0.8 + 0.2 * Math.sin(t * 40), cam);
}
/** A smoke puff of the missile trail: thick and long so it reads at game zoom (rule 15: "massive damage"); grows
 *  3 -> 11 px and fades over its life (pool ~24 puffs per missile, one every ~25 ms, life ~0.9 s). */
export const PUFF = { every: 0.025, life: 0.9 };
export function drawPuff(g: CanvasRenderingContext2D, fx: Atlas, x: number, y: number, age: number, life: number, seed: number, cam: Cam) {
  if (age < 0 || age >= life) return;
  const q = age / life;
  drawFrame(g, fx, "smoke" + (seed % 3), x, y, seed * 1.3, (3 + 8 * Math.sqrt(q)) / 9, 0.9 * (1 - q) * (1 - q * 0.3), cam);
}
/** The grenade's draw scale (owner 2026-12-13: "grenades need to be a lot bigger"): the 5.9 x 3.1 world px canister
 *  (fx.ts grenade: capsule 2 x (5.5 + 6.2) x 2 x 6.2 at 1/4) drawn 4x: 23 x 12 px, most of a 30 px hull. */
export const GRENADE_SCALE = 4;
/** A grenade in flight: u = 0..1 of the lob from (x0, y0) to (x1, y1); the canister grows to 1.5x at the apex while
 *  its shadow on the deck separates (drawn down-right), with a fading dotted amber trail behind it. */
export function drawGrenade(g: CanvasRenderingContext2D, fx: Atlas, x0: number, y0: number, x1: number, y1: number, u: number, t: number, cam: Cam) {
  if (u < 0 || u > 1) return;
  for (let i = 1; i <= 8; i++) { // the dotted trail: dots along the path behind, fading
    const v = u - i * 0.07;
    if (v < 0) break;
    const h = Math.sin(v * Math.PI);
    drawFrame(g, fx, "trail", x0 + (x1 - x0) * v, y0 + (y1 - y0) * v - h * 6, 0, 0.5 * GRENADE_SCALE, 0.8 * (1 - i / 9), cam);
  }
  const S = GRENADE_SCALE, h = Math.sin(u * Math.PI), x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * u;
  drawFrame(g, fx, "gshadow", x + (h * 9 + 3) * S * 0.5, y + (h * 9 + 3) * S * 0.5, 0, (0.6 + 0.2 * (1 - h)) * S, 0.8 - 0.4 * h, cam);
  drawFrame(g, fx, "grenade" + (Math.floor(t * 16) & 3), x, y - h * 6, 0, (1 + 0.5 * h) * S, 1, cam);
}
/** An explosion u s after it went off: flash, fireball, smoke, debris; the scorch decal fades over 3 s. With `reach`
 *  (grenade, rule 14) shrapnel streaks radiate and stop where walls stop them: reach[i] = free distance along
 *  direction i of SHRAPNEL_DIRS (shrapnelReach() fills it) and no full ring is drawn; without it (missile) a
 *  shockwave ring marks the splash radius. */
export const BLAST_TIME = 0.9;
export const SHRAPNEL_DIRS = 24;
export function drawExplosion(g: CanvasRenderingContext2D, fx: Atlas, x: number, y: number, radius: number, u: number, seed: number, cam: Cam, reach?: Float32Array) {
  if (u < 0) return;
  if (u < 3) drawFrame(g, fx, "scorch", x, y, seed, radius / 48, 0.85 * (1 - u / 3), cam);
  if (u >= BLAST_TIME) return;
  const q = u / BLAST_TIME;
  const rq = Math.min(1, u / 0.3);
  if (!reach) drawFrame(g, fx, "ring", x, y, 0, radius * (1 - (1 - rq) * (1 - rq)) / RING_R, 0.95 * (1 - rq), cam);
  else if (u < 0.35) for (let i = 0; i < SHRAPNEL_DIRS; i++) { // streaks fly out fast and stop dead at walls
    const a = (i + hash(i, seed, 41) * 0.6 - 0.3) / SHRAPNEL_DIRS * TAU, max = Math.min(radius, reach[i]);
    const d = Math.min(max, radius * 1.4 * Math.sqrt(u / 0.3)), stopped = d >= max;
    drawFrame(g, fx, "streak", x + Math.cos(a) * d, y + Math.sin(a) * d, a, 0.55 + 0.45 * hash(i, seed, 42), stopped ? 1 - (u - 0.2) / 0.15 : 1, cam);
    if (stopped && max < radius) drawFrame(g, fx, "spark.fire", x + Math.cos(a) * max, y + Math.sin(a) * max, a + Math.PI, 0.8, 1 - u / 0.35, cam);
  }
  for (let i = 0; i < 5; i++) { // smoke billows
    const a = hash(i, seed, 21) * TAU, d = radius * 0.35 * Math.sqrt(q) * (0.5 + hash(i, seed, 22));
    drawFrame(g, fx, "smoke" + (i % 3), x + Math.cos(a) * d, y + Math.sin(a) * d, a + q, (radius / 40) * (0.4 + q * 0.8), 0.6 * (1 - q), cam);
  }
  const fk = Math.min(3, Math.floor(q * 5));
  drawFrame(g, fx, "fire" + fk, x, y, seed, radius / 40 * (0.6 + 0.5 * q), q < 0.6 ? 1 : 1 - (q - 0.6) / 0.4, cam);
  if (!reach) for (let i = 0; i < 7; i++) { // tumbling debris
    const a = hash(i, seed, 31) * TAU, d = radius * 0.9 * Math.min(1, q * 2) * (0.4 + 0.6 * hash(i, seed, 32));
    drawFrame(g, fx, "shard" + (i % 3), x + Math.cos(a) * d, y + Math.sin(a) * d, a + u * 12, 0.8, 1 - q, cam);
  }
}
/** Free distance from (x, y) along each shrapnel direction up to `radius`, stepping 2 px against `solid(x, y)` (the
 *  game's wall test). Pure: once per grenade, not per frame. */
export function shrapnelReach(x: number, y: number, radius: number, solid: (x: number, y: number) => boolean, out = new Float32Array(SHRAPNEL_DIRS)) {
  for (let i = 0; i < SHRAPNEL_DIRS; i++) {
    const a = (i + 0.5 - 0.5) / SHRAPNEL_DIRS * TAU, co = Math.cos(a), si = Math.sin(a);
    let d = 0;
    while (d < radius && !solid(x + co * (d + 2), y + si * (d + 2))) d += 2;
    out[i] = d;
  }
  return out;
}
/** The ricochet (bouncy laser, rule 16: "it looks like the laser - it just bounces"): the same laser bolt, its 40 px
 *  streak folded round the bounce points. path = x0,y0, x1,y1, ... (n points: muzzle, bounces, end), flown = world px
 *  the head has travelled along it. */
export function drawBounceBolt(g: CanvasRenderingContext2D, fx: Atlas, team: number, path: ArrayLike<number>, n: number, flown: number, cam: Cam) {
  let s0 = 0;
  for (let i = 0; i + 1 < n; i++) {
    const x0 = path[i * 2], y0 = path[i * 2 + 1], x1 = path[i * 2 + 2], y1 = path[i * 2 + 3], L = Math.hypot(x1 - x0, y1 - y0), s1 = s0 + L;
    const head = Math.min(flown, s1), tail = Math.max(s0, flown - LASER_LEN);
    if (head > tail && L > 0) {
      const ux = (x1 - x0) / L, uy = (y1 - y0) / L, hx = x0 + ux * (head - s0), hy = y0 + uy * (head - s0);
      // this piece of the streak: the head piece shows the bright head, earlier pieces the faded tail
      drawLaser(g, fx, team, hx, hy, Math.atan2(uy, ux), head - tail, cam, flown - head);
    }
    s0 = s1;
  }
}
/** A short burst (teleport implode/out, flag pickup, capture) in a colour key (`spark.<team>` / `spark.neutral`). */
export function drawBurst(g: CanvasRenderingContext2D, fx: Atlas, key: string, x: number, y: number, u: number, implode: boolean, cam: Cam) {
  if (u < 0 || u >= 0.4) return;
  const q = u / 0.4, r = implode ? 18 * (1 - q) : 6 + 16 * q;
  drawFrame(g, fx, "ring", x, y, 0, r / RING_R, (1 - q) * 0.8, cam);
  drawSparks(g, fx, key, x, y, 0, Math.PI, u, 0.4, 10, implode ? -40 : 80, 5, cam);
}

// ------------------------------------------------------------------------------------------------ the platform
/** The platform's sprites as canvases (built once at load; rails and lips per mask on first use). */
export interface PlatformArt {
  grain: HTMLCanvasElement; grime: HTMLCanvasElement; details: Record<string, HTMLCanvasElement>; detailSprites: Record<string, { ox: number; oy: number }>;
  belt: HTMLCanvasElement; vortex: HTMLCanvasElement[]; pads: HTMLCanvasElement[]; pedestal: HTMLCanvasElement;
  standRing: HTMLCanvasElement[]; tokenGlow: HTMLCanvasElement[]; token: HTMLCanvasElement[][]; switchBase: HTMLCanvasElement;
  switchGlow: HTMLCanvasElement[]; cache: Map<string, { cv: HTMLCanvasElement; ox: number; oy: number }>; ms: number;
}
export { TOKEN_FRAMES };
const colIdx = (team: number) => (team === NEUTRAL_FLAG || team < 0 || team >= TEAMS.length ? 4 : team);

export function platformFromPics(pics: Pics, ms = 0): PlatformArt {
  const t0 = performance.now(), C = (k: string) => picCanvas(pics[k]);
  const details: Record<string, HTMLCanvasElement> = {}, detailSprites: Record<string, { ox: number; oy: number }> = {};
  for (const k in pics) if (k.startsWith("detail.")) { const n = k.slice(7); details[n] = C(k); detailSprites[n] = { ox: pics[k].ax, oy: pics[k].ay }; }
  const P = PORTAL_HUES.map((_, i) => i), Q = COLS.map((_, i) => i);
  return {
    grain: C("grain"), grime: C("grime"), details, detailSprites,
    belt: C("belt"), vortex: P.map((i) => C("vortex" + i)), pads: P.map((i) => C("pad" + i)),
    pedestal: C("pedestal"), standRing: Q.map((i) => C("standRing" + i)), tokenGlow: Q.map((i) => C("tokenGlow" + i)),
    token: Q.map((i) => Array.from({ length: TOKEN_FRAMES }, (_, f) => C(`token${i}.${f}`))),
    switchBase: C("switchBase"), switchGlow: [...Q, 5].map((i) => C("switchGlow" + i)),
    cache: new Map(), ms: ms + performance.now() - t0,
  };
}
/** The platform's sprites (sync; buildPlatformArtAsync generates them in the worker). */
export function buildPlatformArt(): PlatformArt { const r = inPlace({ kind: "platform" }); return platformFromPics(r.pics, r.ms); }
export async function buildPlatformArtAsync(): Promise<PlatformArt> { const r = await runJobAsync({ kind: "platform" }); return platformFromPics(r.pics, r.ms); }
function cached(pa: PlatformArt, key: string, make: () => Sprite) {
  let c = pa.cache.get(key);
  if (!c) { const s = make(); c = { cv: toCanvas(s.im), ox: s.ox, oy: s.oy }; pa.cache.set(key, c); }
  return c;
}
/** Draws a cached sprite (world units) at a tile origin, turned by quarter turns `rq` about the tile centre. */
function stamp(g: CanvasRenderingContext2D, c: { cv: HTMLCanvasElement; ox: number; oy: number }, X: number, Y: number, rq = 0) {
  if (rq) {
    g.save(); g.translate(X + TILE / 2, Y + TILE / 2); g.rotate(rq * Math.PI / 2);
    g.drawImage(c.cv, c.ox - TILE / 2, c.oy - TILE / 2, c.cv.width / PS, c.cv.height / PS);
    g.restore();
  } else g.drawImage(c.cv, X + c.ox, Y + c.oy, c.cv.width / PS, c.cv.height / PS);
}

/** The arena as the art needs it (from the game's static: grid, tile, stands, neutral, capture radius). */
export interface ArenaMap { grid: string[]; tile?: number; stands: number[][]; neutral?: number[] | null; capture_r: number;
  /** power-up pads [x, y, ...] (static.pw.spots); unset with the option off */ pads?: number[][] }
const isHole = (ch: string) => ch === "o" || ch === "~";
/** Pen marks by team (skimmer_maps TEAM_PENS): `[` Red, `]` Green, `{` Blue, `}` Yellow. */
const PENS = "[]{}";
const isWall = (ch: string) => ch === "#" || ch === "%";
/** A one-way wall (E/N/S/W): drawn as a red rail with chevrons; walls join it like another wall. */
const GATE_WAYS: Record<string, [number, number]> = { E: [1, 0], W: [-1, 0], N: [0, -1], S: [0, 1] };
const isRail = (ch: string) => isWall(ch) || ch in GATE_WAYS;
const CONV = ">v<^";
/** The arena's live pieces, found once (typed arrays: no allocation per frame). */
/** switches: each switch's centre in half-tile units (x2, y2), in the server's order (row-major): a `**` pair is ONE
 *  switch centred on the line between its tiles (the server's mirror-line switch), not two. */
export interface ArenaIndex { conv: Int32Array; portals: Int32Array; switches: Int32Array }
/** Is (x, y) the right tile of a `**` pair (drawn and counted with its left tile)? */
const pairRight = (row: string, x: number) => x > 0 && row[x - 1] === "*";
export function indexArena(m: ArenaMap): ArenaIndex {
  const conv: number[] = [], portals: number[] = [], sw: number[] = [];
  m.grid.forEach((row, y) => { for (let x = 0; x < row.length; x++) {
    const ch = row[x], d = CONV.indexOf(ch), p = "pqrw".indexOf(ch);
    if (d >= 0) conv.push(x, y, d);
    if (p >= 0) portals.push(x, y, p);
    if (ch === "*" && !pairRight(row, x)) sw.push(row[x + 1] === "*" ? 2 * x + 2 : 2 * x + 1, 2 * y + 1);
  } });
  return { conv: Int32Array.from(conv), portals: Int32Array.from(portals), switches: Int32Array.from(sw) };
}

/** The arena chunk bake scale (chunk px per world px) for a view zoom of ~2.7: 3 when the baked arena plus the other
 *  offscreen canvases (`otherBytes`: atlases, galaxy) fit the 64 MB budget (V6), else the largest of 2.5 / 2 / 1.5
 *  that does. Pure: tested. */
export const OFFSCREEN_BUDGET = 64 * 1024 * 1024;
export function chunkScaleFor(arenaW: number, arenaH: number, otherBytes: number, budget = OFFSCREEN_BUDGET): number {
  for (const s of [3, 2.5, 2, 1.5]) if (arenaW * arenaH * s * s * 4 + otherBytes <= budget) return s;
  return 1;
}
/** Bakes world rect r of the arena into a chunk context whose transform is already world -> chunk px (load time
 *  only: patterns, gradients and clips are fine here; nothing of this runs per frame). */
export function bakeArena(g: CanvasRenderingContext2D, r: { x: number; y: number; w: number; h: number }, m: ArenaMap, pa: PlatformArt) {
  const T = m.tile ?? TILE, grid = m.grid, rows = grid.length, cols = grid[0]?.length ?? 0;
  const at = (cx: number, cy: number) => (cy >= 0 && cy < rows && cx >= 0 && cx < cols ? grid[cy][cx] : "~");
  const deck = (cx: number, cy: number) => !isHole(at(cx, cy));
  const x0 = Math.floor(r.x / T) - 1, y0 = Math.floor(r.y / T) - 1, x1 = Math.ceil((r.x + r.w) / T) + 1, y1 = Math.ceil((r.y + r.h) / T) + 1;
  const sc = T / TILE; // art is drawn for 32 px tiles
  g.save();
  g.scale(sc, sc);
  const X = (cx: number) => cx * TILE, Y = (cy: number) => cy * TILE;
  // ---- the deck, clipped to deck tiles
  g.save();
  g.beginPath();
  for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) if (deck(cx, cy)) g.rect(X(cx), Y(cy), TILE, TILE);
  g.clip();
  const lo = DECK.lo, hi = DECK.hi;
  const plates = platesIn(X(x0), Y(y0), X(x1), Y(y1));
  const lerp = (a: string, b: string, t: number) => { const pa2 = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16); const ch = (s: number) => Math.round(((pa2 >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t); return `rgb(${ch(16)},${ch(8)},${ch(0)})`; };
  for (const p of plates) {
    const gr = g.createLinearGradient(p.x, p.y, p.x + p.w, p.y + p.h);
    gr.addColorStop(0, lerp(lo, hi, Math.min(1, p.v + 0.12))); gr.addColorStop(1, lerp(lo, hi, Math.max(0, p.v - 0.12)));
    g.fillStyle = gr; g.fillRect(p.x, p.y, p.w, p.h);
  }
  const pat = (cv: HTMLCanvasElement, s: number, alpha: number) => {
    const pt = g.createPattern(cv, "repeat");
    if (!pt) return;
    pt.setTransform?.(new DOMMatrix([1 / s, 0, 0, 1 / s, 0, 0]));
    g.globalAlpha = alpha; g.fillStyle = pt; g.fillRect(X(x0), Y(y0), X(x1) - X(x0), Y(y1) - Y(y0)); g.globalAlpha = 1;
  };
  pat(pa.grain, PS, 0.55);
  pat(pa.grime, PS / 2, 1);
  const det = pa.details, dsp = pa.detailSprites;
  const st = (key: string, x: number, y: number, rot = 0) => {
    const c = det[key], s = dsp[key];
    if (rot) { g.save(); g.translate(x, y); g.rotate(rot); g.drawImage(c, s.ox, s.oy, c.width / PS, c.height / PS); g.restore(); }
    else g.drawImage(c, x + s.ox, y + s.oy, c.width / PS, c.height / PS);
  };
  for (const p of plates) {
    // plate edges: AO inside every edge, a light top/left bevel, a dark seam right/bottom
    const ao = (ex: number, ey: number, dx: number, dy: number, x: number, y: number, w: number, h: number) => {
      const gr = g.createLinearGradient(ex, ey, ex + dx * 5, ey + dy * 5);
      gr.addColorStop(0, "rgba(0,0,0,0.2)"); gr.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = gr; g.fillRect(x, y, w, h);
    };
    ao(p.x, p.y, 0, 1, p.x, p.y, p.w, 5); ao(p.x, p.y, 1, 0, p.x, p.y, 5, p.h);
    ao(p.x, p.y + p.h, 0, -1, p.x, p.y + p.h - 5, p.w, 5); ao(p.x + p.w, p.y, -1, 0, p.x + p.w - 5, p.y, 5, p.h);
    g.fillStyle = "rgba(255,255,255,0.13)"; g.fillRect(p.x + 1.2, p.y + 1.2, p.w - 2.4, 0.8); g.fillRect(p.x + 1.2, p.y + 1.2, 0.8, p.h - 2.4);
    g.fillStyle = DECK.seam; g.fillRect(p.x + p.w - 1.2, p.y, 1.2, p.h); g.fillRect(p.x, p.y + p.h - 1.2, p.w, 1.2);
    g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(p.x + p.w - 2.2, p.y + 1, 1, p.h - 2); g.fillRect(p.x + 1, p.y + p.h - 2.2, p.w - 2, 1);
    // small details by the plate's hash
    const k = p.k, h2 = (i: number) => hash(Math.round(p.x), Math.round(p.y), 600 + i);
    if (k < 0.7) for (const [bx, by] of [[4.5, 4.5], [p.w - 5.5, 4.5], [4.5, p.h - 5.5], [p.w - 5.5, p.h - 5.5]]) st("bolt", p.x + bx, p.y + by);
    if (k > 0.7 && k < 0.85) for (let bx = 10; bx < p.w - 8; bx += 12) st("bolt", p.x + bx, p.y + 4.5);
    const cx2 = p.x + p.w * (0.3 + 0.4 * h2(1)), cy2 = p.y + p.h * (0.3 + 0.4 * h2(2));
    if (k < 0.1) st("hatch", cx2, cy2, h2(3) > 0.5 ? Math.PI / 2 : 0);
    else if (k < 0.18) st("vent", cx2, cy2, h2(3) > 0.5 ? Math.PI / 2 : 0);
    else if (k < 0.24) st("stencil", cx2, cy2, Math.floor(h2(3) * 4) * Math.PI / 2);
    else if (k < 0.29) st("bars", cx2, cy2, h2(3) > 0.5 ? Math.PI / 2 : 0);
    if (h2(5) < 0.45) st("scuff", p.x + p.w * h2(6), p.y + p.h * h2(7), h2(8) * Math.PI);
  }
  // grime and scuffs where the deck meets a wall
  for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) {
    if (!deck(cx, cy) || isWall(at(cx, cy))) continue;
    for (let d = 0; d < 4; d++) {
      const dx = [0, 1, 0, -1][d], dy = [-1, 0, 1, 0][d];
      if (!isWall(at(cx + dx, cy + dy))) continue;
      const ex = dx > 0 ? X(cx) + TILE : X(cx), ey = dy > 0 ? Y(cy) + TILE : Y(cy);
      const gr = g.createLinearGradient(ex, ey, ex - dx * 8, ey - dy * 8);
      gr.addColorStop(0, "rgba(10,8,6,0.32)"); gr.addColorStop(1, "rgba(10,8,6,0)");
      g.fillStyle = gr;
      if (dx) g.fillRect(dx > 0 ? ex - 8 : ex, Y(cy), 8, TILE); else g.fillRect(X(cx), dy > 0 ? ey - 8 : ey, TILE, 8);
      if (hash(cx, cy, 700 + d) < 0.5) st("scuff", X(cx) + TILE / 2 - dx * 10, Y(cy) + TILE / 2 - dy * 10, dx ? Math.PI / 2 : 0);
    }
  }
  // the dashed capture rings of the flag stands, on the deck (walls cover them)
  const ring = (sx: number, sy: number, col: string) => {
    g.save();
    g.lineWidth = 2.4; g.setLineDash([7, 5]); g.strokeStyle = "rgba(10,10,12,0.55)";
    g.beginPath(); g.arc(sx / sc + 0.6, sy / sc + 0.6, m.capture_r / sc, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 1.3; g.strokeStyle = col; g.globalAlpha = 0.6;
    g.beginPath(); g.arc(sx / sc, sy / sc, m.capture_r / sc, 0, Math.PI * 2); g.stroke();
    g.restore();
  };
  m.stands.forEach(([sx, sy], t) => ring(sx, sy, COLS[t] ?? COLS[0]));
  if (m.neutral) ring(m.neutral[0], m.neutral[1], NEUTRAL.body);
  // pens, conveyor channels, teleporter pads, wall footings, then rail shadows (all on deck: no shadow on space)
  const wallMask4 = (cx: number, cy: number) => (isRail(at(cx, cy - 1)) ? 1 : 0) | (isRail(at(cx + 1, cy)) ? 2 : 0) | (isRail(at(cx, cy + 1)) ? 4 : 0) | (isRail(at(cx - 1, cy)) ? 8 : 0);
  // + diagonal bits (thick walls): the diagonal is wall and so are both its sides
  const wallMask = (cx: number, cy: number) => {
    const m4 = wallMask4(cx, cy), w = (dx: number, dy: number) => isWall(at(cx + dx, cy + dy));
    return m4 | ((m4 & 3) === 3 && w(1, -1) ? 16 : 0) | ((m4 & 6) === 6 && w(1, 1) ? 32 : 0) | ((m4 & 12) === 12 && w(-1, 1) ? 64 : 0) | ((m4 & 9) === 9 && w(-1, -1) ? 128 : 0);
  };
  for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) {
    const ch = at(cx, cy);
    const pt = PENS.indexOf(ch);
    if (pt >= 0) {
      const tm = pt < m.stands.length ? pt : -1, v = (cx + cy) & 1; // a pen past the live teams (3 teams: Yellow's) is grey
      const e = (at(cx, cy - 1) !== ch ? 1 : 0) | (at(cx + 1, cy) !== ch ? 2 : 0) | (at(cx, cy + 1) !== ch ? 4 : 0) | (at(cx - 1, cy) !== ch ? 8 : 0);
      const e2 = e & ~(isWall(at(cx, cy - 1)) ? 1 : 0) & ~(isWall(at(cx + 1, cy)) ? 2 : 0) & ~(isWall(at(cx, cy + 1)) ? 4 : 0) & ~(isWall(at(cx - 1, cy)) ? 8 : 0);
      stamp(g, cached(pa, `pen${tm}.${v}.${e2}`, () => penGrating(tm, v, e2)), X(cx), Y(cy));
    }
    const d = CONV.indexOf(ch);
    if (d >= 0) {
      const dx = [1, 0, -1, 0][d], dy = [0, 1, 0, -1][d];
      const prev = at(cx - dx, cy - dy) === ch, next = at(cx + dx, cy + dy) === ch;
      stamp(g, cached(pa, `conv${+prev}${+next}`, () => conveyorChannel(prev, next)), X(cx), Y(cy), d);
    }
    const p = "pqrw".indexOf(ch);
    if (p >= 0) g.drawImage(pa.pads[p], X(cx), Y(cy), TILE, TILE);
    if (isWall(ch)) { const mk = wallMask(cx, cy), v = hash(cx, cy, 9) > 0.5 ? 1 : 0; stamp(g, cached(pa, `foot${mk & 15}.${v}`, () => railFooting(mk & 15, v)), X(cx), Y(cy)); }
  }
  for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) if (isWall(at(cx, cy))) { const mk = wallMask(cx, cy); stamp(g, cached(pa, `shadow${mk}`, () => railShadow(mk)), X(cx), Y(cy)); }
  g.restore();
  // ---- the window lips (low walls and the platform edge)
  for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) {
    if (!deck(cx, cy)) continue;
    const cfg = NB8.map(([dx, dy]) => { const c = at(cx + dx, cy + dy); return c === "o" ? 1 : c === "~" ? 2 : 0; });
    if (!cfg.some((v) => v)) continue;
    // a diagonal hole only matters if both its sides are deck (an outer corner); else the edge neighbours cover it
    for (let i = 1; i < 8; i += 2) if (cfg[i] && (cfg[i - 1] || cfg[(i + 1) % 8])) cfg[i] = 0;
    stamp(g, cached(pa, "lip" + lipKey(cfg), () => lipSprite(cfg)), X(cx), Y(cy));
  }
  // ---- rails (bodies), with pen stripes next to pens
  const penNear = (cx: number, cy: number) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const t = PENS.indexOf(at(cx + dx, cy + dy)); if (t >= 0) return t < m.stands.length ? t : -1; }
    return -1;
  };
  for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) {
    const ch = at(cx, cy);
    if (!isWall(ch)) continue;
    const mk = wallMask(cx, cy), pn = ch === "#" ? penNear(cx, cy) : -1;
    const kind: RailKind = ch === "%" ? "bounce" : pn >= 0 ? (`pen${pn}` as RailKind) : "rail";
    stamp(g, cached(pa, `rail.${kind}.${mk}`, () => railBody(mk, kind)), X(cx), Y(cy)); // one variant: runs stay continuous
  }
  // ---- one-way walls: a red rail across the way (its full tile, like the server's gate_bar), chevrons on top
  for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) {
    const way = GATE_WAYS[at(cx, cy)];
    if (!way) continue;
    const mk = way[0] ? N | S_ : E | W;
    stamp(g, cached(pa, `rail.gate.${mk}`, () => railBody(mk, "gate")), X(cx), Y(cy));
    gateChevrons(g, X(cx), Y(cy), way[0], way[1]);
  }
  // ---- flag stands (pedestal + a dashed deck ring at the capture radius), the neutral stand, switch bases
  const stand = (sx: number, sy: number) => {
    const s = pa.pedestal.width / PS;
    g.drawImage(pa.pedestal, sx / sc - s / 2, sy / sc - s / 2, s, s);
  };
  m.stands.forEach(([sx, sy]) => stand(sx, sy));
  if (m.neutral) stand(m.neutral[0], m.neutral[1]);
  // one base per switch: a `**` pair's base sits on the line between its tiles (drawn from the left tile, or from the
  // right one when the left is outside this chunk)
  for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) if (at(cx, cy) === "*") {
    const left = at(cx - 1, cy) === "*", right = at(cx + 1, cy) === "*";
    if (left && cx - 1 >= x0) continue;
    const s = pa.switchBase.width / PS, ox = left ? 0 : right ? TILE : TILE / 2;
    g.drawImage(pa.switchBase, X(cx) + ox - s / 2, Y(cy) + TILE / 2 - s / 2, s, s);
  }
  // ---- power-up pads, placed by px; on a wall (Spoke's hub post) the pad stands on the post's solid block
  for (const [px, py] of m.pads ?? []) {
    const post = isWall(at(Math.floor(px / T), Math.floor(py / T)));
    stamp(g, cached(pa, post ? "pad.post" : "pad", () => powerPad(post)), px / sc, py / sc);
  }
  g.restore();
}

/** Per frame: the moving parts of the arena in view (world rect vx0..vx1, vy0..vy1): conveyor belts (scrolling at
 *  exactly the carry speed), teleporter vortices, switch lights. drawImage + setTransform only. */
export function drawArenaLive(g: CanvasRenderingContext2D, pa: PlatformArt, ix: ArenaIndex, tile: number, t: number,
  vx0: number, vy0: number, vx1: number, vy1: number, cam: Cam, switchTeam?: Int8Array) {
  const k = cam.k, off = beltOffset(t), sc = tile / TILE, bw = BELT.w;
  for (let i = 0; i < ix.conv.length; i += 3) {
    const cx = ix.conv[i], cy = ix.conv[i + 1], d = ix.conv[i + 2];
    const wx = (cx + 0.5) * tile, wy = (cy + 0.5) * tile;
    if (wx < vx0 - tile || wx > vx1 + tile || wy < vy0 - tile || wy > vy1 + tile) continue;
    const a = d * Math.PI / 2, co = Math.cos(a) * k * sc, si = Math.sin(a) * k * sc;
    g.setTransform(co, si, -si, co, k * wx + cam.ox, k * wy + cam.oy);
    // the belt moves +x in its own frame: show the window [P - off, 2P - off) of the 2-period strip
    g.drawImage(pa.belt, (BELT_PERIOD - off) * PS, 0, TILE * PS, bw * PS, -TILE / 2, -bw / 2, TILE, bw);
  }
  for (let i = 0; i < ix.portals.length; i += 3) {
    const wx = (ix.portals[i] + 0.5) * tile, wy = (ix.portals[i + 1] + 0.5) * tile, p = ix.portals[i + 2];
    if (wx < vx0 - tile || wx > vx1 + tile || wy < vy0 - tile || wy > vy1 + tile) continue;
    const a = -t * 2.4, co = Math.cos(a) * k * sc, si = Math.sin(a) * k * sc, v = pa.vortex[p], s = v.width / PS;
    g.globalAlpha = 0.85 + 0.15 * Math.sin(t * 5 + p);
    g.setTransform(co, si, -si, co, k * wx + cam.ox, k * wy + cam.oy);
    g.drawImage(v, -s / 2, -s / 2, s, s);
  }
  g.globalAlpha = 1;
  for (let i = 0, j = 0; i < ix.switches.length; i += 2, j++) {
    const wx = ix.switches[i] / 2 * tile, wy = ix.switches[i + 1] / 2 * tile;
    const tm = switchTeam ? switchTeam[j] : -1, c = pa.switchGlow[tm >= 0 ? colIdx(tm) : 5], s = c.width / PS;
    g.globalAlpha = 0.75 + 0.25 * Math.sin(t * 3 + j);
    g.setTransform(k, 0, 0, k, k * wx + cam.ox, k * wy + cam.oy);
    g.drawImage(c, -s / 2, -s / 2, s, s);
  }
  g.globalAlpha = 1;
  g.setTransform(k, 0, 0, k, cam.ox, cam.oy);
}

/** A flag stand's live parts: its light ring (bright home, dim away), the empty socket blinking when away, and the
 *  token floating on it when home. team = the stand's team (NEUTRAL_FLAG for the neutral one). */
export function drawStand(g: CanvasRenderingContext2D, pa: PlatformArt, team: number, x: number, y: number, home: boolean, t: number, cam: Cam) {
  const ci = colIdx(team), ring = pa.standRing[ci], s = ring.width / PS, k = cam.k;
  g.setTransform(k, 0, 0, k, k * x + cam.ox, k * y + cam.oy);
  g.globalAlpha = home ? 0.85 + 0.15 * Math.sin(t * 3) : 0.22;
  g.drawImage(ring, -s / 2, -s / 2, s, s);
  if (!home) { const gl = pa.switchGlow[ci], gs = gl.width / PS * 0.7; g.globalAlpha = frac(t / 0.8) < 0.5 ? 0.9 : 0.1; g.drawImage(gl, -gs / 2, -gs / 2, gs, gs); }
  g.globalAlpha = 1;
  g.setTransform(k, 0, 0, k, cam.ox, cam.oy);
  if (home) drawToken(g, pa, team, x, y, t, cam);
}
/** The flag token (14 px faceted crystal, team colour or silver-white), turning slowly, its halo pulsing. */
export function drawToken(g: CanvasRenderingContext2D, pa: PlatformArt, team: number, x: number, y: number, t: number, cam: Cam) {
  const ci = colIdx(team), k = cam.k, hv = pa.tokenGlow[ci], hs = hv.width / PS;
  g.setTransform(k, 0, 0, k, k * x + cam.ox, k * y + cam.oy);
  g.globalAlpha = 0.55 + 0.3 * Math.sin(t * TAU / 1.4);
  g.drawImage(hv, -hs / 2, -hs / 2, hs, hs);
  g.globalAlpha = 1;
  const fr = pa.token[ci][Math.floor(frac(t / 3) * TOKEN_FRAMES) % TOKEN_FRAMES], s = fr.width / PS, bob = Math.sin(t * TAU / 1.4) * 0.6;
  g.drawImage(fr, -s / 2, -s / 2 - 2 - bob, s, s);
  g.setTransform(k, 0, 0, k, cam.ox, cam.oy);
}
/** A bounce wall flash running along its edge strip from the hit point (~150 ms): a glow spreading both ways. */
export function drawBounceFlash(g: CanvasRenderingContext2D, fx: Atlas, x: number, y: number, along: number, u: number, cam: Cam) {
  if (u < 0 || u >= 0.15) return;
  const q = u / 0.15, d = 26 * q, a = 1 - q;
  drawFrame(g, fx, "light.neutral", x, y, 0, 1.2 - q * 0.5, a, cam);
  for (const sgn of [-1, 1]) drawFrame(g, fx, "beam.neutral", x + Math.cos(along) * d * sgn, y + Math.sin(along) * d * sgn, along, 0.5, a * 0.8, cam);
}

// ------------------------------------------------------------------------------------------------ galaxy, cursor
export interface GalaxyLayer { cv: HTMLCanvasElement; pat: CanvasPattern | null; f: number; size: number }
/** The 3 galaxy layers as canvases + repeating patterns on the game's context (same shape as skimmerSpace's). Each
 *  layer canvas is drawn at its `size` (the nebula, painted at 256, is scaled up once here, not per frame). */
export function galaxyFromPics(pics: Pics, g2: CanvasRenderingContext2D): GalaxyLayer[] {
  return GALAXY.map((l, i) => {
    let cv = picCanvas(pics["layer" + i]);
    if (l.px !== l.size) {
      const big = makeCanvas(); big.width = l.size; big.height = l.size;
      const bg = big.getContext("2d")!;
      bg.imageSmoothingQuality = "high";
      // 3x3 copies so the smoothing wraps (seamless at the edges)
      const s = l.size;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) bg.drawImage(cv, ox * s, oy * s, s, s);
      cv = big;
    }
    return { cv, pat: g2.createPattern(cv, "repeat"), f: l.f, size: l.size };
  });
}
export function buildGalaxyLayers(g2: CanvasRenderingContext2D): GalaxyLayer[] { return galaxyFromPics(inPlace({ kind: "galaxy" }).pics, g2); }
export async function buildGalaxyLayersAsync(g2: CanvasRenderingContext2D): Promise<GalaxyLayer[]> { return galaxyFromPics((await runJobAsync({ kind: "galaxy" })).pics, g2); }
/** CSS cursor values for the crosshair: `neutral` normally, `enemy` while hovering an enemy ship (own screen only). */
export function crosshairCursors(fx: Atlas): { neutral: string; enemy: string } {
  const one = (key: string) => {
    const f = fx.frames[key], cv = makeCanvas();
    cv.width = f.w / 2; cv.height = f.h / 2;
    const g = cv.getContext("2d")!;
    g.imageSmoothingQuality = "high";
    g.drawImage(fx.canvas, f.x, f.y, f.w, f.h, 0, 0, f.w / 2, f.h / 2);
    return `url(${cv.toDataURL()}) ${CURSOR_PX / 4} ${CURSOR_PX / 4}, crosshair`;
  };
  return { neutral: one("cursor"), enemy: one("cursor.enemy") };
}
export { HULL_PX, SCALE, SHIP_R, TEAMS, NEUTRAL, CARRY, teamKey };
