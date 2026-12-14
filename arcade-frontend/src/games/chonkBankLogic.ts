// Chonk Sticks' rockless bank and whole-bank fog (inventory plan step 3, docs/art/chonk-sticks.md "Inventory plan step
// 3"): the numbers and placements, free of canvas so they can be tested. chonkBank.ts draws them.
//
// The switch: off = today's live map (rocks and rock-shadow fog), on = the bare banks with flat dressing and the fog
// over the whole enemy bank with feathered reveal circles. On since plan step 4, the same deploy that set the server's
// ROCKS = [] (never a frontend drawing rocks the server no longer has, or the reverse); off = the old look (previews).
import { hash } from "./castleGround";
import { mudEdge } from "./chonkArt";

export const BANK_SWITCH = { rockless: true };

/** World units per metre (chonkOrcsLogic M: Warrok 2.2 m at chonk 0). */
export const MU = 45;
/** Reveal radii (arcade-backend chonk.py FOG_ALLY_R, FOG_TIP_R). */
export const FOG_ALLY_R = 160, FOG_TIP_R = 140;
/** The reveal circles' feather band (units): half fog exactly at R, clear at R - F/2, full fog at R + F/2. */
export const FOG_FEATHER = 28;
/** The fog over the ground: a multiply by FOG_TINT then FOG_ADD added (0-255 per channel), so fogged ground ends ~32%
 *  darker and ~30% less saturated with a hint of blue-grey (brief B; multiply alone only darkens: art check r2
 *  measured -10% saturation). */
export const FOG_TINT: [number, number, number] = [140, 140, 153];
export const FOG_ADD: [number, number, number] = [12, 7, 16];
/** The fog's edge at the river: half fog this far inside the grass-to-mud line, gone FOG_SPILL into the mud. */
export const FOG_EDGE_IN = 2, FOG_SPILL = 10;
/** A Flare's warm reveal: amber soft-light at this peak alpha, fading with its life (art check r1: .09 measured +5%
 *  R/G on the canvas, too faint to tell from a neutral reveal; .15 gives about +9%). */
export const FLARE_WARM = 0.15, FLARE_WARM_RGB = "255,170,70";
/** The canvas "soft-light" blend of one channel (0-1): backdrop b under source s (W3C compositing). */
export function softLight(b: number, s: number): number {
  if (s <= 0.5) return b - (1 - 2 * s) * b * (1 - b);
  const d = b <= 0.25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b);
  return b + (2 * s - 1) * (d - b);
}
/** Ground `g` (0-255) under a Flare's warm tint at alpha a: how the red/green ratio rises (the tint's visibility). */
export function flareRgRise(g: [number, number, number], a = FLARE_WARM): number {
  const warm = FLARE_WARM_RGB.split(",").map(Number), out = g.map((v, i) => v + a * (255 * softLight(v / 255, warm[i] / 255) - v));
  return out[0] / out[1] / (g[0] / g[1]) - 1;
}
/** A Flare's life (s): arcade-backend chonk.py ITEMS flare secs. */
export const FLARE_SECS = 10;

export const smooth = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** How clear the ground is at distance d from a reveal source of radius R (1 clear, 0 fogged): a smoothstep over the
 *  feather band, exactly 0.5 at R. */
export function revealClear(d: number, R: number, F = FOG_FEATHER): number {
  return smooth((R + F / 2 - d) / F);
}

/** Radial-gradient stops (offset 0-1 of the sprite radius R + F/2, clarity 0-1) for one reveal sprite: clear inside,
 *  `n` stops across the feather so the linear interpolation follows the smoothstep closely. */
export function revealStops(R: number, F = FOG_FEATHER, n = 10): [number, number][] {
  const outer = R + F / 2, out: [number, number][] = [[0, 1]];
  for (let i = 0; i <= n; i++) { const d = R - F / 2 + (F * i) / n; out.push([d / outer, revealClear(d, R, F)]); }
  return out;
}

/** The fog's multiply factor (0-255 per channel) at clarity c: lerp from the tint (fogged) to white (clear). */
export const fogAt = (c: number): [number, number, number] =>
  FOG_TINT.map((t) => Math.round(t + (255 - t) * c)) as [number, number, number];
/** The fog's added grey-blue at clarity c: FOG_ADD fogged, nothing clear. */
export const addAt = (c: number): [number, number, number] =>
  FOG_ADD.map((t) => Math.round(t * (1 - c))) as [number, number, number];
