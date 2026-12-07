// Castle Squabble's buildings as real towers (owner: "castle fight needs real towers"): each kind is stacked from
// Kenney Castle Kit pieces (CC0, the same kit as the castles). The recipes, kept free of WebGL so they can be tested.
import type { CastlePiece } from "@shared/td/render/art";

/** "team": tinted in the owner's team colour (roofs, flags); "gold": the bank's gilded roof. */
export type Tint = "team" | "gold" | null;
export type Extra = { piece: CastlePiece; x: number; z: number; ry?: number; s?: number; tint?: Tint };
/** Pieces stacked bottom to top (each sits on the one below), how wide (kit tiles), and pieces placed beside. */
export type Recipe = { stack: [CastlePiece, Tint][]; width: number; height?: number; extras?: Extra[] };

export const RECIPES: Record<string, Recipe> = {
  barracks: { stack: [["tower-square-base", null], ["tower-square-mid-windows", null], ["tower-square-top-roof-high", "team"]], width: 0.9,
    extras: [{ piece: "rocks-small", x: 0.45, z: 0.35, s: 0.35 }] },
  range: { stack: [["tower-hexagon-base", null], ["tower-hexagon-mid", null], ["tower-hexagon-roof", "team"]], width: 0.95 },
  kennel: { stack: [["tower-square-base", null], ["tower-square-top-roof-high", "team"]], width: 0.8, height: 0.8,
    extras: [{ piece: "rocks-small", x: -0.4, z: 0.4, s: 0.4 }] },
  stable: { stack: [["tower-square-base", null], ["tower-square-top-roof-high", "team"]], width: 1.15, height: 0.8,
    extras: [{ piece: "flag", x: 0.45, z: 0.45, s: 0.8, tint: "team" }] },
  mage: { stack: [["tower-hexagon-base", null], ["tower-hexagon-mid", null], ["tower-hexagon-mid", null], ["tower-hexagon-roof", "team"]], width: 0.7 },
  workshop: { stack: [["tower-square-base", null], ["tower-square-top-roof-high", "team"]], width: 0.95, height: 0.75,
    extras: [{ piece: "rocks-small", x: 0.5, z: 0.3, s: 0.55 }, { piece: "rocks-small", x: -0.45, z: 0.45, s: 0.4, ry: 1 }] },
  tower: { stack: [["tower-hexagon-base", null], ["tower-hexagon-mid", null], ["tower-hexagon-mid", null], ["tower-hexagon-top", null]], width: 0.8,
    extras: [{ piece: "flag", x: 0, z: 0, s: 0.9, tint: "team" }] },
  shrine: { stack: [["tower-hexagon-base", null], ["tower-hexagon-top", null]], width: 0.9,
    extras: [{ piece: "flag-banner-long", x: 0.3, z: 0.3, s: 0.6, tint: "team" }, { piece: "flag-banner-long", x: -0.3, z: 0.3, s: 0.6, ry: Math.PI, tint: "team" }] },
  bank: { stack: [["tower-square-base", null], ["tower-square-mid-windows", null], ["tower-square-top-roof-high", "gold"]], width: 0.9 },
};

/** Team colours for roofs and flags (the game's West red, East blue), and the bank's gold. */
export const TINTS = { team: ["#e05252", "#4f8ff0"], gold: "#f2c14e" };

/** The baked image spans ±VIEW kit tiles around the building's foot; a kit tile is drawn this many game units wide. */
export const VIEW = 2.4;
export const TILE_UNITS = 52;
/** Game units the baked image covers (square), centred on the building's cell. */
export const imageUnits = () => 2 * VIEW * TILE_UNITS;
