// Nexin Siege: a whole map as triangles, straight from its map file (games/siegeMapLogic.ts): the bases in the kit of
// siegeKitGeometry.ts, each base's own landmark, the safe areas' pads, the boulders, and the basin's rim past the edge.
// No three.js. siegeScene.ts cuts it into pieces and draws them. docs/art/nexin-siege.md "Bases", "Walls never hide a
// soldier unfairly". World metres: x east, z south (the map's y), y up; the map's corner is at 0, 0.
import { SCOPE_M } from "./siegeArtScope";
import { KERB, LOW, OPEN, SILL, SiegeMap, WALL, type MapFile } from "../games/siegeMapLogic";
import { COVER_H, KERB_H, PAINT, PROP_SIZE, WALL_H, boulder, box, buildBase, cross, hex, mul, newKit, quad, rnd, rock, rod, tri, unit, type Kit, type Prop, type PropKind, type RGB, type V3 } from "./siegeKitGeometry";
import { socket } from "./siegeKitFlag";
import { STREW, landmark, relatives, type LandKind } from "./siegeLand";
import { diggings, isPillar } from "./siegeDiggings";
import { seenOnly } from "./siegeKitEarth";

export interface Base { id: string; x?: number; y?: number; mark: number[]; doors?: number[][]; workshop?: number[] }
/** the map file with what only the art reads */
export interface MapPicture extends MapFile { bases?: Base[]; places?: number[][] }
/** x, z, width, depth in cells */
export type Rect = [number, number, number, number];
export type Landmark = { kind: "vault" | "cistern" | "dynamo" | "stacks" | "masts" | LandKind; at: Rect };

/** which landmark each base is known by; a base that isn't here keeps plain walls */
const KNOWN: Record<string, Landmark["kind"]> = { centre: "vault", west: "cistern", east: "dynamo", south: "stacks", north: "masts", "west-nest": "crane", "east-nest": "silo", "north-nest": "drill", wheelhouse: "wheel", camp: "stack" };
const inside = (x: number, z: number, [a, b, w, d]: readonly number[]) => x >= a && z >= b && x < a + w && z < b + d;
const S = (h: string) => hex(h, 0.61);

// ---- reading the file

/** The solid cells that are a boulder, each with its boulder's number: open-ground cells no furniture stands on. */
export function rockCells(f: MapPicture, m = new SiegeMap(f)): Map<number, number> {
  const out = new Map<number, number>(), n = m.size, taken = new Set<number>();
  for (const [k, x, y] of f.props ?? []) { const [w, d] = PROP_SIZE[k as PropKind]; for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) taken.add((y + j) * n + x + i); }
  (f.rocks ?? []).forEach(([cx, cy, r], i) => {
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++) for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
      if (x < 0 || y < 0 || x >= n || y >= n) continue;
      const c = m.at(x, y), k = y * n + x, far = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if ((c !== WALL && c !== LOW) || taken.has(k) || far > r + 0.5 || (f.bases ?? []).some((b) => "w" in b && inside(x, y, [(b as any).x, (b as any).y, (b as any).w, (b as any).h]))) continue;
      const was = out.get(k), o = was === undefined ? null : f.rocks![was];
      if (!o || Math.hypot(x + 0.5 - o[0], y + 0.5 - o[1]) / o[2] > far / r) out.set(k, i);
    }
  });
  return out;
}

/** The largest solid blocks (2 cells or more each way) inside a rectangle: a landmark stands on them. */
function blocks(m: SiegeMap, [x0, z0, w, d]: readonly number[]): Rect[] {
  const out: Rect[] = [], done = new Set<number>(), on = (x: number, z: number) => m.at(x, z) === WALL && !done.has(z * m.size + x);
  for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) {
    if (!on(x, z) || !on(x + 1, z) || !on(x, z + 1) || !on(x + 1, z + 1)) continue;
    let a = 2, b = 2;
    while (on(x + a, z) && on(x + a, z + 1)) a++;
    grow: for (;; b++) for (let i = 0; i < a; i++) if (!on(x + i, z + b)) break grow;
    for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) done.add((z + j) * m.size + x + i);
    out.push([x, z, a, b]);
  }
  return out;
}
/** What makes each base known from one screen, and where it stands. */
export function landmarks(f: MapPicture, m = new SiegeMap(f)): Landmark[] {
  return (f.bases ?? []).flatMap((b): Landmark[] => {
    const kind = KNOWN[b.id];
    if (!kind) return [];
    return kind === "masts" || kind === "wheel" ? [{ kind, at: b.mark as Rect }] : blocks(m, b.mark).filter((r) => r[2] * r[3] >= 10).map((at) => ({ kind, at }));
  });
}

/** The map in the kit's letters. Boulders are left out (they aren't steel), landmarks are 'L'. */
export function planOf(f: MapPicture, m = new SiegeMap(f), rocks = rockCells(f, m), marks = landmarks(f, m)): string[] {
  const n = m.size, raw = f.floors ? atob(f.floors) : "";
  const floor = (i: number) => " .,;"[raw ? (raw.charCodeAt(i >> 2) >> ((i & 3) * 2)) & 3 : 0];
  return Array.from({ length: n }, (_, z) => Array.from({ length: n }, (_, x) => {
    const c = m.at(x, z), i = z * n + x;
    if (rocks.has(i)) return " ";
    if (c === WALL) return marks.some((k) => k.kind !== "masts" && inside(x, z, k.at)) ? "L" : "#";
    return c === KERB ? "k" : c === SILL ? "=" : c === LOW ? "o" : c === OPEN ? floor(i) : " ";
  }).join(""));
}

