// Skimmer Skirmish art on a canvas (docs/art/skimmer-skirmish.md; API note in its "Built" section). Builds the ship
// atlas (<= 2048^2), the FX atlas, the platform sprite canvases and the galaxy layers once at load, bakes arena chunks,
// and draws every live thing with setTransform + drawImage + globalAlpha only: no paths, gradients, filters, blur,
// colour strings or allocations per frame (C4, C5, V6). Time-driven and deterministic (the Menagerie films it).
//
// Camera convention (as the game's): screen px = k * world + (ox, oy); every draw ends on that transform, alpha 1.
import { type Img, toRGBA8, hash } from "./px";
import {
  HULL_PX, SCALE, SHIP_R, TEAMS, NEUTRAL, pieceDir, shipLayers, type Layer,
} from "./ships";
import { LASER_LEN, RING_R, fxLayers, CURSOR_PX, type FxLayer } from "./fx";
import {
  PS, TILE, BELT, CARRY, BELT_PERIOD, NB8, PORTAL_HUES, beltOffset, conveyorBelt, conveyorChannel,
  deckDetails, flagToken, grainTexture, grimeTexture, lipKey, lipSprite, penGrating, platesIn, railBody, railFooting,
  railShadow, softGlow, standPedestal, standRing, switchBase, teleporterPad, vortex, DECK, type RailKind, type Sprite,
} from "./platform";
import { GALAXY, paintGalaxyLayer } from "./galaxy";

export interface Cam { k: number; ox: number; oy: number }
export interface Frame { x: number; y: number; w: number; h: number; ax: number; ay: number; s: number; hx?: number; hy?: number }
export interface Atlas { canvas: HTMLCanvasElement; frames: Record<string, Frame>; ms: number }

let makeCanvas = (): HTMLCanvasElement => document.createElement("canvas");
/** Tests and workers can swap the canvas factory. */
export function setCanvasFactory(f: () => HTMLCanvasElement) { makeCanvas = f; }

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
    at[k] = [x, y]; x += iw + 2; rowH = Math.max(rowH, ih); w = Math.max(w, x);
  }
  return { w, h: y + rowH, at };
}

function atlasOf(layers: Map<string, Layer & { s?: number }>, defS: number, t0: number): Atlas {
  const p = pack([...layers].map(([k, l]) => [k, l.im.w, l.im.h]));
  const canvas = makeCanvas();
  canvas.width = Math.max(1, p.w); canvas.height = Math.max(1, p.h);
  const g = canvas.getContext("2d")!;
  const frames: Record<string, Frame> = {};
  for (const [k, l] of layers) {
    const [x, y] = p.at[k];
    g.putImageData(new ImageData(toRGBA8(l.im) as unknown as ConstructorParameters<typeof ImageData>[0], l.im.w, l.im.h), x, y);
    frames[k] = { x, y, w: l.im.w, h: l.im.h, ax: l.ax, ay: l.ay, s: l.s ?? defS, hx: l.hx, hy: l.hy };
  }
  return { canvas, frames, ms: performance.now() - t0 };
}

/** The ship atlas for these teams (0 red, 1 green, 2 blue, 3 yellow): every layer, state overlay and fragment. */
export function buildShipAtlas(teams: number[]): Atlas { const t0 = performance.now(); return atlasOf(shipLayers(teams), SCALE, t0); }
/** The FX atlas: shots, explosions, smoke, sparks, the HUD's special icons, the crosshair cursor. */
export function buildFxAtlas(teams: number[]): Atlas { const t0 = performance.now(); return atlasOf(fxLayers(teams) as Map<string, FxLayer>, 4, t0); }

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
}
export const NEUTRAL_FLAG = 9;
export function newPose(team = 0): ShipPose {
  return { team, x: 0, y: 0, t: 0, phase: 0, move: NaN, fire: -1, aim: 0, shield: 0, hitAge: 99, hitDir: 0, hitTeam: 0, hp: 100, carry: -1, pen: false, shadow: true };
}
const teamKey = (t: number) => TEAMS[t]?.id ?? "red";
// frame keys built once (no string building per frame)
const KEYS = TEAMS.map((tm) => {
  const k = tm.id;
  return {
    hull: k + ".hull", pupil: k + ".pupil", glass: k + ".glass", lights: k + ".lights", core: k + ".core", arm: k + ".arm",
    flash: k + ".flash", dmg1: k + ".dmg1", dmg2: k + ".dmg2", shield: k + ".shield", ring: k + ".ring",
    muzzle: [k + ".muzzle0", k + ".muzzle1"], piece: [0, 1, 2, 3].map((q) => `${k}.piece${q}`),
    spark: "spark." + k, laser: "laser." + k, beam: "beam." + k, missile: "missile." + k, light: "light." + k,
  };
});
const RING_KEYS = [...TEAMS.map((t) => t.id + ".ring")];

