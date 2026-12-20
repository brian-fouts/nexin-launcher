// Of Fire and Fang F6 G7/G8 (docs/art/of-fire-and-fang.md "#### F6 game-dev part"): the dragged body at the hand
// anchor, the clip rate from the view's drag speed, the pitch and bob, the ground follow, the let-go and the swap.
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import {
  DRAG, DRAG_CAP, DRAG_MODEL, DragView, dragClip, dragStainGeometry, dragId, dragMatrix, dragPose, easeAngle, feetYaw, handAnchor, handBones, lieOffset, solvePitch,
  stepLift, yawOfDir, type DragId,
} from "./fangDrag";
import { CLIP_FALLBACK, KIND, ONE_SHOT, STATE, clipOrFallback } from "./fangLogic";
import BITES from "../art/fangBiteStain.json";
import DRAG_BITE from "../art/fangDragBite.json";

const RAD = Math.PI / 180;

/** A stand-in drag pose: the grip at the origin, a sloping trunk out along +X to the hips and heels on the ground. */
function poseRoot(grip = 0.88, length = 1.3): THREE.Object3D {
  const g = new THREE.BufferGeometry();
  const pts = [0, 0, 0, 0.2, -0.3, 0.05, 0.5, -0.6, -0.05, 0.9, -grip, 0.1, length, -grip, -0.1, length - 0.05, -grip + 0.02, 0.1];
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  const root = new THREE.Group();
  root.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial()));
  return root;
}
/** A view with every kind's pose loaded at once (no compile step). */
function view(ground: (x: number, y: number) => number = () => 0): DragView {
  const v = new DragView(ground, () => Promise.reject(new Error("not used")));
  for (const id of ["worker", "girl", "soldier", "hero", "hind", "stag"] as DragId[]) v.add(id, poseRoot());
  return v;
}
/** A vampire stand-in: two arms whose hands (and middle fingers) sway with a 1.267 s loop, like hide-drag's tug. */
function vampire() {
  const root = new THREE.Group();
  const mk = (name: string, parent: THREE.Object3D, x: number, y: number, z: number) => { const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); parent.add(b); return b; };
  const hips = mk("mixamorigHips", root, 0, 0.9, 0);
  const l = mk("mixamorigLeftHand", hips, -0.09, 0, 0.6), r = mk("mixamorigRightHand", hips, 0.09, 0, 0.6);
  mk("mixamorigLeftHandMiddle1", l, 0, -0.02, 0.09); mk("mixamorigRightHandMiddle1", r, 0, -0.02, 0.09);
  const times = [0, DRAG.loop / 4, DRAG.loop / 2, (3 * DRAG.loop) / 4, DRAG.loop];
  const tug = (s: number) => times.flatMap((_, i) => [s * 0.09, 0.022 * Math.sin((i * Math.PI) / 2), 0.6 + 0.02 * Math.cos((i * Math.PI) / 2)]);
  const clip = new THREE.AnimationClip("hide-drag", DRAG.loop, [
    new THREE.VectorKeyframeTrack("mixamorigLeftHand.position", times, tug(-1)),
    new THREE.VectorKeyframeTrack("mixamorigRightHand.position", times, tug(1)),
  ]);
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  return { root, mixer, clip };
}
const row = (uid: number, kind: number, x: number, y: number, a: number, state: number = STATE.dead) => ({ uid, kind, state, x, y, a });

