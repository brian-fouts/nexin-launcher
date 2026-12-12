// Castle Squabble's and Bling My Grunt's buildings in the castle style (owner: "the main castle is still better than
// the fortress. id rather you make stuff in the castle style than the fortress style"): every building is put
// together from Kenney Castle Kit pieces (CC0, the same kit as the main castle), each spawner its own silhouette
// (docs/art/castle-buildings.md, step 9). The recipes, kept free of WebGL so they can be tested.

/** The Castle Kit pieces the buildings use (public/models/castle/<piece>.glb; Kenney Castle Kit 2.0, CC0). */
export const KIT_PIECES = ["wall", "wall-half", "wall-narrow", "wall-narrow-gate", "wall-doorway", "wall-pillar", "gate",
  "metal-gate", "stairs-stone", "rocks-small", "rocks-large", "siege-ballista",
  "tower-hexagon-base", "tower-hexagon-mid", "tower-hexagon-top", "tower-hexagon-roof",
  "tower-square-base", "tower-square-mid-door", "tower-square-mid-windows", "tower-square-top",
  "tower-square-top-roof-high", "tower-square-top-roof-high-windows", "flag", "flag-banner-long",
  // 2026-12-10: the Archery Range's shed roof and the Siege Workshop's landmark (docs/art/castle-buildings.md)
  "tower-slant-roof", "siege-trebuchet"] as const;
export type KitPiece = (typeof KIT_PIECES)[number];
/** Tiny shapes the kit lacks, built in code into the same merged geometry with UVs in the kit colour map (art README:
 *  "buildings may add tiny code-built shapes ... ≤ 40 tris"): the Archery Range's target discs (targetMesh); the
 *  Bank's gold coin emblem, the dark "$" on it and its heaps of gold coins (codeMesh; owner 2026-12-11: "the bank
 *  building should look like a bank. at least put like a dollar sign on it or something"). */
export const CODE_PIECES = ["target", "coin", "dollar", "gold-heap",
  // the level tier pieces (docs/art/castle-levels.md, plan 2026-12-12 step 4; levelRecipe): unit boxes in stone,
  // timber, dark recess, dressed stone, dark iron and gilt; a sloped buttress, a gilt finial, an iron-poled pennant in
  // the owner's colour, a kite shield (owner's colour field, iron or gilt rim)
  "block", "plank", "slit", "quoin", "iron", "gilt", "buttress", "finial", "pennant", "shield", "shield-gilt"] as const;
export type Piece = KitPiece | (typeof CODE_PIECES)[number];
/** Kit pieces never painted, whatever their colour-map cells (brief 2026-12-10: "never the siege engines' frames"):
 *  grey wood and iron, as on the Catapult Wagon. */
export const UNPAINTED: readonly Piece[] = ["siege-trebuchet"];
/** Kit pieces posed before they are flattened: the trebuchet's arm raised into a long diagonal (brief: "the only
 *  building with a diagonal timber line"), turned `rz` about z round its pivot; the sling and counterweight on it
 *  (`hang`) turned back, so they hang straight down. The kit file also has a loose second copy of the sling and
 *  weight at its root (they would stay at the rest pose): those are dropped. */
export const PIECE_POSE: Partial<Record<KitPiece, { node: string; rz: number; hang: string[]; drop: string[] }>> = {
  "siege-trebuchet": { node: "arm", rz: -0.7, hang: ["catapult", "weight"], drop: ["catapult", "weight"] },
};

/** Each piece's bounding box in kit tiles at scale 1 (read from the .glb files): [minX, maxX, height, minZ, maxZ]. */
export const PIECE_BOX: Record<Piece, [number, number, number, number, number]> = {
  "wall": [-0.5, 0.5, 1.31, -0.5, 0.5], "wall-half": [-0.5, 0.5, 1.31, -0.5, 0.5], "wall-narrow": [-0.5, 0, 1.31, -0.5, 0.5],
  "wall-narrow-gate": [-0.13, 0.5, 1.31, -0.5, 0.5], "wall-doorway": [-0.5, 0, 1.31, -0.5, 0.5], "wall-pillar": [-0.5, 0.5, 1.31, -0.5, 0.5],
  "gate": [-0.08, 0.08, 0.91, -0.33, 0.33], "metal-gate": [-0.04, 0.04, 0.73, -0.35, 0.35], "stairs-stone": [-0.12, 0.12, 0.67, -0.41, 0.41],
  "rocks-small": [-0.52, 0.52, 0.5, -0.55, 0.55], "rocks-large": [-0.6, 0.6, 0.5, -0.67, 0.67], "siege-ballista": [-0.66, 0.66, 0.91, -0.6, 0.6],
  "tower-hexagon-base": [-0.45, 0.45, 1.31, -0.39, 0.39], "tower-hexagon-mid": [-0.48, 0.48, 0.46, -0.41, 0.41],
  "tower-hexagon-top": [-0.43, 0.43, 0.13, -0.37, 0.37], "tower-hexagon-roof": [-0.49, 0.49, 0.83, -0.42, 0.42],
  "tower-square-base": [-0.5, 0.5, 1.01, -0.5, 0.5], "tower-square-mid-door": [-0.47, 0.47, 1.01, -0.47, 0.47],
  "tower-square-mid-windows": [-0.47, 0.47, 1.01, -0.47, 0.47], "tower-square-top": [-0.5, 0.5, 0.3, -0.5, 0.5],
  "tower-square-top-roof-high": [-0.5, 0.5, 1.35, -0.5, 0.5], "tower-square-top-roof-high-windows": [-0.5, 0.5, 1.08, -0.5, 0.5],
  "flag": [-0.05, 0.05, 0.87, -0.38, 0.05], // the pole at the origin, the cloth out to -z (turn it -R: out to +x)
  "flag-banner-long": [0, 0.04, 2.17, -0.32, 0.32], // the main castle's (Bling's Garage) wall banners
  "tower-slant-roof": [-0.59, 0.59, 2.14, -0.57, 0.57],
  "siege-trebuchet": [-0.89, 0.73, 2.23, -0.63, 0.63], // as posed (PIECE_POSE); the tests check it against the .glb
  "target": [-0.5, 0.5, 1, -0.01, 0.01], // a disc 1 across standing on its rim, facing ±z (targetMesh)
  "coin": [-0.5, 0.5, 1, -0.04, 0.04], // a gold coin 1 across standing on its rim, its face to +z (codeMesh)
  "dollar": [-0.2, 0.2, 0.86, 0.045, 0.045], // the "$" just in front of the coin's face (codeMesh)
  "gold-heap": [-0.5, 0.5, 0.5, -0.5, 0.5], // a low heap of gold coins (codeMesh)
  // tier pieces: unit boxes standing on the ground (scaled per part), the buttress's wedge in the same box
  "block": [-0.5, 0.5, 1, -0.5, 0.5], "plank": [-0.5, 0.5, 1, -0.5, 0.5], "slit": [-0.5, 0.5, 1, -0.5, 0.5],
  "quoin": [-0.5, 0.5, 1, -0.5, 0.5], "iron": [-0.5, 0.5, 1, -0.5, 0.5], "gilt": [-0.5, 0.5, 1, -0.5, 0.5],
  "buttress": [-0.5, 0.5, 1, -0.5, 0.5],
  "finial": [-0.28, 0.28, 1, -0.28, 0.28], // an orb and a spike, 1 high
  "pennant": [-0.04, 0.8, 1, -0.04, 0.04], // the pole at the origin, 1 high; the cloth flies out to +x near the top
  "shield": [-0.5, 0.5, 1, 0, 0.04], "shield-gilt": [-0.5, 0.5, 1, 0, 0.04], // a kite 1 high, its face to +z
};

