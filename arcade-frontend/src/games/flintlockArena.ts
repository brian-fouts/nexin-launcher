// Flintlock Flags arena layout (level art plan 2026-12-11 step 3; brief docs/art/flintlock-flags.md "Level art pass";
// tech L1-L8, C1-C3). DOM-free and three-free: every tile and cliff edge becomes plain mesh data (positions, world-space
// UVs, normals, indices) that flintlockArenaView.ts turns into a handful of static meshes. Tested in
// flintlockArena.test.ts: tops equal Heights.ground, cliff faces only on cliff edges, jitter bound, UV scale, and the
// draw-call / triangle budget (L1/L2) counted from the layout.
import { ARENA_TEXTURES, type ArenaName, type TexSet } from "./flintlockArenaTextures";
import { Heights, tileBox } from "./flintlockLogic";
import { PARAPET_DEPTH, PARAPET_H, bakeParapet, bakeStairs, bakeWall, type Kit, type KitName } from "./flintlockKit";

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

/** Arenas drawn with the Kenney castle kit (step 4); the others keep the step-3 boxes until their own step. */
export const KIT_ARENAS: ReadonlySet<ArenaName> = new Set<ArenaName>(["Old Fort"]);

export type Layout = {
  arena: ArenaName;
  /** Kit walls, stairs and parapets (Old Fort) instead of the temporary boxes and railings. */
  kit: boolean;
  heights: Heights;
  /** Walkable flat tiles per level 0/1/2: [cx, cy]. */
  floors: [number, number][][];
  faces: Face[];
  walls: [number, number][];
  ramps: [number, number, number][]; // cx, cy, level (0.5 / 1.5)
  rails: Face[]; // cliff edges of level 1+ tops: kit parapets (Old Fort), temporary railings until step 5 (Quarry)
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
    if (kit && isRamp(lv)) continue; // the stair flight draws the ramp tile's sides
    for (const [dx, dy] of DIRS) {
      let nb = hs.levelAt(cx + dx, cy + dy);
      // kit: a face toward a ramp tile runs down to the stair's foot (the wall the flight leans on)
      if (kit && isRamp(nb)) nb = Math.floor(nb!);
      if (nb === null || nb >= lv) continue; // walls and higher ground draw their own sides
      const face: Face = { kind: hs.cliff(cx, cy, dx, dy) ? "cliff" : "riser", cx, cy, dx, dy, foot: nb * st.lh, top: lv * st.lh };
      L.faces.push(face);
      if (face.kind === "cliff" && lv >= 1) L.rails.push(face);
    }
  }
  L.bases = st.bases.map(([x, y]) => ({ x, z: y, y: hs.ground(x, y), r: st.capture_r }));
  return L;
}
const DIRS: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];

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

/** Ramp tiles whose stair flight starts on `level` (kit arenas): the floor runs on under the flight. */
export function underStairs(L: Layout, level: number): [number, number][] {
  return L.kit ? L.stairs.filter((s) => s.foot === level).map((s) => [s.cx, s.cy]) : [];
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

/** An axis-aligned box (no bottom face) with world-space UVs, appended to m. */
export function boxMesh(m: MeshData, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, repeat: number) {
  const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
  const top: P3[] = [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]];
  quad(m, top, top.map(([x, , z]) => floorUv(x, z, 0, repeat)), [0, 1, 0]);
  const sides: [P3, P3[]][] = [
    [[1, 0, 0], [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]]],
    [[-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]],
    [[0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]],
    [[0, 0, -1], [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]]],
  ];
  for (const [n, c] of sides) {
    const { right } = faceFrame(n[0], n[2]);
    quad(m, c, c.map((p) => { const u = (p[0] * right[0] + p[2] * right[2]) / repeat; return [u, p[1] / repeat] as [number, number]; }), n);
  }
}
export const BOX_TRIS = 10;

/** Temporary box walls (step 4/5 replace them), WALL_DRAW tall, in the arena's stone/rock set. */
export function wallMesh(L: Layout, set: TexSet): MeshData {
  const m = mesh(), T = L.heights.tile;
  if (L.kit) return m; // kit walls (kitMeshes)
  for (const [cx, cy] of L.walls) {
    const { top, h } = tileBox(null, L.heights.lh, WALL_DRAW);
    boxMesh(m, (cx + 0.5) * T, top - h / 2, (cy + 0.5) * T, T, h, T, set.repeat);
  }
  return m;
}

/** Temporary box ramps (steps 4/5 bring stairs), flat at the ramp's ground height as the server. */
export function rampMesh(L: Layout, set: TexSet): MeshData {
  const m = mesh(), T = L.heights.tile;
  if (L.kit) return m; // kit stairs
  for (const [cx, cy, lv] of L.ramps) {
    const { top, h } = tileBox(lv, L.heights.lh, WALL_DRAW);
    boxMesh(m, (cx + 0.5) * T, top - h / 2, (cy + 0.5) * T, T, h, T, set.repeat);
  }
  return m;
}

/** Temporary metal railings on cliff edges (steps 4/5 bring parapets and rock lips): 18 tall, inside their tile. */
export function railMesh(L: Layout): MeshData {
  const m = mesh(), T = L.heights.tile;
  if (L.kit) return m; // kit parapets
  for (const f of L.rails) {
    const px = (f.cx + 0.5 + f.dx * 0.47) * T, pz = (f.cy + 0.5 + f.dy * 0.47) * T;
    boxMesh(m, px, f.top + 9, pz, f.dx ? 3 : T, 18, f.dx ? T : 3, 64);
  }
  return m;
}

