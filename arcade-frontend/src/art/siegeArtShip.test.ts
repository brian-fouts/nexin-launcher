// The dropship (docs/art/nexin-siege.md "The dropship"): room for everybody, a way to the pit, its limits, and that the
// page can draw it in place of a battle map.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SiegeMap } from "../games/siegeMapLogic";
import { SiegeShip, shipMap } from "./siegeArtShip";
import { MATS } from "./siegeKitGeometry";
import { ARRIVE, DECK, FITTED, LIGHT_AT, PIT, SHAFT, SHIP_PLAN, buildLight, buildShip, standable } from "./siegeKitShip";
import { SiegeScene } from "./siegeScene";
import { stickArt } from "./siegeStickMan.fixture";

const kit = buildShip();
/** the middle cell of a free square 3 m wide */
const wide = (x: number, z: number) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (!standable(x + a, z + b)) return false; return true; };

describe("the dropship", () => {
  it("is a hold of 36 x 18 m with nothing solid within 4 m of the pit's rim", () => {
    expect([SHIP_PLAN.length, ...new Set(SHIP_PLAN.map((r) => r.length))]).toEqual([20, 38]);
    for (let x = DECK[0] + 0.5; x < DECK[0] + DECK[2]; x++) for (let z = DECK[1] + 0.5; z < DECK[1] + DECK[3]; z++) if (!standable(x, z)) expect(Math.hypot(x - PIT.x, z - PIT.z), `${x} ${z}`).toBeGreaterThan(PIT.rim + 4);
    for (const [k, x, z, w, d] of FITTED) expect(x >= 0 && z >= 0 && x + w <= DECK[2] && z + d <= DECK[3], k).toBe(true);
  });
  it("has a way 3 m wide from every place people come out to the pit, and room for 48", () => {
    const seen = new Set<string>([`${PIT.x}.5,${PIT.z}.5`]), todo: [number, number][] = [[PIT.x + 0.5, PIT.z + 0.5]];
    while (todo.length) { const [x, z] = todo.pop()!; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${x + a},${z + b}`; if (!seen.has(k) && wide(x + a, z + b)) { seen.add(k); todo.push([x + a, z + b]); } } }
    for (const [x, z] of ARRIVE) { expect(standable(x, z)).toBe(true); expect(Math.hypot(x - PIT.x, z - PIT.z)).toBeGreaterThan(8); expect([-1, 0, 1].some((a) => [-1, 0, 1].some((b) => seen.has(`${Math.floor(x) + 0.5 + a},${Math.floor(z) + 0.5 + b}`))), `${x} ${z}`).toBe(true); }
    expect(ARRIVE.length).toBe(24); expect(seen.size).toBeGreaterThan(48 * 4);
  });
  it("is a map to the page: walls round it, the pit open ground", () => {
    const m = new SiegeMap(shipMap());
    expect([m.at(PIT.x, PIT.z), m.at(DECK[0] - 1, 30), m.at(DECK[0], DECK[1]), m.at(0, 0)]).toEqual([0, 1, 2, 1]);
  });
  it("stays within 30,000 triangles and lights nothing but the pit", () => {
    expect(MATS.reduce((n, k) => n + kit[k].tris, 0)).toBeLessThan(30000);
    expect([kit.glow.tris, kit.ground.tris]).toEqual([0, 0]);
    for (const k of MATS) expect(kit[k].pos.every(Number.isFinite) && kit[k].col.every((c) => c >= 0)).toBe(true);
  });
  it("has a real shaft: the light lies under the deck and above the shaft's foot", () => {
    const { light, mist } = buildLight(), y = light.filter((_, i) => i % 3 === 1), r = light.flatMap((v, i) => (i % 3 === 0 ? [Math.hypot(v - PIT.x, light[i + 2] - PIT.z)] : []));
    expect(Math.max(...y)).toBeCloseTo(-LIGHT_AT[1]); expect(Math.min(...y)).toBeGreaterThan(-SHAFT); expect(Math.max(...r)).toBeLessThan(PIT.r); expect(Math.max(...mist.filter((_, i) => i % 3 === 1))).toBeLessThan(0);
  });
  it("is drawn by the game's own scene in 14 calls at most, and the pit dims for who has to wait", () => {
    const ship = new SiegeShip({ planet: new THREE.Texture(), clouds: new THREE.Texture() }), m = () => new THREE.MeshStandardMaterial();
    const s = new SiegeScene(shipMap(), { kit: { steel: m(), floor: m(), ground: m(), glow: m(), cloth: m() }, soldier: stickArt() }, ship);
    expect(s.land.children.length + ship.root.children.length).toBeLessThanOrEqual(14);
    s.look(30, 30, 1280, 720, 28); s.soldier("a", { x: 20, y: 30, vx: 0, vy: 0, a: 0, enemy: false, calm: true }); s.update(1 / 60);
    const level = () => (ship as unknown as { level: { value: number } }).level.value;
    ship.open = false; for (let i = 0; i < 31; i++) s.update(1 / 60); expect(level()).toBeCloseTo(0.6); ship.open = true; for (let i = 0; i < 31; i++) s.update(1 / 60); expect(level()).toBeCloseTo(1);
    s.dispose(); expect(ship.root.parent).toBeNull();
  });
});