/** One piece placed in a building: position (kit tiles; y up from the ground), turn about y, scale (s, or per axis). */
export type Part = { piece: Piece; x: number; y: number; z: number; ry: number; sx: number; sy: number; sz: number;
  /** a level's rise lifts this part's base only up to `y - on` (a cap riding `on` above an unstretched pole's foot) */
  on?: number };
/** A building: its pieces, or (Bling's Garage) the main castle itself; `draw` = how many kit tiles of the baked image
 *  the game draws per baked tile (1 in Castle Squabble), so the stone grain comes out the same size on screen. */
export type Recipe = { parts: Part[]; castle?: { half: number }; draw?: number };

const p = (piece: Piece, x: number, z: number, s: number | [number, number, number] = 1, ry = 0, y = 0): Part => {
  const [sx, sy, sz] = typeof s === "number" ? [s, s, s] : s;
  return { piece, x, y, z, ry, sx, sy, sz };
};
/** A tower: pieces stacked bottom up (each on the one below), all at scale s ([width, height]). */
const tower = (pieces: KitPiece[], x: number, z: number, s: number | [number, number], ry = 0, y0 = 0): Part[] => {
  const [w, h] = typeof s === "number" ? [s, s] : s;
  let y = y0;
  return pieces.map((piece) => { const part = p(piece, x, z, [w, h, w], ry, y); y += PIECE_BOX[piece][2] * h; return part; });
};
const R = Math.PI / 2;
/** Where Bling's barricade banners hang: just in front of the wall's camera-side face. */
const BANNER_Z = 0.36;
/** The owner's flag (brief 2026-12-09: "one flag per building, cloth in the colour"): planted at (x, z), its pole's
 *  foot at height y, the cloth flying to the right (+x, in view of the camera). */
const flag = (x: number, z: number, y: number, s: number): Part => p("flag", x, z, s, -R, y);

/** The Archery Range's heights (kit tiles): the shed's eaves (back wall and front posts) and its roof's rise (pitch
 *  ≤ 30°: rise / half the roof's depth). */
export const ARCHERY = { eaves: 0.42, roof: 0.1 };
/** The Siege Workshop: its walls' and roof's heights (kit tiles) and the trebuchet's place and scale. */
export const WORKSHOP = { walls: 0.4, roof: 0.34, trebuchet: { x: 0.08, z: 0.18, s: 0.55 } };

/** The Archery Range's target disc (CODE_PIECES "target"): `sides`-sided, 1 across, standing on its rim (y 0..1) in
 *  the x-y plane, a bullseye on both faces: the outer ring on the kit colour map's paint cell (the owner's colour), a
 *  `centre`-sided centre on the kit's white trim cell. Flat lists (three.js order) of positions, normals and uvs. */
export const TARGET = { sides: 12, centre: 4, inner: 0.42, paintUV: [0.53, 0.62], whiteUV: [0.4, 0.8] } as const;
export function targetMesh(): { pos: number[]; normal: number[]; uv: number[] } {
  const { sides, centre, inner, paintUV, whiteUV } = TARGET, per = sides / centre;
  const O = (i: number) => { const a = (i % sides) * 2 * Math.PI / sides; return [0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a)]; };
  const I = (j: number) => { const a = (j % centre) * 2 * Math.PI / centre; return [0.5 * inner * Math.cos(a), 0.5 + 0.5 * inner * Math.sin(a)]; };
  const tris: [number[], number[], number[], readonly number[]][] = [];
  for (let j = 0; j < centre; j++) {
    const o = j * per; // the outer corners between centre corners j and j + 1, joined by a fan (CCW from +z)
    for (let k = 0; k < per; k++) {
      const half = Math.floor(per / 2);
      if (k === half) tris.push([I(j), O(o + k), I(j + 1), paintUV]);
      tris.push([k < half ? I(j) : I(j + 1), O(o + k), O(o + k + 1), paintUV]);
    }
  }
  for (let j = 1; j + 1 < centre; j++) tris.push([I(0), I(j), I(j + 1), whiteUV]);
  const pos: number[] = [], normal: number[] = [], uv: number[] = [];
  for (const side of [1, -1]) for (const [a, b, c, t] of tris) for (const v of side > 0 ? [a, b, c] : [a, c, b]) {
    pos.push(v[0], v[1], side * 0.005); normal.push(0, 0, side); uv.push(t[0], t[1]);
  }
  return { pos, normal, uv };
}

/** aPaint on the Bank's gold (CODE_PIECES "coin", "gold-heap"): the stone shader draws GOLD_SRGB there, never the
 *  player's colour (0 = stone, 1 = the player's colour). Still one material: gold is a value of the same attribute. */
export const GOLD_PAINT = 2;
/** The gold's albedo (sRGB): a warm coin gold, not the stone grey and not a palette roof colour. */
export const GOLD_SRGB = "#e0a92a";
/** The "$" relief on the coin: the stone's colour shaded this dark (vertex shade), so it reads on the gold. */
export const DOLLAR_SHADE = 0.22;
/** aPaint on the tier pieces' dark iron and gilt (docs/art/castle-levels.md "Materials"): the stone shader draws
 *  IRON_SRGB / GILT_SRGB there, never the player's colour. Still one material. */
export const IRON_PAINT = 3, GILT_PAINT = 4;
export const IRON_SRGB = "#3a3d40", GILT_SRGB = "#d4a73a";
/** A code-built piece: flat lists (three.js order) of positions, normals, uvs and its aPaint (null: from the uvs; a
 *  list: per vertex). */
export type CodeMesh = { pos: number[]; normal: number[]; uv: number[]; paint: number | number[] | null };
/** Flat-shaded triangles (each [a, b, c], counter-clockwise seen from outside) to a CodeMesh, uvs on the kit's white
 *  trim cell (the gold ignores it; the "$" is shaded dark). */
function flat(tris: number[][][], paint: number | null): CodeMesh {
  const pos: number[] = [], normal: number[] = [], uv: number[] = [];
  for (const [a, b, c] of tris) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    for (const v of [a, b, c]) { pos.push(v[0], v[1], v[2]); normal.push(n[0] / l, n[1] / l, n[2] / l); uv.push(TARGET.whiteUV[0], TARGET.whiteUV[1]); }
  }
  return { pos, normal, uv, paint };
}
/** The Bank's coin: `sides`-sided, 1 across, standing on its rim (y 0..1), its face at z = +depth/2 and a rim band
 *  back to -depth/2 (the back is against the wall, never seen), all gold. */
export const COIN = { sides: 10, depth: 0.08 } as const;
function coinMesh(): CodeMesh {
  const { sides, depth } = COIN, f = depth / 2;
  const at = (i: number, z: number) => { const a = (i % sides) * 2 * Math.PI / sides + Math.PI / 2; return [0.5 * Math.cos(a), 0.5 + 0.5 * Math.sin(a), z]; };
  const tris: number[][][] = [];
  for (let i = 0; i < sides; i++) {
    tris.push([[0, 0.5, f], at(i, f), at(i + 1, f)]); // the face (a fan, CCW seen from +z)
    tris.push([at(i, -f), at(i + 1, -f), at(i + 1, f)], [at(i, -f), at(i + 1, f), at(i, f)]); // the rim, facing out
  }
  return flat(tris, GOLD_PAINT);
}
/** The "$" on the coin (the coin's frame: 1 = its size): an S of two arcs and a bar through it, a stroke `w` wide,
 *  just in front of the coin's face, facing +z. */