/** Temporary until step 6: each flag room's team ring and glow disc (RingGeometry/CircleGeometry, 48 segments). */
export const BASE_SEGMENTS = 48;
export const BASE_TRIS = { ring: BASE_SEGMENTS * 2, disc: BASE_SEGMENTS };

/** Every static mesh of the arena, by piece. One draw call each (one material each). */
export type ArenaMeshes = { floors: MeshData[]; cliffs: MeshData; walls: MeshData; ramps: MeshData; rails: MeshData };

export function arenaMeshes(L: Layout): ArenaMeshes {
  const [floor, stone] = ARENA_TEXTURES[L.arena].sets;
  return {
    floors: [0, 1, 2].map((lv) => floorMesh(L, lv, floor)),
    cliffs: faceMesh(L, stone),
    walls: wallMesh(L, stone),
    ramps: rampMesh(L, stone),
    rails: railMesh(L),
  };
}

// ------------------------------------------------------------------ draw height on stairs (step 4 review ruling)
/** Where things are drawn on a kit stair (draw-only: the server's height, Heights.ground and rayGround stay flat at
 *  the ramp's half level): from the foot level at the tile's downhill edge to the top level at its uphill edge, along
 *  the stair's up direction, so a Gunner stands on the treads (within one step) instead of floating or sinking.
 *  null off the stairs (or in arenas without kit stairs). */
export function stairY(L: Layout, x: number, y: number): number | null {
  if (!L.kit || !L.stairs.length) return null;
  const T = L.heights.tile, cx = Math.floor(x / T), cy = Math.floor(y / T);
  let idx = stairIndex.get(L);
  if (!idx) stairIndex.set(L, (idx = new Map(L.stairs.map((s) => [s.cy * L.heights.cols + s.cx, s]))));
  const s = idx.get(cy * L.heights.cols + cx);
  if (!s) return null;
  const u = Math.min(1, Math.max(0, (x / T - cx - 0.5) * s.dx + (y / T - cy - 0.5) * s.dy + 0.5));
  return (s.foot + u * (s.top - s.foot)) * L.heights.lh;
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

/** L1/L2: draw calls and triangles of the arena, from the layout (one call per non-empty piece mesh; 2 per base). */
export function arenaBudget(L: Layout, M: ArenaMeshes = arenaMeshes(L), K: KitDraw[] = []): Budget {
  const pieces: Budget["pieces"] = {};
  const add = (k: string, m: MeshData) => { if (tris(m)) pieces[k] = { calls: 1, tris: tris(m) }; };
  for (const d of K) pieces[d.kind] = { calls: d.materials, tris: d.at.length * tris(d.mesh) };
  M.floors.forEach((f, i) => add(`floor${i}`, f));
  add("cliffs", M.cliffs);
  add("walls", M.walls);
  add("ramps", M.ramps);
  add("rails", M.rails);
  if (L.bases.length) pieces.bases = { calls: 2 * L.bases.length, tris: L.bases.length * (BASE_TRIS.ring + BASE_TRIS.disc) };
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
  /** Cliff / wall / ramp stone colour (multiplies the graded diffuse). */
  stoneShade: number;
  /** normalScale on the floor and stone/rock materials (step 3 review: the Quarry read as flat clay). */
  normalScale: number;
  /** Kit arenas: the grey of each kit piece kind under stoneShader (neutral: no Kenney colour). Parapets read lighter
   *  than the floor they sit on (brief: ≥ 0.06). */
  kitShade?: Record<KitPieceKind, number>;
};

/** The brief's "Light and surroundings": Old Fort late afternoon, Quarry midday haze. Still exactly 2 lights (L5). */
export const ARENA_LOOK: Record<ArenaName, ArenaLook> = {
  // shades and intensities measured on the review shots (tools/flintlock-arena-review, 2026-12-11): rendered floor
  // means 0.43/0.53 (Old Fort has levels 0-1 only) and 0.41/0.52/0.62, level 2 p99 ≤ 0.92; step 4 review: hemi raised so
  // shaded wall/cliff faces read ≥ 0.20 (Old Fort 0.24, Quarry cliffs 0.23), floorShade lowered to hold the floors
  "Old Fort": {
    sky: "#8f9aa3",
    sun: { color: "#ffe2bc", elevDeg: 35, azDeg: 247.5, intensity: 4 },
    hemi: { sky: "#c9d6e2", ground: "#4a4238", intensity: 3.2 }, // step 4 review: shaded faces ≥ 0.20 (now 0.24)
    exposure: 1.3,
    floorShade: [0.47, 0.69, 1],
    stoneShade: 0.95,
    normalScale: 1,
    kitShade: { wall: 0.3, pillar: 0.3, stairs: 0.33, parapet: 0.62 }, // rendered (step 4 fix harness): walls lit 0.53 / shade 0.24, stairs 0.51, parapets 0.65 on 0.53 floors
  },
  Quarry: {
    sky: "#a59c8c",
    sun: { color: "#fff1dc", elevDeg: 55, azDeg: 200, intensity: 2.4 },
    hemi: { sky: "#d2d4d2", ground: "#4a4238", intensity: 2.2 }, // shaded cliffs 0.23
    exposure: 1.2,
    floorShade: [0.42, 0.64, 0.92],
    stoneShade: 0.95,
    normalScale: 1.8,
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