// ---- boulders

/** how high a boulder stands: a tall one is a wall, a low one is cover */
export const ROCK_H = [COVER_H, 2.3] as const;
function boulders(kit: Kit, f: MapPicture, m: SiegeMap, cells: Map<number, number>): void {
  const n = m.size, N = 24;
  (f.rocks ?? []).forEach(([cx, cz, r, tall], i) => {
    if (isPillar(f, cx, cz)) return; // stands by itself (siegeNestWorks.ts)
    const way = Array.from({ length: N }, (_, k) => { const a = (k / N) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a); let d = 0; while (d < r * 1.3) { const x = Math.floor(cx + c * (d + 0.05)), z = Math.floor(cz + s * (d + 0.05)); if (x >= 0 && z >= 0 && x < n && z < n && !cells.has(z * n + x)) break; d += 0.05; } return d; });
    // rounded, but never more than a hand's breadth outside its cells
    const soft = way.map((d, k) => Math.min(d + 0.12, (way[(k + N - 1) % N] + 2 * d + way[(k + 1) % N]) / 4 + 0.05));
    boulder(kit, cx, cz, (a) => { const k = ((a / (2 * Math.PI)) * N + 2 * N) % N, j = Math.floor(k); return soft[j % N] + (soft[(j + 1) % N] - soft[j % N]) * (k - j); }, tall ? ROCK_H[1] : ROCK_H[0] * 1.8, i * 7 + 3, r > 1 || !tall ? 2 : 1, tall ? 0 : ROCK_H[0]);
  });
}

// ---- past the edge

/** The ground's height: flat inside, then a broken bank and a slope up to the basin's rim. Low enough in the south to
 *  hide nobody who stands at the edge. */
export function land(x: number, z: number, n: number): number {
  const dx = Math.max(-x, 0, x - n), dz = Math.max(-z, 0, z - n), d = Math.hypot(dx, dz);
  if (!d) return 0;
  const t = Math.min(1, d / 2), bank = t * t * (3 - 2 * t) * (0.9 + 0.5 * soft(x, z, 5)), w = Math.min(1, d / 12);
  return bank + d * 0.16 * (0.5 + soft(x, z, 11)) + w * 1.6 * (soft(x, z, 7) - 0.4);
}
/** smooth chance over the ground, `c` metres from one value to the next */
function soft(x: number, z: number, c: number): number {
  const i = Math.floor(x / c), j = Math.floor(z / c), e = (v: number) => v * v * (3 - 2 * v), u = e(x / c - i), v = e(z / c - j);
  return (rnd(i, j, c) * (1 - u) + rnd(i + 1, j, c) * u) * (1 - v) + (rnd(i, j + 1, c) * (1 - u) + rnd(i + 1, j + 1, c) * u) * v;
}
/** m: how much further a scope looks past the edge (siegeArtScope.ts) */
const FAR = SCOPE_M;
function terrain(kit: Kit, n: number, out: number): void {
  const st = 2.5, a0 = -Math.ceil(out / st) * st, a1 = n - a0, g = kit.ground, e = 0.3;
  // (its picture is moved by 64 whole tiles: nothing to see, but siegeEarth.ts knows the soil from the stones by it)
  // no texture ever shows its edge: slow light and dark on three scales, dust where many feet went
  const tone = (x: number, z: number): RGB => { const k = 0.78 + 0.2 * soft(x, z, 13) + 0.16 * soft(x, z, 5) + 0.1 * soft(x, z, 31), w = 0.97 + 0.07 * soft(x + 400, z, 17); return [k * w, k, k * (1.99 - w)]; };
  for (let z = a0; z < a1; z += st) for (let x = a0; x < a1; x += st) {
    const P = (a: number, b: number): V3 => [a, land(a, b, n) - 0.03, b], N = (a: number, b: number): V3 => unit([land(a - e, b, n) - land(a + e, b, n), 2 * e, land(a, b - e, n) - land(a, b + e, n)]);
    for (const c of [[[x, z + st], [x + st, z + st], [x + st, z]], [[x, z + st], [x + st, z], [x, z]]] as const) for (const [a, b] of c) { const p = P(a, b), q = N(a, b), t = tone(a, b); g.pos.push(p[0], p[1], p[2]); g.nor.push(q[0], q[1], q[2]); g.uv.push(a / 10 + 64, -b / 10); g.col.push(t[0], t[1], t[2]); }
  }
  // the edge itself: a broken row of boulders, so you stop at stone, then loose ones up the slope
  for (let side = 0; side < 4; side++) for (let t = -1, i = 0, r = 1.4; t < n + 1; i++) {
    const d = r * (0.85 + 0.2 * rnd(side, i, 2)) + 0.1, [x, z] = [[t, -d], [n + d, t], [t, n + d], [-d, t]][side];
    boulder(kit, x, z, (a) => r * (0.86 + 0.14 * Math.cos(2 * a + r * 9)), land(x, z, n) + r * 0.75, 900 + side * 200 + Math.round(t * 3), 1);
    const next = 1 + rnd(side, i, 1) * 1.5;
    t += (r + next) * (0.55 + 0.17 * rnd(side, i, 3)); r = next; // shoulder to shoulder: nothing to squeeze through
  }
  // the far belt is only ever seen through a scope: half as many stones for its size, and the near ones stay where they are
  const b0 = Math.min(0, a0 + FAR), b1 = n - b0, more = Math.round(330 * (((a1 - a0) / (b1 - b0)) ** 2 - 1));
  for (let i = 0; i < 330 + more; i++) {
    const near = i < 330, lo = near ? b0 : a0, w = near ? b1 - b0 : a1 - a0, x = lo + rnd(i, 1, 60) * w, z = lo + rnd(i, 2, 60) * w, d = Math.hypot(Math.max(-x, 0, x - n), Math.max(-z, 0, z - n));
    if (d < 4 || (!near && x > b0 && x < b1 && z > b0 && z < b1)) continue;
    const r = 0.7 + rnd(i, 3, 60) * 2.2;
    const k = newKit(); rock(k, 0, 0, r, 3000 + i);
    const y = land(x, z, n) - 0.15, p = k.ground.pos; // the kit's boulder, lifted onto the slope
    for (let j = 0; j < p.length; j += 3) g.pos.push(p[j] + x, p[j + 1] + y, p[j + 2] + z);
    for (const q of ["nor", "uv", "col"] as const) for (const v of k.ground[q]) g[q].push(v);
  }
}

