// Chonk Sticks' wadeable ford (inventory plan step 3c, docs/art/chonk-sticks.md "River: a wadeable ford"): the numbers
// behind the shallow river and a chonk wading in it, free of canvas and WebGL so they can be tested. chonkWade.ts draws
// the effects, chonkOrcs.ts cuts the orcs at the water line, chonkArt.ts draws the ford's bed and water. Built behind
// BANK_SWITCH.rockless (live in plan step 4, when chonks may walk in the river).
//
// World units: MU = 45 per metre. The river flows down the screen (+y), as round the fountain (chonkFountainLogic).
import { FORD_DEPTH, FORD_RAMP, fordDepth, riverMud, waterEdge } from "./chonkArt";
import { orcHeight } from "./chonkOrcsLogic";
import { TAN } from "./chonkFountainLogic";

export const MU = 45;
/** The ford's depth mid-channel (m): knee-to-thigh on a chonk-0 orc (2.2 m tall). */
export const DEPTH_MAX = FORD_DEPTH;
/** How far in from the water's edge the bed slopes down to (nearly) full depth (units: ~1.5 m). */
export const RAMP = FORD_RAMP;
/** The wet-gravel shelf on the mud side of the waterline (units): where the gravel starts, no step or drop. */
export const SHELF = 0.3 * MU;

/** How far (units) the point (x, y) is inside the water, from the nearer ragged water edge (<= 0: on the mud or bank). */
export function intoWater(x: number, y: number, river: [number, number]): number {
  return Math.min(x - waterEdge(river, 0, y), waterEdge(river, 1, y) - x);
}

/** The water's depth (m) at depth-into-the-water d (units): 0 at the edge, rising smoothly over RAMP, then flat-ish (a
 *  last tenth of the depth over the next two ramps, so the middle isn't a dead plateau). Monotonic, continuous. */
export const depthAt = fordDepth;

/** The water's depth (m) at the map point (x, y): one function for the bed's colour, the water line and the effects. */
export function waterDepth(x: number, y: number, river: [number, number]): number {
  return depthAt(intoWater(x, y, river));
}

/** Where the water cuts an orc of chonk radius r standing in `depth` m of water: the clip height (units above its
 *  feet). The water is the same depth for every chonk, so a chonk-6 orc (twice as tall) is cut proportionally lower. A
 *  body lying in the water (the die clip) sits half under: the line drops to half the depth. 0 out of the water. */
export function waterLine(depth: number, r: number, lying = false): number {
  void r; // (kept: the line's share of the body is waterLine / orcHeight(r))
  return Math.max(0, depth) * MU * (lying ? 0.5 : 1);
}
/** The water line as a share of the orc's height (a chonk-6 orc wades lower on its body proportionally less). */
export const waterShare = (depth: number, r: number) => waterLine(depth, r) / orcHeight(r);
/** How much higher on screen the water surface at the line shows than the feet (the orcs' camera: height * TAN). */
export const surfaceLift = (line: number) => line * TAN;
/** The line eases toward its target (no pop entering or leaving, nor when a thrown chonk lands): per-second rate. */
export const LINE_RATE = 12;
export function easeLine(cur: number, target: number, dt: number): number {
  return cur + (target - cur) * Math.min(1, dt * LINE_RATE);
}

// ---------------------------------------------------------------- the current

/** The current's speed (units/s) at x: as the river's glints (chonkArt drawRiverFlow), slow at the edges, fastest
 *  mid-channel. Everything on the surface drifts downstream (+y) at this speed. */
export function flowSpeed(x: number, river: [number, number]): number {
  const [x0, x1] = river, mud = riverMud(x1 - x0), span = x1 - x0 - 1.2 * mud;
  const u = Math.min(1, Math.max(0, (x - x0 - 0.6 * mud) / span)), lane = 1 - Math.abs(u - 0.5) * 2;
  return 25 + 40 * lane;
}

// ---------------------------------------------------------------- ripples (one pooled list: footfalls, idling, splashes)

