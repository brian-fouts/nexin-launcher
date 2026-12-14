// Flintlock Flags arena layout (level art plan 2026-12-11 step 3; brief docs/art/flintlock-flags.md "Level art pass";
// tech L1-L8, C1-C3). DOM-free and three-free: every tile and cliff edge becomes plain mesh data (positions, world-space
// UVs, normals, indices) that flintlockArenaView.ts turns into a handful of static meshes. Tested in
// flintlockArena.test.ts: tops equal Heights.ground, cliff faces only on cliff edges, jitter bound, UV scale, and the
// draw-call / triangle budget (L1/L2) counted from the layout.
import { ARENA_TEXTURES, type ArenaName, type TexSet } from "./flintlockArenaTextures";
import { Heights, tileBox } from "./flintlockLogic";
import { PARAPET_DEPTH, PARAPET_H, bakeParapet, bakeStairs, bakeWall, type Kit, type KitName } from "./flintlockKit";
import type { RockDraw } from "./flintlockRock";
import { BANNER_TRIS, FLAG_TRIS, ROOM_CALLS } from "./flintlockRooms";

export const WALL_DRAW = 110; // walls block everything on the server; drawn lower so the tilted camera sees past them

/** The parts of the server's static info the arena needs. */
export type ArenaStatic = { arena: string; grid: string[]; tile: number; lh: number; wall_h: number;
  bases: [number, number][]; capture_r: number };

export type MeshData = { pos: number[]; uv: number[]; nrm: number[]; idx: number[] };
const mesh = (): MeshData => ({ pos: [], uv: [], nrm: [], idx: [] });
export const tris = (m: MeshData) => m.idx.length / 3;

/** A cliff (a drop of a whole level or more: hs.cliff) or a riser (a part-level step next to a ramp). */
export type Face = { kind: "cliff" | "riser"; cx: number; cy: number; dx: number; dy: number; foot: number; top: number };

/** Kenney kit wall piece on a wall tile (Old Fort): `wall` mid-run, `wall-pillar` at ends, corners, junctions and
 *  lone tiles. `alongX`: the piece's run (its merlon rows) lies along world x (else along z). */
export type WallPiece = { cx: number; cy: number; piece: "wall" | "wall-pillar"; alongX: boolean };
/** A stair flight on a ramp tile: from `foot` (level below) up to `top` (level above), climbing toward (dx, dy). */
export type Stair = { cx: number; cy: number; lv: number; foot: number; top: number; dx: number; dy: number };

/** Arenas drawn with the Kenney castle kit (step 4); the others (Quarry) with the rock pieces (flintlockRock.ts, step 5). */
export const KIT_ARENAS: ReadonlySet<ArenaName> = new Set<ArenaName>(["Old Fort"]);

export type Layout = {
  arena: ArenaName;
  /** Kit walls, stairs and parapets (Old Fort); else rock blocks, steps and lips (Quarry). */
  kit: boolean;
  heights: Heights;
  /** Walkable flat tiles per level 0/1/2: [cx, cy]. */
  floors: [number, number][][];
  faces: Face[];
  walls: [number, number][];
  ramps: [number, number, number][]; // cx, cy, level (0.5 / 1.5)
  rails: Face[]; // cliff edges of level 1+ tops: kit parapets (Old Fort), rock lips (Quarry); none on a gap rim (A8)
  wallPieces: WallPiece[];
  stairs: Stair[];
  bases: { x: number; z: number; y: number; r: number }[];
};

export function isArenaName(n: string): n is ArenaName { return n in ARENA_TEXTURES; }

/** Every tile and edge of the arena, mapped to a piece kind. Throws on an arena we have no art for. */
export function arenaLayout(st: ArenaStatic): Layout {
  if (!isArenaName(st.arena)) throw new Error(`no arena art for ${st.arena}`);
  const hs = new Heights(st.grid, st.tile, st.lh, st.wall_h);
  const kit = KIT_ARENAS.has(st.arena);
  const L: Layout = { arena: st.arena, kit, heights: hs, floors: [[], [], []], faces: [], walls: [], ramps: [], rails: [], wallPieces: [],
    stairs: [], bases: [] };
  const isRamp = (l: number | null) => l !== null && l % 1 !== 0;
  for (let cy = 0; cy < hs.rows; cy++) for (let cx = 0; cx < hs.cols; cx++) {
    const lv = hs.levelAt(cx, cy);
    if (lv === null) { L.walls.push([cx, cy]); L.wallPieces.push(wallPiece(hs, cx, cy)); continue; }
    if (isRamp(lv)) { L.ramps.push([cx, cy, lv]); L.stairs.push(stair(hs, cx, cy, lv)); }
    else L.floors[lv].push([cx, cy]);
    if (isRamp(lv)) continue; // the stair flight (kit stairs or rock steps) draws the ramp tile's sides
    for (const [dx, dy] of DIRS) {
      let nb = hs.levelAt(cx + dx, cy + dy);
      // a face toward a ramp tile runs down to the stair's foot (the wall the flight leans on)
      if (isRamp(nb)) nb = Math.floor(nb!);
      if (nb === null || nb >= lv) continue; // walls and higher ground draw their own sides
      const face: Face = { kind: hs.cliff(cx, cy, dx, dy) ? "cliff" : "riser", cx, cy, dx, dy, foot: nb * st.lh, top: lv * st.lh };
      L.faces.push(face);
      if (face.kind === "cliff" && lv >= 1 && !gapRim(hs, cx, cy, dx, dy)) L.rails.push(face);
    }
  }
  L.bases = st.bases.map(([x, y]) => ({ x, z: y, y: hs.ground(x, y), r: st.capture_r }));
  return L;
}
const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** A8 (jump plan step 3): is this cliff edge of tile (cx, cy) the rim of a jump gap, i.e. 1-2 tiles of flat ground
 *  lower than this top, then another top above that gap floor? Rims get a coping break (Old Fort) or a break in the
 *  rock lip (Quarry), so the takeoff reads as open. */