export const DOLLAR = { w: 0.085, r: 0.135, seg: 5, z: 0.045 } as const;
function dollarMesh(): CodeMesh {
  const { w, r, seg, z } = DOLLAR, h = w / 2, deg = Math.PI / 180;
  const arc = (cy: number, a0: number, a1: number) => Array.from({ length: seg + 1 }, (_, k) => {
    const a = (a0 + (a1 - a0) * k / seg) * deg; return [r * Math.cos(a), cy + r * Math.sin(a)]; });
  // the upper arc from the top right over the top and down the left into the middle; the lower arc round the right
  // and out at the bottom left
  const line = [...arc(0.5 + r, 25, 270), ...arc(0.5 - r, 90, -155).slice(1)];
  const tris: number[][][] = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const [x0, y0] = line[i], [x1, y1] = line[i + 1], l = Math.hypot(x1 - x0, y1 - y0) || 1;
    const nx = -(y1 - y0) / l * h, ny = (x1 - x0) / l * h;
    const a = [x0 - nx, y0 - ny, z], b = [x1 - nx, y1 - ny, z], c = [x1 + nx, y1 + ny, z], d = [x0 + nx, y0 + ny, z];
    tris.push([a, b, c], [a, c, d]);
  }
  const top = 0.5 + 2 * r + 0.08, bot = 0.5 - 2 * r - 0.08, bw = w * 0.4;
  tris.push([[-bw, bot, z], [bw, bot, z], [bw, top, z]], [[-bw, bot, z], [bw, top, z], [-bw, top, z]]);
  // a stroke quad's winding follows the stroke's direction: turn every triangle to face +z
  for (const t of tris) if ((t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]) < 0) [t[1], t[2]] = [t[2], t[1]];
  return flat(tris, 0);
}
/** A heap of gold coins: an uneven 8-sided mound 1 across and 0.5 high (two rings and a top), all gold. */
function heapMesh(): CodeMesh {
  const n = 8, lump = [1, 0.86, 0.97, 0.8, 0.94, 0.84, 1, 0.9];
  const ring = (i: number, r: number, y: number) => { const a = (i % n) * 2 * Math.PI / n, k = lump[i % n]; return [r * k * Math.cos(a), y, -r * k * Math.sin(a)]; };
  const tris: number[][][] = [];
  for (let i = 0; i < n; i++) {
    const b0 = ring(i, 0.5, 0), b1 = ring(i + 1, 0.5, 0), m0 = ring(i, 0.3, 0.3), m1 = ring(i + 1, 0.3, 0.3);
    tris.push([b0, b1, m1], [b0, m1, m0], [m0, m1, [0.03, 0.5, 0.02]]);
  }
  return flat(tris, GOLD_PAINT);
}
/** A unit box (x, z -0.5..0.5, y 0..1) without its bottom: 10 triangles. */
function boxTris(): number[][][] {
  const c = (x: number, y: number, z: number) => [x - 0.5, y, z - 0.5];
  const q = (a: number[], b: number[], d: number[], e: number[]) => [[a, b, d], [a, d, e]];
  return [
    ...q(c(0, 0, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1)), // front (+z)
    ...q(c(1, 0, 0), c(0, 0, 0), c(0, 1, 0), c(1, 1, 0)), // back
    ...q(c(1, 0, 1), c(1, 0, 0), c(1, 1, 0), c(1, 1, 1)), // +x
    ...q(c(0, 0, 0), c(0, 0, 1), c(0, 1, 1), c(0, 1, 0)), // -x
    ...q(c(0, 1, 1), c(1, 1, 1), c(1, 1, 0), c(0, 1, 0)), // top
  ];
}
/** The buttress: a wedge in the unit box, full height at the back (-z), sloping down to a low front face. */
function buttressTris(): number[][][] {
  const f = 0.18, A = [-0.5, 0, -0.5], B = [0.5, 0, -0.5], C = [0.5, 1, -0.5], D = [-0.5, 1, -0.5];
  const E = [-0.5, 0, 0.5], F = [0.5, 0, 0.5], G = [0.5, f, 0.5], H = [-0.5, f, 0.5];
  return [[B, A, D], [B, D, C], [E, F, G], [E, G, H], [H, G, C], [H, C, D], [F, B, C], [F, C, G], [A, E, H], [A, H, D]];
}
/** The finial: an orb (an octahedron, radius 0.28) under a four-sided spike to y = 1. */
function finialTris(): number[][][] {
  const r = 0.28, cy = 0.28, top = [0, cy + r, 0], bot = [0, cy - r, 0];
  const ring = [[r, cy, 0], [0, cy, -r], [-r, cy, 0], [0, cy, r]];
  const tris: number[][][] = [];
  for (let i = 0; i < 4; i++) { const a = ring[i], b = ring[(i + 1) % 4]; tris.push([a, b, top], [b, a, bot]); }
  const s = 0.09, y0 = cy + r * 0.8, sp = [[s, y0, s], [s, y0, -s], [-s, y0, -s], [-s, y0, s]];
  for (let i = 0; i < 4; i++) tris.push([sp[i], sp[(i + 1) % 4], [0, 1, 0]]);
  return tris;
}
/** Triangles moved and scaled: each vertex (x, y, z) -> (x * k[0] + o[0], ...). */
const xf = (tris: number[][][], k: number[], o: number[]) => tris.map((t) => t.map((v) => v.map((c, i) => c * k[i] + o[i])));
/** Two-sided flat triangles (the pennant's cloth). */
const twoSided = (tris: number[][][]) => [...tris, ...tris.map(([a, b, c]) => [a, c, b])];
/** Several flat-shaded parts, each with its own aPaint, as one CodeMesh (per-vertex paint). */
function parts(list: [number[][][], number][]): CodeMesh {
  const out: CodeMesh = { pos: [], normal: [], uv: [], paint: [] };
  for (const [tris, paint] of list) {
    const m = flat(tris, paint);
    out.pos.push(...m.pos); out.normal.push(...m.normal); out.uv.push(...m.uv);
    (out.paint as number[]).push(...new Array(m.pos.length / 3).fill(paint));
  }
  return out;
}
/** The kite shield's outline (1 high, 1 across), fanned from inside. */
function kite(z: number, k: number, cy = 0.55): number[][][] {
  const pts = [[-0.5, 1], [0.5, 1], [0.5, 0.5], [0, 0], [-0.5, 0.5]].map(([x, y]) => [x * k, cy + (y - cy) * k, z]);
  return pts.map((p, i) => [[0, cy, z], p, pts[(i + 1) % pts.length]].map((v) => v as number[])).map(([c, a, b]) => [c, b, a]);
}
/** A code-built piece's mesh (CODE_PIECES). */
export function codeMesh(piece: (typeof CODE_PIECES)[number]): CodeMesh {
  if (piece === "target") return { ...targetMesh(), paint: null };
  if (piece === "coin") return coinMesh();
  if (piece === "dollar") return dollarMesh();
  if (piece === "gold-heap") return heapMesh();
  if (piece === "buttress") return flat(buttressTris(), 0);
  if (piece === "finial") return flat(finialTris(), GILT_PAINT);
  if (piece === "iron") return flat(boxTris(), IRON_PAINT);
  if (piece === "gilt") return flat(boxTris(), GILT_PAINT);
  if (piece === "pennant") return parts([
    [xf(boxTris(), [0.08, 1, 0.08], [0, 0, 0]), IRON_PAINT],
    [twoSided([[[0.04, 0.97, 0], [0.04, 0.65, 0], [0.5, 0.81, 0]], [[0.04, 0.97, 0], [0.5, 0.81, 0], [0.8, 0.9, 0]],
      [[0.04, 0.65, 0], [0.8, 0.72, 0], [0.5, 0.81, 0]]]), 1]]);
  if (piece === "shield" || piece === "shield-gilt") return parts([[kite(0, 1), piece === "shield" ? IRON_PAINT : GILT_PAINT], [kite(0.04, 0.74), 1]]);
  return flat(boxTris(), 0); // block, plank, slit, quoin: stone, shaded per piece (castleKitGeometry PIECE_SHADE)
}
/** The Bank's coin emblem: on the tower's front face, in front of the windowed storey (x, z), its foot at height y,
 *  `s` across (kit tiles). */
