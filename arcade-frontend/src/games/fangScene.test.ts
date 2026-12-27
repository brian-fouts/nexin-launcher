// cto L1: one directional light (the sun), one hemisphere, exactly 4 pooled point lights, whatever the torch count
// and the hour; the pool lights the torches nearest the player and is never grown or removed.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { POOLED_LIGHTS } from "../art/fangLogic";
import { CAM, FangScene, GRADE_FRAG, MAP, POOL_VIEW, VIEW_SOUTH_M, aimPool, axeParts, chiselBlock, lightCounts, makeRig, viewBox } from "./fangScene";
import { makePools } from "../art/fangMaterials";
import { LightShadows, discMeets } from "./fangLight";
import { buildingRows } from "./fangVillage";
import { HUMANS, NV, POOL, VAMPIRES } from "./fangLogic";
import { TORCH } from "../art/fangLogic";

describe("the light rig (L1)", () => {
  it("day -> night -> 32 torches: still 1 directional, 1 hemisphere, 4 point lights", () => {
    const rig = makeRig();
    const scene = new THREE.Scene();
    scene.add(rig.group);
    const want = { directional: 1, hemisphere: 1, point: POOLED_LIGHTS, other: 0 };
    expect(POOLED_LIGHTS).toBe(4);
    expect(lightCounts(scene)).toEqual(want);
    const focus = new THREE.Vector3(0, 0, 0);
    aimPool(rig.pool, [], false, focus, 0); // day
    expect(lightCounts(scene)).toEqual(want);
    const torches = Array.from({ length: 32 }, (_, i) => new THREE.Vector3(i * 3, 2, 0));
    aimPool(rig.pool, torches, true, focus, 0); // night, 32 torches
    expect(lightCounts(scene)).toEqual(want);
    expect(rig.pool.map((l) => l.position.x)).toEqual([0, 3, 6, 9]); // the nearest four
    expect(rig.pool.every((l) => l.intensity > 0)).toBe(true);
    aimPool(rig.pool, torches, false, focus, 0); // dawn: dark again, still there
    expect(rig.pool.every((l) => l.intensity === 0)).toBe(true);
    expect(lightCounts(scene)).toEqual(want);
  });
  it("only the sun casts shadows, from a 2048 map", () => {
    const rig = makeRig();
    expect(rig.sun.castShadow).toBe(true);
    expect(rig.sun.shadow.mapSize.x).toBe(2048);
    expect(rig.pool.some((l) => l.castShadow)).toBe(false);
  });
});

describe("resource pieces (art director 4b)", () => {
  it("the axe is bigger than life so it reads from the game camera", () => {
    const { handle, head } = axeParts();
    handle.computeBoundingBox(); head.computeBoundingBox();
    expect(handle.boundingBox!.max.y - handle.boundingBox!.min.y).toBeGreaterThan(1.4); // a 90 cm handle x1.7
    expect(head.boundingBox!.max.x - head.boundingBox!.min.x).toBeGreaterThan(0.4);
  });
  it("a quarry block has a broken top and grooved faces (not a smooth box)", () => {
    const g = chiselBlock(2, 1.5, 1.2, 3);
    const p = g.attributes.position as THREE.BufferAttribute;
    const tops = new Set<number>();
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.5) tops.add(Math.round(p.getY(i) * 100));
    expect(tops.size).toBeGreaterThan(5); // the top edge is broken, not one flat height
    expect(p.count).toBeGreaterThan(50);
  });
});

describe("night vision in the scene (art 1.4b)", () => {
  it("vampire-view torch pools get the firm-edged falloff, human pools the soft one", () => {
    const rig = makeRig(), focus = new THREE.Vector3(0, 0, 0), torches = [new THREE.Vector3(1, 2, 0)];
    aimPool(rig.pool, torches, true, focus, 0, VAMPIRES);
    expect(rig.pool[0].decay).toBe(POOL[VAMPIRES].decay);
    expect(rig.pool[0].distance).toBeCloseTo(TORCH.range * POOL[VAMPIRES].reach, 9);
    aimPool(rig.pool, torches, true, focus, 0, HUMANS);
    expect(rig.pool[0].decay).toBe(2);
    expect(rig.pool[0].distance).toBeCloseTo(TORCH.range * POOL[HUMANS].reach, 9); // step 6a: ends at R (N13 detection edge)
  });
  it("the grade pass grades after tone mapping and sRGB, with nvGrade's terms (saturation, tint, warm keep, vignette)", () => {
    const tm = GRADE_FRAG.indexOf("#include <tonemapping_fragment>"), cs = GRADE_FRAG.indexOf("#include <colorspace_fragment>");
    expect(tm).toBeGreaterThan(0);
    expect(cs).toBeGreaterThan(tm);
    expect(GRADE_FRAG.indexOf("uSat")).toBeGreaterThan(cs - 2000);
    for (const u of ["uSat", "uTint", "uVig", "uWarmLum", "uWarmHue", "keep"]) expect(GRADE_FRAG).toContain(u);
    expect(NV.saturation).toBe(0.4);
  });
});