// ---- safe areas: a landing pad with a painted white border and low barriers

const WHITE = S("#cfccc0");
function barrier(kit: Kit, x: number, z: number, w: number, d: number): void {
  const X = x + w / 2, Z = z + d / 2, long = w > d, one = w === d, c = S("#686c6b");
  if (one) { box(kit, X, 0, Z, 0.92, 0.3, 0.92, c, { bevel: 0.06, foot: 0.6 }); box(kit, X, 0.3, Z, 0.66, 0.8, 0.66, c, { bevel: 0.08, foot: 0.9, top: S("#8d908c") }); box(kit, X, 0.72, Z, 0.7, 0.16, 0.7, WHITE); return; }
  const at = (a: number, y: number, l: number, h: number, t: number, p: RGB, o: object) => box(kit, X + (long ? a : 0), y, Z + (long ? 0 : a), long ? l : t, h, long ? t : l, p, o);
  at(0, 0, 1.96, 0.34, 0.86, c, { bevel: 0.1, foot: 0.6 }); at(0, 0.34, 1.9, 0.76, 0.46, c, { bevel: 0.07, foot: 0.85, top: S("#8d908c") });
  for (const s of [-0.5, 0.5]) at(s, 0.78, 0.5, 0.15, 0.49, WHITE, {}); // the same white as the line
  for (const s of [-0.72, 0.72]) at(s, 1.1, 0.1, 0.07, 0.14, PAINT.dark, { top: PAINT.metal }); // lifting eyes
}
function stripe(kit: Kit, x0: number, z0: number, x1: number, z1: number, c: RGB, y = 0.014, seed = 0): void {
  const l = Math.max(x1 - x0, z1 - z0), ew = x1 - x0 > z1 - z0, n = Math.max(1, Math.round(l / 0.5));
  for (let i = 0; i < n; i++) { // worn paint: uneven ends, a gap now and then
    const a = i / n, b = (i + 1) / n - (rnd(i, seed, 81) < 0.16 ? 0.35 / n : 0), k = 0.72 + 0.28 * rnd(i, seed, 82), q = rnd(i, seed, 83) * 0.25, X0 = ew ? x0 + (x1 - x0) * a : x0, X1 = ew ? x0 + (x1 - x0) * b : x1 - (x1 - x0) * q, Z0 = ew ? z0 + (z1 - z0) * q : z0 + (z1 - z0) * a, Z1 = ew ? z1 : z0 + (z1 - z0) * b;
    quad(kit, "steel", [X0, y, Z1], [X1, y, Z1], [X1, y, Z0], [X0, y, Z0], mul(c, k));
  }
}
function frame(kit: Kit, x0: number, z0: number, x1: number, z1: number, w: number, c: RGB, y?: number): void {
  stripe(kit, x0, z0, x1, z0 + w, c, y, 1); stripe(kit, x0, z1 - w, x1, z1, c, y, 2); stripe(kit, x0, z0 + w, x0 + w, z1 - w, c, y, 3); stripe(kit, x1 - w, z0 + w, x1, z1 - w, c, y, 4);
}
function pad(kit: Kit, [x, z, w, d]: readonly number[]): void {
  frame(kit, x - 0.24, z - 0.24, x + w + 0.24, z + d + 0.24, 0.22, WHITE, 0.0);
  // four worn corners of the landing place
  const cx = x + w / 2, cz = z + d / 2;
  for (const a of [-1, 1]) for (const b of [-1, 1]) { const px = cx + a * 3.2, pz = cz + b * 2.4; stripe(kit, Math.min(px, px - a * 1.3), pz - 0.09, Math.max(px, px - a * 1.3), pz + 0.09, WHITE, 0.014, a + b * 3); stripe(kit, px - 0.09, Math.min(pz, pz - b * 1.1), px + 0.09, Math.max(pz, pz - b * 1.1), WHITE, 0.014, a * 5 + b); }
}

// ---- the landmarks. Each fills its solid cells like a wall: kerb along the north, 2.2 m high

/** the part of a block that may stand tall: everything but the 0.6 m kerb in the north */
const tall = ([x, z, w, d]: Rect) => ({ x0: x + 0.06, x1: x + w - 0.06, z0: z + 0.6, z1: z + d - 0.06 });
function plinth(kit: Kit, [x, z, w, d]: Rect): void { box(kit, x + w / 2, 0, z + d / 2, w, KERB_H, d, PAINT.plinth, { bevel: 0.05, foot: 0.6, top: PAINT.plinthTop }); }

