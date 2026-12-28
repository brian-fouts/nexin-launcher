// Owner feedback 3e65ed4f "weapons not attached to bodies" (plan flintlock-flags.md 2026-12-28 step 3 a/b, tech FG1-FG5):
// the real FlintScene.draw with the real Gunner and the real LongGun in crowd mode (three.js, no WebGL). Every gun the
// crowd mesh draws must belong to a Gunner you can see and sit at that Gunner's pose.
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { DIR_CLIPS, UNITS_PER_M } from "./flintlockAnim";
import { Gunner, withLayers, type GunnerArt } from "./flintlockGunner";
import { FlintScene, type PlayerDraw } from "./flintlockScene";
import { Heights } from "./flintlockLogic";
import { GUNS, gunDrawables, muzzleFx, templateOf } from "../art/longGuns";

const DT = 1 / 60, DIE = 1.2;

/** A small Gunner rig with both hands (longGuns reads them) and every clip the game plays. */
function art(): GunnerArt {
  const bone = (n: string, x: number, y: number, z: number, ...kids: THREE.Object3D[]) => {
    const b = Object.assign(new THREE.Bone(), { name: `mixamorig${n}` });
    b.position.set(x, y, z);
    if (kids.length) b.add(...kids);
    return b;
  };
  const hand = (s: string, x: number, z: number) => bone(`${s}Hand`, x, 0.4, z, bone(`${s}HandIndex1`, 0, 0.03, 0.09), bone(`${s}HandMiddle1`, 0, 0, 0.09), bone(`${s}HandPinky1`, 0, -0.03, 0.09));
  const root = new THREE.Group();
  root.add(bone("Hips", 0, 1, 0, bone("Spine", 0, 0.1, 0, hand("Right", 0.15, 0.2), hand("Left", 0.15, 0.55))));
  const len: Record<string, number> = { idle: 1, aim: 1, attack: 0.5, hit: 0.4, die: DIE, jump_up: 0.13, jump_air: 1, jump_land: 0.27 };
  for (const n of DIR_CLIPS.run) len[n] = 0.5;
  for (const n of DIR_CLIPS.walk) len[n] = 1;
  const clips = new Map(Object.entries(len).map(([n, d]) => [n, new THREE.AnimationClip(n, d,
    ["Hips", "Spine"].map((b) => new THREE.QuaternionKeyframeTrack(`mixamorig${b}.quaternion`, [0, d], [0, 0, 0, 1, 0, 0, 0, 1])))]));
  return { body: root, clips: withLayers(clips), gun: templateOf("rod10", GUNS.rod10.build!(), "spread"), mats: [[], []] as any };
}

type P = Partial<PlayerDraw> & { id: string; x: number };
/** The real draw() of a FlintScene built without its constructor (the only part that needs WebGL). */
function stage() {
  const metres = new THREE.Group(), scene = new THREE.Scene();
  metres.scale.setScalar(UNITS_PER_M);
  scene.add(metres);
  scene.updateMatrixWorld(true);
  const none = () => {};
  const s: any = Object.assign(Object.create(FlintScene.prototype), {
    hs: new Heights(Array(40).fill("0".repeat(80)), 64, 64, 256), st: {}, arenaState: "ready", layout: null, art: art(), metres,
    actors: new Map(), launches: [], grace: { begin: none, end: none, put: none }, props: { launch: none, update: none },
    renderer: { render: none }, scene, camera: null });
  let now = 1000;
  const frames = (n: number, ...ps: P[]) => {
    for (let i = 0; i < n; i++) {
      now += 1000 * DT;
      s.draw(now, DT, ps.map((p) => ({ tm: 0, y: 200, a: 0, moving: false, jz: 0, firing: false, carry: -1, shield: 0, buffs: [], ...p })), {});
      check(s);
    }
  };
  return { s, metres, frames, now: () => now, later: (ms: number) => { now += ms; }, gunner: (id: string): Gunner => s.actors.get(id).g };
}

const M = new THREE.Matrix4(), W = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1), A = new THREE.Vector3();
/** The crowd mesh's instances that show anything (a zero-scale matrix draws nothing). */
function drawn(metres: THREE.Object3D): THREE.Matrix4[] {
  const out: THREE.Matrix4[] = [];
  for (const o of gunDrawables(metres)) {
    const im = o as THREE.InstancedMesh;
    for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, M); if (Math.abs(M.determinant()) > 1e-9) out.push(M.clone()); }
  }
  return out;
}
/** One drawn gun per visible Gunner, each at its own Gunner's gun pose and beside its body; nothing else drawn. */
function check(s: any) {
  const guns = drawn(s.metres), seen = [...s.actors.values()].map((a: any) => a.g as Gunner).filter((g) => g.root.visible);
  expect(guns.length, "guns drawn for the Gunners in sight").toBe(seen.length);
  for (const g of seen) {
    const gun = (g as any).gun;
    W.compose(gun.position, gun.quaternion, ONE);
    expect(guns.some((m) => m.elements.every((v, i) => Math.abs(v - W.elements[i]) < 1e-4)), "a drawn gun at this Gunner's pose").toBe(true);
    expect(A.copy(gun.position).setY(0).distanceTo(g.root.position.clone().setY(0)), "the gun beside its body").toBeLessThan(1.5);
  }
}