// Step 11 task 1 (art-director 2026-12-19): the human view lit 24 ground pools (all 32 since step 39), night vision only the 4 point lights
// nearest the camera's focus, so the two views showed pools in different places. Both now draw the same ground pools.
describe("torch pools: the same pools in both views", () => {
  const run = (side: number, n: number) => {
    const pools = makePools();
    const torchR = Array.from({ length: n }, (_, i) => (i % 2 ? 18 : 10));
    const self = { groundMat: { userData: { pools } }, torches: Array.from({ length: n }, (_, i) => new THREE.Vector3(i * 3, 2, 0)), torchR,
      lit: torchR.map((r, i) => [i * 3, 0, r, 1]), cuts: new LightShadows(), cutRows: [], cutKey: null, cutNews: true, groundView: () => null };
    (FangScene.prototype as any).groundPools.call(self, true, side, 0);
    return pools;
  };
  it("every lit pool, all 32 of them, at the same place and R in both views; point lights off the ground in both", () => {
    for (const n of [1, 6, 32]) {
      const h = run(HUMANS, n), v = run(VAMPIRES, n);
      const lit = (p: ReturnType<typeof makePools>) => p.gPoolPos.value.filter((q) => q.w > 0).map((q) => [q.x, q.y, q.z, q.w]);
      expect(lit(h)).toHaveLength(n);
      expect(lit(v)).toEqual(lit(h));
      expect(h.gPointScale.value).toBe(0);
      expect(v.gPointScale.value).toBe(0);
    }
  });
  it("night vision: the firm edge, brighter, less white (the only saturated warm colour); human: the soft pool", () => {
    const h = run(HUMANS, 1), v = run(VAMPIRES, 1);
    expect([h.gPoolFirm.value, v.gPoolFirm.value]).toEqual([0, 1]);
    expect(v.gPoolScale.value).toBeGreaterThan(h.gPoolScale.value);
    expect(h.gPoolWhite.value).toBe(POOL_VIEW[HUMANS].white);
    expect(v.gPoolWhite.value).toBeLessThan(h.gPoolWhite.value);
  });
});

describe("torch shadows in a match (step 39)", () => {
  it("the first static's come at once, a later one's only when a light or a building in light's way changed", () => {
    const row = (bid: number, kind: number, x: number, hp = 100) => [bid, kind, x, 0, x + 4, 4, 0, 1, hp, 1, 0, 1, 0], calls: boolean[] = [], cuts = new LightShadows(), set = cuts.set.bind(cuts);
    cuts.set = (l, r, all) => { calls.push(!!all); set(l, r, all); };
    const self: any = { groundMat: { userData: { pools: makePools() } }, torches: [new THREE.Vector3(0, 2, 0)], torchR: [10], cuts, cutKey: null, cutNews: false, groundView: () => null, casters: 0, rowsV: 0, village: { setBuildings() {} }, lit: [[0, 0, 10, 1]] };
    const P = FangScene.prototype as any, frame = () => P.groundPools.call(self, true, HUMANS, 0), stat = (rows: number[][], inLight?: boolean) => { P.setBuildings.call(self, rows, inLight); frame(); };
    const TOWER = 2, WALL = 0; expect(buildingRows([row(1, TOWER, 6), row(2, WALL, 20)]).map((r) => r.kind)).toEqual(["tower", "wall"]);
    frame(); expect(calls).toEqual([]); // no static yet
    stat([row(1, TOWER, 6)]); expect(calls).toEqual([true]); expect(cuts.built).toBe(1);
    stat([row(1, TOWER, 6, 40), row(2, WALL, 20)]); frame(); expect(calls).toHaveLength(1);
    stat([row(2, WALL, 20)]); expect(calls).toEqual([true, false]);
    stat([row(1, TOWER, 6)], false); expect(calls).toHaveLength(2); expect(cuts.cells.some((v, k) => k % 4 === 2 && v !== 0)).toBe(false); // an older server: nothing stands in light's way
  });
  it("a light under the picture's lower edge still lights a watchtower's roof there: 8 m more on that side", () => {
    const v = viewBox([[40, 60], [70, 60], [45, 40], [65, 40]]); expect(v).toEqual([39, 40 - VIEW_SOUTH_M, 71, 61]); expect(VIEW_SOUTH_M).toBe(9);
    expect(discMeets([55, 40 - 8 - 9, 10], v)).toBe(true); expect(discMeets([55, 40 - 8 - 12, 10], v)).toBe(false); expect(discMeets([55, 60 + 12, 10], v)).toBe(false);
    // how far below the lower edge a roof 9.5 m up can stand and still be in the picture: the steepest ray's own way down to the ground
    const down = Math.atan2(CAM.up, CAM.back) + (CAM.fov * Math.PI) / 360; expect(9.5 / Math.tan(down)).toBeLessThan(8);
  });
});