/** One slab of Keystone's vault: a hand-thick armoured door lying open, bands, bolts and a hand wheel on top. */
function vault(kit: Kit, at: Rect, toward: number): void {
  plinth(kit, at);
  const { x0, x1, z0, z1 } = tall(at), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0, c = S("#4c5357"), t = S("#727b80"), H = WALL_H;
  box(kit, cx, KERB_H, cz, w - 0.16, H - KERB_H - 0.14, d - 0.1, c, { bevel: 0.12, foot: 0.6, top: t, edge: S("#9ba3a5") });
  for (const s of [-1, 0, 1]) { // the bands, with their bolts
    const z = cz + s * (d / 2 - 0.34);
    if (s) { box(kit, cx, KERB_H, z, w, H - KERB_H, 0.52, S("#5b6266"), { bevel: 0.07, foot: 0.65, top: S("#868e91"), edge: PAINT.edge }); for (let i = 0; i < 4; i++) rod(kit, [cx - 0.6 + i * 0.4, H, z], [cx - 0.6 + i * 0.4, H + 0.04, z], 0.07, 6, PAINT.metal, PAINT.edge); }
  }
  // locking bars, drawn back into the slab, on the flag's side
  const sx = toward > 0 ? x1 : x0;
  for (let i = 0; i < 4; i++) { const z = cz + (i - 1.5) * 0.66; rod(kit, [sx - toward * 0.5, 1.25, z], [sx, 1.25, z], 0.17, 10, PAINT.edge, PAINT.edge); rod(kit, [sx - toward * 0.24, 1.25, z], [sx - toward * 0.1, 1.25, z], 0.24, 10, PAINT.trim, PAINT.trim); }
  // the wheel
  const y = H - 0.1, R = 0.58, n = 18;
  rod(kit, [cx, y - 0.1, cz], [cx, y + 0.02, cz], 0.74, 20, PAINT.dark, PAINT.dark);
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832; rod(kit, [cx + Math.cos(a) * R, y + 0.06, cz + Math.sin(a) * R], [cx + Math.cos(b) * R, y + 0.06, cz + Math.sin(b) * R], 0.06, 5, PAINT.trim); }
  for (let i = 0; i < 3; i++) { const a = i * 1.0472 + 0.3, c2 = Math.cos(a) * R, s2 = Math.sin(a) * R; rod(kit, [cx - c2, y + 0.05, cz - s2], [cx + c2, y + 0.05, cz + s2], 0.045, 5, PAINT.metal); }
  rod(kit, [cx, y, cz], [cx, y + 0.1, cz], 0.16, 10, PAINT.metal, PAINT.edge);
}

/** The Cistern: one big open tank of dark water, a grating over it, pumps in its corners. */
function cistern(kit: Kit, at: Rect): void {
  plinth(kit, at);
  const { x0, x1, z0, z1 } = tall(at), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, R = Math.min(x1 - x0, z1 - z0) / 2, H = WALL_H, N = 32, c = S("#5f6a63"), y = H - 0.34;
  const P = (i: number, r: number, h: number): V3 => [cx + Math.cos((i / N) * 6.28319) * r, h, cz + Math.sin((i / N) * 6.28319) * r];
  const deep = hex("#18282b"), shallow = hex("#25393b"), glint = hex("#3f5a5b");
  for (let i = 0; i < N; i++) {
    const a = i + 1, out = (h0: number, h1: number, r: number, k: RGB, k2 = k) => quad(kit, "steel", P(a, r, h0), P(i, r, h0), P(i, r, h1), P(a, r, h1), k, k, k2, k2);
    out(KERB_H, H, R, mul(c, 0.62), c);
    quad(kit, "steel", P(a, R, H), P(i, R, H), P(i, R - 0.2, H), P(a, R - 0.2, H), S("#8f9890")); // the rim
    quad(kit, "steel", P(i, R - 0.2, y), P(a, R - 0.2, y), P(a, R - 0.2, H), P(i, R - 0.2, H), PAINT.dark); // its inside
    quad(kit, "glow", P(a, R - 0.2, y), P(i, R - 0.2, y), P(i, R * 0.55, y), P(a, R * 0.55, y), shallow, shallow, deep, deep);
    tri(kit, "glow", P(a, R * 0.55, y), P(i, R * 0.55, y), [cx, y, cz], deep);
    if (i % 4 === 0) { const [q, , s] = P(i, R + 0.02, 0); box(kit, q, KERB_H, s, 0.12, H - KERB_H - 0.03, 0.12, mul(c, 0.8), { yaw: -(i / N) * 6.28319, top: S("#8f9890") }); }
  }
  for (const h of [0.9, 1.6]) for (let i = 0; i < N; i++) quad(kit, "steel", P(i + 1, R + 0.03, h), P(i, R + 0.03, h), P(i, R + 0.03, h + 0.1), P(i + 1, R + 0.03, h + 0.1), S("#77817a"));
  // light on the water: a few long, still streaks
  for (let i = 0; i < 9; i++) { const a = rnd(i, 7, 1) * 6.28, r = rnd(i, 7, 2) * R * 0.72, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r, l = 0.25 + rnd(i, 7, 3) * 0.45; tri(kit, "glow", [x - l, y + 0.01, z], [x, y + 0.01, z + 0.045], [x + l, y + 0.01, z], glint); tri(kit, "glow", [x - l, y + 0.01, z], [x + l, y + 0.01, z], [x, y + 0.01, z - 0.045], glint); }
  // the walkway across, and the intake
  box(kit, cx, H - 0.06, cz + 0.35, 2 * R - 0.1, 0.06, 0.62, PAINT.metal, { top: mul(PAINT.metal, 0.9) });
  for (let i = 0; i < 15; i++) box(kit, cx - R + 0.3 + i * ((2 * R - 0.6) / 14), H, cz + 0.35, 0.05, 0.02, 0.58, PAINT.dark);
  for (const s of [-1, 1]) box(kit, cx, H, cz + 0.35 + s * 0.31, 2 * R - 0.1, 0.05, 0.06, PAINT.trim);
  rod(kit, [cx + 0.9, y - 0.2, cz - 1.1], [cx + 0.9, H - 0.02, cz - 1.1], 0.24, 12, PAINT.rust, PAINT.dark);
  // the valve wall behind it, and what fills the square's corners
  box(kit, cx, KERB_H, z0 + 0.3, x1 - x0 - 0.5, 1.6, 0.5, PAINT.desk, { bevel: 0.05, foot: 0.6, top: PAINT.deskTop });
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    const px = a < 0 ? x0 + 0.42 : x1 - 0.42, pz = b < 0 ? z0 + 0.42 : z1 - 0.42, h = b > 0 ? 1.95 : 2.0;
    box(kit, px, KERB_H, pz, 0.8, 0.5, 0.8, PAINT.engine, { bevel: 0.05, foot: 0.7, top: mul(PAINT.engine, 1.25) });
    rod(kit, [px, 0.8, pz], [px, h, pz], 0.24, 10, a * b > 0 ? PAINT.rust : PAINT.metal, PAINT.edge); rod(kit, [px, h - 0.16, pz], [px, h - 0.06, pz], 0.3, 10, PAINT.trim, PAINT.trim);
    rod(kit, [px, h - 0.35, pz], [cx + a * R * 0.72, h - 0.35, cz + b * R * 0.72], 0.11, 8, PAINT.metal);
  }
}

