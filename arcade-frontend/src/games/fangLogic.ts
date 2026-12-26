// Of Fire and Fang, the client's pure logic (docs/arcade/of-fire-and-fang.md, plan v1 step 4b; no three.js, tested):
// unit rows, the client clock that follows the server (cto N3), the HUD clock text, WASD to a map-north move, the
// per-side look by phase (owner 2026-12-17: vampires see at night "basically as good as day light", humans need
// light), and the shadow camera's box around the player.
import type { BuildingRow } from "./fangVillage";
import { LIGHT_KEYS, type LightKey } from "../art/fangLogic";
import { EDGE_S, EL_MIN, T_DETECT, clockAt, factor, moonAt, sunAt, sunScene, type Phase } from "./fangSun";

/** sha256(fangMap.json)[:16]: the view's map_hash must equal it (N2; fangMap.test.ts hashes the file, test_fang.py pins it). */
export const FANG_MAP_HASH = "61189a72f1fd1c75";

export const HUMANS = 0, VAMPIRES = 1;
export const KIND = { hero: 0, vampire: 1, villager: 2, creature: 3, stag: 4, hind: 5, soldier: 6, bear: 7, boar: 8, wolf: 9 } as const;
export const STATE = { idle: 0, moving: 1, grazing: 3, dead: 4,
  repairing: 5, tearing: 6 /* RP: a villager mending; a vampire breaking a gate's bar or a brazier */, building: 7, shooting: 8, attacking: 9, forging: 25 /* VS: the smith at the anvil */,
  // step 6 (fang_vampire): a vampire feeding / dragging a body / covering it / asleep in its nest; a body drained, sinking
  feeding: 30, dragging: 31, covering: 32, sleeping: 33, drained: 35, sinking: 36, sinkingDrained: 37,
  ritual: 34 /* step 8: a vampire channelling the ritual */,
  // N15 W4 (fang_vampire WING_STATES): a vampire's wing strike / sweep, its wing guard turning a blow (left / right wing)
  wingStrike: 40, wingSweep: 41, wingGuardL: 42, wingGuardR: 43 } as const;
/** A body's row (dead, drained or sinking under a hide): it lies in its die end pose. */
export const isBody = (state: number) => state === STATE.dead || state === STATE.drained || state === STATE.sinking || state === STATE.sinkingDrained;
/** A body that wears the drained (pale) look: fed on, lying or sinking (verifier round 3: never a never-fed body). */
export const isDrained = (state: number) => state === STATE.drained || state === STATE.sinkingDrained;
/** A body sinking under a hide (fed on or not). */
export const isSinking = (state: number) => state === STATE.sinking || state === STATE.sinkingDrained;
/** The loads a worker carries (state 10 + k): the worker clips carry_<load> (art 5.7). */
export const LOADS = ["wood", "stone", "water", "berries", "meat"] as const;
/** The soldier's shoot clip (art 5.7, round 2): 2.07 s long, nocked at 0.60 s, the arrow leaves the string 1.43 s in (the server holds state 8
 *  for the clip and spawns the arrow at the loose; fx "arrow" carries the wait as `lo`). */
export const SOLDIER_LOOSE = 1.43, SHOOT_CLIP_S = 2.07;
/** Clips played once (then held / handed back to the state's clip); the rest loop. */
export const ONE_SHOT = new Set(["attack", "shoot", "hit", "die", "hide-release"]); // F6: the drop's let-go, once
/** Step 5 states (fang_village): 10 + k carrying load k, 20 + k working node k (k: 0 wood, 1 stone, 2 water, 3 berries). */
export const CARRYING = 10, WORKING = 20;
/** One unit row in the view: [uid, kind, x*10, y*10, angle (deg, ccw from east), state, hp%]. */
export const ROW = 7;

/** `kind` is the unit's kind (a soldier is KIND.soldier whatever it carries); `code` the row's raw row[1] (N17: a
 *  soldier's weapon rides in it) and `w` the soldier's weapon. */
export interface UnitRow { uid: number; kind: number; x: number; y: number; a: number; state: number; hp: number; code?: number; w?: Weapon }

/** N17 soldier weapons: one each. On the wire the weapon is the row's kind code (6 = bow, today's soldier code,
 *  10 sword, 11 axe, 12 pike; 7-9 are the creature species), so a row stays 7 ints (cto WN1). */
export type Weapon = "bow" | "sword" | "axe" | "pike";
export const WEAPONS: readonly Weapon[] = ["bow", "sword", "axe", "pike"];
export const WEAPON_CODE: Record<Weapon, number> = { bow: 6, sword: 10, axe: 11, pike: 12 };
const CODE_WEAPON = new Map<number, Weapon>(WEAPONS.map((w) => [WEAPON_CODE[w], w]));
/** N15 (fang_vampire VAMPIRE_S3_CODE): a vampire at level 7-8 wears the winged S3 look; its row's kind code is 13. */
export const VAMPIRE_S3_CODE = 13;
/** The weapon a row's kind code carries (null: not a soldier). */
export const weaponOf = (code: number): Weapon | null => CODE_WEAPON.get(code) ?? null;
/** Is this kind code a soldier (6 or 10-12)? */
export const isSoldier = (code: number) => CODE_WEAPON.has(code);
/** The server's blow timing per weapon (fang_village.WEAPONS; seconds x f): `every` between blows, `first` from
 *  engaging to the first blow (the bow: its loose), `reach` in metres. The attack clip plays over `every` (F2b CA6);
 *  vitest reads the server's table and checks these are equal. */
export const WEAPON_TIMING: Record<Weapon, { every: number; first: number; reach: number; window: number }> = {
  bow: { every: 2.0, first: 1.43, reach: 25.0, window: 2.07 },
  sword: { every: 1.0, first: 1.0, reach: 2.0, window: 0.6 },
  axe: { every: 2.0, first: 2.0, reach: 2.0, window: 1.2 },
  pike: { every: 1.0, first: 1.0, reach: 3.0, window: 0.6 },
};

/** A row's unit kind from its kind code: soldiers of every weapon, the vampire at either look stage. */
export const kindOf = (code: number): number => (CODE_WEAPON.has(code) ? KIND.soldier : code === VAMPIRE_S3_CODE ? KIND.vampire : code);

/** The view's flat rows as units (metres). */
export function unitRows(flat: readonly number[] | undefined): UnitRow[] {
  const out: UnitRow[] = [];
  if (!flat) return out;
  for (let i = 0; i + ROW <= flat.length; i += ROW) {
    const code = flat[i + 1], w = weaponOf(code);
    const u: UnitRow = { uid: flat[i], kind: kindOf(code), x: flat[i + 2] / 10, y: flat[i + 3] / 10, a: flat[i + 4], state: flat[i + 5], hp: flat[i + 6] };
    if (w) { u.code = code; u.w = w; } else if (code === VAMPIRE_S3_CODE) u.code = code; // N15: the S3 look
    out.push(u);
  }
  return out;
}

/** A follower whose row isn't sent (UD1: out of earshot, or an older view of it): what the page knows of it by its kind code. */
export function farUnit(uid: number, code: number | undefined): { uid: number; kind: number; w?: Weapon } {
  const w = code === undefined ? null : weaponOf(code);
  return { uid, kind: code === undefined ? KIND.villager : kindOf(code), ...(w ? { w } : {}) };
}

/** The vampire's act keys (art 6.4, never on WASD): X strikes (both sides), F feeds, H takes a body then covers it
 *  (N16), V drops it, N picks the nest here; step 8: E the ritual (night), C steers your creatures (day); N15 W4: Q the
 *  wing strike, G the wing sweep (L7+; a human's Q / G are Ring / Gather, handled first for a living human). */
export const ACT_KEYS: Record<string, "strike" | "feed" | "hide" | "nest" | "ritual" | "beasts" | "drop" | "wing" | "sweep" | "sabotage"> = {
  x: "strike", f: "feed", h: "hide", n: "nest", e: "ritual", c: "beasts", v: "drop", q: "wing", g: "sweep", b: "sabotage",
};