export function gapRim(hs: Heights, cx: number, cy: number, dx: number, dy: number): boolean {
  const lv = hs.levelAt(cx, cy);
  if (lv === null || lv % 1) return false;
  let floor = -Infinity;
  for (let k = 1; k <= 3; k++) {
    const l = hs.levelAt(cx + dx * k, cy + dy * k);
    if (l === null || l % 1) return false;
    if (k > 1 && l > floor) return true;
    if (l >= lv) return false;
    floor = Math.max(floor, l);
  }
  return false;
}

/** The kit piece for a wall tile: `wall` when its wall neighbours form one straight run through it (both ends),
 *  else `wall-pillar` (an end, a corner, a junction or a lone tile). Runs along the axis with more wall neighbours. */
export function wallPiece(hs: Heights, cx: number, cy: number): WallPiece {
  const w = (dx: number, dy: number) => cx + dx >= 0 && cy + dy >= 0 && cx + dx < hs.cols && cy + dy < hs.rows && hs.levelAt(cx + dx, cy + dy) === null;
  const e = w(1, 0), we = w(-1, 0), n = w(0, -1), s = w(0, 1);
  const nx = +e + +we, nz = +n + +s;
  if (nx === 2 && nz === 0) return { cx, cy, piece: "wall", alongX: true };
  if (nz === 2 && nx === 0) return { cx, cy, piece: "wall", alongX: false };
  return { cx, cy, piece: "wall-pillar", alongX: nx >= nz };
}

/** The stair on a ramp tile: it climbs toward the neighbour on the level above (the first in E, W, S, N order). */
export function stair(hs: Heights, cx: number, cy: number, lv: number): Stair {
  const foot = Math.floor(lv), top = Math.ceil(lv);
  const up = DIRS.find(([dx, dy]) => hs.levelAt(cx + dx, cy + dy) === top) ?? DIRS.find(([dx, dy]) => (hs.levelAt(cx - dx, cy - dy) ?? -1) === foot) ?? [1, 0];
  return { cx, cy, lv, foot, top, dx: up[0], dy: up[1] };
}

// ------------------------------------------------------------------ mesh data
type P3 = [number, number, number];

/** Appends a quad (corners in any winding; flipped to face `n`). */
function quad(m: MeshData, c: P3[], uv: [number, number][], n: P3) {
  const i0 = m.pos.length / 3;
  for (let k = 0; k < 4; k++) { m.pos.push(...c[k]); m.uv.push(...uv[k]); m.nrm.push(...n); }
  const e1 = sub(c[1], c[0]), e2 = sub(c[2], c[0]);
  const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const front = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] > 0;
  if (front) m.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  else m.idx.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
}
const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** Each level's floor is shifted by this part of a repeat, so stacked levels never line up (brief). */
export const LEVEL_UV_OFFSET = 0.37;

/** Planar UV from world x/z (u east, v north), so the pattern runs on across tiles with no seam. */
export function floorUv(x: number, z: number, level: number, repeat: number): [number, number] {
  return [x / repeat + LEVEL_UV_OFFSET * level, -z / repeat + LEVEL_UV_OFFSET * level];
}

/** Ramp tiles whose stair flight starts on `level`: the floor runs on under the flight. */
export function underStairs(L: Layout, level: number): [number, number][] {
  return L.stairs.filter((s) => s.foot === level).map((s) => [s.cx, s.cy]);
}

export function floorMesh(L: Layout, level: number, set: TexSet): MeshData {
  const m = mesh(), T = L.heights.tile, y = tileBox(level, L.heights.lh, WALL_DRAW).top;
  for (const [cx, cy] of [...L.floors[level], ...underStairs(L, level)]) {
    const x0 = cx * T, x1 = x0 + T, z0 = cy * T, z1 = z0 + T;
    const c: P3[] = [[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]];
    quad(m, c, c.map(([x, , z]) => floorUv(x, z, level, set.repeat)), [0, 1, 0]);
  }
  return m;
}