const COPPER = S("#4f3c31"), COPPER2 = S("#66503f");
/** The Dynamo: three drums on one shaft, steel, copper and steel again. */
function dynamo(kit: Kit, at: Rect): void {
  plinth(kit, at);
  const { x0, x1, z0, z1 } = tall(at), cx = (x0 + x1) / 2, R = (x1 - x0) / 2, y = WALL_H - R - 0.02, c = S("#5a6063"), n = Math.max(1, Math.round((z1 - z0) / 2.5)), l = (z1 - z0) / n;
  box(kit, cx, KERB_H, (z0 + z1) / 2, 2 * R, y - KERB_H - 0.1, z1 - z0, PAINT.desk, { bevel: 0.04, foot: 0.6 }); // the bed: no one looks through
  rod(kit, [cx, y, z0], [cx, y, z1], 0.3, 10, PAINT.metal, PAINT.edge);
  for (let i = 0; i < n; i++) {
    const a = z0 + i * l + 0.08, b = a + l - 0.16, Z = (q: number): V3 => [cx, y, a + (b - a) * q];
    rod(kit, Z(0), Z(0.24), R * 0.98, 20, c, S("#767d80")); rod(kit, Z(0.76), Z(1), R * 0.98, 20, c, S("#767d80"));
    rod(kit, Z(0.2), Z(0.8), R * 0.86, 20, COPPER);
    for (let k = 0; k < 6; k++) rod(kit, Z(0.27 + k * 0.083), Z(0.3 + k * 0.083), R * 0.9, 20, COPPER2, COPPER2); // windings
    for (const q of [0.02, 0.2, 0.77, 0.95]) rod(kit, Z(q), Z(q + 0.03), R, 20, PAINT.edge, PAINT.edge);
    box(kit, cx, WALL_H - 0.16, a + (b - a) * 0.12, 0.34, 0.15, 0.24, PAINT.dark, { top: PAINT.trim }); // terminal box
    for (let k = 0; k < 8; k++) { const q = (k / 8) * 6.2832 + 0.2; rod(kit, [cx + Math.cos(q) * R * 0.72, y + Math.sin(q) * R * 0.72, b], [cx + Math.cos(q) * R * 0.72, y + Math.sin(q) * R * 0.72, b + 0.05], 0.06, 6, PAINT.metal, PAINT.edge); }
  }
  rod(kit, [cx, y, z1 - 0.08], [cx, y, z1 + 0.02], 0.34, 12, PAINT.trim, PAINT.trim);
}

