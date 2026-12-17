// Of Fire and Fang's nest models in the game (art brief 6.5): the Terrain page's three nest pieces (art 4a, fangLand
// nestParts) stood at the map's nest spots. Pure placement maths here (tested); fangScene builds the meshes.
// - model by spot kind: cave -> the Hollow, crypt / cellar -> the Crypt, deep-wood / hollow-tree -> the Deep Wood
//   root hollow (no new nest art: the two extra kinds wear the nearest 4a piece)
// - the sleeper's spot inside the mouth is the server's nest spot itself (a sleeping vampire lies where it is)
// - the mouth faces away from the nearest occluder within FACE_R (the rock / ruin it is cut into), else toward the
//   village; a sleeper lies with its head toward the back (facing into the nest)
// - casting: none (SH7: the server's shade there is the roofed cover rule, COVER_R round the spot, which the models
//   don't change; their own rock never shades a cell the server calls sunlit)
import mapData from "./fangMap.json";

export type NestModel = "hollow" | "crypt" | "deepwood";
export interface NestPlace { area: string; kind: string; model: NestModel; x: number; y: number; face: number }

export const MODEL_OF: Record<string, NestModel> = { cave: "hollow", crypt: "crypt", cellar: "crypt", "deep-wood": "deepwood", "hollow-tree": "deepwood" };
export const FACE_R = 8; // an occluder this close to the spot is what the nest is cut into
export const SLEEP_R = 2.5; // fang_vampire.NEST_R: asleep within this of its nest

type Box = { x0: number; y0: number; x1: number; y1: number };
type MapLike = { village: { x: number; y: number }; occluders: Box[]; nest_areas: { id: string; spots: { x: number; y: number; kind: string }[] }[] };

/** The mouth's outward direction (map degrees, 0 = +x east, 90 = +y north) for a spot at x, y. */
export function mouthFacing(x: number, y: number, m: MapLike): number {
  let best: [number, number, number] | null = null;
  for (const o of m.occluders) {
    const nx = Math.max(o.x0, Math.min(x, o.x1)), ny = Math.max(o.y0, Math.min(y, o.y1)), d = Math.hypot(x - nx, y - ny);
    if (d > 0 && d <= FACE_R && (!best || d < best[0])) best = [d, x - nx, y - ny];
  }
  const [dx, dy] = best ? [best[1], best[2]] : [m.village.x - x, m.village.y - y];
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

export function nestPlaces(m: MapLike = mapData as unknown as MapLike): NestPlace[] {
  return m.nest_areas.flatMap((a) => a.spots.map((s) => ({ area: a.id, kind: s.kind, model: MODEL_OF[s.kind], x: s.x, y: s.y, face: mouthFacing(s.x, s.y, m) })));
}

/** The facing (map degrees) of a sleeping vampire at x, y: into its nest (head toward the back), or null when it is
 *  not at a nest (it keeps its own). */
export function sleepFacing(x: number, y: number, places: readonly NestPlace[]): number | null {
  let best: NestPlace | null = null, bd = SLEEP_R;
  for (const p of places) { const d = Math.hypot(p.x - x, p.y - y); if (d <= bd) { bd = d; best = p; } }
  return best ? best.face + 180 : null;
}

/** The model's turn about the scene's up axis that points its own mouth (local x, z) along the map direction `face`
 *  (scene = map x, -map y: fangLogic.toScene). */
export function modelYaw(mouth: { x: number; y: number }, face: number): number {
  const a = (face * Math.PI) / 180, dx = Math.cos(a), dz = -Math.sin(a);
  return Math.atan2(dx, dz) - Math.atan2(mouth.x, mouth.y);
}