/** The face's outward normal and its right-hand direction seen from outside (u runs along it). */
export function faceFrame(dx: number, dy: number): { n: P3; right: P3 } {
  const n: P3 = [dx, 0, dy];
  return { n, right: [n[2], 0, -n[0]] };
}

/** World-space face UV: u along the face, v = height above `foot`, both / repeat, rotated by the set's grain angle so
 *  the grain runs level (Quarry `quarry_wall`, step 2 ruling). Never stretched: 1 UV = `repeat` world units. */
export function faceUv(p: P3, right: P3, foot: number, set: TexSet): [number, number] {
  const u = (p[0] * right[0] + p[2] * right[2]) / set.repeat, v = (p[1] - foot) / set.repeat;
  const a = ((set.grainDeg ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [u * c - v * s, u * s + v * c];
}

export const FACE_SEG_U = 4; // segments along a 64-unit edge
export const FACE_SEG_H = 16; // world units per vertical segment
export const JITTER = 4; // most a face vertex moves out (into the lower tile): rough rock, never over a walkable top

/** Deterministic 0..1 from a world point (the same vertex always gets the same jitter). */
export function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/** The edge's two end points (x, z) of face f, in tile units * T. */
export function faceEdge(f: Face, T: number): [[number, number], [number, number]] {
  const { cx, cy, dx, dy } = f;
  if (dx === 1) return [[(cx + 1) * T, cy * T], [(cx + 1) * T, (cy + 1) * T]];
  if (dx === -1) return [[cx * T, cy * T], [cx * T, (cy + 1) * T]];
  if (dy === 1) return [[cx * T, (cy + 1) * T], [(cx + 1) * T, (cy + 1) * T]];
  return [[cx * T, cy * T], [(cx + 1) * T, cy * T]];
}

/** Cliff and riser faces: subdivided quads, inner vertices pushed out 0..JITTER (border vertices stay on the edge so
 *  the floor above meets the face with no gap and neighbouring faces share their seams). */
export function faceMesh(L: Layout, set: TexSet, kinds: Face["kind"][] = ["cliff", "riser"]): MeshData {
  const m = mesh(), T = L.heights.tile;
  for (const f of L.faces) {
    if (!kinds.includes(f.kind)) continue;
    const { n, right } = faceFrame(f.dx, f.dy);
    const [[ax, az], [bx, bz]] = faceEdge(f, T);
    const sv = Math.max(1, Math.round((f.top - f.foot) / FACE_SEG_H));
    const flat = (i: number, j: number): P3 =>
      [ax + ((bx - ax) * i) / FACE_SEG_U, f.foot + ((f.top - f.foot) * j) / sv, az + ((bz - az) * i) / FACE_SEG_U];
    const at = (i: number, j: number): P3 => {
      const [x, y, z] = flat(i, j);
      const inner = i > 0 && i < FACE_SEG_U && j > 0 && j < sv;
      const out = inner ? JITTER * hash3(x, y, z) : 0;
      return [x + n[0] * out, y, z + n[2] * out];
    };
    for (let i = 0; i < FACE_SEG_U; i++) for (let j = 0; j < sv; j++) {
      const ij: [number, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      // UVs from the un-jittered spot (u along the edge is unchanged by an outward push anyway)
      quad(m, ij.map(([a, b]) => at(a, b)), ij.map(([a, b]) => faceUv(flat(a, b), right, f.foot, set)), n);
    }
  }
  return m;
}

/** Every static mesh of the arena's ground, by piece. One draw call each (one material each). Walls, stairs and
 *  edges are kit pieces (kitMeshes, Old Fort) or rock pieces (flintlockRock.ts rockMeshes, Quarry). */
/** `skirt`: the 4 pieces of ground beyond the edge (step 7, skirtMeshes); `shelf`: the rock face from the Quarry's
 *  rim shelf down to the wall tops (shelfMesh; empty in kit arenas), drawn in the arena's stone set. */
export type ArenaMeshes = { floors: MeshData[]; cliffs: MeshData; skirt: MeshData[]; shelf: MeshData };

export function arenaMeshes(L: Layout): ArenaMeshes {
  const [floor, stone] = ARENA_TEXTURES[L.arena].sets;
  return {
    floors: [0, 1, 2].map((lv) => floorMesh(L, lv, floor)),
    cliffs: faceMesh(L, stone),
    skirt: skirtMeshes(L, ARENA_TEXTURES[L.arena].skirt),
    shelf: shelfMesh(L, stone),
  };
}

// ------------------------------------------------------------------ surroundings beyond the edge (step 7)
/** How far the skirt reaches past each arena edge (world units): the follow camera keeps the Gunner centred at any
 *  arena edge or corner, so the ground runs on past the walls far enough that the frustum never shows the void
 *  (checked for the player camera at every corner and the watcher camera at the middle, up to a 32:9 window). */
export const SKIRT = 2600;
/** The game camera (flintlockScene.ts follow): `up`/`back` above and behind the look point (x farK for the watcher's
 *  whole-map view), vertical fov, far plane. */
export const CAM = { up: 820, back: 430, fov: 45, far: 6000, farK: 1.9 };
/** The skirt's height: earth at the fort's foot (Old Fort); the Quarry's rim shelf one level above the wall tops,
 *  with a rock face down to them (shelfMesh), so the pit reads as cut into the hill (brief L-8). */
export function skirtY(L: Layout): number { return L.kit ? 0 : WALL_DRAW + L.heights.lh; }

/** Skirt grid cell (world units): each piece is a grid of these, so its vertex colours can carry the big patches. */
export const SKIRT_CELL = 260;

/** Smooth value noise 0..1 on a lattice of `scale` world units (deterministic: hash3 at the lattice corners). */
export function valueNoise(x: number, z: number, scale: number, seed = 0): number {
  const fx = x / scale, fz = z / scale, ix = Math.floor(fx), iz = Math.floor(fz);
  const tx = fx - ix, tz = fz - iz, sx = tx * tx * (3 - 2 * tx), sz = tz * tz * (3 - 2 * tz);
  const h = (a: number, b: number) => hash3(a * 17.13, seed * 3.7, b * 11.71);
  const top = h(ix, iz) + (h(ix + 1, iz) - h(ix, iz)) * sx, bot = h(ix, iz + 1) + (h(ix + 1, iz + 1) - h(ix, iz + 1)) * sx;
  return top + (bot - top) * sz;
}

/** The skirt's vertex colour at a point (linear RGB, multiplies the diffuse): big light and dark patches over the
 *  512 texture's small detail, so the ground past the edge never reads as one flat colour (step 7 review: "flat empty"),
 *  plus, in kit arenas (Old Fort), dull grass patches on the earth. Grey patches only in rock arenas (Quarry). */
export function skirtColour(x: number, z: number, grass: boolean): [number, number, number] {
  const v = 0.6 * valueNoise(x, z, 900, 1) + 0.4 * valueNoise(x, z, 330, 2);
  const k = 0.74 + 0.46 * v;
  if (!grass) return [k, k, k];
  const g0 = valueNoise(x, z, 620, 3), g = Math.min(1, Math.max(0, (g0 - 0.45) / 0.2));
  const gs = g * g * (3 - 2 * g); // smoothstep: soft-edged patches
  return [k * (1 - 0.3 * gs), k * (1 - 0.1 * gs), k * (1 - 0.42 * gs)];
}

/** The ground beyond the arena: 4 flat pieces (north and south full width plus corners, west and east the arena's
 *  height), meeting the arena edge with no gap; decoration only (not in Heights or rayGround, never walkable). Each is
 *  a grid of SKIRT_CELL cells with skirtColour vertex colours; still one draw call per piece, culled on its own. */
export function skirtMeshes(L: Layout, set: TexSet): (MeshData & { col: number[] })[] {
  const T = L.heights.tile, w = L.heights.cols * T, h = L.heights.rows * T, y = skirtY(L), S = SKIRT;
  const piece = (x0: number, z0: number, x1: number, z1: number) => {
    const m = { ...mesh(), col: [] as number[] };
    const nx = Math.max(1, Math.round((x1 - x0) / SKIRT_CELL)), nz = Math.max(1, Math.round((z1 - z0) / SKIRT_CELL));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const xa = x0 + ((x1 - x0) * i) / nx, xb = x0 + ((x1 - x0) * (i + 1)) / nx;
      const za = z0 + ((z1 - z0) * j) / nz, zb = z0 + ((z1 - z0) * (j + 1)) / nz;
      const c: P3[] = [[xa, y, za], [xa, y, zb], [xb, y, zb], [xb, y, za]];
      quad(m, c, c.map(([x, , z]) => skirtUv(x, z, set.repeat)), [0, 1, 0]);
      for (const [x, , z] of c) m.col.push(...skirtColour(x, z, L.kit));
    }
    return m;
  };
  return [piece(-S, -S, w + S, 0), piece(-S, h, w + S, h + S), piece(-S, 0, 0, h), piece(w, 0, w + S, h)];
}

/** How far the shelf face runs on down past the wall tops, hidden inside the border rock blocks: their broken tops
 *  dip below WALL_DRAW, and the face must meet them with no open gap anywhere. */
export const SHELF_SINK = 24;

/** The Quarry's shelf face (rock arenas only; empty for kit arenas): on the arena's outer edge, from the skirt (rim
 *  shelf) down past the border walls' tops, facing into the arena, subdivided like a cliff face (FACE_SEG_U per tile,
 *  FACE_SEG_H tall) with the inner vertices pushed into the arena by 0..JITTER (only over the border wall tiles, never
 *  over a walkable top). Its top edge is the skirt's inner edge, so shelf and face meet with no gap. World-space UVs. */
export function shelfMesh(L: Layout, set: TexSet): MeshData {
  const m = mesh();
  if (L.kit) return m;
  const T = L.heights.tile, w = L.heights.cols * T, h = L.heights.rows * T, top = skirtY(L), foot = WALL_DRAW - SHELF_SINK;
  // each side: its edge from a to b, and the normal into the arena
  const sides: [[number, number], [number, number], P3][] = [
    [[0, 0], [w, 0], [0, 0, 1]], [[w, h], [0, h], [0, 0, -1]], [[0, h], [0, 0], [1, 0, 0]], [[w, 0], [w, h], [-1, 0, 0]],
  ];
  const sv = Math.max(1, Math.round((top - foot) / FACE_SEG_H));
  for (const [[ax, az], [bx, bz], n] of sides) {
    const right: P3 = [n[2], 0, -n[0]];
    const su = Math.round((Math.hypot(bx - ax, bz - az) / T) * FACE_SEG_U);
    const flat = (i: number, j: number): P3 => [ax + ((bx - ax) * i) / su, foot + ((top - foot) * j) / sv, az + ((bz - az) * i) / su];
    const at = (i: number, j: number): P3 => {
      const [x, y, z] = flat(i, j);
      const out = i > 0 && i < su && j > 0 && j < sv ? JITTER * hash3(x, y, z) : 0;
      return [x + n[0] * out, y, z + n[2] * out];
    };
    for (let i = 0; i < su; i++) for (let j = 0; j < sv; j++) {
      const ij: [number, number][] = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      quad(m, ij.map(([a, b]) => at(a, b)), ij.map(([a, b]) => faceUv(flat(a, b), right, foot, set)), n);
    }
  }
  return m;
}

/** The skirt's texture turns SKIRT_TURN deg against the arena grid (CTF Quarry edge review: its repeat lined up with
 *  the walls and read as a patio grid). One turn for all 4 pieces, so they join with no seam; the material's
 *  large-scale blend (flintlockArenaView.ts skirtMacro) breaks the repeat up. */
export const SKIRT_TURN = 29;
/** The skirt UV of world (x, z): floorUv turned by SKIRT_TURN (still `repeat` world units per UV). */
export function skirtUv(x: number, z: number, repeat: number): [number, number] {
  const [u, v] = floorUv(x, z, 0, repeat), r = (SKIRT_TURN * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [c * u - s * v, s * u + c * v];
}

// ------------------------------------------------------------------ draw height on stairs (step 4 review ruling)
/** The body radius (server R): nothing stands closer than this to a cliff, so a corner where three heights meet is
 *  only ever passed at this distance. */
export const BODY_R = 18;

/** The stair's own profile: the foot level at the downhill edge to the top level at the uphill edge. */
function stairRaw(s: Stair, T: number, lh: number, x: number, y: number): number {
  const u = Math.min(1, Math.max(0, (x / T - s.cx - 0.5) * s.dx + (y / T - s.cy - 0.5) * s.dy + 0.5));
  return (s.foot + u * (s.top - s.foot)) * lh;
}

/** Where things are drawn on a stair (draw-only: the server's height, Heights.ground and rayGround stay flat at the
 *  ramp's half level), so a Gunner stands on the treads instead of floating or sinking. The stair profile (foot level
 *  at the downhill edge to the top level at the uphill edge), bent at the edges toward what the next tile draws there
 *  wherever you can walk across (step 5 live review: walking onto a flight from its side jumped up to a level):
 *  across the flight over half a tile from each side, then along it over BODY_R at the foot and top (only the corners
 *  change there). So the drawn height is continuous across every walkable edge of a ramp tile, from any side.
 *  null off the stairs. */
export function stairY(L: Layout, x: number, y: number): number | null {
  if (!L.stairs.length) return null;
  const hs = L.heights, T = hs.tile, lh = hs.lh, cx = Math.floor(x / T), cy = Math.floor(y / T);
  const idx = stairsOf(L);
  const s = idx.get(cy * hs.cols + cx);
  if (!s) return null;
  // local frame: u along the flight (0 = foot edge), w across it (0 = the side at -perp), both 0..T
  const px = -s.dy, py = s.dx; // across the flight
  const ox = (cx + 0.5) * T, oy = (cy + 0.5) * T;
  const at = (u: number, w: number): [number, number] => [ox + (u - T / 2) * s.dx + (w - T / 2) * px, oy + (u - T / 2) * s.dy + (w - T / 2) * py];
  const lx = x - ox, ly = y - oy;
  const u = Math.min(T, Math.max(0, lx * s.dx + ly * s.dy + T / 2)), w = Math.min(T, Math.max(0, lx * px + ly * py + T / 2));
  const raw = (uu: number, ww: number) => stairRaw(s, T, lh, ...at(uu, ww));
  /** What the tile across an edge draws at an edge point (null: no walking across there, nothing to meet). */
  const across = (ex: number, ey: number, nx: number, ny: number, mine: number): number | null => {
    const tx = cx + nx, ty = cy + ny, lv = hs.levelAt(tx, ty);
    if (lv === null || Math.abs(lv - s.lv) > 0.51) return null; // a cliff or a wall: nobody crosses it
    const o = idx.get(ty * hs.cols + tx);
    return o ? (mine + stairRaw(o, T, lh, ex, ey)) / 2 : lv * lh; // two flights meet halfway
  };
  const sideAt = (uu: number, side: 0 | 1) => { // the target on a side edge at uu (or the stair's own height)
    const [ex, ey] = at(uu, side * T), mine = raw(uu, side * T);
    return across(ex, ey, side ? px : -px, side ? py : -py, mine) ?? mine;
  };
  const sides = (uu: number, ww: number) => { // the profile bent to both sides (disjoint halves: each side exact)
    const a = Math.max(0, 1 - ww / (T / 2)), b = Math.max(0, ww / (T / 2) - 1);
    const r = raw(uu, ww);
    return r + a * (sideAt(uu, 0) - raw(uu, 0)) + b * (sideAt(uu, 1) - raw(uu, T));
  };
  let h = sides(u, w);
  for (const end of [0, 1] as const) { // foot and top: exact too, changing only the BODY_R next to them
    const d = end ? T - u : u, k = Math.max(0, 1 - d / BODY_R);
    if (!k) continue;
    const eu = end * T, [ex, ey] = at(eu, w), mine = sides(eu, w);
    const want = across(ex, ey, end ? s.dx : -s.dx, end ? s.dy : -s.dy, mine);
    if (want !== null) h += k * (want - mine);
  }
  return h;
}
/** The steepest the drawn ground under a Gunner may change, units a second: a bit over a flight climbed at run speed
 *  (a level per tile at RUN 200 u/s). Stepping onto a flight from its side bends twice as steep over half a tile;
 *  the eased height follows it at this rate instead of popping (CTO 2026-12-14: 14-18 px in one frame). */
export const GROUND_RATE = 240;
/** Off the stairs, a change bigger than this in one frame is a knock off a cliff: it snaps. On or next to a flight
 *  it always eases: where a flight's top meets a lower side tile the bent profile still steps up to ~57 units. */
export const GROUND_SNAP = 48;

/** The drawn ground under a Gunner this frame, eased from last frame's (`prev`, null: first sight or a respawn)
 *  toward `target` (FlintScene.ground) at GROUND_RATE. `stair`: on a ramp tile this frame or the last. In the air
 *  (jz > 0) it follows at once: the feet are ground + jz from the server's z, so the arc stays exact. Draw-only. */
export function easeGround(prev: number | null, target: number, dt: number, air: boolean, stair: boolean): number {
  if (prev === null || air) return target;
  const d = target - prev, max = GROUND_RATE * Math.min(Math.max(dt, 0), 0.25);
  if ((!stair && Math.abs(d) > GROUND_SNAP) || Math.abs(d) <= max) return target;
  return prev + Math.sign(d) * max;
}

function stairsOf(L: Layout): Map<number, Stair> {
  let idx = stairIndex.get(L);
  if (!idx) stairIndex.set(L, (idx = new Map(L.stairs.map((s) => [s.cy * L.heights.cols + s.cx, s]))));
  return idx;
}
const stairIndex = new WeakMap<Layout, Map<number, Stair>>();

// ------------------------------------------------------------------ kit pieces (Old Fort, step 4)
/** One instance: rotation about y (radians), then translation. Rotation + translation only, so proportions hold. */
export type Placement = { x: number; y: number; z: number; rotY: number };
export type KitPieceKind = "wall" | "pillar" | "stairs" | "parapet";
/** A kit piece kind as drawn: its baked geometry (world units, local), the kit file it comes from, how many materials
 *  that file uses (one draw call each), and its instances. One InstancedMesh per kind. */
export type KitDraw = { kind: KitPieceKind; src: KitName; mesh: MeshData; materials: number; at: Placement[] };

/** A placement's world position of local point p. */
export function place(p: [number, number, number], a: Placement): [number, number, number] {
  const c = Math.cos(a.rotY), s = Math.sin(a.rotY);
  return [p[0] * c + p[2] * s + a.x, p[1] + a.y, -p[0] * s + p[2] * c + a.z];
}

/** Every kit piece of a kit arena (empty for the others): walls and pillars on wall tiles (WALL_DRAW tall), a stair
 *  flight per ramp tile turned to climb uphill, a coping parapet on every cliff edge of a level 1+ top. */
export function kitMeshes(L: Layout, kit: Kit): KitDraw[] {
  if (!L.kit) return [];
  const T = L.heights.tile, lh = L.heights.lh;
  const centre = (cx: number, cy: number) => [(cx + 0.5) * T, (cy + 0.5) * T];
  const walls = (piece: "wall" | "wall-pillar") => L.wallPieces.filter((w) => w.piece === piece).map((w) => {
    const [x, z] = centre(w.cx, w.cy);
    return { x, y: 0, z, rotY: w.alongX ? Math.PI / 2 : 0 };
  });
  const stairs = L.stairs.map((s) => {
    const [x, z] = centre(s.cx, s.cy);
    return { x, y: s.foot * lh, z, rotY: Math.atan2(s.dx, s.dy) };
  });
  const parapets = L.rails.map((f) => {
    const [x, z] = centre(f.cx, f.cy), off = T / 2 - PARAPET_DEPTH / 2;
    // edges along x sit 0.5 lower, so where two parapets meet at a corner their tops never z-fight
    return f.dx ? { x: x + f.dx * off, y: f.top, z, rotY: 0 } : { x, y: f.top - 0.5, z: z + f.dy * off, rotY: Math.PI / 2 };
  });
  const rise = L.stairs.length ? (L.stairs[0].top - L.stairs[0].foot) * lh : lh;
  return ([
    { kind: "wall", src: "wall", mesh: bakeWall(kit.wall, T, WALL_DRAW), materials: kit.wall.materials, at: walls("wall") },
    { kind: "pillar", src: "wall-pillar", mesh: bakeWall(kit["wall-pillar"], T, WALL_DRAW), materials: kit["wall-pillar"].materials, at: walls("wall-pillar") },
    { kind: "stairs", src: "stairs-stone", mesh: bakeStairs(kit["stairs-stone"], T, rise), materials: kit["stairs-stone"].materials, at: stairs },
    { kind: "parapet", src: "wall-half", mesh: bakeParapet(kit["wall-half"], T, PARAPET_DEPTH, PARAPET_H), materials: kit["wall-half"].materials, at: parapets },
  ] as KitDraw[]).filter((d) => d.at.length);
}

export type Budget = { calls: number; tris: number; floorAndCliffTris: number; pieces: Record<string, { calls: number; tris: number }> };

/** L1/L2: draw calls and triangles of the arena, from the layout (one call per non-empty piece mesh). The flag rooms
 *  (step 6) are ROOM_CALLS: the two team flags and the two team banner sets (drawn by flintlockProps.ts) and the room
 *  stone mesh (braziers and banner poles, flintlockRooms.ts roomStoneMesh, drawn here); `rooms` is that mesh. */
export function arenaBudget(L: Layout, M: ArenaMeshes = arenaMeshes(L), K: KitDraw[] = [], R: RockDraw | null = null,
  rooms: MeshData | null = null): Budget {
  const pieces: Budget["pieces"] = {};
  const add = (k: string, m: MeshData) => { if (tris(m)) pieces[k] = { calls: 1, tris: tris(m) }; };
  for (const d of K) pieces[d.kind] = { calls: d.materials, tris: d.at.length * tris(d.mesh) };
  M.floors.forEach((f, i) => add(`floor${i}`, f));
  add("cliffs", M.cliffs);
  M.skirt.forEach((m, i) => add(`skirt${i}`, m));
  add("shelf", M.shelf);
  if (R) {
    add("blocks", R.blocks);
    add("steps", R.steps);
    add("lips", R.lips);
    if (R.scatter.at.length) pieces.scatter = { calls: 1, tris: R.scatter.at.length * tris(R.scatter.mesh) };
  }
  if (L.bases.length) pieces.rooms = { calls: ROOM_CALLS, tris: L.bases.length * (FLAG_TRIS + 2 * BANNER_TRIS) + (rooms ? tris(rooms) : 0) };
  const vals = Object.values(pieces);
  return {
    calls: vals.reduce((s, p) => s + p.calls, 0),
    tris: vals.reduce((s, p) => s + p.tris, 0),
    floorAndCliffTris: M.floors.reduce((s, f) => s + tris(f), 0) + tris(M.cliffs),
    pieces,
  };
}

// ------------------------------------------------------------------ light, sky, shades
export type ArenaLook = {
  sky: string; // clear colour = fog colour (a hazy horizon)
  sun: { color: string; elevDeg: number; azDeg: number; intensity: number };
  hemi: { sky: string; ground: string; intensity: number };
  exposure: number;
  /** Floor material colour per level (grey, ≤ 1), tuned with the rig to the brief's rendered values. */
  floorShade: [number, number, number];
  /** The skirt's colour (multiplies its 512 diffuse; step 7: its own, so the floors can move without it). */
  skirtShade: number;
  /** Cliff / wall / ramp stone colour (multiplies the graded diffuse). */
  stoneShade: number;
  /** normalScale on the floor and stone/rock materials (step 3 review: the Quarry read as flat clay). */
  normalScale: number;
  /** Kit arenas: the grey of each kit piece kind under stoneShader (neutral: no Kenney colour). Parapets read lighter
   *  than the floor they sit on (brief: ≥ 0.06). */
  kitShade?: Record<KitPieceKind, number>;
  /** Rock arenas: the rock lips' colour (lighter than the floor they sit on, brief: ≥ 0.04 rendered). */
  lipShade?: number;
};

/** The brief's "Light and surroundings": Old Fort late afternoon, Quarry midday haze. Still exactly 2 lights (L5). */
export const ARENA_LOOK: Record<ArenaName, ArenaLook> = {
  // shades and intensities measured on the review shots (tools/flintlock-arena-review, 2026-12-11): rendered floor
  // means 0.43/0.53 (Old Fort has levels 0-1 only) and 0.41/0.52/0.62, level 2 p99 ≤ 0.92; step 4 review: hemi raised so
  // shaded wall/cliff faces read ≥ 0.20 (Old Fort 0.24, Quarry cliffs 0.23), floorShade lowered to hold the floors
  "Old Fort": {
    sky: "#8f9aa3",
    sun: { color: "#ffe2bc", elevDeg: 35, azDeg: 247.5, intensity: 4 },
    // step 4 review: shaded faces ≥ 0.20; step 7 (step 4 fix ruling): a warm ground bounce balances the blue sky on
    // vertical faces, so shaded stone renders neutral grey (saturation 0.02-0.07, was cool slate 0.08-0.13)
    hemi: { sky: "#c9d6e2", ground: "#74561e", intensity: 3.2 },
    exposure: 1.3,
    // step 7 fix 1 (art-director): floors 0.42/0.51, two clear steps; level 1 ≤ 0.52 keeps Green (0.62-0.64) 0.10 off
    floorShade: [0.448, 0.648, 1],
    skirtShade: 0.47,
    stoneShade: 0.95,
    normalScale: 1,
    kitShade: { wall: 0.3, pillar: 0.3, stairs: 0.33, parapet: 0.62 }, // rendered (step 4 fix harness): walls lit 0.53 / shade 0.24, stairs 0.51, parapets 0.65 on 0.53 floors
  },
  Quarry: {
    sky: "#a59c8c",
    sun: { color: "#fff1dc", elevDeg: 55, azDeg: 200, intensity: 2.4 },
    hemi: { sky: "#d2d4d2", ground: "#4a4238", intensity: 2.2 }, // shaded cliffs 0.23
    exposure: 1.2,
    // step 7 (step 5 fix ruling, L-4): rendered floors 0.35/0.42/0.70 (targets 0.34/0.45/0.70; level 1 held at 0.42 so
    // Green, rendered 0.54-0.57, stays ≥ 0.10 above it), level 2 p99 0.86. Level 2 needs a colour over 1: the graded
    // gravel is 0.52 and the sunlit pale rock must read 0.70 without lifting the light (that would lift the dye too).
    floorShade: [0.428, 0.573, 1.66],
    skirtShade: 0.56,
    stoneShade: 0.95,
    normalScale: 1.8,
    lipShade: 1.2,
  },
};

/** The sun's position `dist` away: compass azimuth (0 north = -z, 90 east = +x), elevation above the horizon. */
export function sunPosition(elevDeg: number, azDeg: number, dist = 1500): [number, number, number] {
  const e = (elevDeg * Math.PI) / 180, a = (azDeg * Math.PI) / 180;
  return [dist * Math.cos(e) * Math.sin(a), dist * Math.sin(e), -dist * Math.cos(e) * Math.cos(a)];
}

// ------------------------------------------------------------------ load gate (C3) and pixel ratio (L7)
export const GATE_MS = 20000;

/** C3: one Promise.all over every task, failing after `ms`. The error is generic; details go to console.error. */
export function loadGate<T>(tasks: (() => Promise<T>)[], ms = GATE_MS,
  timer: (f: () => void, ms: number) => unknown = (f, t) => setTimeout(f, t)): Promise<T[]> {
  return new Promise<T[]>((resolve, reject) => {
    let done = false;
    timer(() => { if (!done) { done = true; reject(new Error("load gate timed out")); } }, ms);
    Promise.all(tasks.map((t) => t())).then(
      (v) => { if (!done) { done = true; resolve(v); } },
      (e) => { if (!done) { done = true; reject(e); } });
  });
}

export type ArenaStatus = "loading" | "ready" | "error";

/** The HUD status line while the arena isn't drawn (no URL, status code or stack: those go to console.error). */
export function arenaStatusLine(s: ArenaStatus): { title: string; text: string } | null {
  if (s === "loading") return { title: "Loading the arena…", text: "The match starts drawing once the arena art is in." };
  if (s === "error") return { title: "The arena art could not load", text: "Reload the page to try again." };
  return null;
}

/** L7: the 3D view's pixel ratio is capped at 1.5 (fill rate of normal-mapped floors); the CSS size never changes. */
export const MAX_DPR = 1.5;
export function flintPixelRatio(dpr: number): number { return Math.min(MAX_DPR, dpr > 0 ? dpr : 1); }