describe("the small map's camera (step 5, cto FM1; art 17 step A: 18 m)", () => {
  /** The farthest flat-ground point (plan distance) the camera shows from the point it looks at (fang_maps.cam_reach). */
  const reachOf = (cam: { up: number; back: number; fov: number }, aspect: number) => {
    const n = Math.hypot(cam.up, cam.back);
    const fy = -cam.up / n, fz = -cam.back / n;
    const uy = -fz, uz = fy;
    const ty = Math.tan((cam.fov * Math.PI) / 360), tx = ty * aspect;
    let reach = 0;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const dx = sx * tx, dy = fy + sy * ty * uy, dz = fz + sy * ty * uz;
      expect(dy).toBeLessThan(0);
      const t = -cam.up / dy;
      reach = Math.max(reach, Math.hypot(dx * t, cam.back + dz * t));
    }
    return reach;
  };
  it("CAM is the server map's camera, 18 m away at the old 48.6 degree pitch, fov 42", () => {
    expect({ up: CAM.up, back: CAM.back, fov: CAM.fov }).toEqual({ up: MAP.cam.up, back: MAP.cam.back, fov: MAP.cam.fov });
    expect(Math.hypot(CAM.up, CAM.back)).toBeCloseTo(18, 1);
    expect((Math.atan2(CAM.up, CAM.back) * 180) / Math.PI).toBeCloseTo(Math.atan2(17, 15) * 180 / Math.PI, 1); // the 22.7 m camera's pitch
    expect(CAM.fov).toBe(42);
  });
  it("the border hides the world edge at 21:9 and at the real play view, wider (1280 x 486 is 2.63, 2560 x 1080 is 3.03; checked at 3.1)", () => {
    const [x0, y0, x1, y1] = MAP.play;
    const border = Math.min(x0, y0, MAP.world[0] - x1, MAP.world[1] - y1);
    expect(reachOf(CAM, MAP.cam.aspect_max)).toBeCloseTo(28.06, 1);
    for (const aspect of [MAP.cam.aspect_max, 1280 / 486, 3.1]) expect(border).toBeGreaterThanOrEqual(reachOf(CAM, aspect) + 10 - 1e-6);
    expect(x1 - x0).toBeLessThanOrEqual(90);
  });
  it("a 1.8 m hero stands 43-46 px tall in the 1280 x 486 play view (a 1.8 m column at his feet, the camera centred on him)", () => {
    const cam = new THREE.PerspectiveCamera(CAM.fov, 1280 / 486, 0.5, 700);
    cam.position.set(0, CAM.up, CAM.back);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const y = (h: number) => ((1 - new THREE.Vector3(0, h, 0).project(cam).y) / 2) * 486;
    const px = y(0) - y(1.8);
    expect(px).toBeGreaterThanOrEqual(43);
    expect(px).toBeLessThanOrEqual(46);
    expect(y(0)).toBeCloseTo(243, 0); // centred: the feet sit on the view's centre row
  });
});