const LOADS = ["#565844", "#55504a", "#50575a", "#4b413a", "#6a6650"].map(S);
/** A long stack: an iron rack two metres deep with cases to the top; no two bays alike. */
function stacks(kit: Kit, at: Rect, seed: number): void {
  plinth(kit, at);
  const { x0, x1, z0, z1 } = tall(at), cx = (x0 + x1) / 2, w = x1 - x0, H = WALL_H, n = Math.max(1, Math.round((z1 - z0) / 1.5)), l = (z1 - z0) / n;
  box(kit, cx, KERB_H, (z0 + z1) / 2, w - 0.5, H - 0.75, z1 - z0 - 0.3, PAINT.dark); // no one looks through
  for (let i = 0; i <= n; i++) for (const s of [-1, 1]) box(kit, cx + s * (w / 2 - 0.05), KERB_H, Math.min(z1 - 0.05, Math.max(z0 + 0.05, z0 + i * l)), 0.1, H - KERB_H, 0.1, PAINT.trim, { foot: 0.6, top: mul(PAINT.trim, 1.3) });
  for (const y of [0.85, 1.42]) { box(kit, cx, y, (z0 + z1) / 2, w, 0.07, z1 - z0, PAINT.metal, { top: mul(PAINT.metal, 0.7) }); }
  for (let i = 0; i < n; i++) {
    const z = z0 + (i + 0.5) * l, r = (k: number) => rnd(i, seed, 50 + k), pick = (k: number) => LOADS[Math.floor(r(k) * LOADS.length)];
    for (const [y, h] of [[KERB_H, 0.46], [0.92, 0.42]]) for (const s of [-1, 1]) { const c = pick(y > 0.5 ? 1 : 2); box(kit, cx + s * (w / 2 - 0.3), y, z + (r(3) - 0.5) * 0.15, 0.56, h, l * (0.6 + 0.25 * r(4)), c, { bevel: 0.03, top: mul(c, 1.25) }); box(kit, cx + s * (w / 2 - 0.02), y + h * 0.4, z, 0.03, 0.1, 0.26, PAINT.dark); }
    // the top, which is what the game's camera sees
    const kind = Math.floor(r(5) * 3), y = 1.49, h = H - y;
    if (kind === 0) { const c = pick(6); box(kit, cx, y, z, w - 0.3, h - 0.05 * r(7), l - 0.22, c, { bevel: 0.05, foot: 0.7, top: mul(c, 1.3) }); for (const s of [-0.5, 0.5]) box(kit, cx + s, y, z, 0.09, h + 0.01, l - 0.18, PAINT.metal); }
    else if (kind === 1) for (const s of [-1, 1]) { const c = pick(8 + s); box(kit, cx + s * w * 0.235, y, z, w * 0.42, h * (0.75 + 0.25 * r(9 + s)), l - 0.25, c, { bevel: 0.04, foot: 0.7, yaw: (r(12 + s) - 0.5) * 0.08, top: mul(c, 1.3) }); box(kit, cx + s * w * 0.235, y + 0.03, z, w * 0.43, h * 0.5, 0.08, PAINT.metal); }
    else for (const s of [-1, 0, 1]) for (const q of [-1, 1]) { const c = r(20 + s * 2 + q) < 0.5 ? S("#4f4038") : PAINT.tank; rod(kit, [cx + s * 0.57, y, z + q * l * 0.22], [cx + s * 0.57, y + h - 0.06, z + q * l * 0.22], 0.26, 12, c, mul(c, 1.35)); rod(kit, [cx + s * 0.57, y + h - 0.1, z + q * l * 0.22], [cx + s * 0.57, y + h - 0.02, z + q * l * 0.22], 0.275, 12, mul(c, 1.5), mul(c, 0.8)); }
  }
}

/** Signal House: a dish on a mast at each inner corner of the H, on the wall tops. */
export const mastsOf = ([x, z, w, d]: Rect): [number, number][] => [[x, z - 2], [x + w - 1, z - 2], [x, z + d + 1], [x + w - 1, z + d + 1]];
function masts(kit: Kit, at: Rect, m: SiegeMap): void {
  mastsOf(at).forEach(([cx, cz], i) => {
    // it leans out over the walls beside it, not over where you walk
    const w = (i: number, j: number) => Number(m.at(cx + i, cz + j) === WALL), x = cx + 0.5 + 0.16 * (w(1, 0) - w(-1, 0)), z = cz + 0.5 + 0.16 * (w(0, 1) - w(0, -1)), H = WALL_H, y = H + 0.95, a = [2.4, 0.8, 2.0, 1.1][i], n = 20, R = 0.82;
    box(kit, x, H, z, 0.56, 0.16, 0.9, PAINT.dado, { bevel: 0.03, top: PAINT.metal });
    rod(kit, [x, H + 0.1, z], [x, y + 0.1, z], 0.075, 8, PAINT.metal, PAINT.edge); rod(kit, [x, H + 0.16, z + 0.34], [x, y - 0.35, z], 0.03, 5, PAINT.metal);
    // the dish looks up and out, its hollow toward the camera
    const f = unit([Math.cos(a) * 0.62, 0.72, Math.sin(a) * 0.62]), u = unit(cross([0, 1, 0], f)), v = cross(f, u), c: V3 = [x - f[0] * 0.3, y + 0.12, z - f[2] * 0.3];
    const P = (k: number, r: number, h: number): V3 => { const q = (k / n) * 6.28319, s = Math.cos(q) * r, t = Math.sin(q) * r; return [c[0] + u[0] * s + v[0] * t + f[0] * h, c[1] + u[1] * s + v[1] * t + f[1] * h, c[2] + u[2] * s + v[2] * t + f[2] * h]; };
    const C = S("#a5a89f"), D = S("#7e827c");
    for (let k = 0; k < n; k++) for (const [r0, h0, r1, h1, p] of [[0, 0, R * 0.55, 0.1, D], [R * 0.55, 0.1, R * 0.93, 0.31, C], [R * 0.93, 0.31, R, 0.36, S("#cfccc0")]] as [number, number, number, number, RGB][]) {
      quad(kit, "steel", P(k, r0, h0), P(k, r1, h1), P(k + 1, r1, h1), P(k + 1, r0, h0), p); quad(kit, "steel", P(k + 1, r0, h0 - 0.03), P(k + 1, r1, h1 - 0.03), P(k, r1, h1 - 0.03), P(k, r0, h0 - 0.03), PAINT.dado);
    }
    rod(kit, P(0, 0, 0), P(0, 0, 0.62), 0.035, 5, PAINT.metal, PAINT.trim); rod(kit, P(0, 0, 0.54), P(0, 0, 0.7), 0.11, 8, PAINT.trim, PAINT.dark);
  });
}