describe("F6 drag: which pose, which clip", () => {
  it("every victim kind has its pose (workers man / girl by uid); vampires and beasts none", () => {
    expect(dragId(KIND.villager, 4)).toBe("worker");
    expect(dragId(KIND.villager, 5)).toBe("girl");
    expect(dragId(KIND.soldier, 1)).toBe("soldier");
    expect(dragId(KIND.hero, 1)).toBe("hero");
    expect(dragId(KIND.hind, 1)).toBe("hind");
    expect(dragId(KIND.stag, 1)).toBe("stag");
    for (const k of [KIND.vampire, KIND.bear, KIND.boar, KIND.wolf]) expect(dragId(k, 1)).toBeNull();
  });

  it("G3: rate = speed / native (1.0 m/s); hold below 0.15 m/s; turning on the spot steps round at 0.85", () => {
    const o = { clip: "", rate: 0 };
    for (const s of [0.3, 0.6, 1.0]) expect(dragClip(s, 0, o)).toEqual({ clip: "hide-drag", rate: s / DRAG.native });
    expect(dragClip(0.1, 0, o)).toEqual({ clip: "hide-drag-hold", rate: 1 });
    expect(dragClip(0, 10, o)).toEqual({ clip: "hide-drag-hold", rate: 1 });
    expect(dragClip(0.1, 90, o)).toEqual({ clip: "hide-drag", rate: 0.85 });
    expect(dragClip(0.5, 200, o)).toEqual({ clip: "hide-drag", rate: 0.5 }); // moving: the speed rules
  });

  it("the vampire follows the rule from the view's speed and its turn; old art falls back to the clips it has", () => {
    const v = view();
    const units = [row(1, KIND.vampire, 0, 0, 0, STATE.dragging), row(2, KIND.villager, 0.9, 0, 180)];
    v.begin(units, [[1, 2, 7]], 1 / 60);
    expect(v.vampire(units[0], 1 / 60)).toEqual({ clip: "hide-drag", rate: 0.7 });
    v.begin(units, [[1, 2, 0]], 1 / 60);
    expect(v.vampire(units[0], 1 / 60)?.clip).toBe("hide-drag-hold");
    for (let i = 1; i <= 20; i++) { units[0].a = i * 1.5; v.begin(units, [[1, 2, 0]], 1 / 60); v.vampire(units[0], 1 / 60); } // 90 deg/s
    expect(v.vampire(units[0], 1 / 60)).toEqual({ clip: "hide-drag", rate: 0.85 });
    expect(v.vampire(row(9, KIND.vampire, 5, 5, 0), 1 / 60)).toBeNull(); // not dragging: its own clip
    const old = new Set(["idle", "walk", "hide-drag"]);
    expect(clipOrFallback((n) => old.has(n), "hide-drag-hold")).toBe("hide-drag");
    expect(clipOrFallback((n) => old.has(n), "hide-release")).toBe("idle");
    expect(CLIP_FALLBACK["hide-release"]).toEqual(["idle"]);
    expect(ONE_SHOT.has("hide-release")).toBe(true);
  });

  it("a kind whose pose isn't served stays the old way (feature-detected)", () => {
    const v = new DragView(() => 0, () => Promise.reject(new Error("404")));
    v.add("worker", poseRoot());
    const units = [row(1, KIND.vampire, 0, 0, 0, STATE.dragging), row(2, KIND.soldier, 0.9, 0, 180), row(4, KIND.villager, 3, 0, 180)];
    v.begin(units, [[1, 2, 5]], 1 / 60);
    expect(v.holds(2)).toBe(false); // soldier pose missing: the lying body at the grip point, as before
    expect(v.vampire(units[0], 1 / 60)).toBeNull();
    v.begin(units, [[1, 4, 5]], 1 / 60); // uid 4: the man, whose pose is in
    expect(v.holds(4)).toBe(true);
  });
});

