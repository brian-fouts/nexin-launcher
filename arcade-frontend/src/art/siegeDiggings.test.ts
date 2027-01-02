// The Diggings' ground, nests and generator on the real map (docs/art/nexin-siege.md "Bug Hunt", step A2): the brief's
// ceiling of 16,000 triangles for all of them in one view.
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PROP_SIZE } from "./siegeKitGeometry";
import { AMMO_BOX, ammoBox } from "./siegeKitPlant";
import type { MapFile } from "../games/siegeMapLogic";
import { ammoOf, diggings, gatesOf, landOf, pillarsOf, placesOf } from "./siegeDiggings";
import { buildMap } from "./siegeMapArt";
import { seenOnly } from "./siegeKitEarth";
import { newKit, type Kit } from "./siegeKitGeometry";
import { PILLAR_SKIN, core, mouth, pillar, type Step } from "./siegeKitNest";
import { generator } from "./siegeKitPlant";
import { PIECE, pieceOf } from "./siegeScene";

const f = JSON.parse(readFileSync(new URL("../../public/siege/the-diggings.json", import.meta.url), "utf8")) as MapFile, land = landOf(f);
const mids = (k: Kit): [number, number, number][] => [k.steel, k.ground].flatMap((m) => Array.from({ length: m.pos.length / 9 }, (_, i) => [m.pos[i * 9], m.pos[i * 9 + 2], 1] as [number, number, number]));
const n = (...k: Kit[]) => k.reduce((a, q) => a + (q.steel.pos.length + q.ground.pos.length) / 9, 0);

describe("The Diggings", () => {
  it("has soft earth, causeways, big gates, pillars and every place to hit", () => {
    let soft = 0, way = 0; for (let z = 0; z < 100; z++) for (let x = 0; x < 100; x++) { soft += +land.soft(x, z); way += +land.way(x, z); expect(land.soft(x, z) && land.metal(x, z)).toBe(false); }
    expect(soft).toBeGreaterThan(2000); expect(way).toBeGreaterThan(500); expect(gatesOf(f).length).toBeGreaterThanOrEqual(4); expect(pillarsOf(f).length).toBe(10);
    expect(Object.keys(placesOf(f)).filter((k) => k.includes("mouth")).length).toBe(9);
  });
  it("draws all of it in one view with at most 16,000 triangles, shadows included, at the worst step", () => {
    const k = newKit(); diggings(k, f); const at = mids(seenOnly(k)); // the edges and gates, counted twice for their shadow
    const most = (g: (s: Step) => number) => Math.max(...([0, 1, 2, 3] as Step[]).map(g));
    const M = most((s) => { const q = newKit(); mouth(q, 0, 0, 3, s, true); return n(seenOnly(q)); }), C = most((s) => { const c = core(3, s); return n(seenOnly(c.still), seenOnly(c.heart)) + 2 * n(...c.ribs.map((r) => r.kit)); });
    const G = most((s) => { const g = generator(s, 2); return 2 * n(seenOnly(g.still), g.block, g.fan); }), P = (() => { const q = newKit(); pillar(q, 0, 0, 3); for (let i = 0; i < PILLAR_SKIN; i++) pillar(q, 0, 0, 3, i); return 2 * n(seenOnly(q)); })();
    for (const t of at) t[2] = 2;
    for (const [name, [x, z]] of Object.entries(placesOf(f))) at.push([x, z, name.includes("mouth") ? M : name.includes("core") ? C : name.includes("generator") ? G : 300]);
    for (const [x, z] of pillarsOf(f)) at.push([x, z, P]);
    let worst = 0; for (let z = 0; z <= 100; z += 4) for (let x = 0; x <= 100; x += 4) worst = Math.max(worst, at.reduce((a, t) => a + (Math.abs(t[0] - x) < 36 && Math.abs(t[1] - z) < 24 ? t[2] : 0), 0)); // 1920 x 1080 at 28 px/m, and 2 m more
    expect(worst).toBeLessThanOrEqual(16000); expect(worst).toBeGreaterThan(3000);
  });
  it("has one ammunition box a nest: on metal, just outside its car gate, out of the way, and too low to hide behind", () => {
    const at = ammoOf(f); expect(at.length).toBe(3); expect(AMMO_BOX.h).toBeLessThan(0.5); const k = newKit(); ammoBox(k, 0, 0, true); expect(n(k)).toBeLessThan(300);
    for (const [x, z, plate] of at) {
      for (const a of [-1, 1]) for (const b of [-1, 1]) { const q = Math.floor(x + a * 0.33), r = Math.floor(z + b * 0.57); expect(land.metal(q, r), `${x}, ${z}`).toBe(!plate); expect(land.solid(q, r) || land.soft(q, r)).toBe(false); }
      const near = gatesOf(f).filter(([gx, gz, w, d]) => Math.hypot(gx + w / 2 - x, gz + d / 2 - z) < 5); expect(near.length).toBe(1);
      const [gx, gz, w, d] = near[0]; expect(w > d ? x < gx - 0.5 : z < gz + 2, "at the edge of the way").toBe(true);
      for (const [kind, px, pz] of f.props ?? []) { const [w, d] = PROP_SIZE[kind as keyof typeof PROP_SIZE]; expect(x > px - 0.4 && x < px + w + 0.4 && z > pz - 0.6 && z < pz + d + 0.6, `${kind} in it`).toBe(false); }
      for (const [rx, rz, r] of f.rocks as number[][]) expect(Math.hypot(rx - x, rz - z)).toBeGreaterThan(r + 0.6);
    }
  });
  it("is cut in bigger squares than a map without earth", () => { expect(pieceOf(f)).toBe(26); expect(pieceOf({})).toBe(PIECE); });
  it("the whole map leaves out what the camera never sees, and pillars stand by themselves", () => { const k = buildMap(f); expect(n(k)).toBeLessThan(150_000); expect(n(seenOnly(k))).toBe(n(k)); });
});