/** Draws one ship: deck shadow, thruster, hull, live parts (pupil breathing / core pulse and seam chase), damage,
 *  hit flash and sparks, carrier ring and orbiting flag, shield, muzzle flash. `fx` = the FX atlas (sparks, smoke);
 *  `plat` = the platform art (flag token), both optional. */
export function drawShip(g: CanvasRenderingContext2D, at: Atlas, p: ShipPose, cam: Cam, fx?: Atlas, plat?: PlatformArt) {
  const tm = TEAMS[p.team] ? p.team : 0, K = KEYS[tm], fr = at.frames, k = cam.k;
  const e = k * p.x + cam.ox, f = k * p.y + cam.oy, t = p.t + p.phase * 7.3;
  if (p.shadow) { g.globalAlpha = 0.85; put(g, at, fr.shadow, k, 0, 0, k, e + 4 * k, f + 4 * k); }
  if (p.move === p.move) { // thruster opposite the move direction, on the rim
    const a = p.move + Math.PI, co = Math.cos(a), si = Math.sin(a), rr = SHIP_R * 0.98;
    g.globalAlpha = 0.9 + 0.1 * Math.sin(t * 60);
    put(g, at, fr.thrust, co * k, si * k, -si * k, co * k, e + co * rr * k, f + si * rr * k);
  }
  g.globalAlpha = 1;
  put(g, at, fr[K.hull], k, 0, 0, k, e, f);
  const crit = p.hp < 25, flick = crit ? (hash(Math.floor(t * 14), 3, 9) > 0.35 ? 1 : 0.25) : 1, penK = p.pen ? 0.5 : 1;
  if (TEAMS[tm].design === "eye") {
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
      g.globalAlpha = (0.2 + 0.8 * Math.exp(-ph * 6)) * penK * flick;
      const a = q * Math.PI / 2, co = Math.cos(a) * k, si = Math.sin(a) * k;
      put(g, at, fr[K.arm], co, si, -si, co, e, f);
    }
  }
  if (p.hp < 50) { g.globalAlpha = 1; put(g, at, fr[p.hp < 25 ? K.dmg2 : K.dmg1], k, 0, 0, k, e, f); }
  if (p.hitAge < 0.034) { g.globalAlpha = 1; put(g, at, fr[K.flash], k, 0, 0, k, e, f); } // 1 frame white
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
  if (fx) {
    if (p.hitAge < 0.3) drawSparks(g, fx, KEYS[TEAMS[p.hitTeam] ? p.hitTeam : 0].spark, p.x + Math.cos(p.hitDir) * SHIP_R, p.y + Math.sin(p.hitDir) * SHIP_R, p.hitDir, 1.4, p.hitAge, 0.3, 7, 90, 1, cam);
    if (p.hp < 50) { // an intermittent spark about every second
      const ph = p.t + p.phase * 3.1, n = Math.floor(ph), u = ph - n;
      if (u < 0.25) { const a = hash(n, 1, 77) * TAU; drawSparks(g, fx, "spark.fire", p.x + Math.cos(a) * SHIP_R * 0.8, p.y + Math.sin(a) * SHIP_R * 0.8, a, 2, u, 0.25, 4, 60, n, cam); }
    }
    if (crit) for (let i = 0; i < 3; i++) { // thin smoke wisps
      const life = 1.2, u = frac((p.t + i * 0.4 + p.phase) / life), sd = Math.floor((p.t + i * 0.4 + p.phase) / life) * 3 + i;
      const a = hash(sd, 2, 5) * TAU, d = 4 + u * 14;
      drawFrame(g, fx, "smoke" + (i % 3), p.x + Math.cos(a) * d * 0.6, p.y + Math.sin(a) * d * 0.6 - u * 4, a, 0.25 + u * 0.35, 0.35 * (1 - u), cam);
    }
  }
  if (p.carry >= 0 && plat) { // the flag token orbits at r 18, 1 rev / 2 s
    const a = p.t * TAU / 2;
    drawToken(g, plat, p.carry, p.x + Math.cos(a) * 18, p.y + Math.sin(a) * 18, p.t, cam);
  }
}