/** One ring: made at (x, y) at t0 (ms), growing from r0 to r1 (units) over `life` s with peak alpha a. It stays where it
 *  was made in the world and drifts downstream with the current; it never follows the body. */
export type Ring = { x: number; y: number; t0: number; life: number; r0: number; r1: number; a: number; on: boolean };
/** A chonk's size factor for its rings and splashes (1 at chonk 0, ~1.35 at chonk 6). */
export const sizeK = (r: number) => Math.sqrt(Math.max(1, r) / 22);
/** A footfall's ring: ~1.5 m across at full size (x size), 0.8-1.2 s, fainter in the shallows. */
export const STEP_RING = { r1: 0.75 * MU, life: [0.8, 1.2] as const, a: 0.65 };
/** An idling chonk's slow small rings: one every IDLE_EVERY s. */
export const IDLE_EVERY = 1.5, IDLE_RING = { r1: 0.5 * MU, life: 1.4, a: 0.32 };
export function stepRing(x: number, y: number, r: number, depth: number, now: number, seed: number, idle = false): Omit<Ring, "on"> {
  const k = sizeK(r), shallow = Math.min(1, depth / 0.25);
  if (idle) return { x, y, t0: now, life: IDLE_RING.life, r0: 0.35 * r, r1: IDLE_RING.r1 * k, a: IDLE_RING.a * shallow };
  const life = STEP_RING.life[0] + (STEP_RING.life[1] - STEP_RING.life[0]) * frac(seed);
  return { x, y, t0: now, life, r0: 0.12 * r, r1: STEP_RING.r1 * k, a: STEP_RING.a * shallow };
}
/** A ring at `now` (ms): its centre (drifted downstream), radius and alpha; null when it's done (or not yet made). */
export function ringAt(g: Omit<Ring, "on">, now: number, river: [number, number]): { x: number; y: number; r: number; a: number } | null {
  const age = (now - g.t0) / 1000;
  if (age < 0 || age >= g.life) return null;
  const u = age / g.life, grow = 1 - (1 - u) * (1 - u); // fast at first, slowing (a real ring)
  return { x: g.x, y: g.y + flowSpeed(g.x, river) * age, r: g.r0 + (g.r1 - g.r0) * grow, a: g.a * (1 - u) ** 1.5 * Math.min(1, age / 0.08) };
}

// ---------------------------------------------------------------- footfalls

/** When each foot is planted in a looping clip: the time (s) of each foot's lowest point, from its heights sampled
 *  evenly over the clip (`heights[foot][i]` at i * len / n). Returns [time, foot] sorted by time. */
export function contactTimes(heights: number[][], len: number): [number, number][] {
  const out: [number, number][] = heights.map((hs, foot) => {
    let k = 0;
    for (let i = 1; i < hs.length; i++) if (hs[i] < hs[k]) k = i;
    return [(k * len) / hs.length, foot] as [number, number];
  });
  return out.sort((a, b) => a[0] - b[0]);
}
/** The contacts crossed when a looping clip of length `len` went from time t0 to t1 (t1 < t0: it wrapped round), as
 *  indices into `contacts`. A step crossed exactly once makes exactly one ring. */
export function footfallsBetween(t0: number, t1: number, len: number, contacts: [number, number][]): number[] {
  const out: number[] = [];
  if (!(len > 0) || t0 === t1) return out;
  const wrap = t1 < t0;
  contacts.forEach(([t], i) => { if (wrap ? t > t0 || t <= t1 : t > t0 && t <= t1) out.push(i); });
  return out;
}
/** Where a footfall's ring starts: beside the chonk's centre on the foot's side (0 left, 1 right) of its heading `a`. */
export function footAt(x: number, y: number, a: number, r: number, foot: number): [number, number] {
  const s = foot ? 1 : -1, off = 0.12 * orcHeight(r);
  return [x - Math.sin(a) * off * s, y + Math.cos(a) * off * s];
}

// ---------------------------------------------------------------- splashes

/** A chonk's speed (units/s) above which arriving in the water splashes: faster than its run (a drag, a throw, a
 *  grapple pull). */