/** One fogged colour: ground `g` (0-255) under fog of clarity c. */
export const fogged = (g: number[], c = 0) => { const m = fogAt(c), a = addAt(c); return g.map((v, i) => Math.min(255, (v * m[i]) / 255 + a[i])); };

/** Union of reveal circles (what the canvas makes with "lighten" over opaque sprites): the clearest source wins, so
 *  overlaps never get extra clear and never show a seam. */
export function unionClear(x: number, y: number, srcs: Reveal[]): number {
  let c = 0;
  for (const s of srcs) c = Math.max(c, revealClear(Math.hypot(x - s.x, y - s.y), s.r) * (s.a ?? 1));
  return c;
}

/** A reveal circle: centre, radius, `a` its reveal strength (a Flare's last-second fade) and `w` a Flare's warm tint
 *  left (its life fraction: the tint fades with the Flare). */
export type Reveal = { x: number; y: number; r: number; a?: number; w?: number };

/** The enemy bank's x range for a player of `team` (0 = left bank). */
export const enemyRange = (team: number, river: [number, number], w: number): [number, number] =>
  team === 0 ? [river[1], w] : [0, river[0]];

/** Fogged at (x, y) for a viewer of `team`, before reveals (1 = full fog): the enemy bank, feathered at its mud line
 *  (half at FOG_EDGE_IN inside the grass, none FOG_SPILL into the mud), never over the water or the own bank. */
export function baseFog(x: number, y: number, team: number, river: [number, number]): number {
  const side = team === 0 ? 1 : 0, e = mudEdge(river, side, y);
  return edgeFog(side === 1 ? e - x : x - e);
}
/** The fog at `into` units toward the river from the grass-to-mud line (> 0: in the mud): half at -FOG_EDGE_IN, none
 *  at FOG_SPILL, full fog the same distance on the grass side. */
export const edgeFog = (into: number) => smooth((FOG_SPILL - into) / (2 * (FOG_SPILL + FOG_EDGE_IN)));

/** Snap for the base fog's cache key (tech C41: FogLayer.SNAP units). */
export const FOG_SNAP = 4;

const mix = (h: number, v: number) => (Math.imul(h ^ v, 2654435761) + 0x9e3779b9) | 0;
/** The visible Flares' part of the base fog's cache key (tech C41): x, y, r snapped to FOG_SNAP and the fade in 0.1
 *  steps, mixed into one number (no strings: no allocation per frame). Equal Flares give an equal key; a Flare
 *  starting, ending or stepping its fade changes it. */
export function flareSig(flares: readonly Reveal[], nf: number): number {
  let h = nf * 7919;
  for (let i = 0; i < nf; i++) {
    const f = flares[i];
    h = mix(mix(mix(mix(h, Math.round(f.x / FOG_SNAP)), Math.round(f.y / FOG_SNAP)), Math.round(f.r / FOG_SNAP)), Math.round((f.a ?? 1) * 10));
  }
  return h;
}

export type RevealSet = { moving: Reveal[]; nm: number; flares: Reveal[]; nf: number };
export const revealSet = (): RevealSet => ({ moving: [], nm: 0, flares: [], nf: 0 });

/** The reveal sources for a viewer (plan Q2): allies standing on the enemy bank (FOG_ALLY_R, alive), my team's hook
 *  and grapple tips in flight (FOG_TIP_R; grapples rows [pid, x, y, state]), an enemy thrower the server shows for a
 *  moment after its hook left the fog (row flag `rv`, owner Q4: FOG_ALLY_R) and my team's landed Flares (fx_on rows
 *  [kind, team, x, y, r, tenths left]: r 0 while it flies). Flares fade over their last 1 s, in 0.1 s steps (C41).
 *  Fills `out` (reused: no per-frame allocation once it has grown): its first `nm` moving sources and first `nf`
 *  Flares. The server's sees() is the truth (what is sent); this only draws the same holes in the fog. */