/** A workshop's bay: rails for the gantry, an edge of yellow bars, posts at both gates. */
function bay(kit: Kit, b: Base, sign = 1): void {
  const [x, z] = b.workshop!, Y = PAINT.trim, hx = 2.1, hz = 3.4, gates = (b.doors ?? []).filter((d) => d[2] === 6 && Math.abs(d[0] + 3 - x) < 2);
  for (let i = 0; i < 26; i++) { // bars all the way round
    const side = i < 9 ? 0 : i < 18 ? 1 : i < 22 ? 2 : 3, k = side < 2 ? (i % 9) - 4 : ((i - 18) % 4) - 1.5;
    const px = side < 2 ? x + (side ? hx : -hx) : x + k * 1.0, pz = side < 2 ? z + k * 0.75 : z + (side === 2 ? -hz : hz), c = mul(Y, 0.75 + 0.3 * rnd(i, 4, 90));
    if (side < 2) quad(kit, "steel", [px - 0.13, 0.014, pz + 0.2], [px + 0.13, 0.014, pz + 0.3], [px + 0.13, 0.014, pz - 0.1], [px - 0.13, 0.014, pz - 0.2], c);
    else quad(kit, "steel", [px - 0.3, 0.014, pz + 0.13], [px + 0.2, 0.014, pz + 0.13], [px + 0.3, 0.014, pz - 0.13], [px - 0.2, 0.014, pz - 0.13], c);
  }
  const ends = gates.map((d) => d[1] + 0.5), z0 = Math.min(z - 4, ...ends) + 0.7, z1 = Math.max(z + 4, ...ends) - 0.7;
  for (const s of [-1, 1]) { box(kit, x + s * 1.45, 0, (z0 + z1) / 2, 0.3, 0.012, z1 - z0, PAINT.dark); for (const q of [-0.07, 0.07]) box(kit, x + s * 1.45 + q, 0, (z0 + z1) / 2, 0.05, 0.035, z1 - z0, PAINT.metal, { top: PAINT.edge }); }
  shop(kit, x, z, gates.some((d) => d[1] < z), gates.some((d) => d[1] > z), sign);
  for (const [gx, gz, w] of gates) for (const px of [gx - 0.18, gx + w + 0.18]) {
    box(kit, px, 0, gz + 0.78, 0.36, WALL_H + 0.14, 0.52, PAINT.dado, { bevel: 0.04, foot: 0.6, top: Y, edge: Y });
    for (let i = 0; i < 3; i++) box(kit, px, 0.5 + i * 0.55, gz + 1.052, 0.26, 0.24, 0.024, i === 1 ? mul(Y, 0.8) : Y);
  }
}

/** What makes the hall a workshop: the floor lifts the car's parts come up on, oil, tools laid out on mats, and a cogwheel with a
 *  spanner painted on the floor inside each gate. All of it flat, so the car and everybody else walks over it. */