export const fastFor = (r: number) => 2.2 * orcHeight(r);
/** Did this chonk just land in the water hard? Entering the water fast, landing from the air in it, a drag ending in
 *  it, or a fast move stopping dead in it (a grapple pull's end). */
export function arrived(p: { wet: boolean; air: boolean; dragged: boolean; speed: number }, c: { wet: boolean; air: boolean; dragged: boolean; speed: number }, r: number): boolean {
  if (!c.wet || c.air) return false;
  const fast = fastFor(r);
  return (!p.wet && p.speed > fast) || p.air || (p.dragged && !c.dragged) || (p.speed > fast && c.speed < 0.4 * fast);
}
/** A splash's size by chonk radius: droplets in the crown, the crown's reach and the foam burst's radius (units), its
 *  life (0.4-0.6 s), the ring's size, the droplets' upward speed and size. Linear in the chonk's size (a chonk-6, ~1.8x
 *  the radius, splashes clearly bigger) and readable at 1280x720 (a chonk-0's foam ~0.6 m, its crown ~1 m out). */
export function splashSize(r: number) {
  const z = Math.max(1, r / 22);
  return { drops: Math.round(Math.min(20, 11 + 5 * (z - 1))), reach: 0.95 * MU * z, foam: 0.7 * r + 12, life: Math.min(0.6, 0.45 + 0.18 * (z - 1)),
    ring: 1.3 * MU * z, up: 175 * Math.sqrt(z), drop: 2.2 + 0.8 * z };
}
/** Droplets thrown up by one footfall in the water: 3-5 (a seeded pick), more in deeper water. */
export const stepDrops = (seed: number, depth: number) => (depth < 0.15 ? 3 : 3 + Math.floor(frac(seed + 0.37) * 2.999));

// ---------------------------------------------------------------- the wake

/** A wake trail point: where the chonk was (world), when (ms) and how fast it went there (speedK). The trail is the path
 *  it actually took; each point fades on its own, so the wake fades out behind a chonk that stopped. */
export type TrailPt = { x: number; y: number; t: number; k: number };
/** A new trail point every TRAIL_STEP units moved; at most TRAIL_N kept; each lives WAKE_LIFE s (longer with speed). */
export const TRAIL_STEP = 9, TRAIL_N = 10, WAKE_LIFE = 1.1;
/** How fast the chonk goes, 0 (still) to 1 (a run): the wake's and bow wave's length and strength. */
export const speedK = (speed: number, r: number) => Math.min(1, speed / (1.6 * orcHeight(r)));
/** One wake arm's point for trail point p (side s = -1 / +1) at `now`: out from the path by the body's half width and
 *  spreading with age (a V), pushed downstream by the current; alpha fading with age, stronger with speed (the speed the
 *  chonk had at p, p.k). `dir` is the path's direction at p (unit). Scales with the chonk (r). Null once faded. */
export function wakeArm(p: TrailPt, dir: [number, number], s: number, r: number, now: number, river: [number, number]): [number, number, number] | null {
  const k = p.k, age = (now - p.t) / 1000, life = WAKE_LIFE * (0.5 + 0.5 * k);
  if (age < 0 || age >= life || k <= 0.02) return null;
  const u = age / life, out = 0.4 * r + (6 + 30 * k) * sizeK(r) * age;
  return [p.x - dir[1] * out * s, p.y + dir[0] * out * s + flowSpeed(p.x, river) * age, 0.55 * k * (1 - u) ** 1.2];
}
/** The bow wave: a pale crescent of piled-up water in front of a moving chonk. Its radius (units, round the body's
 *  centre), half-angle (rad), line width and alpha grow with speed (k) and the chonk's size; nothing when still. */
export function bowWave(k: number, r: number): { rad: number; half: number; w: number; a: number } | null {
  if (k < 0.05) return null;
  return { rad: 0.5 * r + 4 + 4 * k * sizeK(r), half: 0.6 + 0.45 * k, w: (1.5 + 2.5 * k) * sizeK(r), a: 0.25 + 0.5 * k };
}

const frac = (s: number) => { const v = Math.sin(s * 127.1) * 43758.5453; return v - Math.floor(v); };