export const BANK = { coin: { x: -0.1, z: 0.18, y: 0.56, s: 0.42 } } as const;

/** The Troll Quarry's rock heap. */
const ROCK_HEAP: Part[] = [
  p("rocks-large", -0.27, -0.1, [0.5, 1.3, 0.42]), p("rocks-large", 0.27, -0.12, [0.5, 1.25, 0.42], Math.PI),
  p("rocks-large", 0, -0.32, [0.6, 1.6, 0.38], Math.PI), p("rocks-large", 0, -0.02, [0.5, 1.8, 0.42], R),
  p("rocks-large", -0.3, 0.28, [0.4, 0.8, 0.4]), p("rocks-large", 0.3, 0.28, [0.38, 0.75, 0.4], Math.PI),
  p("wall-narrow-gate", 0.04, 0.38, [0.34, 0.7, 0.34], -R), p("stairs-stone", 0.3, 0.08, [0.35, 1.3, 0.35], R, 0.05),
  p("gate", 0.04, 0.42, [0.42, 0.62, 0.42], R), flag(-0.05, -0.08, 0.85, 0.6) ];

export const RECIPES: Record<string, Recipe> = {
  // Orc War Camp: a squat square keep under a high roof (in the owner's colour), its timber door on the camera side,
  // two half walls closing an L-shaped yard (art-director round 1: "coloured roof, visible coloured door, bigger flag")
  barracks: { parts: [
    ...tower(["tower-square-base", "tower-square-mid-door", "tower-square-top-roof-high"], -0.18, -0.18, [0.5, 0.42]),
    p("gate", -0.18, 0.08, [0.5, 0.36, 0.5], R),
    p("wall-half", 0.25, -0.2, [0.42, 0.36, 0.42], R), p("wall-half", 0.2, 0.27, [0.36, 0.36, 0.42]),
    p("rocks-small", 0.36, 0.34, 0.18, 1.1), flag(0.25, -0.2, 0.45, 0.75) ] },
  // Centaur Grove: three slim roofed turrets in a triangle, joined by narrow walls
  range: { parts: [
    ...[[0, -0.3], [-0.3, 0.22], [0.3, 0.22]].flatMap(([x, z]) => tower(["tower-hexagon-base", "tower-hexagon-roof"], x, z, [0.3, 0.42])),
    p("wall-narrow", -0.15, -0.04, [0.36, 0.3, 0.36], -0.98), p("wall-narrow", 0.15, -0.04, [0.36, 0.3, 0.36], 0.98 + Math.PI),
    p("wall-narrow", 0, 0.22, [0.36, 0.3, 0.36], R), flag(0, -0.3, 0.86, 0.4) ] },
  // Archery Range (brief 2026-12-10: "a low roofed shooting shed and a row of targets"): along the back edge an open
  // shed, a half-wall back under one long low roof in the owner's colour held up in front by two pillar posts (no
  // front wall: dark shade under the roof); in front an open lane of map ground ending in three target butts on short
  // posts, facing the shed (bullseye both faces: the ring in the owner's colour); the flag on the shed's end post
  archery: { parts: [
    p("wall-half", 0, -0.42, [0.3, ARCHERY.eaves / 1.31, 0.98], R),
    ...[-0.43, 0.43].map((x) => p("wall-pillar", x, -0.1, [0.07, ARCHERY.eaves / 1.31, 0.07])),
    p("tower-slant-roof", 0, -0.27, [0.92, ARCHERY.roof / 2.14, 0.32], 0, ARCHERY.eaves),
    // each target's post stands just behind its disc, up to the disc's centre
    ...[-0.32, 0, 0.32].flatMap((x) => [p("wall-pillar", x, 0.37, [0.035, 0.17, 0.035]), p("target", x, 0.4, 0.2, 0, 0.12)]),
    flag(-0.43, -0.1, ARCHERY.eaves, 0.5) ] },
  // Goblin Den: a low, wide mound of rocks over most of the cell, a doorway half buried in its front, a dark door in it
  kennel: { parts: [
    p("rocks-large", -0.22, -0.05, [0.46, 1.4, 0.42]), p("rocks-large", 0.22, -0.05, [0.44, 1.3, 0.42], 1.6),
    p("rocks-large", 0, -0.2, [0.48, 1.8, 0.34], 2.6), p("rocks-large", -0.27, 0.21, [0.34, 0.9, 0.32], 0.8),
    p("rocks-large", 0.27, 0.22, [0.34, 0.85, 0.3], 2.2),
    p("wall-doorway", 0.06, 0.16, [0.6, 0.7, 0.5], R, -0.05), p("gate", 0.06, 0.42, [0.6, 0.7, 0.6], R, -0.04),
    p("rocks-large", -0.22, 0.34, [0.24, 0.45, 0.2], 1.1), p("rocks-large", 0.3, 0.34, [0.22, 0.42, 0.2], 2.4),
    flag(-0.2, -0.12, 0.75, 0.65) ] },
  // Minotaur Pen: a hollow square, three walls and a timber gate (in the owner's colour), pillars at the corners; the yard
  // is open ground
  stable: { parts: [
    p("wall-narrow", 0, -0.24, [0.46, 0.6, 0.5], -R), p("wall-narrow", -0.24, 0, [0.46, 0.6, 0.5], 0), p("wall-narrow", 0.24, 0, [0.46, 0.6, 0.5], Math.PI),
    p("gate", 0, 0.25, [0.6, 0.66, 0.72], R),
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].flatMap(([sx, sz]) => tower(["tower-hexagon-base", "tower-hexagon-roof"], sx * 0.25, sz * 0.25, [0.16, 0.6])),
    flag(-0.25, -0.25, 1.28, 0.55) ] },
  // Shaman Hut: the tallest, thinnest needle
  mage: { parts: [...tower(["tower-hexagon-base", "tower-hexagon-mid", "tower-hexagon-mid", "tower-hexagon-mid", "tower-hexagon-roof"], 0, 0, [0.34, 0.5]),
    flag(0, 0, 1.7, 0.35)] },
  // Troll Quarry (brief "The Troll returns", owner 2026-12-10): the widest low building, a broad lumpy heap of big
  // rocks, a small gate in front, stone stairs up it (its own recipe again: the Siege Workshop had borrowed it)
  quarry: { parts: ROCK_HEAP },
  // Siege Workshop (brief 2026-12-10: "a stone workshop with a trebuchet in its yard"): a small stone workshop in the
  // back corner under a roof in the owner's colour, its big timber door (painted) to the camera; in the yard the kit's
  // trebuchet, arm raised on a long diagonal, grey wood and iron (never painted), a few boulders by it
  workshop: { parts: [
    p("tower-square-base", -0.32, -0.32, [0.44, WORKSHOP.walls / 1.01, 0.44]),
    // a gabled roof, its gable end to the camera over the door
    p("tower-slant-roof", -0.32, -0.32, [0.4, WORKSHOP.roof / 2.14, 0.4], R, WORKSHOP.walls),
    p("gate", -0.32, -0.1, [0.4, 0.44, 0.4], R),
    p("siege-trebuchet", WORKSHOP.trebuchet.x, WORKSHOP.trebuchet.z, WORKSHOP.trebuchet.s, Math.PI),
    p("rocks-small", -0.42, 0.3, 0.13, 0.4), p("rocks-small", -0.3, 0.42, 0.1, 2.1), p("rocks-small", -0.46, 0.45, 0.09, 1.3),
    flag(-0.12, -0.5, WORKSHOP.walls, 0.5) ] },
  // Dragon Roost: a very tall open hexagon column (battlements, no roof), rocks at its foot
  roost: { parts: [
    ...tower(["tower-hexagon-base", "tower-hexagon-mid", "tower-hexagon-mid", "tower-hexagon-mid", "tower-hexagon-top"], 0, -0.04, [0.5, 0.55]),
    p("rocks-large", -0.3, 0.24, 0.26, 0.5), p("rocks-small", 0.3, 0.2, 0.22, 2), flag(0.1, -0.14, 1.48, 0.45) ] },
  // Frost Aerie: twin battlemented hexagon towers joined by a wall
  aerie: { parts: [
    ...[-0.28, 0.28].flatMap((x) => tower(["tower-hexagon-base", "tower-hexagon-mid", "tower-hexagon-mid", "tower-hexagon-top"], x, 0, [0.34, 0.5])),
    p("wall", 0, 0, [0.4, 0.46, 0.4], R), flag(-0.28, 0, 1.11, 0.4) ] },
  // Arrow Tower: a square tower with windows and battlements, a ballista on top (as Stronghold's arrow tower)
  tower: { parts: (() => {
    const t = tower(["tower-square-base", "tower-square-mid-windows", "tower-square-top"], 0, 0, [0.48, 0.5]);
    const top = t[2].y + 0.12 * 0.5;
    return [...t, p("siege-ballista", 0, 0, 0.3, -R, top + 0.2 * 0.3), flag(0.17, -0.17, 1.01, 0.4)];
  })() },
  // Healing Shrine: a ring of six standing stones round a low hexagon dais
  shrine: { parts: [
    p("tower-hexagon-base", 0, 0, [0.42, 0.12, 0.42]),
    ...tower(["tower-hexagon-base", "tower-hexagon-roof"], 0, 0, [0.3, 0.5], 0, 0.15),
    ...[0, 1, 2, 3, 4, 5].map((i) => p("wall-pillar", Math.cos(i * Math.PI / 3) * 0.38, Math.sin(i * Math.PI / 3) * 0.38, [0.1, 0.62, 0.1], i * Math.PI / 3)),
    flag(0.12, -0.08, 0.6, 0.5) ] },
  // Bank (owner 2026-12-11: "the bank building should look like a bank. at least put like a dollar sign on it or
  // something"): a tall square tower under a steep windowed roof, a big gold coin with a dark "$" on its front, a door
  // in the owner's colour under it, heaps of gold coins either side of the door, a low strongroom beside it
  bank: { parts: [
    ...tower(["tower-square-base", "tower-square-mid-windows", "tower-square-top-roof-high-windows"], -0.1, -0.06, [0.46, 0.5]),
    p("coin", BANK.coin.x, BANK.coin.z, BANK.coin.s, 0, BANK.coin.y), p("dollar", BANK.coin.x, BANK.coin.z, BANK.coin.s, 0, BANK.coin.y),
    p("gate", -0.1, 0.19, [0.46, 0.3, 0.46], R),
    p("gold-heap", 0.14, 0.33, [0.27, 0.28, 0.27], 0.4), p("gold-heap", -0.34, 0.31, [0.21, 0.24, 0.21], 2.1),
    p("wall-half", 0.3, 0.06, [0.3, 0.32, 0.36], R), flag(-0.1, -0.06, 1.5, 0.35) ] },
  // Bling My Grunt's Garage: the main castle itself (td/render/castle.ts), smaller
  fortress: { parts: [], castle: { half: 1.3 }, draw: 1.9 },
  // Bling's Tower: a hexagon keep in a ring of four turrets on a narrow wall
  fort: { draw: 1.2, parts: [
    ...tower(["tower-hexagon-base", "tower-hexagon-mid", "tower-hexagon-mid", "tower-hexagon-top"], 0, 0, [0.6, 0.6]),
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].flatMap(([sx, sz]) => tower(["tower-hexagon-base", "tower-hexagon-top"], sx * 0.48, sz * 0.48, [0.32, 0.38])),
    ...[[0, -1, -R], [0, 1, R], [-1, 0, 0], [1, 0, Math.PI]].map(([x, z, ry]) => p("wall-narrow", x * 0.48, z * 0.48, [0.7, 0.32, 0.7], ry)),
    flag(0, 0, 1.33, 0.5) ] },
  // Bling's barricade: a straight battlement wall, two tiles long, a pillar at each end
  barricade: { draw: 1.1, parts: [
    p("wall", -0.34, 0, [0.68, 0.42, 0.68], R), p("wall", 0.34, 0, [0.68, 0.42, 0.68], R),
    p("wall-pillar", -0.72, 0, [0.16, 0.46, 0.16]), p("wall-pillar", 0.72, 0, [0.16, 0.46, 0.16]),
    // a long banner hanging down each wall's camera face (art-director round 1: "readable at 1x"), a bigger flag
    ...[-0.34, 0.34].map((x) => p("flag-banner-long", x, BANNER_Z, [0.3, 0.22, 0.3], -R, 0.5 - 2.17 * 0.22)),
    flag(-0.72, 0, 0.6, 0.7) ] },
};