/** Deterministic spark burst: n sparks round direction dir (spread rad) at speed, age u of life L (s). */
export function drawSparks(g: CanvasRenderingContext2D, fx: Atlas, key: string, x: number, y: number, dir: number, spread: number,
  u: number, L: number, n: number, speed: number, seed: number, cam: Cam) {
  if (u < 0 || u >= L) return;
  const q = u / L;
  for (let i = 0; i < n; i++) {
    const a = dir + (hash(i, seed, 11) - 0.5) * spread * 2, s = speed * (0.5 + 0.5 * hash(i, seed, 12));
    const d = s * u * (1 - 0.4 * q);
    drawFrame(g, fx, key, x + Math.cos(a) * d, y + Math.sin(a) * d, a, 0.6 + 0.6 * (1 - q), (1 - q) * (1 - q), cam);
  }
}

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

// ------------------------------------------------------------------------------------------------ shots
/** A laser streak: head at (x, y) flying along `ang`; `flown` = world px since it left the muzzle (the tail never
 *  reaches back past the muzzle: V4). */
export function drawLaser(g: CanvasRenderingContext2D, fx: Atlas, team: number, x: number, y: number, ang: number, flown: number, cam: Cam) {
  const f = fx.frames[KEYS[TEAMS[team] ? team : 0].laser];
  if (!f) return;
  const len = Math.max(2, Math.min(LASER_LEN, flown)), s = f.s, k = cam.k, co = Math.cos(ang) * k, si = Math.sin(ang) * k;
  const srcW = Math.min(f.w, (len + 3) * s), sx = f.x + f.w - srcW;
  g.setTransform(co, si, -si, co, k * x + cam.ox, k * y + cam.oy);
  g.drawImage(fx.canvas, sx, f.y, srcW, f.h, -(f.ax - (f.w - srcW)) / s, -f.ay / s, srcW / s, f.h / s);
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
/** Seeker missile: body, team nose light, flickering exhaust (the smoke trail is the game's pooled puffs: drawPuff). */
export function drawMissile(g: CanvasRenderingContext2D, fx: Atlas, team: number, x: number, y: number, ang: number, t: number, cam: Cam) {
  const K = KEYS[TEAMS[team] ? team : 0], co = Math.cos(ang), si = Math.sin(ang);
  drawFrame(g, fx, (Math.floor(t * 30) & 1) ? "exhaust1" : "exhaust0", x - co * 5.5, y - si * 5.5, ang, 1, 0.95, cam);
  drawFrame(g, fx, K.missile, x, y, ang, 1, 1, cam);
  drawFrame(g, fx, K.light, x + co * 4.5, y + si * 4.5, 0, 0.6, 0.8 + 0.2 * Math.sin(t * 40), cam);
}
/** A smoke puff of the missile trail (grey-white, grows 2 -> 6 px and fades over life). */
export function drawPuff(g: CanvasRenderingContext2D, fx: Atlas, x: number, y: number, age: number, life: number, seed: number, cam: Cam) {
  if (age < 0 || age >= life) return;
  const q = age / life;
  drawFrame(g, fx, "smoke" + (seed % 3), x, y, seed * 1.3, (2 + 4 * q) / 9, 0.75 * (1 - q), cam);
}
/** A grenade in flight: u = 0..1 of the lob from (x0, y0) to (x1, y1); the canister grows to 1.5x at the apex while
 *  its shadow on the deck separates (drawn down-right), with a fading dotted amber trail behind it. */
export function drawGrenade(g: CanvasRenderingContext2D, fx: Atlas, x0: number, y0: number, x1: number, y1: number, u: number, t: number, cam: Cam) {
  if (u < 0 || u > 1) return;
  for (let i = 1; i <= 8; i++) { // the dotted trail: dots along the path behind, fading
    const v = u - i * 0.07;
    if (v < 0) break;
    const h = Math.sin(v * Math.PI);
    drawFrame(g, fx, "trail", x0 + (x1 - x0) * v, y0 + (y1 - y0) * v - h * 6, 0, 0.8, 0.8 * (1 - i / 9), cam);
  }
  const h = Math.sin(u * Math.PI), x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * u;
  drawFrame(g, fx, "gshadow", x + h * 9, y + h * 9, 0, 0.6 + 0.2 * (1 - h), 0.8 - 0.4 * h, cam);
  drawFrame(g, fx, "grenade" + (Math.floor(t * 16) & 3), x, y - h * 6, 0, 1 + 0.5 * h, 1, cam);
}
/** An explosion u s after it went off: flash, a shockwave ring reaching exactly `radius` (the splash), fireball,
 *  debris, smoke; the scorch decal fades over 3 s. Kinds: grenade (64 px splash), missile, mine (larger). */
export const BLAST_TIME = 0.9;
export function drawExplosion(g: CanvasRenderingContext2D, fx: Atlas, x: number, y: number, radius: number, u: number, seed: number, cam: Cam) {
  if (u < 0) return;
  if (u < 3) drawFrame(g, fx, "scorch", x, y, seed, radius / 48, 0.85 * (1 - u / 3), cam);
  if (u >= BLAST_TIME) return;
  const q = u / BLAST_TIME;
  const rq = Math.min(1, u / 0.3);
  drawFrame(g, fx, "ring", x, y, 0, radius * (1 - (1 - rq) * (1 - rq)) / RING_R, 0.95 * (1 - rq), cam);
  for (let i = 0; i < 5; i++) { // smoke billows
    const a = hash(i, seed, 21) * TAU, d = radius * 0.35 * Math.sqrt(q) * (0.5 + hash(i, seed, 22));
    drawFrame(g, fx, "smoke" + (i % 3), x + Math.cos(a) * d, y + Math.sin(a) * d, a + q, (radius / 40) * (0.4 + q * 0.8), 0.6 * (1 - q), cam);
  }
  const fk = Math.min(3, Math.floor(q * 5));
  drawFrame(g, fx, "fire" + fk, x, y, seed, radius / 40 * (0.6 + 0.5 * q), q < 0.6 ? 1 : 1 - (q - 0.6) / 0.4, cam);
  for (let i = 0; i < 7; i++) { // tumbling debris
    const a = hash(i, seed, 31) * TAU, d = radius * 0.9 * Math.min(1, q * 2) * (0.4 + 0.6 * hash(i, seed, 32));
    drawFrame(g, fx, "shard" + (i % 3), x + Math.cos(a) * d, y + Math.sin(a) * d, a + u * 12, 0.8, 1 - q, cam);
  }
  drawSparks(g, fx, "spark.fire", x, y, 0, Math.PI, u, 0.5, 10, radius * 2.4, seed, cam);
}
/** A mine: the 4-plate disc and its team light, blinking fast while arming, slowly when armed; `vis` fades it in. */
export function drawMine(g: CanvasRenderingContext2D, fx: Atlas, team: number, x: number, y: number, age: number, vis: number, cam: Cam) {
  const K = KEYS[TEAMS[team] ? team : 0];
  drawFrame(g, fx, "mine", x, y, 0, 1, vis, cam);
  const arming = age < 0.5, on = arming ? (Math.floor(age * 12) & 1) === 0 : frac(age / 1.2) < 0.2;
  drawFrame(g, fx, K.light, x, y, 0, 0.7, (on ? 1 : 0.18) * vis, cam);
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
  grain: HTMLCanvasElement; grime: HTMLCanvasElement; details: Record<string, HTMLCanvasElement>; detailSprites: Record<string, Sprite>;
  belt: HTMLCanvasElement; vortex: HTMLCanvasElement[]; pads: HTMLCanvasElement[]; pedestal: HTMLCanvasElement;
  standRing: HTMLCanvasElement[]; tokenGlow: HTMLCanvasElement[]; token: HTMLCanvasElement[][]; switchBase: HTMLCanvasElement;
  switchGlow: HTMLCanvasElement[]; cache: Map<string, { cv: HTMLCanvasElement; ox: number; oy: number }>; ms: number;
}
export const TOKEN_FRAMES = 12;
/** Colour index: 0..3 teams, 4 = neutral. */
const COLS = [...TEAMS.map((t) => t.body), NEUTRAL.body];
const colIdx = (team: number) => (team === NEUTRAL_FLAG || team < 0 || team >= TEAMS.length ? 4 : team);

export function buildPlatformArt(): PlatformArt {
  const t0 = performance.now();
  const ds = deckDetails(), details: Record<string, HTMLCanvasElement> = {};
  for (const k in ds) details[k] = toCanvas(ds[k].im);
  return {
    grain: toCanvas(grainTexture()), grime: toCanvas(grimeTexture()), details, detailSprites: ds,
    belt: toCanvas(conveyorBelt()), vortex: PORTAL_HUES.map((h) => toCanvas(vortex(h))), pads: PORTAL_HUES.map((h) => toCanvas(teleporterPad(h).im)),
    pedestal: toCanvas(standPedestal()), standRing: COLS.map((c) => toCanvas(standRing(c))),
    tokenGlow: COLS.map((c) => toCanvas(softGlow(c, 11))),
    token: COLS.map((c) => Array.from({ length: TOKEN_FRAMES }, (_, f) => toCanvas(flagToken(c, f, TOKEN_FRAMES)))),
    switchBase: toCanvas(switchBase()), switchGlow: [...COLS, "#bff3ff"].map((c) => toCanvas(softGlow(c, 7, 0.9))),
    cache: new Map(), ms: performance.now() - t0,
  };
}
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
export interface ArenaMap { grid: string[]; tile?: number; stands: number[][]; neutral?: number[] | null; capture_r: number }
const isHole = (ch: string) => ch === "o" || ch === "~";
const isWall = (ch: string) => ch === "#" || ch === "%";
const CONV = ">v<^";
/** The arena's live pieces, found once (typed arrays: no allocation per frame). */
export interface ArenaIndex { conv: Int32Array; portals: Int32Array; switches: Int32Array }
export function indexArena(m: ArenaMap): ArenaIndex {
  const conv: number[] = [], portals: number[] = [], sw: number[] = [];
  m.grid.forEach((row, y) => { for (let x = 0; x < row.length; x++) {
    const ch = row[x], d = CONV.indexOf(ch), p = "pqrw".indexOf(ch);
    if (d >= 0) conv.push(x, y, d);
    if (p >= 0) portals.push(x, y, p);
    if (ch === "*") sw.push(x, y);
  } });
  return { conv: Int32Array.from(conv), portals: Int32Array.from(portals), switches: Int32Array.from(sw) };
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
  // pens, conveyor channels, teleporter pads, wall footings, then rail shadows (all on deck: no shadow on space)
  const wallMask = (cx: number, cy: number) => (isWall(at(cx, cy - 1)) ? 1 : 0) | (isWall(at(cx + 1, cy)) ? 2 : 0) | (isWall(at(cx, cy + 1)) ? 4 : 0) | (isWall(at(cx - 1, cy)) ? 8 : 0);
  for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) {
    const ch = at(cx, cy);
    if (ch === "[" || ch === "]") { const tm = ch === "[" ? 0 : 1, v = (cx + cy) & 1; stamp(g, cached(pa, `pen${tm}.${v}`, () => penGrating(tm, v)), X(cx), Y(cy)); }
    const d = CONV.indexOf(ch);
    if (d >= 0) {
      const dx = [1, 0, -1, 0][d], dy = [0, 1, 0, -1][d];
      const prev = at(cx - dx, cy - dy) === ch, next = at(cx + dx, cy + dy) === ch;
      stamp(g, cached(pa, `conv${+prev}${+next}`, () => conveyorChannel(prev, next)), X(cx), Y(cy), d);
    }
    const p = "pqrw".indexOf(ch);
    if (p >= 0) g.drawImage(pa.pads[p], X(cx), Y(cy), TILE, TILE);
    if (isWall(ch)) { const mk = wallMask(cx, cy), v = hash(cx, cy, 9) > 0.5 ? 1 : 0; stamp(g, cached(pa, `foot${mk}.${v}`, () => railFooting(mk, v)), X(cx), Y(cy)); }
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
  const penNear = (cx: number, cy: number) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const c = at(cx + dx, cy + dy); if (c === "[") return 0; if (c === "]") return 1; } return -1; };
  for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) {
    const ch = at(cx, cy);
    if (!isWall(ch)) continue;
    const mk = wallMask(cx, cy), pn = ch === "#" ? penNear(cx, cy) : -1;
    const kind: RailKind = ch === "%" ? "bounce" : pn >= 0 ? (`pen${pn}` as RailKind) : "rail";
    const v = Math.floor(hash(cx, cy, 11) * 3);
    stamp(g, cached(pa, `rail.${kind}.${mk}.${v}`, () => railBody(mk, kind, v)), X(cx), Y(cy));
  }
  // ---- flag stands (pedestal + a dashed deck ring at the capture radius), the neutral stand, switch bases
  const stand = (sx: number, sy: number) => {
    const s = pa.pedestal.width / PS;
    g.drawImage(pa.pedestal, sx / sc - s / 2, sy / sc - s / 2, s, s);
  };
  m.stands.forEach(([sx, sy]) => stand(sx, sy));
  if (m.neutral) stand(m.neutral[0], m.neutral[1]);
  for (let cy = y0; cy < y1; cy++) for (let cx = x0; cx < x1; cx++) if (at(cx, cy) === "*") { const s = pa.switchBase.width / PS; g.drawImage(pa.switchBase, X(cx) + TILE / 2 - s / 2, Y(cy) + TILE / 2 - s / 2, s, s); }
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
    const wx = (ix.switches[i] + 0.5) * tile, wy = (ix.switches[i + 1] + 0.5) * tile;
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
export function buildGalaxyLayers(g2: CanvasRenderingContext2D): GalaxyLayer[] {
  return GALAXY.map((l) => {
    const im = paintGalaxyLayer(l.kind, l.px, l.seed);
    let cv = toCanvas(im);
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