/** Units between two views: the same uid glides (the angle the short way round); a new one stands where it appeared. */
export function blendUnits(a: UnitRow[], b: UnitRow[], t: number): UnitRow[] {
  const prev = new Map(a.map((u) => [u.uid, u]));
  return b.map((u) => {
    const p = prev.get(u.uid);
    if (!p || (isBody(u.state) && !isBody(p.state))) return u; // a fresh fall stands where it fell; a dragged body glides
    const da = ((u.a - p.a + 540) % 360) - 180;
    return { ...u, x: p.x + (u.x - p.x) * t, y: p.y + (u.y - p.y) * t, a: p.a + da * t };
  });
}

/** Map metres (x east, y north) to scene axes (x east, y up, z south). */
/** Map (x, y) to scene (x, z). With `out` (a frame path's scratch pair) it is filled and returned: no allocation. */
export function toScene(x: number, y: number, out?: [number, number]): [number, number] {
  if (!out) return [x, -y];
  out[0] = x; out[1] = -y;
  return out;
}
/** A unit's facing (map degrees, ccw from east) as a three.js rotation.y for a model facing +z. */
export const yawOf = (a: number) => { const r = (a * Math.PI) / 180; return Math.atan2(Math.cos(r), -Math.sin(r)); };

/** WASD / arrows to the server's move ({dx, dy}, map north = +y). WASD is movement only. */
export function moveIntent(keys: Set<string>): { dx: number; dy: number } {
  let x = 0, y = 0;
  if (keys.has("a") || keys.has("arrowleft")) x -= 1;
  if (keys.has("d") || keys.has("arrowright")) x += 1;
  if (keys.has("w") || keys.has("arrowup")) y += 1;
  if (keys.has("s") || keys.has("arrowdown")) y -= 1;
  const n = Math.hypot(x, y) || 1;
  return { dx: x / n, dy: y / n };
}

/**
 * The match clock between views (N3): the server's `clock` (match seconds) runs on locally at real time, nudged back
 * toward each new view, snapped after a stall or a big gap; it never runs more than MAX_AHEAD past the last view.
 */
export class ClientClock {
  static MAX_AHEAD = 1.0;
  private base = 0;
  private at = 0;
  private last = 0;
  private seen = false;
  sync(serverT: number, now: number) {
    if (!this.seen) { this.base = serverT; this.at = now; this.last = serverT; this.seen = true; return; }
    const mine = this.t(now);
    const off = serverT - mine;
    this.base = Math.abs(off) > 0.5 ? serverT : mine + off * 0.2;
    this.at = now;
    this.last = serverT;
  }
  t(now: number): number {
    if (!this.seen) return 0;
    return Math.min(this.base + Math.max(0, now - this.at) / 1000, this.last + ClientClock.MAX_AHEAD);
  }
}

