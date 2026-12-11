// Flintlock Flags Old Fort kit pieces (level art plan 2026-12-11 step 4; brief docs/art/flintlock-flags.md "Arena look",
// rows 6-8; tech L1/L2, C1/C2). Kenney Castle Kit 2.0 (CC0, public/models/castle/) `wall`, `wall-pillar`, `wall-half`
// and `stairs-stone`, read straight from their GLBs (no GLTFLoader: the kit's colormap.png is never fetched, so no
// Kenney colour can reach a piece) and baked to world units:
// - walls: 64 x 64 per tile and WALL_DRAW tall. Only the body below the crenellated cap is stretched (y ≤ KIT_CAP_Y);
//   the cap (walkway + merlons) keeps the kit's proportions at the tile's scale.
// - stairs: one flight per ramp tile, from the level below to the level above, climbing toward the upper level.
// - parapet: the wall-half profile cut down to a low coping wall (plinth, bevel, flared coping, flat top; no merlons),
//   ≤ 20 tall and PARAPET_DEPTH thick, flush with the cliff edge inside its own tile (C2).
// DOM-free and three-free: tested in flintlockKit.test.ts.
import type { MeshData } from "./flintlockArena";

export const KIT_PIECES = ["wall", "wall-pillar", "wall-half", "stairs-stone"] as const;
export type KitName = (typeof KIT_PIECES)[number];
export const kitUrl = (n: KitName, base = "/") => `${base}models/castle/${n}.glb`;

/** A kit piece as shipped: positions, normals, indices, and how many materials its primitives use. */
export type KitMesh = { name: string; pos: number[]; nrm: number[]; idx: number[]; materials: number };
export type Kit = Record<KitName, KitMesh>;

const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

/** Reads a binary glTF (GLB): every primitive of every mesh, node transforms must be identity (the kit's are). */
export function parseGlb(buf: ArrayBuffer, name = "glb"): KitMesh {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error(`${name}: not a GLB`);
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  const binOff = 20 + jsonLen + 8;
  for (const n of json.nodes ?? []) if (n.matrix || n.rotation || n.scale || n.translation) throw new Error(`${name}: node transforms unsupported`);
  const read = (i: number): number[] => {
    const a = json.accessors[i], bv = json.bufferViews[a.bufferView], n = COMPONENTS[a.type];
    const size = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : 1;
    const stride = bv.byteStride ?? n * size, off = binOff + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const out: number[] = [];
    for (let e = 0; e < a.count; e++) for (let c = 0; c < n; c++) {
      const p = off + e * stride + c * size;
      out.push(a.componentType === 5126 ? dv.getFloat32(p, true) : a.componentType === 5125 ? dv.getUint32(p, true)
        : a.componentType === 5123 ? dv.getUint16(p, true) : dv.getUint8(p));
    }
    return out;
  };
  const m: KitMesh = { name, pos: [], nrm: [], idx: [], materials: 0 };
  const mats = new Set<number>();
  for (const mesh of json.meshes) for (const p of mesh.primitives) {
    const base = m.pos.length / 3, pos = read(p.attributes.POSITION), nrm = read(p.attributes.NORMAL);
    m.pos.push(...pos); m.nrm.push(...nrm);
    m.idx.push(...read(p.indices).map((i) => i + base));
    mats.add(p.material ?? -1);
  }
  m.materials = mats.size;
  return m;
}

export const tris = (m: { idx: number[] }) => m.idx.length / 3;

// ------------------------------------------------------------------ baking
/** Where the kit wall's crenellated cap starts: the top of the coping band (1.11; the walkway and merlons above). */
export const KIT_CAP_Y = 1.11;
/** The kit wall's full height (merlon tops). */
export const KIT_WALL_H = 1.31;

type Map3 = (x: number, y: number, z: number) => [number, number, number];