function shop(kit: Kit, x: number, z: number, north: boolean, south: boolean, sign = 1): void {
  const Y = mul(PAINT.trim, 0.9), C = mul(Y, sign), flat = (px: number, pz: number, w: number, d: number, c: RGB, h = 0.01) => box(kit, px, 0, pz, w, h, d, c);
  const lift = (px: number, pz: number, w: number, d: number) => { // two dark leaves in a bright frame
    flat(px, pz, w, d, PAINT.edge, 0.008); const wide = w > d;
    for (const s of [-1, 1]) { const lx = px + (wide ? (s * w) / 4 : 0), lz = pz + (wide ? 0 : (s * d) / 4); flat(lx, lz, wide ? w / 2 - 0.07 : w - 0.1, wide ? d - 0.1 : d / 2 - 0.07, mul(PAINT.dark, 0.8), 0.014); flat(lx - (wide ? s * 0.1 : 0), lz - (wide ? 0 : s * 0.1), wide ? 0.06 : w * 0.3, wide ? d * 0.3 : 0.06, Y, 0.018); }
  };
  lift(x, z - 2.88, 3.6, 0.95); lift(x, z + 2.88, 3.6, 0.95); lift(x - 1.78, z, 0.55, 4.5); lift(x + 1.78, z, 0.55, 4.5);
  for (let i = 0; i < 9; i++) { // oil under where the car stands
    const a = rnd(i, 1, 51) * 6.28, r = Math.sqrt(rnd(i, 2, 51)) * 1.1, s = 0.12 + rnd(i, 3, 51) * 0.3, px = x + Math.cos(a) * r * 0.8, pz = z + Math.sin(a) * r * 1.6, n = 9;
    for (let k = 0; k < n; k++) { const u = (k / n) * 6.283, v = ((k + 1) / n) * 6.283, e = (q: number) => s * (0.75 + 0.4 * rnd(i, q % n, 52)); tri(kit, "steel", [px, 0.009, pz], [px + Math.cos(v) * e(k + 1), 0.009, pz + Math.sin(v) * e(k + 1)], [px + Math.cos(u) * e(k), 0.009, pz + Math.sin(u) * e(k)], [0.012, 0.011, 0.01]); }
  }
  for (const s of [north ? -1 : 0, south ? 1 : 0]) {
    if (!s) continue;
    const cz = z + s * 6.1, N = 10, R = 0.92; // the cogwheel: a ring and its teeth, with a spanner across it
    for (let k = 0; k < N * 2; k++) {
      const a = (k / (N * 2)) * 6.2832, b = ((k + 1) / (N * 2)) * 6.2832, out = k % 2 ? R : R * 1.24, at = (q: number, r: number): V3 => [x + Math.cos(q) * r, 0.012, cz + Math.sin(q) * r];
      quad(kit, "steel", at(b, R * 0.7), at(b, out), at(a, out), at(a, R * 0.7), mul(C, 0.8 + 0.25 * rnd(k, 5, 53)));
    }
    const bar = (u0: number, u1: number, v0: number, v1: number) => { const c = 0.7071, at = (u: number, v: number): V3 => [x + (u - v) * c, 0.013, cz + (u + v) * c]; quad(kit, "steel", at(u0, v1), at(u1, v1), at(u1, v0), at(u0, v0), C); };
    bar(-0.34, 0.34, -0.09, 0.09); for (const e of [-1, 1]) { bar(Math.min(e * 0.34, e * 0.46), Math.max(e * 0.34, e * 0.46), -0.19, 0.19); for (const q of [-1, 1]) bar(Math.min(e * 0.46, e * 0.58), Math.max(e * 0.46, e * 0.58), Math.min(q * 0.08, q * 0.19), Math.max(q * 0.08, q * 0.19)); }
  }
  for (const [mx, mz, n] of [[x + 2.75, z + 2.6, 0], [x + 2.75, z - 4.3, 7]]) { // spanners, a hammer and a box of bolts on a mat
    flat(mx, mz, 0.8, 1.15, [0.02, 0.022, 0.024], 0.012);
    for (let i = 0; i < 4; i++) { const pz = mz - 0.42 + i * 0.2, l = 0.34 + i * 0.06; box(kit, mx - 0.05, 0.01, pz, l, 0.03, 0.05, PAINT.metal, { top: PAINT.edge }); for (const e of [-1, 1]) box(kit, mx - 0.05 + (e * l) / 2, 0.01, pz, 0.09, 0.035, 0.12, PAINT.metal, { top: PAINT.edge }); }
    box(kit, mx - 0.08, 0.01, mz + 0.42, 0.46, 0.04, 0.05, mul(Y, 0.9)); box(kit, mx - 0.3, 0.01, mz + 0.42, 0.1, 0.08, 0.2, PAINT.metal, { top: PAINT.edge }); box(kit, mx + 0.24, 0.01, mz + 0.36 - n * 0.01, 0.2, 0.1, 0.26, mul(Y, 0.9), { top: PAINT.dark });
  }
}

/** The whole map. `out`: metres of land drawn past the edge; the file says how much can ever be seen. */
export function buildMap(f: MapPicture, out = Math.max(f.landscape, 28) + 12 + FAR): Kit {
  const kit = newKit(), m = new SiegeMap(f), rocks = rockCells(f, m), marks = landmarks(f, m), safe = (p: readonly [string, number, number]) => f.safe.find((s) => inside(p[1], p[2], s));
  terrain(kit, m.size, out);
  boulders(kit, f, m, rocks);
  const props = f.props ?? [];
  buildBase(kit, planOf(f, m, rocks, marks), props.filter((p) => !safe(p)).map(([kind, x, z]): Prop => ({ kind: kind as PropKind, x, z })));
  for (const p of props) if (safe(p)) { const [w, d] = PROP_SIZE[p[0] as PropKind]; barrier(kit, p[1], p[2], w, d); }
  for (const s of f.safe) pad(kit, s);
  const mid = (f.bases ?? []).find((b) => b.id === "centre")?.mark;
  marks.forEach((k, i) => {
    if (k.kind === "vault") vault(kit, k.at, mid && k.at[0] + k.at[2] / 2 < mid[0] + mid[2] / 2 ? 1 : -1);
    else if (k.kind === "cistern") cistern(kit, k.at);
    else if (k.kind === "dynamo") dynamo(kit, k.at);
    else if (k.kind === "stacks") stacks(kit, k.at, i);
    else if (k.kind === "masts") masts(kit, k.at, m);
    else landmark(kit, k.kind, k.at, marks.findIndex((q) => q.kind === k.kind) === i);
    // a thin wall that runs into the block from the north closes up to it over the kerb
    if (k.kind !== "masts") for (let x = k.at[0]; x < k.at[0] + k.at[2]; x++) if (m.at(x, k.at[1] - 1) === WALL) box(kit, x + 0.5, KERB_H, k.at[1] + 0.3, 0.6, WALL_H - KERB_H, 0.62, PAINT.face, { foot: 0.7, top: PAINT.top });
  });
  for (const b of f.bases ?? []) { if (b.workshop) bay(kit, b, f.earth ? 0.41 : 1); const k = KNOWN[b.id]; if (k in STREW) relatives(kit, k as LandKind, b.x!, b.y!); }
  diggings(kit, f, m);
  const flags = Number((f.mode as { flags?: number }).flags ?? 0);
  for (const [x, z] of (f.places ?? []).slice(0, flags)) socket(kit, x, z);
  return f.earth ? seenOnly(kit) : kit; // a third of it is never seen
}
