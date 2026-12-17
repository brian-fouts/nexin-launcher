// Of Fire and Fang, the client's pure logic (docs/arcade/of-fire-and-fang.md, plan v1 step 4b; no three.js, tested):
// unit rows, the client clock that follows the server (cto N3), the HUD clock text, WASD to a map-north move, the
// per-side look by phase (owner 2026-12-17: vampires see at night "basically as good as day light", humans need
// light), and the shadow camera's box around the player.
import { LIGHT_KEYS, type LightKey } from "../art/fangLogic";
import { EDGE_S, clockAt, factor, sunAt, sunScene, type Phase } from "./fangSun";

/** sha256(fangMap.json)[:16]: the view's map_hash must equal it (N2; fangMap.test.ts hashes the file, test_fang.py pins it). */
export const FANG_MAP_HASH = "5d3339ddd2a1f973";

export const HUMANS = 0, VAMPIRES = 1;
export const KIND = { hero: 0, vampire: 1, villager: 2, creature: 3, stag: 4, hind: 5 } as const;
export const STATE = { idle: 0, moving: 1, grazing: 3, dead: 4 } as const;
/** One unit row in the view: [uid, kind, x*10, y*10, angle (deg, ccw from east), state, hp%]. */
export const ROW = 7;

export interface UnitRow { uid: number; kind: number; x: number; y: number; a: number; state: number; hp: number }

/** The view's flat rows as units (metres). */
export function unitRows(flat: readonly number[] | undefined): UnitRow[] {
  const out: UnitRow[] = [];
  if (!flat) return out;
  for (let i = 0; i + ROW <= flat.length; i += ROW) {
    out.push({ uid: flat[i], kind: flat[i + 1], x: flat[i + 2] / 10, y: flat[i + 3] / 10, a: flat[i + 4], state: flat[i + 5], hp: flat[i + 6] });
  }
  return out;
}

/** Units between two views: the same uid glides (the angle the short way round); a new one stands where it appeared. */
export function blendUnits(a: UnitRow[], b: UnitRow[], t: number): UnitRow[] {
  const prev = new Map(a.map((u) => [u.uid, u]));
  return b.map((u) => {
    const p = prev.get(u.uid);
    if (!p || u.state === STATE.dead) return u;
    const da = ((u.a - p.a + 540) % 360) - 180;
    return { ...u, x: p.x + (u.x - p.x) * t, y: p.y + (u.y - p.y) * t, a: p.a + da * t };
  });
}

/** Map metres (x east, y north) to scene axes (x east, y up, z south). */
export const toScene = (x: number, y: number): [number, number] => [x, -y];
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
    key: "clock", icon: night ? "🌙" : "☀️", value: `Day ${day} · ${PHASE_NAME[phase]} ${mmss(left)}`,
    title: `${PHASE_NAME[phase]} of day ${day}: ${NEXT[phase]} in ${mmss(left)} (${speed} days)`,
  };
}

/** The one game-wide message when the light turns (fx "phase"): the HUD message line, never over the play view. */
export function phaseLine(p: string, side: number): { text: string; kind: "warn" | "good" | "normal" } | null {
  if (p === "night") return side === VAMPIRES ? { text: "Night: hunt", kind: "good" } : { text: "Night falls: stay in the light", kind: "warn" };
  if (p === "day") return side === VAMPIRES ? { text: "Dawn: get back to your nest", kind: "warn" } : { text: "Dawn: the vampires go to ground", kind: "good" };
  return null;
}

// ---------------------------------------------------------------------------------------------------- the look
/**
 * Night by side (owner 2026-12-17): humans get the dark night key and must make light (torch pools); vampires see
 * at night "basically as good as day light", stylised: a near-day key under a cold night-vision grade (`grade`).
 */
export interface NightLook { key: LightKey; grade: number }
export const NIGHT_LOOK: Record<number, NightLook> = {
  [HUMANS]: { key: LIGHT_KEYS.night, grade: 0 },
  [VAMPIRES]: {
    key: {
      sun: { color: "#c9d6ff", intensity: 0.85, elevation: 45, azimuth: 340 },
      hemi: { sky: "#8ea2c8", ground: "#3c4250", intensity: 0.42 },
      fog: { color: "#3a4560", near: 80, far: 280 },
      sky: { zenith: "#28324c", horizon: "#4a5878" },
      torches: true,
      exposure: 1.3,
      ambient: 1.4,
    },
    grade: 1,
  },
};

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
 * directional light points along the sun while it is up, swinging to the moon as night comes in.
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
  const moon = sunScene(nl.key.sun.azimuth, nl.key.sun.elevation);
  const sun = el > 0 ? sunScene(az, el) : moon;
  const d = sun.map((v, i) => v + (moon[i] - v) * night);
  const n = Math.hypot(d[0], d[1], d[2]) || 1;
  return { key, dir: [d[0] / n, d[1] / n, d[2] / n], night, grade: nl.grade * night, torches: phase !== "day" };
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

/** What a unit's model plays: idle, walking/running, grazing, dying (state from the row). */
export function clipFor(kind: number, state: number): string {
  if (state === STATE.dead) return "die";
  if (state === STATE.grazing) return "graze";
  if (state === STATE.moving) return kind === KIND.vampire ? "run" : "walk";
  return "idle";
}

/** Model heights in metres (art brief 1.5; the Menagerie's entries). */
export const HEIGHT: Record<number, number> = { [KIND.hero]: 1.8, [KIND.villager]: 1.75, [KIND.vampire]: 1.9, [KIND.stag]: 2.12, [KIND.hind]: 1.33 };
/** The private-art model each kind wears; heroes and villagers wait for `fang-hero` (no stand-in, no grey box). */
export const MODEL: Record<number, string> = {
  [KIND.hero]: "fang-hero", [KIND.villager]: "fang-hero", [KIND.vampire]: "fang-vampire", [KIND.stag]: "red-deer", [KIND.hind]: "red-deer-hind",
};
export const modelUrl = (name: string) => `/art/characters/game/${name}.glb`;