describe("F6 drag: the body at the hands", () => {
  it("G1: the anchor is the palms' midpoint; the grip gap stays <= 5 cm over the whole loop (drag and hold)", () => {
    const vamp = vampire(), hands = handBones(vamp.root)!;
    expect(hands).not.toBeNull();
    const v = view(), units = [row(1, KIND.vampire, 0, 0, 0, STATE.dragging), row(2, KIND.villager, 0.9, 0, 180)];
    const at = new THREE.Vector3(), m = new THREE.Matrix4(), o = new THREE.Vector3();
    for (const speed of [10, 0]) { // drag at 1.0 m/s, then the hold
      for (let i = 0; i < 48; i++) {
        const dt = DRAG.loop / 48;
        v.begin(units, [[1, 2, speed]], dt);
        v.vampire(units[0], dt);
        vamp.mixer.update(dt);
        expect(v.draw(units, dt, (_, out) => { vamp.root.updateMatrixWorld(true); handAnchor(hands, out); at.copy(out); return true; })).toBe(true);
        const im = v.group.children[0] as THREE.InstancedMesh;
        expect(im.count).toBe(1);
        im.getMatrixAt(0, m);
        o.setFromMatrixPosition(m);
        expect(o.distanceTo(at), `frame ${i}`).toBeLessThanOrEqual(0.05);
      }
    }
  });

  it("G4: the shoulders rise with each pull (2-4 cm with the hands' tug) and the body pitches a few degrees with them", () => {
    for (let p = 0; p < 1; p += 0.05) { expect(stepLift(p, true)).toBeGreaterThanOrEqual(0); expect(stepLift(p, true)).toBeLessThanOrEqual(DRAG.lift + 1e-9); }
    expect(stepLift(0.25, true)).toBeCloseTo(DRAG.lift, 9);
    expect(stepLift(0.25, false)).toBeCloseTo(DRAG.lift / 3, 9);
    const pose = dragPose((poseRoot().children[0] as THREE.Mesh).geometry);
    const flat = solvePitch(pose.grip, pose, 0), up = solvePitch(pose.grip + 0.04, pose, 0);
    expect(flat).toBeCloseTo(-DRAG.sink / pose.contactX, 3);
    expect((flat - up) / RAD).toBeGreaterThan(1); // 4 cm at the grip: a visible pitch
    expect((flat - up) / RAD).toBeLessThanOrEqual(3.5);
  });

  it("G4: the drawn grip follows the anchor's height frame by frame (no rigid slide)", () => {
    const v = view(), units = [row(1, KIND.vampire, 0, 0, 0, STATE.dragging), row(2, KIND.villager, 0.9, 0, 180)];
    const m = new THREE.Matrix4(), o = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    const ys: number[] = [], pitches: number[] = [];
    for (let i = 0; i < 40; i++) {
      v.begin(units, [[1, 2, 10]], 1 / 30); v.vampire(units[0], 1 / 30);
      v.draw(units, 1 / 30, (_, out) => { out.set(0.6, 0.88 + 0.02 * Math.sin(i / 3), 0); return true; });
      (v.group.children[0] as THREE.InstancedMesh).getMatrixAt(0, m);
      m.decompose(o, q, s);
      ys.push(o.y); pitches.push(new THREE.Euler().setFromQuaternion(q, "YZX").z);
    }
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.03);
    expect(Math.max(...pitches) - Math.min(...pitches)).toBeGreaterThan(1 * RAD);
  });

  it("G5: the far end rests on the ground (sinks <= 3 cm, never floats) on a slope, one height sample per body", () => {
    let samples = 0;
    const slope = (x: number) => 0.15 * x;
    const v = view((x) => { samples++; return slope(x); });
    const units = [row(1, KIND.vampire, 0, 0, 0, STATE.dragging), row(2, KIND.villager, 0.9, 0, 180)];
    const pose = dragPose((poseRoot().children[0] as THREE.Mesh).geometry);
    for (let i = 0; i < 3; i++) { // the far end's reach follows last frame's pitch
      v.begin(units, [[1, 2, 10]], 1 / 60); v.vampire(units[0], 1 / 60);
      samples = 0;
      v.draw(units, 1 / 60, (_, out) => { out.set(0.6, 0.88, 0); return true; });
      expect(samples).toBe(1);
    }
    const m = new THREE.Matrix4();
    (v.group.children[0] as THREE.InstancedMesh).getMatrixAt(0, m);
    const far = new THREE.Vector3(pose.contactX, -pose.grip, 0).applyMatrix4(m);
    const g = slope(far.x);
    expect(far.y).toBeLessThanOrEqual(g + 0.005);
    expect(far.y).toBeGreaterThanOrEqual(g - 0.03);
  });

  it("G6: hands lowered to the ground at a let-go lay the body flat, the far end still on the ground", () => {
    const pose = dragPose((poseRoot().children[0] as THREE.Mesh).geometry), m = new THREE.Matrix4(), at = new THREE.Vector3(0, 0.15, 0);
    const p = solvePitch(at.y, pose, 0);
    expect(p).toBeGreaterThan(0.4); // turned up toward flat
    expect(p).toBeLessThanOrEqual(DRAG.pitchMax);
    const far = new THREE.Vector3(pose.contactX, -pose.grip, 0).applyMatrix4(dragMatrix(m, at, 0, p));
    expect(far.y).toBeLessThanOrEqual(0.005);
    expect(far.y).toBeGreaterThanOrEqual(-0.03);
  });

  it("feet point along the vampire's facing (body a = vampire a + 180), easing round on a turn", () => {
    expect(feetYaw(180)).toBeCloseTo(0, 9); // vampire faces +x: feet along +x (scene +X)
    expect(yawOfDir(Math.cos(feetYaw(270)), -Math.sin(feetYaw(270)))).toBeCloseTo(feetYaw(270), 9);
    expect(easeAngle(NaN, 1, 0.1, 0.25)).toBe(1);
    const e = easeAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.1, 0.25); // the short way round, across +-pi
    expect(Math.abs(Math.abs(e) - Math.PI)).toBeLessThan(0.1);
  });

  it("drained bodies use the drained instances; at most DRAG_CAP of a kind", () => {
    const v = view(), units = [row(1, KIND.vampire, 0, 0, 0, STATE.dragging), row(2, KIND.villager, 0.9, 0, 180, STATE.drained)];
    v.begin(units, [[1, 2, 10]], 1 / 60); v.vampire(units[0], 1 / 60);
    v.draw(units, 1 / 60, () => false); // vampire not drawn: at the row's grip point
    const [own, drained] = v.group.children as THREE.InstancedMesh[];
    expect(own.count).toBe(0);
    expect(drained.count).toBe(1);
    expect(own.visible).toBe(false); // an empty kind is skipped (render and shadow pass)
    expect(drained.visible).toBe(true);
    v.begin(units, [], 1 / 60); v.begin(units, [], 1); v.draw(units, 1 / 60, () => false); // let go: nothing in hand
    expect(drained.visible).toBe(false);
    expect(DRAG_CAP).toBeGreaterThanOrEqual(4);
  });
});