/** Applies a per-vertex map to positions and the matching inverse-scale to normals (sx, sy, sz at that vertex). */
function bake(k: { pos: number[]; nrm: number[]; idx: number[] }, map: Map3, scale: (y: number) => [number, number, number]): MeshData {
  const out: MeshData = { pos: [], nrm: [], uv: [], idx: [...k.idx] };
  for (let i = 0; i < k.pos.length; i += 3) {
    const [x, y, z] = [k.pos[i], k.pos[i + 1], k.pos[i + 2]];
    out.pos.push(...map(x, y, z));
    const [sx, sy, sz] = scale(y);
    const n = [k.nrm[i] / sx, k.nrm[i + 1] / sy, k.nrm[i + 2] / sz], l = Math.hypot(n[0], n[1], n[2]) || 1;
    out.nrm.push(n[0] / l, n[1] / l, n[2] / l);
    out.uv.push(0, 0);
  }
  return out;
}

/** The body's vertical scale that makes the kit wall `h` tall at tile size `T` with an unstretched cap. */
export function wallBodyScale(T: number, h: number, kitTop = KIT_WALL_H): number {
  return (h - (kitTop - KIT_CAP_Y) * T) / KIT_CAP_Y;
}

/** The kit wall's body face band (between the plinth bevel and the coping) and its face plane |x|. */
export const KIT_BODY = { lo: 0.45, hi: 1.01, face: 0.465 } as const;

/** The wall's small stones standing proud of the body face (kit "slits": 0.025 deep, 0.1 tall): stretched with the
 *  body, their up-facing tops caught the sky on shaded faces as white dashes (step 4 review). Dropped, so the face is
 *  the closed body plane behind them. Pillar buttresses (they reach the plinth and coping) stay. */
export function closeSlits(k: KitMesh): KitMesh {
  const e = 1e-4, idx: number[] = [];
  const y = (i: number) => k.pos[3 * i + 1], ax = (i: number) => Math.abs(k.pos[3 * i]);
  for (let t = 0; t < k.idx.length; t += 3) {
    const v = [k.idx[t], k.idx[t + 1], k.idx[t + 2]];
    const inBand = v.every((i) => y(i) > KIT_BODY.lo + e && y(i) < KIT_BODY.hi - e);
    if (inBand && v.some((i) => ax(i) > KIT_BODY.face + e)) continue;
    idx.push(...v);
  }
  return { ...k, idx };
}

/** A wall or pillar baked to a T x T footprint, `h` tall, running along z (centre at the origin, foot at y = 0). */
export function bakeWall(k: KitMesh, T: number, h: number): MeshData {
  const top = Math.max(...k.pos.filter((_, i) => i % 3 === 1)); // 1.31 as float32
  const sb = wallBodyScale(T, h, top);
  const fy = (y: number) => (y <= KIT_CAP_Y ? y * sb : KIT_CAP_Y * sb + (y - KIT_CAP_Y) * T);
  return bake(closeSlits(k), (x, y, z) => [x * T, fy(y), z * T], (y) => [T, y <= KIT_CAP_Y ? sb : T, T]);
}

/** Merlon size of a wall mesh running along z: its length along the run and its height above the crenel between
 *  merlons, measured on the outer face (lowest x). The kit's: 0.25 long, 0.045 high above the crenel. */
export function merlonDims(m: { pos: number[] }): { len: number; height: number; aspect: number } {
  const P = Array.from({ length: m.pos.length / 3 }, (_, i) => [m.pos[3 * i], m.pos[3 * i + 1], m.pos[3 * i + 2]]);
  const minX = Math.min(...P.map((p) => p[0])), top = Math.max(...P.map((p) => p[1]));
  const span = Math.max(...P.map((p) => p[2])) - Math.min(...P.map((p) => p[2]));
  const eps = 1e-4 * span;
  const outer = P.filter((p) => Math.abs(p[0] - minX) < eps);
  const zs = [...new Set(outer.filter((p) => Math.abs(p[1] - top) < eps).map((p) => +p[2].toFixed(6)))].sort((a, b) => a - b);
  let len = Infinity;
  for (let i = 1; i < zs.length; i++) if (zs[i] - zs[i - 1] > eps) len = Math.min(len, zs[i] - zs[i - 1]);
  const crenel = Math.max(...outer.map((p) => p[1]).filter((y) => y < top - eps));
  const height = top - crenel;
  return { len, height, aspect: len / height };
}