const PHASE_NAME: Record<Phase, string> = { dawn: "Dawn", day: "Day", dusk: "Dusk", night: "Night" };
const NEXT: Record<Phase, string> = { dawn: "day", day: "dusk", dusk: "night", night: "dawn" };
export const mmss = (s: number) => { const v = Math.max(0, Math.ceil(s)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, "0")}`; };

/** The top bar's clock: "Day 2 · Dusk 0:17" (phase and the time left in it); the title says what comes next. */
export function hudClock(t: number, speed: string) {
  const [phase, left, day] = clockAt(t, speed);
  const night = phase === "night" || phase === "dusk";
  return {
    key: "clock", icon: "", night, day, short: mmss(left), value: `Day ${day} · ${PHASE_NAME[phase]} ${mmss(left)}`,
    title: `${PHASE_NAME[phase]} of day ${day}: ${NEXT[phase]} in ${mmss(left)} (${speed} days)`,
  };
}

/** The one game-wide message when the light turns (fx "phase"): the HUD message line, never over the play view. Night
 *  and dawn each say theirs; dawn's replaces the night line the moment the sky turns (verifier 6a). */
/** fx "phase" in the top bar's message slot, 200 px wide at 1280: at most 24 characters or it is cut off. */
export function phaseLine(p: string, side: number): { text: string; kind: "warn" | "good" | "normal" } | null {
  if (p === "night") return side === VAMPIRES ? { text: "Night: hunt", kind: "good" } : { text: "Night: stay in the light", kind: "warn" };
  if (p === "dawn") return side === VAMPIRES ? { text: "Dawn: back to your nest", kind: "warn" } : { text: "Dawn: the vampires hide", kind: "good" };
  return null;
}

// ---------------------------------------------------------------------------------------------------- the look
/**
 * Night by side (owner 2026-12-17): humans get the dark night key and must make light (torch pools); vampires see
 * at night "basically as good as day light", stylised: a near-day key under a cold night-vision grade (`grade`).
 */
export interface NightLook { key: LightKey; grade: number }
/** The humans' night against the Terrain page's night key: moon x moon, sky fill x fill (art review 4b). */
export const HUMAN_NIGHT = { moon: 0.45, fill: 0.6 };
function dimNight(k: LightKey): LightKey {
  return { ...k, sun: { ...k.sun, intensity: k.sun.intensity * HUMAN_NIGHT.moon }, hemi: { ...k.hemi, intensity: k.hemi.intensity * HUMAN_NIGHT.fill } };
}
export const NIGHT_LOOK: Record<number, NightLook> = {
  // art review 4b: the humans' open meadow away from torches reads 0.08-0.16 (the Terrain night key reads ~0.21): the
  // moon and sky fill are dimmed (HUMAN_NIGHT); torches are their own lights, so the pools keep their ~0.53
  [HUMANS]: { key: dimNight(LIGHT_KEYS.night), grade: 0 },
  [VAMPIRES]: {
    // art brief 1.4b: a cold silver-blue "moon-day": highlights #c9d6ff, shade #1e2740, sky #28324c -> #4a5878, fog
    // far (80-280 m); open meadow 0.19-0.22 on screen = 55-75% of day (NV.groundVsDay, on-screen share = linear share
    // ^ NV.screenGamma, fitted on bench shots: 0.725 -> 0.75, 0.38 -> 0.43); moon shade >= 0.10 (art review 4b r2:
    // 0.275 read as an overcast afternoon; sky fill raised against the moon so the shade keeps its 0.10)
    key: {
      sun: { color: "#c9d6ff", intensity: 0.57, elevation: 35, azimuth: 180 },
      hemi: { sky: "#8ea2c8", ground: "#1e2740", intensity: 0.315 },
      fog: { color: "#3a4560", near: 80, far: 280 },
      sky: { zenith: "#28324c", horizon: "#4a5878" },
      torches: true,
      exposure: 1.25,
      ambient: 1.4,
    },
    grade: 1,
  },
};

/** The night-vision grade (art 1.4b), applied by the scene's grade pass (fangScene GRADE_FRAG mirrors `nvGrade`):
 *  albedo saturation to 35-45% of day, a cold tint, a slight vignette (corners -10%); bright warm light (the torch
 *  pools, hue 25-40 degrees) keeps its colour: the only saturated warm thing on screen. */
export const NV = { saturation: 0.4, tint: [0.88, 0.95, 1.12] as [number, number, number], vignette: 0.1, warmLum: [0.3, 0.5] as [number, number], warmHue: [15, 50] as [number, number], groundVsDay: [0.55, 0.75] as [number, number], screenGamma: 0.86 };
const lumOf = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Hue in degrees of an rgb (0..1). */
export function hueOf([r, g, b]: number[]): number {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d <= 1e-9) return 0;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
/** How much of a pixel is protected warm light (0..1): bright and orange (torch pools), not autumn leaves in moonlight. */
export function warmth(c: number[]): number {
  const h = hueOf(c), mx = Math.max(...c), sat = mx > 0 ? (mx - Math.min(...c)) / mx : 0;
  const inHue = smooth(NV.warmHue[0] - 8, NV.warmHue[0], h) * (1 - smooth(NV.warmHue[1], NV.warmHue[1] + 8, h));
  return inHue * smooth(NV.warmLum[0], NV.warmLum[1], lumOf(c)) * smooth(0.25, 0.45, sat);
}
/** One pixel through the grade at strength k (0..1): the shader's maths (sRGB-ish display values). */
export function nvGrade(c: number[], k: number): number[] {
  const l = lumOf(c), keep = warmth(c);
  const sat = 1 - (1 - NV.saturation) * k * (1 - keep);
  const tinted = c.map((v, i) => { const grey = l + (v - l) * sat; return grey * (1 + (NV.tint[i] - 1) * k * (1 - keep)); });
  const l2 = lumOf(tinted) || 1;
  return tinted.map((v) => v * (l / l2 || 1)); // the grade keeps each pixel's brightness
}

/** Torch pools by side (art 1.4b; step 6a: both end at the light's range R, where the server's pool 1 - 0.6 (d/R)^2
 *  reaches T_DETECT, so the drawn edge is the detection edge, N13): the vampire view gets a firmer edge (falloff from ~80% to ~20% over the outer
 *  quarter) so it can see where the lit ground ends; the human view keeps the soft pool. three.js point light:
 *  distance `reach` x TORCH.range, decay `decay`. */
// Vampire pools (art review 4b r2): decay -1.1 grows with distance as fast as the ground's cos(incidence) shrinks, so the
// ground under the torch is flat to ~0.6 of the radius and then falls 80% -> 20% over ~0.27 of it (three.js's cutoff
// window); any steeper and a bright ring appears (poolGround). Centre 0.71 on screen at gain 0.155.
export const POOL: Record<number, { reach: number; decay: number; gain: number }> = { [HUMANS]: { reach: 1.0, decay: 2, gain: 1 }, [VAMPIRES]: { reach: 1.0, decay: -1.1, gain: 0.155 } };
/** three.js's point-light falloff at d metres (the same formula as the shader's getDistanceAttenuation), 1 at d = 1. */
export function poolFalloff(side: number, d: number, range: number): number {
  const p = POOL[side] ?? POOL[HUMANS], cutoff = p.reach * range;
  const win = Math.max(0, 1 - (d / cutoff) ** 4) ** 2;
  return (p.decay !== 0 ? Math.max(d, 1) ** -p.decay : 1) * win; // shader: 1 / max(d ^ decay, 0.01)
}

/** The light a torch pool puts on flat ground r metres from the torch's foot (flame `h` m up): poolFalloff along the
 *  ray times the cosine of incidence. */
export function poolGround(side: number, r: number, range: number, h: number): number {
  const d = Math.hypot(r, h);
  return poolFalloff(side, d, range) * (h / d);
}

/** Own vampire while hidden from humans (art 1.4b): drawn darker and cooler, blended over 0.3 s; the shader does
 *  luminance x lum, saturation x sat and a soft fresnel darkening at the rim (no glow, no outline). */
export const HIDE = { lum: 0.6, sat: 0.5, blendS: 0.3 };
/** The blend toward hidden (1) or exposed (0) after dt seconds: linear, HIDE.blendS for the whole way. */
export const hideStep = (cur: number, target: number, dt: number) => { const step = dt / HIDE.blendS; return target > cur ? Math.min(target, cur + step) : Math.max(target, cur - step); };
/** One albedo through the hidden look at blend h (the shader's maths, before the rim). */
export function hiddenColor(c: number[], h: number): number[] {
  const l = lumOf(c), sat = 1 - (1 - HIDE.sat) * h, k = 1 - (1 - HIDE.lum) * h;
  return c.map((v, i) => (l + (v - l) * sat) * k * (1 + 0.08 * h * (i === 2 ? 1 : i === 0 ? -1 : 0)));
}

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const toHex = (v: number[]) => "#" + v.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("");
export const mixHex = (a: string, b: string, t: number) => { const x = hex(a), y = hex(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Two light keys blended: colours in sRGB; the amounts of light (sun and sky, as luminance x intensity) and the exposure
 * geometrically, so a dark-and-bright key pair (Dusk: strong sun, little sky, high exposure; Night: much sky, low
 * exposure) passes without a mid-blend flash (brief 1.4a values, 2026-12-17). Torches from the side nearer night.
 */
export function mixKey(a: LightKey, b: LightKey, t: number): LightKey {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const geo = (x: number, y: number) => (x > 0 && y > 0 ? x * (y / x) ** t : mix(x, y, t));
  const sunColor = mixHex(a.sun.color, b.sun.color, t), skyColor = mixHex(a.hemi.sky, b.hemi.sky, t);
  const hemiI = mix(a.hemi.intensity, b.hemi.intensity, t);
  const sunI = geo(lum(a.sun.color) * a.sun.intensity, lum(b.sun.color) * b.sun.intensity) / (lum(sunColor) || 1);
  const sky = geo(lum(a.hemi.sky) * a.hemi.intensity * a.ambient, lum(b.hemi.sky) * b.hemi.intensity * b.ambient);
  return {
    sun: { color: sunColor, intensity: sunI, elevation: mix(a.sun.elevation, b.sun.elevation, t), azimuth: mix(a.sun.azimuth, b.sun.azimuth, t) },
    hemi: { sky: skyColor, ground: mixHex(a.hemi.ground, b.hemi.ground, t), intensity: hemiI },
    fog: { color: mixHex(a.fog.color, b.fog.color, t), near: mix(a.fog.near, b.fog.near, t), far: mix(a.fog.far, b.fog.far, t) },
    sky: { zenith: mixHex(a.sky.zenith, b.sky.zenith, t), horizon: mixHex(a.sky.horizon, b.sky.horizon, t) },
    torches: t < 0.5 ? a.torches : b.torches,
    exposure: geo(a.exposure, b.exposure),
    ambient: sky / ((lum(skyColor) * hemiI) || 1),
  };
}

export interface Look { key: LightKey; dir: [number, number, number]; night: number; grade: number; torches: boolean }

/**
 * The light at match time t for one side: Day's key with the moving sun (fangSun, the server's sun); dusk fades
 * day -> dusk -> night over the edge, dawn the other way; `night` is how far into the night key (0..1). The
 * directional light points along the server's sun whenever it is up and along the moon only at night (SH7).
 */
export function lookAt(t: number, speed: string, side: number): Look {
  const [phase, left] = clockAt(t, speed);
  const edge = EDGE_S * factor(speed);
  const nl = NIGHT_LOOK[side] ?? NIGHT_LOOK[HUMANS];
  const p = phase === "dawn" || phase === "dusk" ? Math.min(1, Math.max(0, 1 - left / edge)) : 0;
  let key: LightKey, night: number;
  if (phase === "day") { key = LIGHT_KEYS.day; night = 0; }
  else if (phase === "night") { key = nl.key; night = 1; }
  else if (phase === "dusk") { key = p < 0.5 ? mixKey(LIGHT_KEYS.day, LIGHT_KEYS.dusk, p * 2) : mixKey(LIGHT_KEYS.dusk, nl.key, p * 2 - 1); night = Math.max(0, p * 2 - 1); }
  else { key = p < 0.5 ? mixKey(nl.key, LIGHT_KEYS.dawn, p * 2) : mixKey(LIGHT_KEYS.dawn, LIGHT_KEYS.day, p * 2 - 1); night = Math.max(0, 1 - p * 2); } // dawn: its own cold-pink key (brief 1.4)
  const [az, el] = sunAt(t, speed);
  // the moon (SH1/SH6): its own path over the night; at dusk the light swings to where it rises, at dawn from where it sets
  const [maz, mel] = phase === "night" ? moonAt(t, speed) : phase === "dusk" ? [90, EL_MIN] : [270, EL_MIN];
  // SH7 (verifier 6a): the shadow-casting light IS the server sun while it is up (dawn and dusk included), so drawn
  // shadows and server shade agree at every t; the night blend changes colour and intensity only, never direction
  const d = el > 0 ? sunScene(az, el) : sunScene(maz, mel);
  const n = Math.hypot(d[0], d[1], d[2]) || 1;
  if (night > 0) key = moonKey(key, mel, night);
  const dir: [number, number, number] = [d[0] / n, d[1] / n, d[2] / n];
  if (side === VAMPIRES) key = vampireFloor(key, (Math.asin(Math.max(-1, Math.min(1, dir[1]))) * 180) / Math.PI);
  return { key, dir, night, grade: nl.grade * night, torches: phase !== "day" };
}

// ------------------------------------------------------------------------- art 5.6: the vampire at dawn and dusk
/**
 * The screen model (art review 4b fits): open ground on screen = dayGround x (light / day light) ^ NV.screenGamma,
 * the light taken at the real sun or moon elevation (the directional light follows the real one, not the key's).
 * dayGround 0.35: the vampires' night meadow (share 0.58) lands at 0.20 (brief 0.19-0.22), the humans' at 0.11.
 */
export const SCREEN = { dayGround: 0.35, groundAlbedo: 0.2, vampAlbedo: 0.16 };
/** Art 5.6 targets in the vampire view: open ground >= 0.12 and shade >= 0.06 in every phase, own vampire >= 0.05
 *  off the ground, the hidden edge a cool moon-rim adding <= 0.08 at grazing angles. */
export const VAMP_FLOOR = { ground: 0.12, shade: 0.06, sep: 0.05, rim: 0.08, rimColor: "#c9d6ff" };
/** The light on open ground (sun at elevation `el` + sky) and in shade (sky only), times exposure. */
export function lightAt(k: LightKey, el: number): { open: number; shade: number } {
  const sun = lum(k.sun.color) * k.sun.intensity * 2.8 * Math.max(0, Math.sin((el * Math.PI) / 180));
  const sky = lum(k.hemi.sky) * k.hemi.intensity * 4.0 * k.ambient;
  return { open: (sun + sky) * k.exposure, shade: sky * k.exposure };
}
/** The day key the screen model was fitted on (art review 4b, noon meadow 0.35 on screen): art 20 raised the noon
 *  sun and sky fill (meadow ~0.48 textured), but the night and dawn targets are absolute screen values, so the model
 *  keeps its fit and the brighter noon simply reads brighter (onScreen(day) ~0.43). */
export const DAY_4B: LightKey = { ...LIGHT_KEYS.day, sun: { ...LIGHT_KEYS.day.sun, color: "#fff1dc", intensity: 1.0 }, hemi: { ...LIGHT_KEYS.day.hemi, sky: "#b8c4cf", intensity: 0.45 } };
const DAY_LIGHT = () => brightness(DAY_4B);
export const onScreen = (light: number) => SCREEN.dayGround * Math.max(0, light / DAY_LIGHT()) ** NV.screenGamma;
/** The vampires' eyes adapt (art 5.6 fix 3): the exposure rises just enough that open ground stays >= 0.12 and shade
 *  >= 0.06 on screen, so the night-vision grade fading out over dawn never leaves a dark dip. Never lowers it. */
export function vampireFloor(k: LightKey, el: number): LightKey {
  const l = lightAt(k, el);
  const need = (target: number, have: number) => (have > 0 ? (target / SCREEN.dayGround) ** (1 / NV.screenGamma) * DAY_LIGHT() / have : 1);
  const s = Math.max(1, need(VAMP_FLOOR.ground, l.open), need(VAMP_FLOOR.shade, l.shade));
  return s > 1 ? { ...k, exposure: k.exposure * s } : k;
}
/**
 * The hidden look's darkening this frame (art 5.6 fix 1): x HIDE.lum, unless that would sink the vampire into the
 * shade it hides in (within VAMP_FLOOR.sep of it); then it darkens only as far as keeps the gap, lifting toward its
 * unhidden self (never brighter). Where even that can't, the moon-rim edge (+ <= 0.08) carries the separation.
 */
export function hideDarken(k: LightKey): number {
  const g = onScreen(lightAt(k, 0).shade), v = (g * SCREEN.vampAlbedo) / SCREEN.groundAlbedo;
  if (Math.abs(v * HIDE.lum - g) >= VAMP_FLOOR.sep || v <= 0) return HIDE.lum;
  return Math.min(1, (g + VAMP_FLOOR.sep) / v);
}
/** The own vampire against the shade it hides in: the body's and the rim edge's gap to the ground (screen units). */
export function vampSeparation(k: LightKey): { body: number; edge: number } {
  const g = onScreen(lightAt(k, 0).shade), v = ((g * SCREEN.vampAlbedo) / SCREEN.groundAlbedo) * hideDarken(k);
  return { body: Math.abs(v - g), edge: Math.abs(v + VAMP_FLOOR.rim - g) };
}

/** The night keys were solved for the moon at the key's elevation; the real moon (moonAt) is often lower, so the
 *  light takes the real elevation (shadows lengthen) and keeps the ground's light (intensity x sin(key) / sin(el),
 *  at most x 2.5). `w` blends it in with the night. */
export function moonKey(k: LightKey, el: number, w = 1): LightKey {
  const ref = k.sun.elevation;
  const r = Math.sin((ref * Math.PI) / 180) / Math.sin((Math.max(el, 1) * Math.PI) / 180);
  const s = 1 + (Math.min(2.5, r) - 1) * w;
  return { ...k, sun: { ...k.sun, intensity: k.sun.intensity * s, elevation: ref + (el - ref) * w } };
}

const lum = (c: string) => { const [r, g, b] = hex(c).map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** How bright a key lights open ground (the renderer's units: sun SUN_UNITS, sky HEMI_UNITS x ambient, then the
 *  exposure): the night-vision test's measure. */
export function brightness(k: LightKey): number {
  const sun = lum(k.sun.color) * k.sun.intensity * 2.8 * Math.max(0, Math.sin((k.sun.elevation * Math.PI) / 180));
  const sky = lum(k.hemi.sky) * k.hemi.intensity * 4.0 * k.ambient;
  return (sun + sky) * k.exposure;
}

// ------------------------------------------------------------------------------------------------- shadows
/** The sun's shadow camera: an orthographic box this many metres either side of the player (<= 80 m across, cto L1),
 *  a SHADOW_MAP texel map; it moves with the player in whole texels, so shadow edges never crawl. */
export const SHADOW_HALF = 40;
export const SHADOW_MAP = 2048;
export const snapTexel = (v: number) => { const s = (SHADOW_HALF * 2) / SHADOW_MAP; return Math.round(v / s) * s; };
export const TEXEL = (SHADOW_HALF * 2) / SHADOW_MAP;
/** The tallest shadow caster's top above the ground under the player (m): a 1.25-scale spruce (21 m) + terrain rise. */
export const H_MAX = 24;
type V3 = [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
/** The shadow camera's axes for a light along `dir` (toward the light): right, up (three's lookAt basis). */
export function lightBasis(dir: V3): { right: V3; up: V3 } {
  const f = norm([-dir[0], -dir[1], -dir[2]]);
  let r: V3 = [-f[2], 0, f[0]]; // f x (0, 1, 0)
  if (Math.hypot(r[0], r[2]) < 1e-6) r = [1, 0, 0];
  r = norm(r);
  const u: V3 = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  return { right: r, up: norm(u) };
}
/**
 * cto SH9, the fitted shadow camera: an orthographic box SHADOW_HALF either side of the player across the light,
 * its centre snapped to whole texels in the light's own axes (no shimmer while the player moves), and placed back
 * toward the sun by the longest shadow's slant length L = H_MAX / sin(elevation) (+ margin), so a tall caster far
 * up-sun of the view (long dawn/dusk shadows) still lands in the map. `far` reaches the ground under the whole box.
 */
export function shadowFrame(dir: V3, focus: V3): { target: V3; pos: V3; near: number; far: number; reach: number } {
  const d = norm(dir), { right, up } = lightBasis(d);
  const a = dot(focus, right), b = dot(focus, up);
  const da = Math.round(a / TEXEL) * TEXEL - a, db = Math.round(b / TEXEL) * TEXEL - b;
  const target: V3 = [0, 1, 2].map((i) => focus[i] + da * right[i] + db * up[i]) as V3;
  const el = Math.asin(Math.max(-1, Math.min(1, d[1])));
  const reach = H_MAX / Math.sin(Math.max(el, (EL_MIN * Math.PI) / 180)) + 10;
  return { target, pos: [0, 1, 2].map((i) => target[i] + d[i] * reach) as V3, near: 1, far: reach + 2 * SHADOW_HALF + 40, reach };
}
/** cto SH9: the shadow map re-renders only when the box moved (>= 1 texel), the light turned >= 0.1 degree, or a
 *  caster changed (a building, an actor moving); otherwise last frame's map is reused. */
export class ShadowGate {
  private target: V3 | null = null;
  private dir: V3 = [0, 1, 0];
  private casters = -1;
  needs(f: { target: V3 }, dir: V3, casters: number): boolean {
    const moved = !this.target || Math.max(...[0, 1, 2].map((i) => Math.abs(f.target[i] - this.target![i]))) >= TEXEL * 0.5;
    const turned = Math.acos(Math.max(-1, Math.min(1, dot(norm(dir), this.dir)))) >= (0.1 * Math.PI) / 180;
    const changed = casters !== this.casters;
    if (!(moved || turned || changed)) return false;
    this.target = [...f.target] as V3; this.dir = norm(dir); this.casters = casters;
    return true;
  }
}

// ------------------------------------------------------------------------------------------------- the map
export interface HeightField { n: number; step: number; data: number[] }
/** fang_maps.ground: bilinear ground height (m) at map x, y over a world `world` metres wide (the one height model). */
export function groundAt(h: HeightField, world: number, x: number, y: number): number {
  const { n, step, data } = h;
  const sp = world / (n - 1);
  const fx = Math.min(Math.max(x / sp, 0), n - 1.000001), fy = Math.min(Math.max(y / sp, 0), n - 1.000001);
  const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
  const a = data[j * n + i], b = data[j * n + i + 1], c = data[(j + 1) * n + i], d = data[(j + 1) * n + i + 1];
  return step * (a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty);
}

/** The ground in CHUNKS x CHUNKS meshes (<= 16 draw calls, cto R1), each `cells` grid cells a side: [i0, j0, i1, j1]. */
export const CHUNKS = 4;
export function chunkRanges(n: number): [number, number, number, number][] {
  const cells = n - 1, out: [number, number, number, number][] = [];
  for (let cj = 0; cj < CHUNKS; cj++) for (let ci = 0; ci < CHUNKS; ci++) {
    out.push([Math.floor((ci * cells) / CHUNKS), Math.floor((cj * cells) / CHUNKS), Math.floor(((ci + 1) * cells) / CHUNKS), Math.floor(((cj + 1) * cells) / CHUNKS)]);
  }
  return out;
}

/** A tree's kind from its spot (deterministic, the brief's mix: spruce half, oak, birch). */
export function treeKind(x: number, y: number): "spruce" | "oak" | "birch" {
  const h = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
  return h < 0.5 ? "spruce" : h < 0.8 ? "oak" : "birch";
}

/** N15 W4: the wing states' clips (STATE.wingStrike.. in order; the shared animGraph WING_CLIPS). */
const WING_CLIP = ["wing-strike", "wing-sweep", "wing-guard-L", "wing-guard-R"] as const;
/** What a unit's model plays: idle, walking/running, grazing, dying (state from the row); step 5 (art 5.7): carry_<load>
 *  (a loaded walk per load), chop / mine / fill / pick at a node, butcher a kill, build at a site, shoot (soldiers),
 *  attack (state 9: a soldier's spear thrust, a worker's axe swing); N15 the vampire's wing clips (states 40-43). A
 *  model without a clip falls back (play()). */
export function clipFor(kind: number, state: number): string {
  if (isBody(state)) return "die";
  if (state === STATE.feeding) return "feed";
  if (state === STATE.dragging) return "hide-drag";
  if (state === STATE.covering) return "hide-cover";
  if (state === STATE.sleeping) return "sleep";
  if (state === STATE.ritual) return "ritual";
  if (state >= STATE.wingStrike && state <= STATE.wingGuardR) return WING_CLIP[state - STATE.wingStrike];
  if (state === STATE.grazing) return "graze";
  if (state === STATE.building) return "build";
  if (state === STATE.repairing) return "repair";
  if (state === STATE.tearing) return "tear";
  if (state === STATE.forging) return "smith";
  if (state === STATE.shooting) return "shoot";
  if (state === STATE.attacking) return "attack";
  if (state >= WORKING && state < WORKING + 5) return (["chop", "mine", "fill", "pick", "butcher"] as const)[state - WORKING];
  if (state >= CARRYING && state < CARRYING + 5) return `carry_${LOADS[state - CARRYING]}`;
  if (state === STATE.moving) return kind === KIND.hero || kind === KIND.villager || kind === KIND.vampire || kind === KIND.soldier ? "run" : "walk";
  return "idle";
}
/** A clip the model lacks: the nearest one it has (carry walks, work and shooting stand; never a T-pose). */
export const CLIP_FALLBACK: Record<string, string[]> = {
  graze: ["idle"], run: ["walk", "idle"], chop: ["strike", "attack", "idle"], mine: ["strike", "attack", "idle"],
  build: ["strike", "attack", "idle"], butcher: ["chop", "strike", "attack", "idle"], fill: ["idle"], pick: ["idle"], shoot: ["strike", "attack", "idle"],
  attack: ["strike", "idle"], hit: ["idle"], guard: ["idle"],
  repair: ["build", "idle"], smith: ["build", "idle"], tear: ["idle"], // RP: a body without the clip (never the claw strike)
  // step 6 vampire clips (art 6.1), wired by name: until the files land the existing fang-vampire clips stand in
  feed: ["idle"], "hide-drag": ["walk", "idle"], "hide-cover": ["idle"], sleep: ["idle"], burn: [],
  "hide-drag-hold": ["hide-drag", "idle"], "hide-release": ["idle"], // F6: until the art lands
  ritual: ["feed", "idle"], // step 8: until the artist's clip lands the vampire stands still (no stand-in glow, ever)
  // N15 W4: until W3b lands the wing clips the claw strike stands in for the wing attacks; the guard shows no flinch
  // (a turned blow does nothing: never the hit clip)
  "wing-strike": ["attack", "strike", "idle"], "wing-sweep": ["attack", "strike", "idle"], "wing-guard-L": ["idle"], "wing-guard-R": ["idle"],
  ...Object.fromEntries(LOADS.map((l) => [`carry_${l}`, ["carry", "walk", "run", "idle"]])),
};
export function clipOrFallback(has: (name: string) => boolean, name: string): string | null {
  if (has(name)) return name;
  for (const f of CLIP_FALLBACK[name] ?? ["idle"]) if (has(f)) return f;
  return null;
}

/** Model heights in metres (art brief 1.5; the Menagerie's entries). */
export const HEIGHT: Record<number, number> = { [KIND.hero]: 1.8, [KIND.villager]: 1.75, [KIND.soldier]: 1.8, [KIND.vampire]: 1.9, [KIND.stag]: 2.12, [KIND.hind]: 1.33, [KIND.bear]: 1.3, [KIND.boar]: 0.95, [KIND.wolf]: 0.85 }; // step 8: shoulder heights (the artist may tune)
/** The private-art model each kind wears, by name (art 5.1, 5.7): workers the Mixamo peasants (`fang-worker`, and
 *  `fang-worker-girl` for every other worker: modelName), soldiers `fang-soldier`. Until a file is in the art image
 *  the kind wears its FALLBACK chain (fang-hero in the village cloth at the end, never a grey box). */
export const MODEL: Record<number, string> = {
  [KIND.hero]: "fang-hero", [KIND.villager]: "fang-worker", [KIND.soldier]: "fang-soldier", [KIND.vampire]: "fang-vampire",
  [KIND.stag]: "red-deer", [KIND.hind]: "red-deer-hind",
  // step 8: bear, boar and wolf are not .glb models: fangBeastView draws them from public/models/fang/*.animal
};
/** N15: the vampire's winged look at level 7-8 (row code VAMPIRE_S3_CODE); fang-vampire until its file is in. */
export const VAMPIRE_S3_MODEL = "fang-vampire-s3";
/** Every model the game loads in any match (MODEL and the second worker): all before the first frame. */
export const MODELS = [...new Set([...Object.values(MODEL), "fang-worker-girl"])];
/** The models a match loads (cto W4 WC1, AG6 15 MB first visit): the S3 vampire only in a match with the wings on
 *  (static `wings`), preloaded then at match start so the level 7 swap never waits on a download. */
export const modelsFor = (wings: boolean): string[] => (wings ? [...MODELS, VAMPIRE_S3_MODEL] : MODELS);
/** The model one unit wears: workers alternate man / girl by uid (a mixed village, art 5.7). Soldiers of every weapon
 *  wear the one `fang-soldier` (F2b): the weapon is a prop bone shown by setWeapon, never another model. A vampire
 *  whose row code is VAMPIRE_S3_CODE wears the S3 look (N15). */
export function modelName(kind: number, uid: number, code?: number): string {
  if (kind === KIND.vampire && code === VAMPIRE_S3_CODE) return VAMPIRE_S3_MODEL;
  return kind === KIND.villager && uid % 2 === 1 ? "fang-worker-girl" : MODEL[kind];
}

/** F2b (docs/art/of-fire-and-fang.md "### F2b"): fang-soldier.glb carries all four weapons in its one skinned mesh,
 *  each weighted 100% to its own hand-parented bone that no clip keys. The bone names, in WEAPONS order. */
export const PROP_BONES: Record<Weapon, string> = { bow: "prop_bow", sword: "prop_sword", axe: "prop_axe", pike: "prop_pike" };
/** The kit that goes with a weapon and rides the body, not the hand (the bow's quiver on the back, the sword's empty
 *  scabbard on the left hip): its own bone, shown and hidden with the weapon. */
export const PROP_KIT: Partial<Record<Weapon, string>> = { bow: "prop_quiver", sword: "prop_scabbard" };
type Scalable = { scale: { setScalar(n: number): unknown } };
/** The four prop bones of one model instance (WEAPONS order), looked up once at spawn and cached on the actor; null
 *  unless the model has all four (the soldier GLB before F2b has a prop_bow and a quiver but no sword, axe or pike: it
 *  keeps its own look and setWeapon is a no-op). A weapon with kit gets one handle that scales both bones. */
export function propBones(root: { getObjectByName(n: string): unknown }): (Scalable | null)[] | null {
  const get = (n: string | undefined) => (n ? (root.getObjectByName(n) as Scalable | undefined) ?? null : null);
  const hand = WEAPONS.map((w) => get(PROP_BONES[w]));
  if (!hand.every((b) => b)) return null;
  return WEAPONS.map((w, i): Scalable => {
    const bone = hand[i]!, kit = get(PROP_KIT[w]);
    if (!kit) return bone;
    return { scale: { setScalar: (n: number) => { bone.scale.setScalar(n); kit.scale.setScalar(n); } } };
  });
}
/** Shows a soldier's weapon: its prop bone at scale 1, the other three at 0 (no clone, no extra draw call: cto WC1).
 *  Called at spawn and when the row's code changes, never per frame; no allocation. */
export function setWeapon(bones: readonly (Scalable | null)[] | null, w: Weapon | undefined) {
  if (!bones) return;
  for (let i = 0; i < WEAPONS.length; i++) bones[i]?.scale.setScalar(WEAPONS[i] === (w ?? "bow") ? 1 : 0);
}
/** F2b clip names per weapon: `<clip>_<w>`, then `<clip>_melee` (sword and axe may share walk / run), then
 *  `<clip>_bow`, then the plain clip and its CLIP_FALLBACK chain. `shoot` is the bow's attack (`attack_bow`, 2.07 s,
 *  loosed at 1.43 s). Built once per (clip, weapon) and cached: the frame only reads it on a clip change. */
const WEAPON_CHAINS = new Map<string, string[]>();
export function weaponClipChain(clip: string, w: Weapon): string[] {
  const key = `${clip}|${w}`;
  let c = WEAPON_CHAINS.get(key);
  if (!c) {
    const base = clip === "shoot" ? "attack" : clip;
    c = clip === "guard" ? [`guard_${w}`, `idle_${w}`] // guard_sword -> idle_sword -> idle (CLIP_FALLBACK)
      : [`${base}_${w}`, ...(w === "sword" || w === "axe" ? [`${base}_melee`] : []), `${base}_bow`];
    WEAPON_CHAINS.set(key, c);
  }
  return c;
}
/** F2b guard_sword: a sword soldier holds his guard between slashes. The wire has no target, but a fighting soldier
 *  shows ATTACKING for the blow's window and idle for the rest of the beat (sword: 0.6 s of every 1 s, x the time
 *  factor), so an idle row within that gap (+0.25 s for snapshot jitter) of his last ATTACKING row is engaged. Past
 *  it (target dead, gone, out of reach) he is back to idle. No wire change. */
export const GUARD_HOLD_S = WEAPON_TIMING.sword.every - WEAPON_TIMING.sword.window + 0.25;
export function guardClip(clip: string, w: Weapon | undefined, sinceAttackS: number, timeFactor = 1): string {
  return clip === "idle" && w === "sword" && sinceAttackS <= GUARD_HOLD_S * timeFactor ? "guard" : clip;
}
/** The clip a soldier plays for `clip`: the first of weaponClipChain the model has, else clipOrFallback. */
export function soldierClip(has: (name: string) => boolean, clip: string, w: Weapon | undefined): string | null {
  for (const n of weaponClipChain(clip, w ?? "bow")) if (has(n)) return n;
  return clipOrFallback(has, clip);
}
/** Model heights (art 5.7: man 1.72 m, girl 1.64 m, soldier 1.76 m); other models stand at their kind's HEIGHT. */
export const MODEL_HEIGHT: Record<string, number> = { "fang-worker": 1.72, "fang-worker-girl": 1.64, "fang-soldier": 1.76 };
export const heightFor = (kind: number, model: string) => MODEL_HEIGHT[model] ?? HEIGHT[kind] ?? 1.8;

/** F4 felling cut (art 2026-12-18, CA6; frame / 30 fps): the axe bit meets the trunk 0.50 s into `chop` for both
 *  bodies (the man re-measured on his F11 body, 2026-12-19: 1.35 m ahead, 0.75 m up), `ahead` m in front of the root on its facing line, `up` m above the ground. The chopper is drawn standing
 *  ahead + trunk radius from the nearest map tree, facing it (chopStand), so the bit lands on the bark. The server's
 *  work spot (a gather slot by the wood node) and its timings stay its own: this is a draw offset only. */
export const CHOP_CONTACT_S = 0.5;
export const CHOP_REACH: Record<string, { ahead: number; up: number }> = {
  "fang-worker": { ahead: 1.35, up: 0.75 }, "fang-worker-girl": { ahead: 0.9, up: 0.84 },
};
/** The chop trees are listed out to CHOP_TREE_NEAR m past a wood node's outermost gather slot (SLOT_M 2 x 4 rings,
 *  fang_village). A chopper is drawn at the nearest free trunk side within CHOP_DRAW_MAX m of its server spot (cto:
 *  the drawn spot stays truthful, clicks and sight read the server's); farther, it stays on its spot facing the
 *  nearest tree (the chop without bark contact, until the server's wood slots stand at trees). Two choppers' stands
 *  keep CHOP_SEP m apart: a taken side turns the stand round the trunk in CHOP_TURN steps (up to +-150 degrees), else
 *  the next tree. The draw offset eases in and out at CHOP_EASE m/s (no jump when it starts). */
export const CHOP_TREE_NEAR = 10, CHOP_SLOTS_M = 8, CHOP_SEP = 0.8, CHOP_TURN = Math.PI / 6, CHOP_EASE = 2.5, CHOP_DRAW_MAX = 1.5;
/** chopStand's results: no tree (or no reach), facing the nearest tree from the server spot, at a trunk (bark contact). */
export const CHOP_NONE = 0, CHOP_FACE = 1, CHOP_CONTACT = 2;
/** The trunks as fangTrees builds them (instance scale 1; limb from y -0.3 up `len` m, radius r0 at the foot to r1),
 *  and the Forest sinks each spot TREE_SINK m into the ground (fangScene). */
export const TRUNK: Record<"spruce" | "oak" | "birch", { r0: number; r1: number; len: number }> = {
  spruce: { r0: 17 * 0.019, r1: 17 * 0.002, len: 17 * 0.97 + 0.3 }, oak: { r0: 0.5, r1: 0.36, len: 4.3 }, birch: { r0: 0.17, r1: 0.12, len: 5.8 },
};
export const TREE_SINK = 0.2;
/** A tree's trunk radius h m above the ground at instance scale `scale`. */
export function trunkRadius(kind: keyof typeof TRUNK, scale: number, h: number): number {
  const t = TRUNK[kind], y = (h + TREE_SINK) / scale;
  const f = Math.min(1, Math.max(0, (y + 0.3) / t.len));
  return (t.r0 + (t.r1 - t.r0) * f) * scale;
}
export type ChopTree = { x: number; y: number; kind: keyof typeof TRUNK; scale: number };
/** The map trees a chopper can use: within (node r + CHOP_SLOTS_M + CHOP_TREE_NEAR) of a wood node. */
export function chopTrees(trees: readonly number[][], kinds: readonly (keyof typeof TRUNK)[], resources: readonly { kind: string; x: number; y: number; r?: number }[]): ChopTree[] {
  const woods = resources.filter((r) => r.kind === "wood");
  const out: ChopTree[] = [];
  trees.forEach(([x, y, scale], i) => {
    if (woods.some((w) => Math.hypot(x - w.x, y - w.y) <= (w.r ?? 0) + CHOP_SLOTS_M + CHOP_TREE_NEAR)) out.push({ x, y, kind: kinds[i], scale });
  });
  return out;
}
/** This frame's chop stands (x, y pairs), so two choppers never share a side of a trunk. Preallocated; reset() each
 *  frame before the first chopStand. */
export class ChopClaims {
  xy: Float64Array; n = 0;
  constructor(max = 64) { this.xy = new Float64Array(max * 2); }
  reset() { this.n = 0; }
  free(x: number, y: number): boolean {
    for (let i = 0; i < this.n; i++) if (Math.hypot(this.xy[2 * i] - x, this.xy[2 * i + 1] - y) < CHOP_SEP) return false;
    return true;
  }
  claim(x: number, y: number) {
    if (this.n * 2 >= this.xy.length) return; // past capacity: unchecked (never at 20 villagers)
    this.xy[2 * this.n] = x; this.xy[2 * this.n + 1] = y; this.n++;
  }
}
/** Where a chopper at x, y (server) is drawn, facing a trunk (a, degrees, the server's convention): of every listed
 *  tree and side (the line tree -> x, y, turned round the trunk when `claims` has that side taken), the free stand at
 *  ahead + trunk radius nearest x, y, if within CHOP_DRAW_MAX (claimed; CHOP_CONTACT); else x, y itself facing the
 *  nearest tree (CHOP_FACE). CHOP_NONE (out untouched) with no tree listed or a model without a measured reach.
 *  No allocation (per frame, per chopper). */
export function chopStand(x: number, y: number, model: string, trees: readonly ChopTree[], out: { x: number; y: number; a: number }, claims: ChopClaims | null = null): number {
  const reach = CHOP_REACH[model];
  if (!reach) return CHOP_NONE;
  let best = CHOP_DRAW_MAX + 1e-9, bx = 0, by = 0, ba = 0, found = false, nd = Infinity, na = 0;
  for (const t of trees) {
    const d = Math.hypot(t.x - x, t.y - y);
    if (d < nd) { nd = d; na = Math.atan2(t.y - y, t.x - x); }
    const stand = reach.ahead + trunkRadius(t.kind, t.scale, reach.up);
    if (Math.abs(d - stand) >= best) continue; // no side of this trunk beats the best stand
    const a0 = d < 1e-6 ? 0 : Math.atan2(y - t.y, x - t.x);
    for (let k = 0; k <= 10; k++) {
      const turn = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * CHOP_TURN;
      const sx = t.x + Math.cos(a0 + turn) * stand, sy = t.y + Math.sin(a0 + turn) * stand;
      const cost = Math.hypot(sx - x, sy - y);
      if (cost >= best) break; // the sides further round only cost more
      if (claims && !claims.free(sx, sy)) continue;
      best = cost; bx = sx; by = sy; ba = a0 + turn; found = true;
      break;
    }
  }
  if (found) {
    out.x = bx; out.y = by;
    out.a = (Math.atan2(-Math.sin(ba), -Math.cos(ba)) * 180) / Math.PI; // facing back along the side, at the trunk
    claims?.claim(bx, by);
    return CHOP_CONTACT;
  }
  if (nd === Infinity) return CHOP_NONE;
  out.x = x; out.y = y; out.a = (na * 180) / Math.PI; // too far from a free side: its own spot, facing the tree
  return CHOP_FACE;
}
/** Moves a draw offset (o.ox, o.oy) toward tx, ty at CHOP_EASE m/s. */
export function chopEase(o: { ox: number; oy: number }, tx: number, ty: number, dt: number) {
  const dx = tx - o.ox, dy = ty - o.oy, d = Math.hypot(dx, dy), step = CHOP_EASE * dt;
  if (d <= step) { o.ox = tx; o.oy = ty; return; }
  o.ox += (dx / d) * step; o.oy += (dy / d) * step;
}
/** The village cloth (workers and soldiers on the stand-in). */
export const VILLAGER_DYE = "#7d6a4a";
export const FALLBACK: Record<string, string> = { "fang-worker-girl": "fang-worker", "fang-worker": "fang-hero", "fang-soldier": "fang-hero", [VAMPIRE_S3_MODEL]: "fang-vampire" };
/** Who wears which cloth: heroes their player colour; workers and soldiers on the stand-in the village cloth
 *  (art 5.1: no player colour on villagers); the peasant and soldier models keep their own colours. */
export function dyeFor(kind: number, model: string, playerColour: string | undefined): string {
  if (kind === KIND.hero) return playerColour ?? VILLAGER_DYE;
  if ((kind === KIND.soldier || kind === KIND.villager) && model === "fang-hero") return VILLAGER_DYE;
  return "";
}
/** Where a clip starts (s, clip time) when the graph enters it; 0 for all but these. Empty since 2026-12-19: the
 *  re-timed feed-rise (1.05 s, the hips 10% -> 90% in 0.65 s; art-director 620b1c94 + recheck) plays from 0 at 1x, so AS6 round 3's
 *  RISE_FROM 0.23 / RISE_RATE 0.33 are gone. */
export const CLIP_FROM: Record<string, number> = {};
/** Clip playback rates so feet match the ground at game speed (no foot slide): clip speed -> unit speed.
 *  fang-hero run 2.86 m/s at 3.0 (x1.05); fang-vampire run 4.94 m/s at 4.5 (x0.91). */
export const CLIP_RATE: Record<string, number> = { "fang-hero:run": 3.0 / 2.86, "fang-vampire:run": 4.5 / 4.94 };
/** Client-only transitions (no server timer behind them: the server already has the unit standing) play at their own
 *  pace at every match speed, never scaled by the time factor (a fast match would rush the rise back under 0.6 s). */
export const clipTf = (clip: string, tf: number) => (clip === "feed-rise" ? 1 : tf);
/** The vampire's sleep turns (lie-down / get-up, art 6.1) and every other transition: the unit's AnimFsm (fangAnim.ts, AS4). */
export const clipRate = (model: string, clip: string) => CLIP_RATE[`${model}:${clip}`] ?? 1;

/** Native ground speed (m/s at playback 1) of each moving clip, per body: the planted foot's median speed, measured
 *  from the live game GLBs (2026-12-19; man walk 1.49 / run 3.06 against the artist's 1.45 / 3.0). The art updates
 *  this table with a clip (F8's loaded walks, ~2.1 m/s: only these values change). A moving clip plays at the unit's
 *  measured drawn speed / its native speed (strideRate), so the feet stay planted at any speed (owner 2026-12-19:
 *  "all of the carrying animations seem to walk in place"). Clips not listed keep clipRate / the time factor. */
const CARRIES = (v: number) => Object.fromEntries(["wood", "stone", "water", "berries"].map((l) => [`carry_${l}`, v]));
export const CLIP_SPEED: Record<string, Record<string, number>> = {
  // man F11 (2026-12-19): the F9 body's clips, planted foot measured on the game LOD
  "fang-worker": { walk: 1.4, run: 2.67, ...CARRIES(1.97), carry_meat: 1.97 },
  // girl F8 loaded walks (2026-12-19): 0.70 m steps at 3 steps/s, planted foot measured 2.20 m/s (heel lifts at push-off)
  "fang-worker-girl": { walk: 1.69, run: 1.87, ...CARRIES(2.2), carry_meat: 2.2 },
  "fang-hero": { run: 2.86 },
  "fang-vampire": { run: 4.94, "hide-drag": 1.0 },
};
/** Playback rate clamp; under `still` m/s a moving clip holds its pose (no stride on the spot); the speed is the drawn
 *  position's, smoothed over `tau` s; a step over `jump` m/s (a teleport, a fresh row) is not a speed. */
export const STRIDE = { min: 0.6, max: 1.6, still: 0.15, tau: 0.15, jump: 12 };
/** The rate a moving clip plays at for a unit drawn moving `speed` m/s (wall clock): speed / native, clamped; 0 when
 *  standing; null for a clip without a native speed (the caller keeps its fixed rate). */
export function strideRate(model: string, clip: string, speed: number): number | null {
  const n = CLIP_SPEED[model]?.[clip];
  if (!n) return null;
  if (speed < STRIDE.still) return 0;
  return Math.min(STRIDE.max, Math.max(STRIDE.min, speed / n));
}
/** Updates a unit's smoothed drawn speed from its drawn position this frame (game metres); no allocation. */
export function trackSpeed(o: { px: number; py: number; spd: number }, x: number, y: number, dt: number): number {
  if (dt > 0 && Number.isFinite(o.px)) {
    const v = Math.hypot(x - o.px, y - o.py) / dt;
    if (v <= STRIDE.jump) o.spd += (v - o.spd) * Math.min(1, dt / STRIDE.tau);
  }
  o.px = x; o.py = y;
  return o.spd;
}
/** The player colour a hero wears (sash, hat band: characterDye) by seat order; villagers wear the village's. */

export const modelUrl = (name: string) => `/art/characters/game/${name}.glb`;

/** The view's "sun" list ([uid, sun seconds x 10] flat): who burns and for how long, for the burn layer and its smoke
 *  (art 6.2: scaled by time in the sun, stopped in shade). */
export function burning(flat: readonly number[] | undefined): Map<number, number> {
  const out = new Map<number, number>();
  for (let i = 0; flat && i + 1 < flat.length; i += 2) out.set(flat[i], flat[i + 1] / 10);
  return out;
}

/** The scene's viewer for this frame: whose eyes (side, own unit, hidden look), the speed factor, and the vampires
 *  burning in view (uid -> seconds in the sun, from the latest view's "sun" list: art 6.2 smoke + scorch). */
export function fangViewer(me: { side?: number; u?: number; hidden?: boolean } | null, timeFactor: number,
  sun: readonly number[] | undefined, humans = 0): { side: number; uid?: number; hidden: boolean; timeFactor: number; burn: Map<number, number> } {
  return { side: me?.side ?? humans, uid: me?.u, hidden: !!me?.hidden, timeFactor, burn: burning(sun) };
}

/** Reaches (N5 melee timing: strike 2 m, feed / hide 2 m; fang_vampire NEST_PICK_R 4). */
export const REACH = { strike: 2, body: 2, nest: 4 } as const;

/** X with no foe in reach: a building this side knows stands within the claws' reach (fang_vampire.claw_nearest). A
 *  steered bear or boar batters walls and gates only, a wolf nothing (fang_creatures.batters). */
export function canClaw(rows: readonly BuildingRow[], by: { x: number; y: number; kind: number }): boolean {
  if (by.kind === KIND.wolf) return false;
  const beast = by.kind === KIND.bear || by.kind === KIND.boar;
  return rows.some((r) => r.solid !== false && r.hp > 0 && (!beast || r.kind === "wall" || r.kind === "gate") &&
    Math.hypot(Math.max(r.x0 - by.x, 0, by.x - r.x1), Math.max(r.y0 - by.y, 0, by.y - r.y1)) <= REACH.strike);
}
/** X as sent: the server picks the nearest foe, else the building. `ctl`: the creature you steer. */
export const strikeMsg = (ctl: number | null) => (ctl === null ? { t: "attack" } : { t: "attack", u: ctl });

/** Which vampire tiles can act now (art 6.4: a tile with nothing to do dims, never hides). The server decides; this
 *  only dims. `units` are the ones this view holds, `spots` the map's nest spots, `night` from the clock. */
/** First 10 minutes item 1 (fang_vampire FULL_MARGIN): by day a feed is refused above max blood - this ("Not hungry"). */
export const FULL_MARGIN = 10;
/** By day (item 1): a fresh animal carcass in reach, the vampire in shade and out of every pool, not nearly full. */
export function dayFeedOk(me: { shade?: boolean | null; light?: number; hp?: number; max?: number }): boolean {
  return me.shade === true && (me.light ?? 1) < T_DETECT && (me.hp ?? 0) <= (me.max ?? 0) - FULL_MARGIN;
}
export const isAnimal = (kind: number) => kind === KIND.stag || kind === KIND.hind;
export function vampireTiles(me: { u?: number; act?: string; drag?: [number, number]; shade?: boolean | null; light?: number; hp?: number; max?: number },
  units: readonly UnitRow[], night: boolean,
  spots: readonly { x: number; y: number }[], rows: readonly BuildingRow[] = []): Record<"strike" | "feed" | "hide" | "nest", boolean> {
  const self = units.find((u) => u.uid === me.u);
  if (!self) return { strike: false, feed: false, hide: false, nest: false };
  if (me.act === "drag" || me.act === "cover") { // N16: H covers from 3 m off the fall spot; N waits for the drop
    const foe = units.some((u) => u.kind !== KIND.vampire && !isBody(u.state) && Math.hypot(u.x - self.x, u.y - self.y) <= REACH.strike) || canClaw(rows, self);
    return { strike: foe, feed: false, hide: me.act === "drag" && night && (me.drag?.[1] ?? 0) >= 30, nest: false };
  }
  const d = (u: { x: number; y: number }) => Math.hypot(u.x - self.x, u.y - self.y);
  const foe = units.some((u) => u.kind !== KIND.vampire && !isBody(u.state) && d(u) <= REACH.strike) || (!me.act && canClaw(rows, self));
  const fresh = units.some((u) => u.state === STATE.dead && d(u) <= REACH.body);
  const body = units.some((u) => (u.state === STATE.dead || u.state === STATE.drained) && d(u) <= REACH.body);
  const dayFeed = !night && dayFeedOk(me) && units.some((u) => u.state === STATE.dead && isAnimal(u.kind) && d(u) <= REACH.body);
  return { strike: foe, feed: (night && fresh) || dayFeed, hide: night && body, nest: spots.some((p) => d(p) <= REACH.nest) };
}

/** A bearing in words from (x, y) to (tx, ty), map north = +y: "60 m NE". */
export function bearing(x: number, y: number, tx: number, ty: number): string {
  const dx = tx - x, dy = ty - y, m = Math.round(Math.hypot(dx, dy));
  if (m < 3) return "here";
  const a = (Math.atan2(dx, dy) * 180) / Math.PI; // 0 = north, clockwise
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return `${m} m ${dirs[Math.round(((a + 360) % 360) / 45) % 8]}`;
}
