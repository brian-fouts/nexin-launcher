// UD1c: the page beside the rows it no longer gets: the camera's angle on wide windows, a figure's way out and back, and
// the walk along the edge of what the server sends.
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { Snapshots } from "../util";
import { ActorPool } from "./fangActors";
import { LEAVE_S, addLeave, leaveEnd, leaveStep, type Leaving } from "./fangLeave";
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
    expect(readFileSync(new URL("../../../arcade-backend/arcade/games/fang_maps.py", import.meta.url), "utf8")).toMatch(/PLAY_VIEW_ASPECT = 3\.1\b/);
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
