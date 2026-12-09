// Castle Squabble's buildings as real towers (owner: "castle fight needs real towers"): each kind is stacked from
// Kenney Castle Kit pieces (CC0, the same kit as the castles). The recipes, kept free of WebGL so they can be tested.
import type { CastlePiece } from "../td/render/art";

// No team colour anywhere on a building (owner: no dots, trims, team roofs, flags or banners): ownership is only the
// stone shader's slight pigment shift (stoneShader.ts PIGMENT).
export type Extra = { piece?: CastlePiece; x: number; z: number; ry?: number; s?: number;
  /** a whole little tower here instead of one piece: pieces stacked bottom up */
  stack?: CastlePiece[] };
/** Pieces stacked bottom to top (each sits on the one below), how wide (kit tiles), and pieces placed beside. */
export type Recipe = { stack: CastlePiece[]; width: number; height?: number; extras?: Extra[];
  /** a realistic building (owner: the kit towers "dont match the art style at all"): /art/buildings/<model>.glb, its
   *  footprint scaled to `size` kit units; the kit pieces above are the fallback */
  model?: string; size?: number };

/** Which realistic model each building is (owner's picks on the Stronghold page: the fortress, the fortress kit, the
 *  gatehouse and the battlement are good; log buildings "maybe for 1 specific building, but not for multiple"). Each
 *  spawner is its own building; the kit's pieces carry most of them. */
export const MODELS: Record<string, [string, number]> = {
  barracks: ["kit-house", 1.3], range: ["fortress", 1.6], kennel: ["log-house-2", 1.5], stable: ["gatehouse", 1.8],
  mage: ["kit-spire", 0.9], workshop: ["kit-gable-tower", 1.0], roost: ["kit-spire-tower", 1.2], aerie: ["kit-round-tower", 1.0],
  tower: ["wall-tower", 1.1], fortress: ["fortress", 2.9], fort: ["wall-tower", 1.4], barricade: ["battlement", 2.0],
};

