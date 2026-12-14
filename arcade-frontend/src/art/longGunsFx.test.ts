// Flintlock Flags fix round 2 (art-director AD7/AD8, feedback d09785f7 and 89006b01): the shot's muzzle flash, smoke
// and pellets, and the gun in a falling body's hand.
//  - AD8: the flash shows for 2-3 frames (FLASH_LIFE), the smoke drifts and fades over well past 0.5 s, and both still
//    work on a clock in seconds since the epoch (Float32 birth times lost whole seconds there: no flash ever showed in
//    the recorder's films); the points are sized in metres even inside the game's scaled group (41 units = 1 m).
//  - AD7: while the body falls with the gun still in hand, the barrel never hangs straight down through the floor.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { FALL_TIP, FLASH_LIFE, LongGun, MuzzleFx, POOL_SIZE, SMOKE_PEAK, makeRod, smokeAlpha, templateOf } from "./longGuns";

const alive = (l: { geometry: THREE.BufferGeometry }) => Array.from(l.geometry.getAttribute("alpha").array as Float32Array).filter((a) => a > 0).length;

describe("the shot's flash and smoke (AD8)", () => {
  it("flash 2-3 frames, smoke past 0.5 s, on an epoch-sized clock; the pool stays within 256 particles", () => {
    expect(POOL_SIZE).toBeLessThanOrEqual(256);
    expect(FLASH_LIFE).toBeGreaterThanOrEqual(2 / 20);
    expect(FLASH_LIFE).toBeLessThanOrEqual(3 / 15);
    const fx = new MuzzleFx(new THREE.Scene(), () => 0.5);
    let now = 1.8e12; // seconds: what a faked performance.now() gave the recorder
    fx.clock = () => now;
    fx.emit("spread", new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0));
    const at = (t: number) => { now = 1.8e12 + t; fx.tick(); return { flash: alive(fx.layers.flash.points), smoke: alive(fx.layers.smoke.points), pellet: alive(fx.layers.pellet.points) }; };
    const f1 = at(1 / 15);
    expect(f1.flash).toBeGreaterThan(0); // the next film frame still shows the flash
    expect(f1.pellet).toBeGreaterThan(0); // and the dark balls leaving the muzzle
    expect(at(0.25).flash).toBe(0); // gone by the 4th frame
    expect(at(0.6).smoke).toBeGreaterThan(0); // smoke still drifting
    expect(at(4).smoke).toBe(0); // and gone
  });

  it("smoke reads on grey cobbles (round 5): 1.5x the old opacity at every age, same curve, darker grey core", () => {
    const old = (k: number) => 0.5 * Math.min(1, k * 8) * (1 - k); // the curve before round 5
    expect(SMOKE_PEAK).toBeCloseTo(0.75);
    for (let k = 0; k < 1; k += 0.05) expect(smokeAlpha(k), `k ${k.toFixed(2)}`).toBeCloseTo(1.5 * old(k), 6);
    expect(smokeAlpha(1)).toBe(0); expect(smokeAlpha(-0.1)).toBe(0);
    // the puffs live 1.5-2.5 s: by 0.25-0.3 s they sit above the old curve's peak (0.5)
    for (const life of [1.5, 2.5]) for (const t of [0.25, 0.3]) expect(smokeAlpha(t / life)).toBeGreaterThan(0.5);
    // the layer applies it: one puff's alpha follows the curve
    const fx = new MuzzleFx(new THREE.Scene(), () => 0.5);
    let now = 100; fx.clock = () => now;
    fx.emit("single", new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0));
    const L = fx.layers.smoke, i = Array.from(L.born).findIndex((b) => b === 100);
    now = 100.3; fx.tick();
    const a = (L.points.geometry.getAttribute("alpha").array as Float32Array)[i];
    expect(a).toBeCloseTo(smokeAlpha(0.3 / L.life[i]), 5);
    // the core is darker grey than the rim; the other looks keep one colour
    const u = (L.points.material as THREE.ShaderMaterial).uniforms;
    expect(u.uCore.value.getHSL({ h: 0, s: 0, l: 0 }).l).toBeLessThan(u.uColor.value.getHSL({ h: 0, s: 0, l: 0 }).l - 0.1);
    expect(u.uCore.value.getHSL({ h: 0, s: 0, l: 0 }).s).toBeLessThan(0.15); // grey, not tinted
    const f = (fx.layers.flash.points.material as THREE.ShaderMaterial).uniforms;
    expect(f.uCore.value.equals(f.uColor.value)).toBe(true);
  });

  it("the flash is additive (white-hot where its bloom and core overlap); no flat opaque look", () => {
    const fx = new MuzzleFx(new THREE.Scene());
    const m = (l: keyof MuzzleFx["layers"]) => fx.layers[l].points.material as THREE.ShaderMaterial;
    expect(m("flash").blending).toBe(THREE.AdditiveBlending);
    for (const l of ["flash", "smoke", "pellet"] as const) expect(m(l).transparent).toBe(true);
  });

  it("points are sized in metres inside a scaled group (the game's 41 units per metre)", () => {
    const scale = (s: number) => {
      const g = new THREE.Group(); g.scale.setScalar(s);
      const fx = new MuzzleFx(g);
      g.updateMatrixWorld(true);
      const p = fx.layers.smoke.points, cam = new THREE.PerspectiveCamera(50, 1.5, 1, 1000);
      const renderer = { getDrawingBufferSize: (v: THREE.Vector2) => v.set(960, 640) } as unknown as THREE.WebGLRenderer;
      p.onBeforeRender(renderer, new THREE.Scene(), cam, p.geometry, p.material as THREE.Material, null as never);
      return (p.material as THREE.ShaderMaterial).uniforms.uScale.value as number;
    };
    expect(scale(41) / scale(1)).toBeCloseTo(41, 5);
  });
});