describe("no gun without a body (3e65ed4f)", () => {
  it("cause 1: a Gunner walks into the fog; its gun is not drawn, and comes back with it", () => {
    const t = stage();
    t.frames(5, { id: "a", x: 200 }, { id: "b", x: 600 });
    t.frames(20, { id: "a", x: 200 }); // b in the fog
    t.frames(5, { id: "a", x: 200 }, { id: "b", x: 900 });
  });

  it("FG1: a settled body into the fog and back: its gun lies beside it again at once", () => {
    const t = stage();
    t.frames(100, { id: "a", x: 200 }, { id: "b", x: 600, dead: true });
    expect(t.gunner("b").still).toBe(true);
    t.frames(30, { id: "a", x: 200 });
    t.frames(3, { id: "a", x: 200 }, { id: "b", x: 600, dead: true });
  });

  it("a death in sight, a respawn in sight", () => {
    const t = stage();
    t.frames(10, { id: "a", x: 200, moving: true });
    t.frames(100, { id: "a", x: 200, dead: true });
    t.s.spawned("a");
    t.frames(5, { id: "a", x: 1500 });
  });

  it("dies in the fog, respawns in the fog: right on its return either way", () => {
    const t = stage();
    t.frames(5, { id: "a", x: 200 }, { id: "b", x: 600 });
    t.frames(30, { id: "a", x: 200 });
    t.frames(3, { id: "a", x: 200 }, { id: "b", x: 700, dead: true }); // died out of sight
    t.frames(30, { id: "a", x: 200 });
    t.frames(5, { id: "a", x: 200 }, { id: "b", x: 1800 }); // respawned out of sight
  });

  for (const [what, n] of [["still falling", 45], ["settled", 100]] as const)
    it(`cause 2: a body last seen ${what}, seen again as a new body somewhere else: gun and body are both there`, () => {
      const t = stage();
      t.frames(5, { id: "b", x: 600 });
      t.frames(n, { id: "b", x: 600, dead: true });
      t.later(9000); // out of sight: respawned, died again
      t.frames(30);
      t.frames(60, { id: "b", x: 2000, dead: true });
      expect(t.gunner("b").root.position.x).toBeCloseTo(2000 / UNITS_PER_M);
    });

  it("a freed slot reused: another Gunner is disposed while one is hidden, then it comes back", () => {
    const t = stage();
    const all = [0, 1, 2, 3].map((i) => ({ id: `p${i}`, x: 200 + 300 * i }));
    t.frames(5, ...all);
    t.frames(5, all[0], all[1], all[2]); // the last slot's owner hidden
    t.later(31000); // the 30 s clean-up
    t.frames(5, all[1], all[2]);
    t.frames(5, ...all);
    t.frames(5, { ...all[0], tm: 1 }, all[3]); // a team change disposes and remakes one
    t.frames(5, ...all);
  });

  it("past 64 Gunners the instance buffer grows: nobody's gun is lost, the hidden stay hidden", () => {
    const t = stage();
    const all = Array.from({ length: 70 }, (_, i) => ({ id: `p${i}`, x: 60 + 60 * i }));
    t.frames(2, ...all.slice(0, 60));
    t.frames(2, ...all.slice(10)); // 10 hidden while it grows
    t.frames(2, ...all);
    expect(gunDrawables(t.metres).filter((o) => (o as THREE.InstancedMesh).isInstancedMesh)).toHaveLength(1); // FG5
  });
});

describe("Gunner.show (the one place that shows or hides body and gun)", () => {
  it("hiding or showing twice changes nothing; no slot is given up", () => {
    const t = stage();
    t.frames(3, { id: "a", x: 200 }, { id: "b", x: 600 });
    const g = t.gunner("b"), im = gunDrawables(t.metres)[0] as THREE.InstancedMesh;
    const before = [...im.instanceMatrix.array];
    g.show(false); g.show(false);
    expect(g.root.visible).toBe(false);
    expect(drawn(t.metres)).toHaveLength(1);
    expect(im.count).toBe(2);
    g.show(true); g.show(true);
    expect(g.root.visible).toBe(true);
    expect([...im.instanceMatrix.array]).toEqual(before);
    const v = im.instanceMatrix.version;
    g.show(true); // already shown: not even an upload
    expect(im.instanceMatrix.version).toBe(v);
  });

  it("FG2: a shot heard while hidden makes no flash when the Gunner comes back", () => {
    const t = stage();
    t.frames(3, { id: "b", x: 600 });
    const emit = vi.spyOn(muzzleFx(t.metres), "emit");
    t.s.shot("b", t.now());
    t.frames(5); // the shot came with the frame that hid it
    t.s.shot("b", t.now()); // and one while hidden
    t.frames(5, { id: "b", x: 700 });
    expect(emit).not.toHaveBeenCalled();
    t.s.shot("b", t.now());
    t.frames(1, { id: "b", x: 700 });
    expect(emit).toHaveBeenCalledTimes(1);
  });
});