describe("12.7: a drained body keeps its bite stain in the hands (one small instanced strip per pose)", () => {
  it("the human poses have the strip (fangDragBite.json: the neck in the pose, from the Menagerie fit); the deer none", () => {
    for (const id of ["worker", "girl", "soldier", "hero"] as DragId[]) {
      const g = dragStainGeometry(id)!;
      expect(g, id).not.toBeNull();
      expect(g.getIndex()!.count / 3).toBeLessThanOrEqual(40);
      g.computeBoundingBox();
      const c = g.boundingBox!.getCenter(new THREE.Vector3()), size = g.boundingBox!.getSize(new THREE.Vector3());
      expect(c.length(), id).toBeLessThan(0.8); // at the neck, an arm's length at most from the grip (the hero's hangs 69 cm under)
      expect(c.y, id).toBeLessThan(-0.1); // under the wrists he holds over its head: the hero's was 12 cm over them (a red shard 1 m up, art review of 45dc6619)
      expect(Math.max(size.x, size.y, size.z), id).toBeLessThan(0.4); // the 8 x 28 cm strip at world size
      expect(Object.keys(BITES)).toContain(DRAG_MODEL[id]);
      const p = (DRAG_BITE.poses as Record<string, { p: number[] }>)[id].p; // the Menagerie's strip, laid on the pose's skin (art review of 4b449e7b)
      expect(Array.from(g.getAttribute("position").array)).toEqual(p.map(Math.fround));
    }
    expect(dragStainGeometry("hind")).toBeNull();
    expect(dragStainGeometry("stag")).toBeNull();
    expect(Object.keys(DRAG_BITE.poses).sort()).toEqual(["girl", "hero", "soldier", "worker"]);
  });
  it("drawn with each drained body (same matrix), full and dried; never on a fresh one; hidden at the let-go", () => {
    const v = view(), units = [row(1, KIND.vampire, 0, 0, 0, STATE.dragging), row(2, KIND.villager, 0.9, 0, 180, STATE.drained),
      row(3, KIND.vampire, 5, 0, 0, STATE.dragging), row(4, KIND.soldier, 5.9, 0, 180, STATE.dead)];
    v.begin(units, [[1, 2, 10], [3, 4, 10]], 1 / 60); v.vampire(units[0], 1 / 60); v.vampire(units[2], 1 / 60);
    v.draw(units, 1 / 60, () => false);
    const kids = v.group.children as THREE.InstancedMesh[];
    const stains = kids.filter((m) => m.name === "fang-drag-stain");
    expect(stains.length).toBe(4); // worker, girl, soldier, hero
    const shown = stains.filter((m) => m.visible);
    expect(shown.length).toBe(1);
    expect(shown[0].count).toBe(1); // the drained worker only: the fresh soldier has none
    const drained = kids[kids.indexOf(shown[0]) - 1]; // its pose's drained instances, made just before it
    expect(drained.count).toBe(1);
    const a = new THREE.Matrix4(), b = new THREE.Matrix4();
    shown[0].getMatrixAt(0, a); drained.getMatrixAt(0, b);
    expect(a.equals(b)).toBe(true);
    const m = shown[0].material as THREE.MeshStandardMaterial;
    expect(m.alphaTest).toBeLessThan(1 / 255); // full
    expect((m.userData.dry as { value: number }).value).toBe(1); // dried
    expect(shown[0].castShadow).toBe(false);
    v.begin(units, [], 1 / 60); v.begin(units, [], 1); v.draw(units, 1 / 60, () => false);
    expect(shown[0].visible).toBe(false);
  });
});