/** A stair flight filling a T x T ramp tile, `rise` tall, climbing toward +z (foot at z = -T/2, y = 0). */
export function bakeStairs(k: KitMesh, T: number, rise: number): MeshData {
  const xs = k.pos.filter((_, i) => i % 3 === 0), ys = k.pos.filter((_, i) => i % 3 === 1), zs = k.pos.filter((_, i) => i % 3 === 2);
  const w = Math.max(...xs) - Math.min(...xs), l = Math.max(...zs) - Math.min(...zs), hh = Math.max(...ys) - Math.min(...ys);
  const s: [number, number, number] = [T / w, rise / hh, T / l];
  const z0 = Math.min(...zs), y0 = Math.min(...ys), cx = (Math.max(...xs) + Math.min(...xs)) / 2;
  return bake(k, (x, y, z) => [(x - cx) * s[0], (y - y0) * s[1], (z - z0) * s[2] - T / 2], () => s);
}

/** Wall-half bands kept for the parapet: the plinth (0..0.45) and the flared coping (1.01..1.11), stacked. */
export const PARAPET_PROFILE = { plinth: [0, 0.45], coping: [1.01, 1.11] } as const;
export const PARAPET_H = 19; // ≤ 20 (C2)
export const PARAPET_DEPTH = 5; // ≤ 0.08 T in from the edge (C2)

/** The coping parapet: wall-half's plinth band and coping band (moved down onto the plinth) plus a flat top, scaled to
 *  `len` long (z), `depth` thick (x), `h` tall; centre at the origin, foot at y = 0. No merlons, no bottom face. */
export function bakeParapet(k: KitMesh, len: number, depth: number, h: number): MeshData {
  const [p0, p1] = PARAPET_PROFILE.plinth, [c0, c1] = PARAPET_PROFILE.coping, drop = c0 - p1, top = p1 + (c1 - c0);
  const keep: { pos: number[]; nrm: number[]; idx: number[] } = { pos: [], nrm: [], idx: [] };
  const vy = (i: number) => k.pos[3 * i + 1], e = 1e-4;
  const remap = new Map<number, number>();
  const take = (i: number, dy: number) => {
    const key = dy ? -1 - i : i;
    let j = remap.get(key);
    if (j === undefined) {
      j = keep.pos.length / 3;
      keep.pos.push(k.pos[3 * i], k.pos[3 * i + 1] - dy, k.pos[3 * i + 2]);
      keep.nrm.push(k.nrm[3 * i], k.nrm[3 * i + 1], k.nrm[3 * i + 2]);
      remap.set(key, j);
    }
    return j;
  };
  for (let t = 0; t < k.idx.length; t += 3) {
    const v = [k.idx[t], k.idx[t + 1], k.idx[t + 2]];
    const inBand = (a: number, b: number) => v.every((i) => vy(i) >= a - e && vy(i) <= b + e);
    if (inBand(p0, p1)) {
      if (v.every((i) => Math.abs(vy(i) - p0) < e)) continue; // the bottom face: never seen
      keep.idx.push(...v.map((i) => take(i, 0)));
    } else if (inBand(c0, c1)) keep.idx.push(...v.map((i) => take(i, drop)));
  }
  // flat top over the coping's outer edge (x, z ±0.5), facing up
  const b = keep.pos.length / 3;
  for (const [x, z] of [[-0.5, -0.5], [-0.5, 0.5], [0.5, 0.5], [0.5, -0.5]]) { keep.pos.push(x, top, z); keep.nrm.push(0, 1, 0); }
  keep.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  const s: [number, number, number] = [depth, h / top, len];
  return bake(keep, (x, y, z) => [x * s[0], y * s[1], z * s[2]], () => s);
}
