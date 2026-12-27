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
});