describe("F6 drag: the let-go", () => {
  const dt = 1 / 60;
  function letGo(vampState: number) {
    const v = view(), units = [row(1, KIND.vampire, 0, 0, 0, STATE.dragging), row(2, KIND.villager, 0.9, 0, 180)];
    v.begin(units, [[1, 2, 10]], dt); v.vampire(units[0], dt); v.draw(units, dt, (_, o) => { o.set(0.6, 0.88, 0); return true; });
    units[0].state = vampState;
    let t = 0;
    const clips: (string | null)[] = [];
    for (;;) {
      v.begin(units, [], dt);
      if (!v.holds(2)) break;
      clips.push(v.vampire(units[0], dt)?.clip ?? null);
      v.draw(units, dt, (_, o) => { o.set(0.6, 0.88, 0); return true; });
      t += dt;
      if (t > 2) break;
    }
    return { v, t, clips };
  }
  it("G6: a cover holds the body to COVER_RELEASE_S under hide-cover; a drop to DROP_RELEASE_S under hide-release", () => {
    const c = letGo(STATE.covering);
    expect(c.t).toBeGreaterThan(DRAG.release.cover - 2 * dt);
    expect(c.t).toBeLessThan(DRAG.release.cover + 2 * dt);
    expect(new Set(c.clips)).toEqual(new Set([null])); // hide-cover: the vampire's own state's clip
    const d = letGo(0);
    expect(d.t).toBeCloseTo(DRAG.release.drop, 1);
    expect(new Set(d.clips)).toEqual(new Set(["hide-release"]));
    const r = d.v.takeDone(2)!;
    expect(r).not.toBeNull();
    expect(d.v.takeDone(2)).toBeNull(); // once
  });

  it("G6: the lying body takes the pose's place: centre and length axis matched, so the swap moves it <= 10 cm", () => {
    const out = { dyaw: 0, ox: 0, oz: 0 };
    // a lying body whose root is at the row (0.9, 0), centre 0.5 m off along its own axis (yaw 1.2)
    const rx = 0.9, rz = 0, yaw = 1.2, cx = rx + 0.5 * Math.cos(yaw), cz = rz - 0.5 * Math.sin(yaw);
    const tx = 1.4, tz = 0.05, tyaw = 0.1;
    lieOffset(rx, rz, cx, cz, yaw, tx, tz, tyaw, out);
    const c = Math.cos(out.dyaw), s = Math.sin(out.dyaw), vx = cx - rx, vz = cz - rz;
    const nx = rx + out.ox + vx * c + vz * s, nz = rz + out.oz - vx * s + vz * c;
    expect(Math.hypot(nx - tx, nz - tz)).toBeLessThan(1e-9);
    expect(yaw + out.dyaw).toBeCloseTo(tyaw, 9);
    lieOffset(rx, rz, cx, cz, NaN, tx, tz, tyaw, out); // no bones to read the axis from: centre only
    expect(out.dyaw).toBe(0);
  });
});

describe("F6 drag: no per-frame allocation (CA7, the A1 source check extended)", () => {
  it("DragView's frame paths make no three objects, arrays or records; the scene's draw makes none", () => {
    const src = readFileSync(new URL("./fangDrag.ts", import.meta.url), "utf8") as string;
    const draw = src.slice(src.indexOf("  draw(units"), src.indexOf("  /** The review harness"));
    const vamp = src.slice(src.indexOf("  vampire(u: Row"), src.indexOf("  /** Frame end"));
    for (const part of [draw, vamp]) {
      expect(part.length).toBeGreaterThan(200);
      expect(part).not.toMatch(/new |\.clone\(\)|= \[|= \{|return \{|\.map\(|\.filter\(/);
    }
    const scene = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8") as string;
    const anchor = scene.slice(scene.indexOf("  private anchorOf ="), scene.indexOf("  /** F6 G6: the let-go."));
    expect(anchor.length).toBeGreaterThan(100);
    expect(anchor).not.toMatch(/new /);
    expect(scene).toMatch(/this\.drag\.begin\(units, this\.drags, dt\)/);
    const client = readFileSync(new URL("./fang.ts", import.meta.url), "utf8") as string;
    const frame = client.slice(client.indexOf("    frame(now) {"), client.indexOf("    busy: () =>"));
    expect(frame.length).toBeGreaterThan(200);
    expect(frame).not.toMatch(/\(window as any\)\.__fang\w+ = \(/); // harness hooks: set once at mount, not a closure a frame
    expect(scene).toMatch(/if \(this\.drag\.holds\(u\.uid\)\) continue;/);
  });
});
