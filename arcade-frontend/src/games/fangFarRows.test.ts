// UD1c: the page beside the rows it no longer gets: the camera's angle on wide windows, a figure's way out and back, and
// the walk along the edge of what the server sends.
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { Snapshots } from "../util";
import { ActorPool } from "./fangActors";
import { Arrivals, CALM_MS, LEAVE_S, addLeave, enterStart, enterStep, leaveEnd, leaveStep, type Leaving } from "./fangLeave";
import { blendUnits } from "./fangLogic";
import { CAM, MAP, MIN_FOV, VIEW_ASPECT, fovAt } from "./fangScene";

const camera = (aspect: number, fov = fovAt(aspect), x = 0, z = 0) => {
  const c = new THREE.PerspectiveCamera(fov, aspect, 0.5, 700);
  c.position.set(x, CAM.up, z + CAM.back);
  c.lookAt(x, 0, z);
  c.updateMatrixWorld();
  return c;
};
/** The ground under a corner of the view, metres right and up the screen of the hero. */
const corner = (c: THREE.PerspectiveCamera, sx: number, sy: number) => {
  const d = new THREE.Vector3(sx, sy, 0.5).unproject(c).sub(c.position), t = -c.position.y / d.y;
  return { x: c.position.x + d.x * t, y: -(c.position.z + d.z * t) };
};
const CORNERS = [[-1, 1], [1, 1], [-1, -1], [1, -1]] as const;

describe("UD1: the camera's angle on wide windows", () => {
  it("stays as it was up to the server's 3.1", () => {
    for (const a of [390 / 400, 4 / 3, 16 / 9, 1280 / 486, 3.03, VIEW_ASPECT]) expect(fovAt(a)).toBe(CAM.fov);
    expect(VIEW_ASPECT).toBe(3.1); // the server's fang_maps.PLAY_VIEW_ASPECT (test_fang_unseen.py holds it there)
    expect((MAP as any).cam.fov).toBe(CAM.fov);
  });
  it("1366 x 398 and a short 1280 window show no ground beyond the 3.1 view", () => {
    const wide = camera(VIEW_ASPECT);
    for (const a of [1366 / 398, 3.43, 3.65]) {
      const c = camera(a);
      for (const [sx, sy] of CORNERS) {
        const p = corner(c, sx, sy), q = new THREE.Vector3(p.x, 0, -p.y).project(wide);
        expect(Math.abs(q.x)).toBeLessThanOrEqual(1 + 1e-6);
        expect(Math.abs(q.y)).toBeLessThanOrEqual(1 + 1e-6);
      }
      expect(corner(c, 1, 0).x).toBeCloseTo(corner(wide, 1, 0).x, 6); // the same width: nothing is lost at the sides
    }
  });
  it("never under 36 degrees: a 32:9 screen and a phone keep their view ahead", () => {
    for (const a of [4.54, 5.41, 844 / 156]) expect(fovAt(a)).toBe(MIN_FOV);
    expect(fovAt(3.65)).toBeGreaterThan(MIN_FOV);
    expect(corner(camera(5.41), 0, 1).y).toBeGreaterThan(10);
  });
  it("is the one place that sets it, and what projects reads the camera's", () => {
    const src = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8");
    expect(src).toContain("this.camera.fov = fovAt(W / H);");
    expect(src).toContain("this.burnFx.setViewport(H, this.camera.fov);");
    expect(src.match(/CAM\.fov/g)!.length).toBe(3); // the camera made, and fovAt's two
  });
});

/** The server's shape on level ground (perception.in_earshot): 30 m, or the 3.1 view + 2 m. */
function earshot(dx: number, dy: number): boolean {
  if (dx * dx + dy * dy <= 900) return true;
  const n = Math.hypot(CAM.up, CAM.back), pitch = Math.atan2(CAM.up, CAM.back), half = (CAM.fov * Math.PI) / 360;
  const side = Math.tan(half) * VIEW_ASPECT, gain = (side * CAM.back) / n, wide = side * n;
  const near = CAM.up / Math.tan(pitch + half) - CAM.back - 2, far = CAM.up / Math.tan(pitch - half) - CAM.back + 2;
  return dy >= near && dy <= far && Math.abs(dx) <= wide + 2 * Math.hypot(1, gain) + gain * dy;
}