export function revealSources(g: any, team: number, ex: [number, number], out: RevealSet): RevealSet {
  let n = 0, nf = 0;
  const moving = out.moving, flares = out.flares;
  for (const ch of g.chonks ?? []) {
    if (ch.x < ex[0] || ch.x > ex[1]) continue;
    if (ch.tm === team || ch.rv) put(moving, n++, ch.x, ch.y, FOG_ALLY_R, 1, 0);
  }
  if (g.hooks?.length) {
    for (const hk of g.hooks) {
      let mine = !!g.me && hk.o === g.me.id;
      if (!mine) for (const ch of g.chonks ?? []) if (ch.id === hk.o) { mine = ch.tm === team; break; }
      if (mine && hk.x + FOG_TIP_R >= ex[0] && hk.x - FOG_TIP_R <= ex[1]) put(moving, n++, hk.x, hk.y, FOG_TIP_R, 1, 0);
    }
  }
  if (g.grapples?.length) {
    for (const gr of g.grapples) {
      let mine = !!g.me && gr[0] === g.me.id;
      if (!mine) for (const ch of g.chonks ?? []) if (ch.id === gr[0]) { mine = ch.tm === team; break; }
      if (mine && gr[1] + FOG_TIP_R >= ex[0] && gr[1] - FOG_TIP_R <= ex[1]) put(moving, n++, gr[1], gr[2], FOG_TIP_R, 1, 0);
    }
  }
  for (const e of g.fx_on ?? []) {
    if (e[0] !== "flare" || e[1] !== team || !(e[4] > 0)) continue;
    put(flares, nf++, e[2], e[3], e[4], Math.min(1, Math.ceil(e[5]) / 10), Math.min(1, e[5] / (10 * FLARE_SECS)));
  }
  out.nm = n; out.nf = nf;
  return out;
}
/** Art-director 3f round 2: how far (u) the point (x, y) lies inside what a viewer of `team` sees (the server's
 *  sees(), r = 0): positive on its own bank, over the river and inside a reveal circle or Flare of `rs`, negative in the
 *  fog. An enemy hook head is drawn at chainFade(seenDepth): gone at the fog's edge, where the server stops sending it
 *  (and its chain is cut), and faded in over the soft edge (FOG_FEATHER), whatever the ground. */
export function seenDepth(x: number, y: number, team: number, river: readonly number[], rs: RevealSet): number {
  let d = team === 0 ? river[1] - x : x - river[0];
  for (let i = 0; i < rs.nm; i++) { const s = rs.moving[i]; d = Math.max(d, s.r - Math.hypot(x - s.x, y - s.y)); }
  for (let i = 0; i < rs.nf; i++) { const s = rs.flares[i]; if ((s.a ?? 1) > 0) d = Math.max(d, s.r - Math.hypot(x - s.x, y - s.y)); }
  return d;
}
function put(arr: Reveal[], i: number, x: number, y: number, r: number, a: number, w: number) {
  const s = arr[i] ?? (arr[i] = { x: 0, y: 0, r: 0, a: 1, w: 0 });
  s.x = x; s.y = y; s.r = r; s.a = a; s.w = w;
}

// ---------------------------------------------------------------- dressing

export type DressKind = "scuff" | "trample" | "drag" | "bone" | "skull" | "pebbles";
/** One piece of flat dressing: centre, size (units: radius for a scuff, length for a streak, mark or bone, cluster
 *  radius for pebbles), heading, a seed for its shape and how many parts (grooves, stones, bone kind). */
export type Dress = { kind: DressKind; x: number; y: number; size: number; a: number; seed: number; n: number };

type Map2 = { w: number; h: number; river: [number, number]; shops?: [number, number, number, number][] };

/** Gap from a point to a rect (0 inside). */
export function rectGap(x: number, y: number, [rx, ry, rw, rh]: [number, number, number, number]): number {
  return Math.hypot(Math.max(rx - x, 0, x - rx - rw), Math.max(ry - y, 0, y - ry - rh));
}

/** No dressing this close to the stall (the spawn slots reach 3r + SHOP_REACH + 8 + r from it at chonk 6: 192): the
 *  ward reads cleanly there. Scuffs crowd the ring just outside it (where orcs stand and land). */
export const KEEP_CLEAR = 200, CROWD = 330;
/** Items per bank (brief A: ~10-20% of the bank covered, mostly by the scuffs and trampled streaks). */
export const COUNTS: Record<DressKind, number> = { scuff: 5, trample: 3, drag: 4, bone: 6, skull: 1, pebbles: 9 };

/** The default stall rects (arcade-backend chonk.py SHOPS) for a map without them. */
export function defaultShops(w: number, h: number): [number, number, number, number][] {
  return [[0, h / 2 - 30, 52, 60], [w - 52, h / 2 - 30, 52, 60]];
}

/** Where a piece may lie on `team`'s bank: on the grass (clear of the mud edge by `pad`), inside the map by `pad`,
 *  out of the stall's keep-clear ring. */
