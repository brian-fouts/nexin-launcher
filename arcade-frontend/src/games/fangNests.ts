// Of Fire and Fang's nest models in the game (art brief 6.5): the Terrain page's three nest pieces (art 4a, fangLand
// nestParts) stood at the map's nest spots. Pure placement maths here (tested); fangScene builds the meshes.
// - model by spot kind: cave -> the Hollow, crypt / cellar -> the Crypt, deep-wood / hollow-tree -> the Deep Wood
//   root hollow (no new nest art: the two extra kinds wear the nearest 4a piece)
// - the sleeper's spot inside the mouth is the server's nest spot itself (a sleeping vampire lies where it is)
// - every mouth opens due south, toward the game camera (art-director ruling 2026-12-18: the camera looks from the
//   south at 48.6 deg, so a north mouth hid the sleeper from its own player); a sleeper lies with its head toward the
//   back (facing into the nest)
// - nestOccluders: the server's casters for the models at each spot in map metres (N12 round 3, step 6b): the Hollow's
//   Crypt's blocking footprints (model +- 0.3 m, the way in >= 4.2 m wide; fangLand NEST_BOXES holds them in the
//   piece's own frame), the Hollow's rocks (HOLLOW_CASTERS) and the Deep Wood root hollow (DEEPWOOD_CASTERS) as
//   fitted ellipsoids
// - casting: the models cast drawn shadows (fangScene); the server casts the same shapes (SH7 "what looks shaded is
//   shaded", the harness mask checks it), plus the roofed cover rule round the spot
import mapData from "./fangMap.json";
import { NEST_BOXES, NEST_SLEEP } from "../art/fangLand";

export type NestModel = "hollow" | "crypt" | "deepwood";
/** `mirror`: the model is drawn mirrored east-west at this spot (step 6b: the cellar-side crypt B1 keeps its fallen
 *  slab on the west, out of its neighbour's way in); its boxes mirror with it. */
export interface NestPlace { area: string; kind: string; model: NestModel; x: number; y: number; face: number; mirror: boolean }

export const MODEL_OF: Record<string, NestModel> = { cave: "hollow", crypt: "crypt", cellar: "crypt", "deep-wood": "deepwood", "hollow-tree": "deepwood" };
export const SLEEP_R = 2.5; // fang_vampire.NEST_R: asleep within this of its nest

type Box = { x0: number; y0: number; x1: number; y1: number };
type MapLike = { village: { x: number; y: number }; occluders: Box[]; nest_areas: { id: string; spots: { x: number; y: number; kind: string; mirror?: boolean }[] }[] };

/** The Deep Wood root hollow's server casters (fang_maps.DEEPWOOD_CASTERS, the same numbers; step 6b ruling 3): fitted
 *  ellipsoids [dx, dy, z, rx, ry, rz] in the spot's frame (map axes, z above the ground at the spot): the root plate
 *  as a disc + a ring of 20 round its ragged rim, the trunk as a base + a chain of 8 running north. fangNests.test.ts
 *  builds nestParts("deepwood") as the scene places it and checks every plate / trunk vertex is within 0.3 m. */
export const DEEPWOOD_CASTERS: [number, number, number, number, number, number][] = [
  [0.13, -1.56, 5.44, 1.95, 0.66, 1.95],
  [2.03, -1.55, 5.44, 0.5, 0.6, 0.5],
  [2.13, -1.55, 6.09, 0.5, 0.6, 0.5],
  [1.89, -1.55, 6.72, 0.5, 0.6, 0.5],
  [1.29, -1.55, 7.03, 0.5, 0.6, 0.5],
  [0.62, -1.55, 6.94, 0.5, 0.6, 0.5],
  [0.13, -1.55, 7.36, 0.5, 0.6, 0.5],
  [-0.49, -1.55, 7.34, 0.5, 0.6, 0.5],
  [-0.96, -1.55, 6.94, 0.5, 0.6, 0.5],
  [-1.34, -1.55, 6.5, 0.5, 0.6, 0.5],
  [-1.71, -1.55, 6.04, 0.5, 0.6, 0.5],
  [-1.92, -1.55, 5.44, 0.5, 0.6, 0.5],
  [-1.76, -1.55, 4.83, 0.5, 0.6, 0.5],
  [-1.54, -1.55, 4.22, 0.5, 0.6, 0.5],
  [-1.02, -1.55, 3.86, 0.5, 0.6, 0.5],
  [-0.43, -1.55, 3.73, 0.5, 0.6, 0.5],
  [0.13, -1.55, 3.5, 0.5, 0.6, 0.5],
  [0.73, -1.55, 3.59, 0.5, 0.6, 0.5],
  [1.12, -1.55, 4.08, 0.5, 0.6, 0.5],
  [1.5, -1.55, 4.44, 0.5, 0.6, 0.5],
  [1.81, -1.55, 4.89, 0.5, 0.6, 0.5],
  [0.04, -0.7, 4.8, 0.9, 0.5, 0.9],
  [0.03, 1, 4.36, 0.81, 1.5, 0.91],
  [0.03, 3.04, 3.87, 0.75, 1.5, 0.85],
  [0.03, 5.07, 3.37, 0.7, 1.5, 0.8],
  [0.03, 7.11, 2.88, 0.64, 1.5, 0.74],
  [0.03, 9.14, 2.38, 0.58, 1.5, 0.68],
  [0.03, 11.18, 1.89, 0.53, 1.5, 0.63],
  [0.03, 13.21, 1.39, 0.47, 1.5, 0.57],
  [0.03, 15.25, 0.9, 0.41, 1.5, 0.51],
];
/** The Hollow's casters (fang_maps.HOLLOW_CASTERS, the same numbers; 6b live round 1): one fitted ellipsoid per
 *  drawn rock (fangLand HOLLOW_ROCKS), the rock's bounding box like the map boulders' fang_crowns.ROCK_FIT, in the
 *  spot's frame [dx, dy, z, rx, ry, rz]: side rocks, back rock, roof shelf (overhead), two strays. fangScene casts
 *  these as hidden smooth proxies; the lumpy rocks cast nothing (one caster set, no box shadow bands). */