/** The painted parts (owner 2026-12-09: "features of the buildings should contain that color. mostly rooftops and trim -
 *  NOT stone"): the Castle Kit colour map's roof-blue and timber columns (u 0.5-0.75 of the lower half, v from the
 *  top as glTF stores it: roofs, flag cloth and poles, door and gate planks, hoardings, the ballista's frame). Stone
 *  (the tan/cream columns), iron (grey-blue), white trim and dark windows are not paint. */
export function isPaintUV(u: number, v: number): boolean {
  return u >= 0.5 && u < 0.75 && v >= 0.5 && v <= 1;
}

/** Each side's colour in Castle Squabble (brief: "the colour of the first seated player on that side", seat order,
 *  bots included): the lowest colour index on the board per team; [0, 1] while a side has nobody. */
export function sideColors(board: { tm: number; c: number }[] | undefined): [number, number] {
  const out: [number, number] = [-1, -1];
  for (const r of board ?? []) if (r.tm === 0 || r.tm === 1) out[r.tm] = out[r.tm] < 0 ? r.c : Math.min(out[r.tm], r.c);
  return [out[0] < 0 ? 0 : out[0], out[1] < 0 ? 1 : out[1]];
}

/** Baked building sprites (tech D3): ≤ 512² each, at most SPRITE_CAP at 512²; past that Castle Squabble's spawners
 *  bake at 384² (one (kind, player) sprite each: 13 kinds x 10 players could be 130). */
export const SPRITE_PX = 512, SPRITE_PX_SMALL = 384, SPRITE_CAP = 64;
export const SPAWNERS = ["barracks", "range", "archery", "kennel", "stable", "quarry", "mage", "workshop", "roost", "aerie"];
export const bakePx = (live: number, kind: string) => (live >= SPRITE_CAP && SPAWNERS.includes(kind) ? SPRITE_PX_SMALL : SPRITE_PX);

/** The baked image spans ±VIEW kit tiles around the building's foot; a kit tile is drawn this many game units wide. */
export const VIEW = 2.4;
/** 65 = 52 x 1.25: buildings drawn 25% larger (owner 2026-12-09: "the buildings should be about 25% larger"), with a
 *  75-unit Castle Squabble cell (castle.py CELL). Bling draws its kinds at U x draw, so they grow with it. */
export const TILE_UNITS = 65;
/** Castle Squabble's build cell (castle.py CELL), game units. */
export const CELL_UNITS = 75;
/** Game units the baked image covers (square), centred on the building's cell. */
export const imageUnits = () => 2 * VIEW * TILE_UNITS;

