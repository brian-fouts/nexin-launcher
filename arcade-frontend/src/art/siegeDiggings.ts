// The Diggings, Bug Hunt's map, as the art reads it (docs/art/nexin-siege.md "What the map lacks"): which cells are soft
// earth, which are metal laid over it, where the big gates and the rock pillars stand. siegeMapArt.ts adds diggings() to
// a map that has earth; SiegeEarth (siegeEarth.ts) paints the ground from landOf(); NestWorks (siegeNestWorks.ts) draws
// what can be hit. No three.js. World metres: x east, z south.
import { SILL, SiegeMap, WALL, type MapFile } from "../games/siegeMapLogic";
import { causeways, type Land } from "./siegeKitEarth";
import { ammoBox, gatePosts } from "./siegeKitPlant";
import type { Kit } from "./siegeKitGeometry";

interface DigFile extends MapFile { bases?: { id?: string; x?: number; w?: number; doors?: number[][] }[]; names?: Record<string, [number, number]> }
const unpack = (s: string | undefined) => { const raw = s ? atob(s) : ""; return (i: number) => (raw ? (raw.charCodeAt(i >> 2) >> ((i & 3) * 2)) & 3 : 0); };

/** soft earth, metal and walls, cell by cell */
export function landOf(f: MapFile, m = new SiegeMap(f)): Land {
  const n = m.size, earth = unpack(f.earth), floor = unpack(f.floors), on = (x: number, z: number) => x >= 0 && z >= 0 && x < n && z < n;
  const metal = (x: number, z: number) => on(x, z) && (floor(z * n + x) > 0 || m.at(x, z) === SILL || m.isHaven(x, z));
  return { size: n, metal, soft: (x, z) => on(x, z) && earth(z * n + x) > 0 && !metal(x, z), way: (x, z) => metal(x, z) && !m.isHaven(x, z) && m.at(x, z) !== WALL, solid: (x, z) => m.at(x, z) === WALL };
}
/** the middles of the rock pillars: they are in the file's `rocks` too, where the page's collisions read them */
export const pillarsOf = (f: MapFile): [number, number][] => ((f.mode as { pillars?: [number, number][] }).pillars ?? []);
/** is this rock of the file one of them? */
export const isPillar = (f: MapFile, x: number, z: number): boolean => pillarsOf(f).some((p) => Math.hypot(p[0] - x, p[1] - z) < 0.6);
/** gates a car goes through: x, z, width, depth of the opening */
export const gatesOf = (f: MapFile): number[][] => ((f as DigFile).bases ?? []).flatMap((b) => b.doors ?? []).filter((d) => Math.max(d[2], d[3]) >= 6);
/** The ammunition box of each nest: x, z, and whether it brings its own steel plate to stand on. Just outside the nest's car
 *  gate (the north nest: its south one), at the edge of the way. Only the north nest has bare firm ground there. */
export const ammoOf = (f: MapFile, land = landOf(f)): [number, number, boolean][] => ((f as DigFile).bases ?? []).filter((b) => b.id?.endsWith("-nest")).flatMap((b) => {
  const g = (b.doors ?? []).filter((d) => Math.max(d[2], d[3]) >= 6).sort((p, q) => q[1] - p[1])[0]; if (!g) return [];
  if (g[2] > g[3]) return [[g[0] - 1.1, g[1] + 2.5, true] as [number, number, boolean]];
  const x = g[0] + 0.5 + (g[0] < b.x! + b.w! / 2 ? -2 : 2); let z = g[1]; while (!land.metal(Math.floor(x), z) && z < g[1] + g[3]) z++;
  return [[x, z + 0.65, false] as [number, number, boolean]];
});
/** where each thing to hit stands */
export const placesOf = (f: MapFile): Record<string, [number, number]> => (f as DigFile).names ?? {};

/** What the map's own kit gets on top: the causeways' edges and the gates. Nothing on a map without earth. */
export function diggings(kit: Kit, f: MapFile, m = new SiegeMap(f)): void {
  if (!f.earth) return;
  causeways(kit, landOf(f, m));
  for (const [x, z, w, d] of gatesOf(f)) gatePosts(kit, x, z, w, d);
  for (const [x, z, plate] of ammoOf(f)) ammoBox(kit, x, z, plate);
}