export const RECIPES: Record<string, Recipe> = {
  // owner: "every unit spawning building has to look completely unique from the others" - each spawner its own silhouette
  // Orc War Camp: a squat keep behind a palisade
  barracks: { stack: ["tower-square-base", "tower-square-top-roof-high"], width: 0.85,
    extras: [{ piece: "wall", x: -0.78, z: 0.15, ry: Math.PI / 2, s: 0.7 }, { piece: "wall", x: 0.78, z: 0.15, ry: Math.PI / 2, s: 0.7 },
      { piece: "rocks-small", x: 0.2, z: 0.85, s: 0.35 }] },
  // Centaur Grove: three slim roofed turrets in a triangle
  range: { stack: [], width: 1, extras: [
    ...[[0, -0.55], [-0.55, 0.38], [0.55, 0.38]].map(([x, z]) => ({ x, z, s: 0.48, stack: ["tower-hexagon-base", "tower-hexagon-mid", "tower-hexagon-roof"] as CastlePiece[] }))] },
  // Goblin Den: a low doorway dug into a heap of rocks
  kennel: { stack: ["wall-doorway"], width: 0.9, height: 0.8,
    extras: [{ piece: "rocks-small", x: -0.62, z: 0.25, s: 0.75 }, { piece: "rocks-small", x: 0.66, z: 0.2, s: 0.7, ry: 1.3 },
      { piece: "rocks-small", x: 0.1, z: -0.5, s: 0.8, ry: 2.2 }] },
  // Minotaur Pen: a walled stock pen with a gate
  stable: { stack: [], width: 1, extras: [
    { piece: "gate", x: 0, z: 0.62, s: 0.62 }, { piece: "wall", x: 0, z: -0.62, s: 0.62 },
    { piece: "wall", x: -0.62, z: 0, ry: Math.PI / 2, s: 0.62 }, { piece: "wall", x: 0.62, z: 0, ry: Math.PI / 2, s: 0.62 }, { piece: "rocks-small", x: -0.15, z: 0.05, s: 0.4 }] },
  // Shaman Hut: a needle-thin spire
  mage: { stack: ["tower-hexagon-base", "tower-hexagon-mid", "tower-hexagon-mid", "tower-hexagon-mid", "tower-hexagon-roof"], width: 0.5 },
  // Troll Quarry: a big heap of boulders behind a narrow gate
  workshop: { stack: ["wall-narrow-gate"], width: 0.9,
    extras: [{ piece: "rocks-small", x: -0.5, z: -0.45, s: 1.1 }, { piece: "rocks-small", x: 0.45, z: -0.5, s: 1.0, ry: 1 },
      { piece: "rocks-small", x: 0, z: -0.85, s: 0.9, ry: 2 }, { piece: "rocks-small", x: 0.65, z: 0.35, s: 0.6, ry: 3 }] },
  // Dragon Roost: a very tall open tower (battlements, no roof) where the dragon perches, rocks round its foot
  roost: { stack: ["tower-hexagon-base", "tower-hexagon-mid", "tower-hexagon-mid", "tower-hexagon-mid", "tower-hexagon-top"], width: 0.78,
    extras: [{ piece: "rocks-small", x: -0.6, z: 0.4, s: 0.6 }, { piece: "rocks-small", x: 0.55, z: -0.45, s: 0.5, ry: 2 }] },
  // Frost Aerie: twin battlemented towers joined by a wall
  aerie: { stack: [], width: 1, extras: [
    ...[-0.5, 0.5].map((x) => ({ x, z: 0, s: 0.55, stack: ["tower-hexagon-base", "tower-hexagon-mid", "tower-hexagon-mid", "tower-hexagon-top"] as CastlePiece[] })),
    { piece: "wall", x: 0, z: 0, s: 0.55 }] },
  tower: { stack: ["tower-hexagon-base", "tower-hexagon-mid", "tower-hexagon-mid", "tower-hexagon-top"], width: 0.8 },
  shrine: { stack: ["tower-hexagon-base", "tower-hexagon-top"], width: 0.9 },
  bank: { stack: ["tower-square-base", "tower-square-mid-windows", "tower-square-top-roof-high"], width: 0.9 },
  // Bling My Grunt's barricade: the battlement wall (a kit wall as the fallback)
  barricade: { stack: ["wall"], width: 1 },
  // Bling My Grunt (owner: "the towers should be castles. and they should look bad ass"): the Garage is a fortress (a
  // tall keep, four battlemented corner towers, curtain walls, a gate) ...
  fortress: { stack: ["tower-square-base", "tower-square-mid-windows", "tower-square-mid-windows", "tower-square-top-roof-high"], width: 0.8,
    extras: [
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => ({ x: sx * 1.05, z: sz * 1.05, s: 0.62, stack: ["tower-hexagon-base", "tower-hexagon-mid", "tower-hexagon-top"] as CastlePiece[] })),
      { piece: "wall", x: -0.5, z: -1.05, s: 0.95 }, { piece: "wall", x: 0.5, z: -1.05, s: 0.95 },
      { piece: "wall", x: -1.05, z: -0.5, ry: Math.PI / 2, s: 0.95 }, { piece: "wall", x: -1.05, z: 0.5, ry: Math.PI / 2, s: 0.95 },
      { piece: "wall", x: 1.05, z: -0.5, ry: Math.PI / 2, s: 0.95 }, { piece: "wall", x: 1.05, z: 0.5, ry: Math.PI / 2, s: 0.95 },
      { piece: "gate", x: 0, z: 1.05, s: 0.95 },
      { piece: "rocks-small", x: 1.55, z: 1.2, s: 0.5 }, { piece: "rocks-small", x: -1.6, z: -1.1, s: 0.45, ry: 2 },
    ] },
  // ... and the Tower is a fort: a tall battlemented hexagon keep and four turrets on a wall ring
  fort: { stack: ["tower-hexagon-base", "tower-hexagon-mid", "tower-hexagon-mid", "tower-hexagon-top"], width: 0.75,
    extras: [
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => ({ x: sx * 0.62, z: sz * 0.62, s: 0.42, stack: ["tower-hexagon-base", "tower-hexagon-top"] as CastlePiece[] })),
      { piece: "wall", x: 0, z: -0.62, s: 0.6 }, { piece: "wall", x: 0, z: 0.62, s: 0.6 },
      { piece: "wall", x: -0.62, z: 0, ry: Math.PI / 2, s: 0.6 }, { piece: "wall", x: 0.62, z: 0, ry: Math.PI / 2, s: 0.6 },
    ] },
};

for (const [kind, [model, size]] of Object.entries(MODELS)) if (RECIPES[kind]) Object.assign(RECIPES[kind], { model, size });

/** Each team's pigment for the stone shader's slight shift (the game's West red, East blue). */
export const PIGMENTS = ["#e05252", "#4f8ff0"];

/** The baked image spans ±VIEW kit tiles around the building's foot; a kit tile is drawn this many game units wide. */
export const VIEW = 2.4;
export const TILE_UNITS = 52;
/** Game units the baked image covers (square), centred on the building's cell. */
export const imageUnits = () => 2 * VIEW * TILE_UNITS;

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