/** Rock grain: one repeat of the rock texture covers this many game units on screen, as on the main castle
 *  (castleSprite.ts stoneAll scale 0.08 per castle unit, a castle unit = spriteSize(60) / (2 * CASTLE_VIEW) = 5.45
 *  game units: 1 / 0.08 x 5.45 = 68). */
export const GRAIN_UNITS = 68;
/** The stone shader's uScale for a building baked in kit tiles and drawn at `draw` x TILE_UNITS game units a tile. */
export const grainScale = (draw = 1) => TILE_UNITS * draw / GRAIN_UNITS;

/** A building's footprint (half-width in kit tiles round its foot, the widest of x and z) and height, from PIECE_BOX
 *  (each piece's box corners scaled, turned by ry as three.js does, and moved). */
export function bounds(r: Recipe): { half: number; height: number } {
  let half = r.castle?.half ?? 0, height = 0;
  for (const q of r.parts) {
    const [x0, x1, h, z0, z1] = PIECE_BOX[q.piece];
    const c = Math.cos(q.ry), s = Math.sin(q.ry);
    for (const [bx, bz] of [[x0, z0], [x0, z1], [x1, z0], [x1, z1]]) {
      const x = bx * q.sx, z = bz * q.sz;
      half = Math.max(half, Math.abs(q.x + x * c + z * s), Math.abs(q.z - x * s + z * c));
    }
    height = Math.max(height, q.y + h * q.sy);
  }
  return { half, height };
}

/** Clean-alpha check for a baked sprite (RGBA as getImageData gives it, not premultiplied): counts the pixels that
 *  would show as a halo or sticker edge. A partly transparent pixel is fine only within `edge` px of a solid one
 *  (the anti-aliased silhouette) or when it is near black (the baked shadow, shaped like the building). */
export function alphaFaults(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, edge = 2): number {
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && rgba[(y * w + x) * 4 + 3] >= 250;
  let bad = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, a = rgba[i + 3];
    if (a === 0 || a >= 250) continue;
    if (Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) <= 30) continue; // the baked shadow: near black
    let near = false;
    for (let dy = -edge; dy <= edge && !near; dy++) for (let dx = -edge; dx <= edge && !near; dx++) near = solid(x + dx, y + dy);
    if (!near) bad++;
  }
  return bad;
}

/** Castle Squabble building levels (castleLevel.ts; owner 2026-12-11: "the towers should also look upgraded ... they
 *  must still sit in the same square without bleeding into neighboring squares"; owner 2026-12-12: "buildings also
 *  need to show they have been upgraded"): each level above 1 raises the building by LEVEL_RISE of its height (every
 *  piece's height and the height it stands at; flags, pennants and the finial keep their own size and ride up), never
 *  wider (bounds().half unchanged), and adds one small tier piece (docs/art/castle-levels.md, cumulative): L2 a stack
 *  of stone blocks and boards, L3 a stone pillar, L4 fortified (a crenellated parapet, or buttresses on kinds that
 *  already have battlements; twin crenel-capped pillars), L5 iron caps and an iron base band, L6 arrow slits, L7
 *  dressed (iron straps, pennants in the owner's colour on the pillars), L8 a shield over the door, L9 dressed-stone
 *  quoins, L10 gilded (a gilt finial on top, a gilt ridge cap, gilt pole caps and shield rim). Stone stays grey. */
export const LEVEL_RISE = 0.03;
/** The tier piece each level adds (L2-L10), for tests and the review page. */
export const LEVEL_PIECES: Record<number, string> = { 2: "stone stack", 3: "pillar", 4: "parapet or buttresses, twin pillars",
  5: "iron caps and base band", 6: "arrow slits", 7: "iron straps and pennants", 8: "shield over the door", 9: "quoins",
  10: "gilt finial, ridge, pole caps and shield rim" };

/** Where a kind's tier pieces go (kit tiles, its foot at the origin; +z = the camera side): `body` = the main body's
 *  box (centre x, z, half width, half depth, wall top), `parapet` = a crenellated ring at the wall top ("ring"), a row
 *  along the back ("back") or buttresses on its front corners (already battlemented: "buttress"); `fl` / `fr` = the
 *  pillars' spots (default the front corners), `pw` their width, `eaves` the height they scale with; `slits` [x, y, z]
 *  on the camera face; `door` [x, y, z, size] for the shield; `top` [x, y, z, size] for the finial; `ridge` [x, y, z,
 *  length, ry] for the gilt ridge cap; `open`: no band or straps across the front (an open shed). */
export type LevelSpots = { body: [number, number, number, number, number]; parapet: "ring" | "back" | "buttress";
  fl?: [number, number]; fr?: [number, number]; pw?: number; eaves: number; slits: [number, number, number][];
  door: [number, number, number, number]; top: [number, number, number, number]; ridge?: [number, number, number, number, number];
  open?: boolean; ringY?: number;
  /** the L3/L4 piers as buttresses (a sloped wedge) instead of square piers: where piers would read as standing stones */
  piers?: "buttress";
  /** a hexagonal main body (kit hexagon towers: flats facing ±z): its apothem; rings follow its six faces */
  hex?: number;
  /** the pennants fly back (-z) instead of inward: narrow kinds, where they would cross the camera face */
  backPennants?: boolean };
export const LEVEL_SPOTS: Record<string, LevelSpots> = {
  barracks: { body: [-0.18, -0.18, 0.25, 0.25, 0.848], parapet: "ring", eaves: 0.848, slits: [[-0.39, 0.12, 0.07], [0.03, 0.12, 0.07]],
    door: [-0.18, 0.35, 0.075, 0.13], top: [-0.18, 1.415, -0.18, 0.13] },
  range: { body: [0, -0.3, 0.13, 0.12, 0.55], hex: 0.118, parapet: "ring", eaves: 0.55, slits: [[-0.06, 0.28, -0.17], [0.06, 0.28, -0.17]],
    door: [0, 0.16, 0.31, 0.12], top: [0, 0.9, -0.3, 0.12] },
  archery: { body: [0, -0.3, 0.45, 0.16, 0.42], parapet: "back", eaves: 0.42, open: true, slits: [[-0.2, 0.47, -0.44], [0, 0.47, -0.44], [0.2, 0.47, -0.44]],
    door: [0, 0.14, -0.4, 0.12], top: [0, 0.52, -0.27, 0.09], ridge: [0, 0.515, -0.27, 0.86, 0] },
  kennel: { body: [0.06, 0.16, 0.17, 0.12, 0.62], parapet: "buttress", eaves: 0.62, slits: [[-0.06, 0.45, 0.29], [0.18, 0.45, 0.29]],
    door: [0.06, 0.5, 0.3, 0.12], top: [0.06, 0.87, 0.16, 0.12] },
  stable: { body: [0, 0, 0.25, 0.25, 0.79], parapet: "ring", eaves: 0.79, slits: [[-0.18, 0.4, 0.26], [0.18, 0.4, 0.26]],
    door: [0, 0.6, 0.31, 0.12], top: [-0.25, 1.24, -0.25, 0.1] },
  quarry: { body: [0.04, 0.38, 0.13, 0.05, 0.5], parapet: "buttress", eaves: 0.6, slits: [[-0.06, 0.3, 0.44], [0.14, 0.3, 0.44]],
    door: [0.04, 0.5, 0.45, 0.11], top: [0.12, 0.92, 0.38, 0.12] },
  mage: { body: [0, 0, 0.135, 0.125, 0.655], hex: 0.133, parapet: "ring", backPennants: true, pw: 0.05, fl: [-0.135, 0.135], fr: [0.135, 0.135], eaves: 0.655,
    slits: [[-0.05, 0.4, 0.135], [0.05, 0.4, 0.135]], door: [0, 0.22, 0.135, 0.09], top: [0, 1.76, 0, 0.1] },
  workshop: { body: [-0.32, -0.32, 0.22, 0.22, 0.4], parapet: "ring", fr: [0.5, -0.5], eaves: 0.4, slits: [[-0.48, 0.2, -0.09], [-0.16, 0.2, -0.09]],
    door: [-0.32, 0.43, -0.09, 0.1], top: [-0.32, 0.74, -0.12, 0.09], ridge: [-0.32, 0.735, -0.32, 0.42, Math.PI / 2] },
  roost: { body: [0, -0.04, 0.22, 0.2, 1.8], hex: 0.196, parapet: "buttress", eaves: 0.9, slits: [[-0.07, 0.9, 0.17], [0.07, 0.9, 0.17], [0, 1.3, 0.17]],
    door: [0, 0.3, 0.17, 0.12], top: [0, 1.87, -0.04, 0.14] },
  aerie: { body: [0, 0, 0.2, 0.1, 0.6], parapet: "buttress", eaves: 0.8, slits: [[-0.28, 0.8, 0.15], [0.28, 0.8, 0.15]],
    door: [0, 0.3, 0.1, 0.12], top: [0.28, 1.46, 0, 0.14] },
  tower: { body: [0, 0, 0.24, 0.24, 1.16], parapet: "buttress", backPennants: true, eaves: 0.9, slits: [[-0.12, 0.25, 0.245], [0.12, 0.25, 0.245]],
    door: [0, 0.6, 0.245, 0.12], top: [-0.19, 1.16, -0.19, 0.12] },
  shrine: { body: [0, 0, 0.14, 0.12, 0.805], hex: 0.118, parapet: "ring", piers: "buttress", eaves: 0.6, slits: [[-0.06, 0.55, 0.13], [0.06, 0.55, 0.13]],
    door: [0, 0.3, 0.135, 0.11], top: [0, 1.22, 0, 0.12] },
  bank: { body: [-0.1, -0.06, 0.23, 0.23, 1.01], parapet: "ring", eaves: 0.9, slits: [[-0.28, 0.4, 0.175], [0.08, 0.4, 0.175]],
    door: [-0.1, 0.29, 0.18, 0.11], top: [-0.1, 1.55, -0.06, 0.12] },
};