describe("UD1: nobody freezes or vanishes on screen", () => {
  it("two walking apart at Fast speed along the edge: whoever is on screen has a row, 16:9 to 3.65 wide", () => {
    for (const aspect of [16 / 9, 1280 / 486, 3.03, 3.1, 3.43, 3.65]) for (const fps of [30, 60]) for (let deg = 0; deg < 360; deg += 15) {
      const c = camera(aspect), look = new THREE.Vector3(), snaps = new Snapshots<any[]>(110);
      const dir = (deg * Math.PI) / 180, ux = Math.cos(dir), uy = Math.sin(dir);
      let nextView = 0;
      for (let f = 0; f <= fps * 6; f++) { // from beside each other to 60 m apart
        const now = (f * 1000) / fps, at = (ms: number) => ({ hero: -5 * (ms / 1000), other: 5 * (ms / 1000) });
        while (nextView <= now) {
          const p = at(nextView), row = (uid: number, d: number) => ({ uid, kind: 1, x: d * ux, y: d * uy, a: 0, state: 1, hp: 100 });
          snaps.push([row(1, p.hero), ...(earshot((p.other - p.hero) * ux, (p.other - p.hero) * uy) ? [row(2, p.other)] : [])], nextView);
          nextView += 100;
        }
        const [a, b, k] = snaps.pair(now)!, us = blendUnits(a, b, k), me = us.find((u) => u.uid === 1)!;
        look.lerp(new THREE.Vector3(me.x, 0, -me.y), f ? 0.2 : 1);
        c.position.set(look.x, CAM.up, look.z + CAM.back);
        c.updateMatrixWorld();
        if (us.some((u) => u.uid === 2)) continue;
        const p = at(now - 110), v = new THREE.Vector3(p.other * ux, 0, -p.other * uy).project(c); // where he is drawn, if he were
        expect(Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1, `${aspect.toFixed(2)} ${fps} fps ${deg} deg ${now} ms`).toBe(false);
      }
    }
  });
  it("a row that comes back starts where it is: no glide from the old place", () => {
    const row = (x: number) => ({ uid: 7, kind: 1, x, y: 0, a: 0, state: 1, hp: 100 });
    expect(blendUnits([], [row(40)], 0.3)[0].x).toBe(40);
    const src = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8");
    expect(src).toContain("const back = a.seen !== this.frameNo - 1;");
    expect(src).toMatch(/if \(back\) \{ a\.ox = a\.oy = 0; a\.px = a\.py = NaN;/);
    expect(src).toContain("back ? 1e3 : dt);");
  });
});

describe("UD1: a figure whose row is gone goes within 0.2 s", () => {
  const actor = () => {
    const root = new THREE.Group(), shared = addLeave(new THREE.MeshStandardMaterial()), plain = new THREE.MeshBasicMaterial();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), shared), new THREE.Mesh(new THREE.BoxGeometry(), [shared, shared]), new THREE.Mesh(new THREE.BoxGeometry(), plain));
    return { a: { root, seen: 0, mats: [] as THREE.Material[], leave: undefined as Leaving | undefined }, shared, plain };
  };
  const matOf = (a: { root: THREE.Object3D }, i: number) => (a.root.children[i] as THREE.Mesh).material as any;

  it("stays drawn meanwhile in copies of its own, and wears its shared materials again after", () => {
    const { a, shared, plain } = actor(), pool = new ActorPool<typeof a>();
    pool.get(5, () => a);
    let f = 1;
    pool.show(a, f);
    expect(pool.sweep(f, () => leaveStep(a, 1 / 60))).toBe(false);
    let frames = 0;
    while (a.root.visible) { f++; frames++; pool.sweep(f, () => leaveStep(a, 1 / 60)); if (a.root.visible) { expect(matOf(a, 0)).not.toBe(shared); expect(matOf(a, 1)[0]).toBe(matOf(a, 0)); expect(matOf(a, 2)).toBe(plain); } }
    expect(frames).toBe(Math.round(LEAVE_S * 60));
    expect(matOf(a, 0)).toBe(shared);
    expect(a.mats).toHaveLength(1);
    f++; pool.show(a, f); f++; // back, and off again: the same copy
    expect(pool.sweep(f, () => leaveStep(a, 0.1))).toBe(false);
    expect(a.mats).toHaveLength(1);
    expect(a.leave!.u.uLeave.value).toBeCloseTo(0.5);
    leaveEnd(a); // its row is back halfway: solid at once
    expect(matOf(a, 0)).toBe(shared);
  });
  it("without a way out (a vampire's page) it is hidden at once, as before", () => {
    const { a } = actor(), pool = new ActorPool<typeof a>();
    pool.get(5, () => a);
    pool.show(a, 1);
    expect(pool.sweep(2)).toBe(true);
    expect(a.root.visible).toBe(false);
  });
  it("the copy is the same program with a door of its own", () => {
    const { a, shared } = actor();
    leaveStep(a, 0.05);
    const copy = matOf(a, 0) as THREE.Material, sh = () => ({ uniforms: {} as any, vertexShader: "", fragmentShader: "#include <common>\n#include <clipping_planes_fragment>" });
    const x = sh(), y = sh();
    shared.onBeforeCompile(x as any, null as any); copy.onBeforeCompile(y as any, null as any);
    expect(copy.customProgramCacheKey()).toBe(shared.customProgramCacheKey());
    expect(y.fragmentShader).toBe(x.fragmentShader);
    expect(x.fragmentShader).toContain("discard");
    expect(x.uniforms.uLeave.value).toBe(0);
    expect(y.uniforms.uLeave.value).toBeCloseTo(0.25);
    expect(addLeave(shared)).toBe(shared); // once
  });
});

