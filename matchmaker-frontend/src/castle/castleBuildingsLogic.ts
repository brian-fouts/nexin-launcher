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
export const CODE_PIECES = ["target", "coin", "dollar", "gold-heap"] as const;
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
};

/** One piece placed in a building: position (kit tiles; y up from the ground), turn about y, scale (s, or per axis). */
export type Part = { piece: Piece; x: number; y: number; z: number; ry: number; sx: number; sy: number; sz: number };
/** A building: its pieces, or (Bling's Garage) the main castle itself; `draw` = how many kit tiles of the baked image
 *  the game draws per baked tile (1 in Castle Squabble), so the stone grain comes out the same size on screen. */
export type Recipe = { parts: Part[]; castle?: { half: number }; draw?: number;
  /** the stone's tint (vertex colour x this, painted parts untouched): an upgraded Castle Squabble building */
  tint?: [number, number, number] };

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
/** A code-built piece: flat lists (three.js order) of positions, normals, uvs and its aPaint (null: from the uvs). */
export type CodeMesh = { pos: number[]; normal: number[]; uv: number[]; paint: number | null };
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
/** A code-built piece's mesh (CODE_PIECES). */
export function codeMesh(piece: (typeof CODE_PIECES)[number]): CodeMesh {
  if (piece === "target") return { ...targetMesh(), paint: null };
  return piece === "coin" ? coinMesh() : piece === "dollar" ? dollarMesh() : heapMesh();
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
 *  must still sit in the same square without bleeding into neighboring squares"): each level above 1 raises the
 *  building by LEVEL_RISE of its height (every piece's height and the height it stands at; flags keep their own size
 *  and ride up), never wider (bounds().half unchanged), and from level 4 its stone takes a richer tint by tier. */
export const LEVEL_RISE = 0.03;
/** [from level, stone tint]: pale limestone, honey sandstone, gold. Below the first: plain grey stone. */
export const LEVEL_TINTS: [number, [number, number, number]][] = [[10, [1.3, 1.04, 0.5]], [7, [1.14, 1.0, 0.76]], [4, [1.1, 1.07, 0.98]]];
export const levelTint = (lvl: number): [number, number, number] | undefined => LEVEL_TINTS.find(([from]) => lvl >= from)?.[1];
/** The tint tier of a level (0 = plain), for cache keys and tests. */
export const levelTier = (lvl: number) => { const i = LEVEL_TINTS.findIndex(([from]) => lvl >= from); return i < 0 ? 0 : LEVEL_TINTS.length - i; };

export function levelRecipe(r: Recipe, lvl: number): Recipe {
  if (lvl <= 1) return r;
  const k = 1 + LEVEL_RISE * (lvl - 1);
  return { ...r, tint: levelTint(lvl),
    parts: r.parts.map((q) => ({ ...q, y: q.y * k, sy: q.piece === "flag" ? q.sy : q.sy * k })) };
}