export const HOLLOW_CASTERS: [number, number, number, number, number, number][] = [
  [-4.29, -1.34, 1.54, 1.89, 4.17, 2.08], [4.3, -1.78, 1.53, 1.9, 3.84, 1.99], [-0.03, 3.88, 1.82, 5.62, 2.27, 2.67],
  [0.15, -1.52, 3.07, 5.62, 4.82, 0.86], [-6.9, -6.26, 0.34, 1.11, 1.07, 0.93], [6.71, -6.47, 0.15, 0.86, 0.91, 0.81],
];
export const NEST_CASTERS: Partial<Record<NestModel, [number, number, number, number, number, number][]>> = { hollow: HOLLOW_CASTERS, deepwood: DEEPWOOD_CASTERS };
/** fang_maps.HEADROOM: a root caster whose underside is higher blocks no walking (the plate, the trunk's raised end). */
export const HEADROOM = 1.8;
export type NestOccluder = Box & { h: number; kind: "ruin" | "root"; nest: string; z0?: number; at?: [number, number]; model?: NestModel };

/** The mouth's outward direction (map degrees, 0 = +x east, 90 = +y north): due south, toward the camera. */
export const MOUTH_FACE = -90;
export function mouthFacing(_x?: number, _y?: number, _m?: MapLike): number {
  return MOUTH_FACE;
}

/** The nest models' server casters at their spots, map metres (fang_maps.nest_occluders): the Crypt's blocking boxes
 *  (the model turned by modelYaw: a south mouth keeps the pieces axis-aligned, local +z = map -y; mirrored east-west
 *  where the spot says so) and the Hollow's and Deep Wood root hollow's ellipsoids (kind "root": plan box, underside
 *  z0 and top h above the ground at `at`, `model` the piece). */
export function nestOccluders(places: readonly NestPlace[] = nestPlaces()): NestOccluder[] {
  return places.flatMap((p): NestOccluder[] => {
    const nest = `${p.area}:${p.x},${p.y}`;
    const flip = p.mirror ? -1 : 1;
    const ell = NEST_CASTERS[p.model];
    if (ell) {
      return ell.map(([dx, dy, z, rx, ry, rz]) => ({
        x0: p.x + flip * dx - rx, y0: p.y + dy - ry, x1: p.x + flip * dx + rx, y1: p.y + dy + ry, z0: z - rz, h: z + rz, kind: "root" as const, at: [p.x, p.y] as [number, number], model: p.model, nest,
      }));
    }
    const sz = NEST_SLEEP.crypt;
    return NEST_BOXES.crypt.map(([lx0, lz0, lx1, lz1, h]) => {
      const [a, b] = p.mirror ? [-lx1, -lx0] : [lx0, lx1];
      return { x0: p.x + a, x1: p.x + b, y0: p.y - (lz1 - sz), y1: p.y - (lz0 - sz), h, kind: "ruin" as const, nest };
    });
  });
}

export function nestPlaces(m: MapLike = mapData as unknown as MapLike): NestPlace[] {
  return m.nest_areas.flatMap((a) => a.spots.map((s) => ({ area: a.id, kind: s.kind, model: MODEL_OF[s.kind], x: s.x, y: s.y, face: mouthFacing(), mirror: !!s.mirror })));
}

/** The sleep clip lies with its head this far from the unit's facing (map degrees): a sleeper facing north lies with
 *  its head to the east (seen from the game camera, art 6.5 review). */
export const LIE_TURN = -90;

/** The facing (map degrees) of a sleeping vampire at x, y that lays its head toward the back of its nest (the mouth
 *  outward + 180, less the clip's LIE_TURN), or null when it is not at a nest (it keeps its own). */
export function sleepFacing(x: number, y: number, places: readonly NestPlace[]): number | null {
  let best: NestPlace | null = null, bd = SLEEP_R;
  for (const p of places) { const d = Math.hypot(p.x - x, p.y - y); if (d <= bd) { bd = d; best = p; } }
  return best ? best.face + 180 - LIE_TURN : null;
}

/** The model's turn about the scene's up axis that points its own mouth (local x, z) along the map direction `face`
 *  (scene = map x, -map y: fangLogic.toScene). */
export function modelYaw(mouth: { x: number; y: number }, face: number): number {
  const a = (face * Math.PI) / 180, dx = Math.cos(a), dz = -Math.sin(a);
  return Math.atan2(dx, dz) - Math.atan2(mouth.x, mouth.y);
}