describe("UD1: a townsperson who comes into view fades in within 0.2 s", () => {
  const V = 1, HERO = 0, isV = (k: number) => k === V;
  const actor = () => {
    const root = new THREE.Group(), own = addLeave(new THREE.MeshStandardMaterial());
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), own));
    return { a: { root, seen: 0, mats: [] as THREE.Material[], leave: undefined as Leaving | undefined, enter: 0 }, own, mesh: root.children[0] as THREE.Mesh };
  };
  const rows = (...uids: number[]) => [{ uid: 1, kind: HERO }, ...uids.map((uid) => ({ uid, kind: V }))];
  const range = (n: number, from = 10) => Array.from({ length: n }, (_, i) => from + i);
  /** Plays frames of 16 ms: who is new in the last one. */
  const run = (r: Arrivals, t: { now: number }, n: number, units: { uid: number; kind: number }[], x = 0) => { for (let i = 0; i < n; i++) r.begin(units, isV, (t.now += 16), x, 0); return units.filter((u) => r.has(u.uid)).map((u) => u.uid); };

  /** A frame of the scene for a figure with a row; `during`: what looks at its materials meanwhile. */
  const frame = (a: ReturnType<typeof actor>["a"], arrives: boolean, dt: number, during?: () => void) => { enterStart(a, arrives); during?.(); enterStep(a, dt); };
  const door = (a: ReturnType<typeof actor>["a"]) => a.leave!.u.uLeave.value;

  it("the door opens and nothing else changes: the same meshes, its own materials after", () => {
    const { a, own, mesh } = actor(), n = a.root.children.length;
    a.root.position.set(3, 0, 4);
    frame(a, true, 1 / 60);
    let frames = 1, last = 1;
    while (a.leave!.on) { expect(mesh.material).not.toBe(own); expect(door(a)).toBeLessThan(last); last = door(a); frame(a, false, 1 / 60); frames++; }
    expect(Math.abs(frames - LEAVE_S * 60)).toBeLessThanOrEqual(1);
    expect(mesh.material).toBe(own); expect(a.root.children).toHaveLength(n); expect(a.root.position.toArray()).toEqual([3, 0, 4]);
    frame(a, true, 1 / 60); expect(a.mats).toHaveLength(1); // the next time: the same copy
  });
  it("one who is just there never wears a copy", () => {
    const { a, own, mesh } = actor();
    frame(a, false, 1 / 60); expect(mesh.material).toBe(own); expect(a.mats).toHaveLength(0);
  });
  it("back halfway out it goes on from there, and off again halfway in as well", () => {
    const { a } = actor();
    leaveStep(a, LEAVE_S / 2); frame(a, true, LEAVE_S / 4); expect(door(a)).toBeCloseTo(0.25);
    expect(leaveStep(a, LEAVE_S / 4)).toBe(true); expect(door(a)).toBeCloseTo(0.5);
  });
  it("a body's drained materials are made from its own ones, never from a half open copy", () => {
    const { a, own, mesh } = actor(), drained = addLeave(new THREE.MeshStandardMaterial());
    let from: unknown;
    frame(a, true, LEAVE_S / 4, () => { from = mesh.material; }); expect(from).toBe(own);
    frame(a, false, LEAVE_S / 4, () => { from = mesh.material; }); expect(from).toBe(own);
    mesh.material = drained; // they come in between two frames
    frame(a, false, LEAVE_S / 4); expect(mesh.material).not.toBe(drained); expect(door(a)).toBeCloseTo(0.25);
    frame(a, false, LEAVE_S); expect(mesh.material).toBe(drained);
  });
  it("the first view, a reload: everybody is just there; one who comes later fades in", () => {
    const r = new Arrivals(), t = { now: 5000 };
    expect(run(r, t, 5, [])).toEqual([]);
    expect(run(r, t, 1, rows(10, 11, 12))).toEqual([]);
    expect(run(r, t, 5, rows(10, 11, 12, 13))).toEqual([]); // the views right after it
    run(r, t, Math.ceil(CALM_MS / 16), rows(10, 11, 12, 13));
    expect(run(r, t, 1, rows(10, 11, 12, 13, 14))).toEqual([14]);
    expect(run(r, t, 1, rows(10, 11, 12, 13, 14))).toEqual([]); // once: a model that loads later is just there
    run(r, t, 3, rows(10, 11, 12, 13)); expect(run(r, t, 1, rows(10, 11, 12, 13, 14))).toEqual([14]); // each time
  });
  it("a jump of the camera, a pause and a crowd at once: just there; a run at Fast isn't a jump", () => {
    const r = new Arrivals(), t = { now: 0 }, calm = () => run(r, t, 30, rows(10));
    calm(); expect(run(r, t, 1, rows(10, 11), 40)).toEqual([]);
    run(r, t, 30, rows(10), 40); t.now += 3000; expect(run(r, t, 1, rows(10, 12), 40)).toEqual([]); // a tab in the background
    run(r, t, 30, rows(10), 40); expect(run(r, t, 1, rows(10, ...range(7, 20)), 40)).toEqual([]); // a connection that comes back
    run(r, t, 30, rows(10), 40); expect(run(r, t, 1, rows(10, 40, 41), 40.6)).toEqual([40, 41]);
  });
  it("townspeople alone, on a human's page alone: a vampire is there at once", () => {
    const r = new Arrivals(), t = { now: 0 };
    run(r, t, 30, rows(10)); expect(run(r, t, 1, [...rows(10), { uid: 50, kind: 3 }])).toEqual([]);
    const src = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8");
    expect(src).toContain("const isTownsfolk = (kind: number) => kind === KIND.villager || kind === KIND.soldier;");
    expect(src).toContain("if (human) this.arrivals.begin(units, isTownsfolk, now, this.look.x, this.look.z);");
    expect(src).toContain("enterStart(a, human && this.arrivals.has(u.uid));");
    expect(src.indexOf("enterStart(a, human")).toBeLessThan(src.indexOf("this.bodyLook(a, u.state, dt, fed);"));
    expect(src.indexOf("enterStep(a, dt);")).toBeGreaterThan(src.indexOf("this.bodyLook(a, u.state, dt, fed);"));
  });
});
