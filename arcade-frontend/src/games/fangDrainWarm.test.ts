// AS6 re-review (art-director, dc669726): a ~0.5-0.7 s freeze the moment a body turned drained. The drained copies were
// compiled on plain-Mesh stand-ins, so the skinned body's program (skinning on) was still compiled on the frame of the
// swap. Now: a skinned copy (drainProbe) compiled per body kind when its first actor is made, and again at the drain.
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { drainProbe, drainedMaterial, type DrainU } from "../art/fangBodies";
import { FangScene } from "./fangScene";
// @ts-ignore node:fs (vitest only; the app has no @types/node)
import { readFileSync } from "node:fs";

const skinned = () => {
  const bone = new THREE.Bone(); bone.name = "mixamorigHips";
  const geo = new THREE.BoxGeometry(0.3, 1.7, 0.2);
  const n = geo.attributes.position.count;
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4));
  geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(new Float32Array(n * 4).fill(0.25), 4));
  const mat = new THREE.MeshStandardMaterial({ color: "#a07050" });
  const mesh = new THREE.SkinnedMesh(geo, mat);
  const root = new THREE.Group(); root.add(bone, mesh);
  mesh.bind(new THREE.Skeleton([bone]));
  return { root, mesh, mat };
};

describe("AS6: the drained look's programs are built ahead, on a skinned copy", () => {
  it("drainProbe: a skinned copy on the drained copies (the drawn body untouched, never culled)", () => {
    const { root, mesh, mat } = skinned();
    const u: DrainU = { uDrain: { value: 0 } }, done = new Map<THREE.Material, THREE.Material>();
    const probe = drainProbe(root, (x) => { let c = done.get(x); if (!c) { c = drainedMaterial(x, u); done.set(x, c); } return c; });
    const meshes: THREE.SkinnedMesh[] = [];
    probe.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
    expect(meshes).toHaveLength(1); // skinned like the body: the same program (skinning on), not a plain Mesh
    expect(meshes[0]).not.toBe(mesh);
    expect(meshes[0].skeleton.bones[0]).not.toBe(root.children[0]); // its own bones: posing it never moves the body
    expect(meshes[0].geometry).toBe(mesh.geometry); // shared: nothing to upload twice
    expect(meshes[0].frustumCulled).toBe(false);
    expect((meshes[0].material as THREE.Material).customProgramCacheKey()).toBe(mat.customProgramCacheKey() + "|fang-drain");
    expect(mesh.material).toBe(mat); // the drawn body keeps its own material until the swap
  });

  it("the scene warms each body kind when its first actor is made, and the drain swap compiles a skinned copy", () => {
    const src = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8") as string;
    expect(src).toContain("if (u.kind !== KIND.vampire) this.warmDrain(`${name}|${dye ? 1 : 0}|${pools ? 1 : 0}`, root);");
    expect(src).toContain("const probe = drainProbe(a.root, one);");
    expect(src).not.toMatch(/new THREE\.Mesh\(me\.geometry, m\)/); // no plain-Mesh stand-ins
    expect(src).toMatch(/warmDrain\(key: string[^]*?compileAsync\(probe, this\.camera, this\.scene\)/);
    expect(src).toMatch(/warmDrain\(key: string[^]*?neckStain\(\)/); // the neck stain's program too
  });

  it("the first warm probe holds the neck stain, the bite strip and the ground pool, drawn (cto, 4b449e7b: the unlit pool's program compiled on its first frame)", () => {
    const compiled: THREE.Object3D[] = [], owned: { dispose(): void }[] = [];
    const tex = new THREE.Texture(), pooled: THREE.Material[] = [];
    const self = {
      pooled: (m: THREE.Material) => { pooled.push(m); return m; }, // LS-R13: the match's stains have the pools, so theirs is the program to build
      warmed: new Set<string>(), warmProbes: [] as THREE.Object3D[], owned,
      renderer: { compileAsync: (o: THREE.Object3D) => { compiled.push(o); return Promise.resolve(); } },
      camera: new THREE.PerspectiveCamera(), scene: new THREE.Scene(),
      biteTex: () => tex, biteGroundTex: () => tex,
    };
    const warm = (FangScene.prototype as unknown as { warmDrain(k: string, r: THREE.Object3D): void }).warmDrain;
    warm.call(self, "a", skinned().root);
    warm.call(self, "b", skinned().root);
    expect(compiled).toHaveLength(2);
    const names = (o: THREE.Object3D) => o.children.filter((c) => (c as THREE.Mesh).isMesh && !(c as THREE.SkinnedMesh).isSkinnedMesh).map((c) => c.name);
    const first = names(compiled[0]);
    expect(first).toContain("fang-bite-stain");
    expect(first).toContain("fang-bite-ground");
    for (const n of ["fang-neck-stain", "fang-bite-stain"]) expect(pooled, n).toContain((compiled[0].children.find((c) => c.name === n) as THREE.Mesh).material);
    const gd = compiled[0].children.find((c) => c.name === "fang-bite-ground") as THREE.Mesh;
    expect(gd.visible).toBe(true); // drawn, so compiled
    expect(owned).toContain(gd.material); expect(owned).toContain(gd.geometry); // freed with the scene
    expect(names(compiled[1])).not.toContain("fang-bite-ground"); // once for every body
  });

  /** A scene with a loaded vampire and nobody in view. */
  const warmed = () => {
    const calls: { night: boolean; keys: string[] }[] = [], proto = FangScene.prototype as any; let rt: unknown = null;
    const self: any = Object.assign(Object.create(proto), {
      pooled: (m: unknown) => m, nvLift: { uNvLift: { value: 0 } }, ownU: { uOwnFloor: { value: 1 } }, owned: [], warmProbes: [], warmDraws: new Set(), look: new THREE.Vector3(5, 0, 6),
      vampires: [{ model: skinned().root, seen: false, own: false }], status: "loading", casters: 0, nightRT: null, disposed: false, drag: { started: 0, start() { this.started++; } }, camera: new THREE.PerspectiveCamera(), scene: new THREE.Scene(),
      renderer: { initTexture() {}, getRenderTarget: () => rt, setRenderTarget: (t: unknown) => { rt = t; },
        compileAsync: (o: THREE.Object3D) => { const keys: string[] = []; o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh) { expect((m as THREE.SkinnedMesh).isSkinnedMesh).toBe(true); keys.push((m.material as THREE.Material).customProgramCacheKey()); } }); calls.push({ night: rt !== null, keys }); return Promise.resolve(); } },
    });
    return { self, calls };
  };
  it("a person's page builds the vampire's programs once, before anybody sees one, and draws it once far under the ground", async () => {
    const { self, calls } = warmed();
    self.warmVampires(0); self.warmVampires(0);
    expect(calls).toHaveLength(1); expect(calls[0].night).toBe(false); expect(calls[0].keys[0]).toMatch(/fang-scorch.*fang-nvfloor/);
    expect(self.scene.children).toHaveLength(0); // not before its programs are there
    await new Promise((r) => setTimeout(r, 0));
    const [o] = self.scene.children as THREE.Object3D[]; expect(o.position.y).toBe(-50); expect(self.casters).toBe(1);
    self.warmVampires(0); expect(self.scene.children).toHaveLength(1); // no shadow pass has drawn it yet
    (o.children[0] as any).onAfterShadow(); self.warmVampires(0); expect(self.scene.children).toHaveLength(0);
    expect(self.drag.started).toBe(0); self.status = "ready"; self.warmVampires(0); expect(self.drag.started).toBe(1); // the drag poses after the load
  });
  it("a vampire's page also builds its own look and the hidden one, for night vision's target too", () => {
    const { self, calls } = warmed(); self.warmVampires(1); self.warmVampires(1);
    expect(calls.map((c) => [c.night, c.keys.length])).toEqual([[false, 1], [true, 1], [false, 3], [true, 3]]);
    expect(new Set(calls[2].keys).size).toBe(3); expect(calls[2].keys.some((k) => k.startsWith("fang-hide"))).toBe(true);
    expect(self.renderer.getRenderTarget()).toBeNull();
  });
  it("the nests' programs are built at the second frame, once per material, then all of them are drawn in one picture", async () => {
    for (const side of [0, 1]) {
      const { self, calls } = warmed(), mats = [1, 2].map((n) => { const m = new THREE.MeshStandardMaterial(); m.customProgramCacheKey = () => `nest${n}`; return m; });
      const root = new THREE.Group(), geo = new THREE.BoxGeometry(); root.name = "nests"; self.scene.add(root); self.vampires = []; self.nestWarm = "no";
      self.renderer.compileAsync = (o: THREE.Object3D) => { calls.push({ night: self.renderer.getRenderTarget() !== null, keys: o.children.map((c) => { expect(c.receiveShadow).toBe(true); return ((c as THREE.Mesh).material as THREE.Material).customProgramCacheKey(); }) }); return Promise.resolve(); };
      const parts = [0, 1, 0, 1].map((i) => { const m = new THREE.Mesh(geo, mats[i]); m.receiveShadow = true; root.add(m); return m; });
      const caster = new THREE.Mesh(geo, new THREE.MeshBasicMaterial()); caster.userData.caster = true; root.add(caster);
      const frame = () => { self.warmVampires(side); self.warmNests(); return parts.map((m) => m.frustumCulled); }, near = [true, true, true, true];
      self.tex = { pending: 1 }; self.frameNo = 1;
      frame(); expect(calls).toHaveLength(0); self.frameNo = 2; // the first frame's lights are not the match's yet: programs built then are built again
      expect(frame()).toEqual(near); frame();
      expect(calls).toEqual((side ? [false, true] : [false]).map((night) => ({ night, keys: ["nest1", "nest2"] }))); // night vision's target on a vampire's page only
      await new Promise((r) => setTimeout(r, 0));
      expect(frame()).toEqual(near); self.status = "ready"; expect(frame()).toEqual(near); // not before the trees and the textures are in
      self.tex.pending = 0; expect(frame()).toEqual([false, false, false, false]); expect(caster.frustumCulled).toBe(true);
      expect(frame()).toEqual(near); expect(frame()).toEqual(near); // one picture, never again
      expect(calls).toHaveLength(side ? 2 : 1); expect(root.children).toHaveLength(5);
    }
    expect(readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8") as string).toMatch(/this\.warmVampires\(viewer\.side\);\s+this\.warmNests\(\);/);
  });
  it("the warmed look is the drawn one: both take vampireLook, and no sight of a vampire starts a load", () => {
    const src = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8") as string;
    expect(src).toContain("bu = this.vampireLook(root, a.mats)"); expect(src).not.toContain("if (u.kind === KIND.vampire) this.drag.start()");
  });
});