/** A right hand whose fist points the barrel along `down` (a limp arm when straight down), grip 1 m over the floor. */
function hand(turn: THREE.Quaternion) {
  const root = new THREE.Group(), bones = new Map<string, THREE.Object3D>();
  const add = (n: string, x: number, y: number, z: number, parent: THREE.Object3D) => {
    const b = new THREE.Bone(); b.name = n; b.position.set(x, y, z); parent.add(b); bones.set(n, b); return b;
  };
  const wrist = add("RightHand", 0, 1, 0, root);
  wrist.quaternion.copy(turn);
  add("RightHandIndex1", 0.08, 0.03, 0, wrist); add("RightHandMiddle1", 0.09, 0, 0, wrist); add("RightHandPinky1", 0.07, -0.04, 0, wrist);
  root.updateMatrixWorld(true);
  return { root, bone: (n: string) => bones.get(n) ?? null };
}

describe("the gun in a falling body's hand (AD7)", () => {
  it("never tips more than FALL_TIP below level nor goes under the floor; alive, the same fist points it straight down", () => {
    const rod = templateOf("rod", makeRod(1.0), "spread");
    // find a fist turn that points the barrel straight down (the limp arm mid-fall)
    let worst: THREE.Quaternion | null = null, low = 1;
    const e = new THREE.Euler();
    for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) {
      const q = new THREE.Quaternion().setFromEuler(e.set((a * Math.PI) / 4, (b * Math.PI) / 4, 0));
      const h = hand(q), g = new LongGun({ bone: h.bone, world: () => h.root, ground: () => 0 });
      g.setGun(rod); g.update(0.016, { name: "aim", time: 0 });
      const y = new THREE.Vector3(0, 0, 1).applyQuaternion(g.quaternion).y;
      if (y < low) { low = y; worst = q; }
    }
    expect(low).toBeLessThan(-0.95); // alive, that fist holds the barrel straight down
    const h = hand(worst!), g = new LongGun({ bone: h.bone, world: () => h.root, ground: () => 0, drop: 5 });
    g.setGun(rod);
    g.update(0.016, { name: "die", time: 0.5, duration: 2 }, true);
    expect(g.dropped).toBe(false); // still in hand
    const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(g.quaternion);
    expect(dir.y).toBeGreaterThanOrEqual(-Math.sin(FALL_TIP.maxDown) - 1e-6);
    // every corner of the gun clears the floor
    const box = rod.box, c = new THREE.Vector3();
    let lowest = Infinity;
    for (let i = 0; i < 8; i++) {
      c.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyQuaternion(g.quaternion).add(g.position);
      lowest = Math.min(lowest, c.y);
    }
    expect(lowest).toBeGreaterThanOrEqual(FALL_TIP.floorGap - 1e-6);
  });
});