const box = (piece: Piece, x: number, y: number, z: number, w: number, h: number, d: number, ry = 0): Part =>
  ({ piece, x, y, z, ry, sx: w, sy: h, sz: d });
/** A ring of thin slabs round the main body at height y (h high, t thick, just outside its faces): four round its
 *  box, or six round a hexagonal body (`hex`, thinner where the footprint `half` needs it); `open`: no front slab. */
function ringAround(piece: Piece, sp: LevelSpots, y: number, h: number, t: number, half: number): Part[] {
  const [x, z, hw, hd] = sp.body;
  if (sp.hex) {
    const a = sp.hex, tt = Math.max(0.006, Math.min(t, half / 1.155 - a)), side = 2 * (a + tt) / Math.sqrt(3);
    return hexFaces(sp, a + tt / 2).map(([fx, fz, ry]) => box(piece, fx, y, fz, side, h, tt, ry));
  }
  const out = [box(piece, x, y, z - hd - t / 2, 2 * hw + 2 * t, h, t), box(piece, x - hw - t / 2, y, z, t, h, 2 * hd),
    box(piece, x + hw + t / 2, y, z, t, h, 2 * hd)];
  if (!sp.open) out.push(box(piece, x, y, z + hd + t / 2, 2 * hw + 2 * t, h, t));
  return out;
}
/** A hexagonal body's six faces at distance r from its centre: [x, z, ry] (a slab's long side along the face). */
function hexFaces(sp: LevelSpots, r: number): [number, number, number][] {
  const [x, z] = sp.body;
  return [0, 1, 2, 3, 4, 5].map((k) => {
    const a = Math.PI / 6 + k * Math.PI / 3; // the face normals: ±z and the four diagonals (flats face the camera)
    const nx = Math.cos(a + Math.PI / 3), nz = Math.sin(a + Math.PI / 3);
    return [x + nx * r, z + nz * r, -Math.atan2(nz, nx) + Math.PI / 2] as [number, number, number];
  });
}

/** Pier height (x eaves), the piers' inset from the footprint's edge, the L5 band's height, a slit's width x height:
 *  kit tiles (65 game units: the band >= 3 units, a slit >= 3 x 8 units: art-director 2026-12-12). */
export const PIER_H = 0.4, PIER_INSET = 0.03, BAND_H = 0.05, SLIT = [0.05, 0.13] as const;

/** The slits on the camera face: the kind's spots, and above each (when the body is tall enough) a second: >= 3. */
export function slitSpots(sp: LevelSpots): [number, number, number][] {
  const top = sp.body[4], out = [...sp.slits];
  for (const [x, y, z] of sp.slits) if (out.length < 4 && y + 0.2 + SLIT[1] < top) out.push([x, y + 0.2, z]);
  for (const [x, y, z] of sp.slits) if (out.length < 3) out.push([x, Math.max(0.05, y - 0.18), z]);
  return out;
}

/** Pieces that are not solid roofs/walls to crown (flags, banners, the trebuchet, coins, targets). */
const NOT_CROWN: readonly string[] = ["rocks-small", "rocks-large", "flag", "flag-banner-long", "siege-trebuchet", "siege-ballista", "target", "coin", "dollar", "gold-heap"];
/** Where the L10 finial sits: at the kind's `top` spot (x, z: a roof's apex, a gatehouse's crown) on top of the highest
 *  solid kit piece under it (rocks are not solid enough to crown: their peaks are off their box's centre), else the highest solid piece of all: never floating (art-director 2026-12-12). */
export function finialSeat(kind: string): [number, number, number] {
  const [hx, , hz] = LEVEL_SPOTS[kind].top;
  let best: [number, number, number] | null = null, any: [number, number, number] = [hx, 0, hz];
  for (const q of RECIPES[kind].parts) {
    if (NOT_CROWN.includes(q.piece)) continue;
    const [x0, x1, y1, z0, z1] = PIECE_BOX[q.piece], c = Math.cos(q.ry), sn = Math.sin(q.ry);
    let ex = [Infinity, -Infinity], ez = [Infinity, -Infinity];
    for (const [px, pz] of [[x0, z0], [x0, z1], [x1, z0], [x1, z1]]) {
      const x = px * q.sx, z = pz * q.sz, wx = q.x + x * c + z * sn, wz = q.z - x * sn + z * c;
      ex = [Math.min(ex[0], wx), Math.max(ex[1], wx)]; ez = [Math.min(ez[0], wz), Math.max(ez[1], wz)];
    }
    const top = q.y + y1 * q.sy, inside = hx >= ex[0] && hx <= ex[1] && hz >= ez[0] && hz <= ez[1];
    if (top > any[1]) any = [(ex[0] + ex[1]) / 2, top, (ez[0] + ez[1]) / 2];
    if (inside && (!best || top > best[1])) best = [hx, top, hz];
  }
  return best ?? any;
}