export function placeOk(m: Map2, team: number, x: number, y: number, pad: number): boolean {
  if (y < pad + 6 || y > m.h - pad - 6) return false;
  if (team === 0 ? x < pad + 6 || x > mudEdge(m.river, 0, y) - pad - 8 : x > m.w - pad - 6 || x < mudEdge(m.river, 1, y) + pad + 8) return false;
  const stall = (m.shops ?? defaultShops(m.w, m.h))[team];
  return rectGap(x, y, stall) >= KEEP_CLEAR + pad;
}

/** Each kind's size range in metres [min, max] (brief A table). */
export const SIZES: Record<DressKind, [number, number]> = {
  scuff: [0.5, 1.5], // radius: patches 1-3 m across
  trample: [2, 4], drag: [1.5, 3], bone: [0.2, 0.4], skull: [0.2, 0.2], pebbles: [0.25, 0.5], // cluster radius
};

/** The flat dressing of one bank, from a world-space hash with a seed per bank (fair: same counts and kinds, not a
 *  mirror copy). Deterministic. */
export function bankDressing(m: Map2, team: number): Dress[] {
  const out: Dress[] = [];
  const seed = team === 0 ? 7 : 19;
  const x0 = team === 0 ? 0 : m.river[1], x1 = team === 0 ? m.river[0] : m.w;
  const stall = (m.shops ?? defaultShops(m.w, m.h))[team];
  const toRiver = team === 0 ? 0 : Math.PI;
  const kinds: DressKind[] = ["scuff", "trample", "drag", "skull", "bone", "pebbles"];
  kinds.forEach((kind, ki) => {
    const want = COUNTS[kind];
    const [lo, hi] = SIZES[kind];
    let placed = 0;
    for (let i = 0; i < 400 && placed < want; i++) {
      const s = seed * 1000 + ki * 97 + i;
      const size = MU * (lo + (hi - lo) * hash(s, 1));
      const x = x0 + hash(s, 2) * (x1 - x0), y = hash(s, 3) * m.h;
      const reach = kind === "trample" || kind === "drag" ? size / 2 : kind === "scuff" ? size * 1.15 : size;
      if (!placeOk(m, team, x, y, reach)) continue;
      const gap = rectGap(x, y, stall);
      // scuffs: the first third go in the ring just outside the keep-clear zone or along the river edge (orcs stand and
      // land there); the rest anywhere
      if (kind === "scuff" && placed < 3 && !(gap < CROWD || Math.abs(x - mudEdge(m.river, team, y)) < 120)) continue;
      // keep pieces of one kind apart (no clumps, no grid), and nothing small on a scuff's middle
      const minGap = kind === "scuff" ? 150 : kind === "trample" ? 140 : kind === "drag" ? 120 : kind === "pebbles" ? 70 : 60;
      if (out.some((d) => d.kind === kind && Math.hypot(d.x - x, d.y - y) < minGap)) continue;
      if (kind === "skull" && out.some((d) => d.kind === "skull")) continue; // at most one skull per bank (<= 1 per quarter)
      let a = hash(s, 4) * Math.PI * 2;
      if (kind === "drag") a = toRiver + (hash(s, 5) - 0.5) * 0.7; // roughly toward the river (orcs dragged across)
      if (kind === "trample") a = toRiver + (hash(s, 5) - 0.5) * 1.4; // loose bands, mostly across the bank
      const n = kind === "drag" ? 2 + (hash(s, 6) < 0.5 ? 1 : 0) : kind === "pebbles" ? 3 + Math.floor(hash(s, 6) * 5) : kind === "bone" ? Math.floor(hash(s, 6) * 3) : 0;
      out.push({ kind, x, y, size, a, seed: s, n });
      placed++;
    }
  });
  return out;
}

/** Both banks' dressing. */
export const mapDressing = (m: Map2): Dress[] => [...bankDressing(m, 0), ...bankDressing(m, 1)];

/** Approximate ground area a piece covers (units^2): scuffs as discs, streaks and marks as their strips, small things
 *  as their footprint. For the 10-20% coverage check. */
export function dressArea(d: Dress): number {
  switch (d.kind) {
    case "scuff": return Math.PI * d.size * d.size * 0.8;
    case "trample": return d.size * d.size * 0.32;
    case "drag": return d.size * (0.12 * MU + 0.25 * MU * (d.n - 1));
    case "pebbles": return Math.PI * d.size * d.size * 0.5;
    default: return d.size * d.size * 0.25;
  }
}