/** A kind's tier pieces at `lvl` (cumulative; none at L1), before the rise. */
export function tierParts(kind: string, lvl: number, half: number): Part[] {
  const sp = LEVEL_SPOTS[kind];
  if (!sp || lvl <= 1) return [];
  // the L3/L4 piers: low gate piers (<= 0.4 x eaves), wide, set a little in from the front corners
  const pw = (sp.pw ?? 0.09) * 1.55, m = pw * 0.5 + PIER_INSET;
  const fl = sp.fl ?? [-(half - m), half - m], fr = sp.fr ?? [half - m, half - m];
  const out: Part[] = [];
  const [bx, bz, hw, hd, top] = sp.body;
  // L2: a stack of three stone blocks and two boards (front-left), until L4 puts a pillar there
  if (lvl < 4) {
    const s = pw * 0.75, [x, z] = fl;
    out.push(box("block", x - s * 0.3, 0, z, s, s * 0.8, s), box("block", x + s * 0.35, 0, z - s * 0.1, s * 0.8, s * 0.7, s * 0.8),
      box("block", x, s * 0.8, z, s * 0.8, s * 0.7, s * 0.8),
      box("plank", x, s * 1.5, z, s * 2, s * 0.15, s * 0.35, 0.3), box("plank", x, s * 1.65, z, s * 1.9, s * 0.15, s * 0.35, -0.5));
  }
  // L3: a stone pillar at the front-right, plain cap; L4: twins, taller, crenel caps; L5: their caps iron
  const pillars = lvl >= 4 ? [fl, fr] : lvl >= 3 ? [fr] : [];
  const ph = (lvl >= 4 ? PIER_H : PIER_H * 0.75) * sp.eaves;
  const capY = ph, cap = lvl >= 5 ? "iron" : "block", cw = pw * 1.3, ch = pw * 0.35;
  for (const [x, z] of pillars) {
    if (sp.piers === "buttress") out.push({ piece: "buttress", x, y: 0, z, ry: 0, sx: pw, sy: ph + ch, sz: pw * 1.3 });
    else out.push(box("block", x, 0, z, pw, ph, pw));
    out.push(box(cap, x, capY, z, cw, ch, cw));
    if (lvl >= 4) for (const dx of [-1, 1]) out.push(box("block", x + dx * cw * 0.3, capY + ch, z, cw * 0.32, pw * 0.4, cw * 0.9));
    // L7: a pennant in the owner's colour on each pillar, flying inward; L10: a gilt cap on its pole
    const poleY = capY + ch, size = Math.min(0.32, sp.eaves * 0.5);
    const ry = sp.backPennants ? Math.PI / 2 : x > bx ? Math.PI : 0;
    if (lvl >= 7) out.push({ piece: "pennant", x, y: poleY, z, ry, sx: size, sy: size, sz: size });
    if (lvl >= 10) out.push({ ...box("gilt", x, poleY + size, z, 0.035, 0.035, 0.035), on: size }); // on the pole's top
  }
  // L4: fortified
  if (lvl >= 4) {
    const t = 0.03, y = sp.ringY ?? top;
    if (sp.parapet === "ring" && sp.hex) {
      out.push(...ringAround("block", sp, y - 0.05, 0.07, t, half));
      for (const [fx, fz, ry] of hexFaces(sp, sp.hex + 0.012)) out.push(box("block", fx, y + 0.02, fz, 0.05, 0.045, 0.024, ry));
    } else if (sp.parapet === "ring") {
      out.push(...ringAround("block", sp, y - 0.05, 0.07, t, half));
      for (const sx of [-1, 1]) for (const k of [-0.6, 0, 0.6]) {
        out.push(box("block", bx + sx * (hw + t / 2), y + 0.02, bz + k * hd, t * 1.2, 0.045, Math.min(0.06, hd * 0.3)));
        if (k !== 0) out.push(box("block", bx + k * hw, y + 0.02, bz + sx * (hd + t / 2), Math.min(0.06, hw * 0.3), 0.045, t * 1.2));
      }
    } else if (sp.parapet === "back") {
      const z = bz - hd - t / 2;
      out.push(box("block", bx, y + 0.06, z, 2 * hw, 0.05, t));
      for (let i = 0; i < 6; i++) out.push(box("block", bx - hw + (i + 0.5) * (2 * hw / 6), y + 0.11, z, 0.06, 0.05, t * 1.2));
    } else {
      for (const sx of [-1, 1]) out.push(box("buttress", bx + sx * (hw - 0.04), 0, bz + hd + 0.05, 0.08, Math.min(0.45, top * 0.4), 0.1));
    }
  }
  // L5: an iron band round the base course
  if (lvl >= 5) out.push(...ringAround("iron", sp, 0.02, BAND_H, 0.016, half));
  // L6: arrow slits (dark recesses) on the camera face
  if (lvl >= 6) for (const [x, y, z] of slitSpots(sp)) out.push(box("slit", x, y, z, SLIT[0], SLIT[1], 0.014));
  // L7: two iron straps round the main body
  if (lvl >= 7) for (const f of [0.38, 0.72]) out.push(...ringAround("iron", sp, top * f, 0.03, 0.012, half));
  // L8: a kite shield over the door (field in the owner's colour); L10: its rim gilt
  if (lvl >= 8) { const [x, y, z, s] = sp.door; out.push({ piece: lvl >= 10 ? "shield-gilt" : "shield", x, y, z, ry: 0, sx: s * 0.8, sy: s, sz: s }); }
  // L9: dressed-stone quoins up the body's two front corners (a round or open body: up the pillars' fronts)
  if (lvl >= 9 && !sp.open && !sp.hex) for (const sx of [-1, 1]) for (const [i, f] of [0.12, 0.42, 0.72].entries()) {
    const w = i % 2 ? 0.045 : 0.065;
    out.push(box("quoin", bx + sx * (hw - w / 2 + 0.006), top * f, bz + hd + 0.006 - 0.03, w, 0.08, 0.06));
  }
  if (lvl >= 9 && (sp.open || sp.hex)) for (const [x, z] of [fl, fr]) for (const [i, f] of [0.1, 0.45, 0.8].entries()) {
    const w = pw * (i % 2 ? 1.1 : 1.25);
    out.push(box("quoin", x, ph * f, z, w, ph * 0.14, w));
  }
  // L10: gilded: a finial on the highest point, a ridge cap
  if (lvl >= 10) {
    const s = sp.top[3], [x, y, z] = finialSeat(kind);
    out.push({ piece: "finial", x, y, z, ry: 0, sx: s * 1.3, sy: s * 1.5, sz: s * 1.3 });
    if (sp.ridge) { const [rx, ry0, rz, len, ry] = sp.ridge; out.push(box("gilt", rx, ry0, rz, len, 0.025, 0.03, ry)); }
  }
  // never past the building's own footprint (bounds().half unchanged: inside its square): nudged in where needed
  for (const q of out) {
    const [x0, x1, , z0, z1] = PIECE_BOX[q.piece], c = Math.cos(q.ry), sn = Math.sin(q.ry);
    let ex = [Infinity, -Infinity], ez = [Infinity, -Infinity]; // (world box of the part)
    for (const [px, pz] of [[x0, z0], [x0, z1], [x1, z0], [x1, z1]]) {
      const x = px * q.sx, z = pz * q.sz, wx = q.x + x * c + z * sn, wz = q.z - x * sn + z * c;
      ex = [Math.min(ex[0], wx), Math.max(ex[1], wx)]; ez = [Math.min(ez[0], wz), Math.max(ez[1], wz)];
    }
    q.x -= Math.max(0, ex[1] - half) - Math.max(0, -half - ex[0]);
    q.z -= Math.max(0, ez[1] - half) - Math.max(0, -half - ez[0]);
  }
  return out;
}

/** Pieces that keep their own size when a level raises the building (they ride up). */
const NO_STRETCH: readonly Piece[] = ["flag", "pennant", "finial", "gilt"];

export function levelRecipe(r: Recipe, lvl: number): Recipe {
  if (lvl <= 1) return r;
  const k = 1 + LEVEL_RISE * (lvl - 1);
  const kind = Object.keys(RECIPES).find((n) => RECIPES[n] === r);
  const parts = [...r.parts, ...(kind ? tierParts(kind, lvl, bounds(r).half) : [])];
  return { ...r, parts: parts.map((q) => ({ ...q, y: (q.y - (q.on ?? 0)) * k + (q.on ?? 0), sy: NO_STRETCH.includes(q.piece) ? q.sy : q.sy * k })) };
}
