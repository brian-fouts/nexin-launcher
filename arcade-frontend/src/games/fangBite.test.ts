// Of Fire and Fang 12.7 (owner e0169739): the bite stain on a body in the match (fangBite.ts): on the neck bone of the
// victim's model, grown while a vampire feeds on it, full when drained, then dried; it stays on the lying and sinking
// body. No per-frame allocation.
import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import BITES from "../art/fangBiteStain.json";
import { BITE, BITE_GROUND } from "../art/fangBodies";
import { FEED_NEAR, FEED_S, bodyGeometries, fedAt, makeBite, stepBite } from "./fangBite";
import { neckStain } from "../art/fangBodies";
import { KIND, MODELS, STATE } from "./fangLogic";
// @ts-ignore node:fs (vitest only; the app has no @types/node)
import { readFileSync } from "node:fs";

const made = vi.hoisted(() => ({ n: 0, counting: false }));
vi.mock("three", async (importOriginal) => {
  const T = await importOriginal<typeof import("three")>();
  const counted = <C extends new (...a: any[]) => object>(Base: C) => class extends Base {
    constructor(...a: any[]) { super(...a); if (made.counting) made.n++; }
  };
  return { ...T, Vector3: counted(T.Vector3), Quaternion: counted(T.Quaternion), Matrix4: counted(T.Matrix4), Color: counted(T.Color) };
});

/** a body of `model` with its neck bone named as the artist's entry names it */
function body(model: string) {
  const e = (BITES as Record<string, { neck: string }>)[model];
  const root = new THREE.Group(), hips = new THREE.Bone(), neck = new THREE.Bone();
  hips.name = "mixamorigHips"; neck.name = THREE.PropertyBinding.sanitizeNodeName(e.neck);
  root.add(hips); hips.add(neck);
  return { root, neck };
}
const mat = (m: THREE.Mesh) => m.material as THREE.MeshStandardMaterial;

describe("12.7 in the match: the bite strip on the body", () => {
  it("every victim model the match draws has a strip, on its neck bone, hidden until fed on", () => {
    for (const m of MODELS.filter((x) => x !== "fang-vampire")) {
      const { root, neck } = body(m), b = makeBite(m, root, null);
      expect(b, m).not.toBeNull();
      expect(b!.mesh.parent).toBe(neck);
      expect(b!.mesh.visible).toBe(false);
    }
    expect(makeBite("fang-vampire", new THREE.Group(), null)).toBeNull(); // no entry: the old blob
    expect(makeBite("fang-worker", new THREE.Group(), null)).toBeNull(); // no neck bone: the old blob
  });

  it("grows over one feed (fang_vampire FEED: human 4 s, deer 3 s) from nothing, full when drained, then dries over BITE.dryS", () => {
    const { root } = body("fang-worker"), b = makeBite("fang-worker", root, null)!;
    stepBite(b, KIND.villager, STATE.dead, false, 1 / 60);
    expect(b.mesh.visible).toBe(false); // dead, never fed: none
    for (let t = 0; t < FEED_S.human / 2 - 1e-9; t += 1 / 60) stepBite(b, KIND.villager, STATE.dead, true, 1 / 60);
    expect(b.growth).toBeCloseTo(0.5, 1);
    expect(b.mesh.visible).toBe(true);
    expect(mat(b.mesh).alphaTest).toBeCloseTo(0.5, 1);
    expect(mat(b.mesh).roughness).toBeCloseTo(BITE.wet); // wet while he feeds
    for (let t = 0; t < FEED_S.human; t += 1 / 60) stepBite(b, KIND.villager, STATE.dead, true, 1 / 60);
    expect(b.growth).toBe(1);
    for (let t = 0; t < BITE.dryS / 2; t += 1 / 60) stepBite(b, KIND.villager, STATE.drained, false, 1 / 60);
    expect((mat(b.mesh).userData.dry as { value: number }).value).toBeCloseTo(0.5, 1);
    for (let t = 0; t < BITE.dryS; t += 1 / 60) stepBite(b, KIND.villager, STATE.sinkingDrained, false, 1 / 60);
    expect(b.mesh.visible).toBe(true); // kept as it sinks
    expect((mat(b.mesh).userData.dry as { value: number }).value).toBe(1);
    expect(mat(b.mesh).roughness).toBeCloseTo(BITE.dry);
    const d = body("red-deer-hind"), h = makeBite("red-deer-hind", d.root, null)!;
    for (let t = 0; t < FEED_S.animal - 1e-9; t += 1 / 60) stepBite(h, KIND.hind, STATE.dead, true, 1 / 60);
    expect(h.growth).toBeCloseTo(1, 1);
  });

  it("a body first seen drained (fed on out of sight) shows the full, dried bite; a feed cut short keeps what grew", () => {
    const { root } = body("fang-soldier"), b = makeBite("fang-soldier", root, null)!;
    stepBite(b, KIND.soldier, STATE.drained, false, 1 / 60);
    expect(b.growth).toBe(1);
    expect((mat(b.mesh).userData.dry as { value: number }).value).toBe(1);
    const c = makeBite("fang-soldier", body("fang-soldier").root, null)!;
    for (let t = 0; t < 1; t += 1 / 60) stepBite(c, KIND.soldier, STATE.dead, true, 1 / 60);
    const g = c.growth;
    for (let t = 0; t < 3; t += 1 / 60) stepBite(c, KIND.soldier, STATE.dead, false, 1 / 60);
    expect(c.growth).toBe(g);
    expect(c.mesh.visible).toBe(true);
  });

  it("fed: a feeding vampire within FEED_NEAR of the body", () => {
    const f = new Float32Array([10, 10, 30, 4]);
    expect(fedAt(f, 2, 10 + FEED_NEAR - 0.01, 10)).toBe(true);
    expect(fedAt(f, 2, 10 + FEED_NEAR + 0.01, 10)).toBe(false);
    expect(fedAt(f, 1, 30, 4)).toBe(false); // only the first n
  });

  it("the ground stain (humans): laid flat on the ground under the neck when the bite first shows, then left there", () => {
    for (const m of MODELS.filter((x) => x !== "fang-vampire")) {
      const e = (BITES as Record<string, { ground?: number[] }>)[m], { root } = body(m), b = makeBite(m, root, null)!;
      expect(!!b.ground, m).toBe(!!e.ground); // the deer have none
    }
    const { root, neck } = body("fang-worker");
    root.position.set(3, 1.2, -2); root.rotation.y = 0.9; root.scale.setScalar(0.012); // a lying body on a hill, scaled
    neck.position.set(10, 40, 5); neck.rotation.set(1.2, 0.3, -0.4);
    const b = makeBite("fang-worker", root, null)!;
    expect(b.ground!.parent).toBe(root);
    stepBite(b, KIND.villager, STATE.dead, false, 1 / 60);
    expect(b.laid).toBe(false); expect(b.ground!.visible).toBe(false);
    stepBite(b, KIND.villager, STATE.dead, true, 1 / 60);
    expect(b.laid).toBe(true); expect(b.ground!.visible).toBe(true);
    const at = b.ground!.getWorldPosition(new THREE.Vector3());
    expect(at.y).toBeCloseTo(1.2 + BITE_GROUND.lift, 6);
    expect(b.ground!.getWorldScale(new THREE.Vector3()).x).toBeCloseTo(1, 6); // world size under the scaled root
    expect(mat(b.ground!).alphaTest).toBe(mat(b.mesh).alphaTest); // grown with the strip
    expect(b.ground!.material).toBeInstanceOf(THREE.MeshBasicMaterial); // unlit: dark blood from every heading (art review of 45dc6619)
    neck.rotation.x += 1; // the body moves its neck (a twitch, the drag view's swap): the stain stays where it was laid
    for (let t = 0; t < 2; t += 1 / 60) stepBite(b, KIND.villager, STATE.dead, true, 1 / 60);
    expect(b.ground!.getWorldPosition(new THREE.Vector3()).distanceTo(at)).toBeLessThan(1e-9);
    for (let t = 0; t < BITE.dryS; t += 1 / 60) stepBite(b, KIND.villager, STATE.drained, false, 1 / 60);
    expect((mat(b.ground!).userData.dry as { value: number }).value).toBe(1);
  });

  it("a forgotten body frees its own geometries (cto: they lived in the scene's list until the match ended)", () => {
    const { root } = body("fang-worker"), bite = makeBite("fang-worker", root, null)!, stain = neckStain();
    const gs = bodyGeometries({ stain, bite });
    expect(gs).toEqual([stain.geometry, bite.mesh.geometry, bite.ground!.geometry]);
    const freed: THREE.BufferGeometry[] = [];
    gs.forEach((g) => g.addEventListener("dispose", () => freed.push(g)));
    gs.forEach((g) => g.dispose());
    expect(freed).toEqual(gs);
    expect(bodyGeometries({ stain, bite: makeBite("red-deer", body("red-deer").root, null) })).toHaveLength(2); // no ground stain
    expect(bodyGeometries(undefined)).toEqual([]);
    const src = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8") as string;
    expect(src).toMatch(/private forget\(a: Actor\) \{[^\n]*bodyGeometries\(a\.body\)\.forEach\(\(g\) => g\.dispose\(\)\)/);
    // and the bodies still lying when the match ends (destroy): every live actor's, beside its materials
    expect(src).toMatch(/destroy\(\)[^]*?for \(const a of this\.actors\.all\.values\(\)\) \{ a\.mats\.forEach\(\(m\) => m\.dispose\(\)\); bodyGeometries\(a\.body\)\.forEach\(\(g\) => g\.dispose\(\)\); \}/);
    const look = src.slice(src.indexOf("private bodyLook("), src.indexOf("const b = a.body;", src.indexOf("private bodyLook(")));
    expect(look).not.toMatch(/this\.owned\.push\((bite|stain|b\.)/); // not in the scene's list (freed twice, or held)
  });

  it("nothing allocated per frame", () => {
    const { root } = body("fang-hero"), b = makeBite("fang-hero", root, null)!, f = new Float32Array([0, 0]);
    expect(b.ground).not.toBeNull(); // the ground stain's laying frame counted too
    made.n = 0; made.counting = true;
    for (let i = 0; i < 600; i++) stepBite(b, KIND.hero, i < 300 ? STATE.dead : STATE.drained, fedAt(f, 1, 1, 1) && i < 300, 1 / 60);
    made.counting = false;
    expect(made.n).toBe(0);
  });

  it("the scene: the strip on each body, grown by the feeders found once a frame, its program warmed with the drain's", () => {
    const src = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8") as string;
    expect(src).toContain("const bite = makeBite(a.model, a.root, this.biteTex(), this.biteGroundTex());");
    expect(src).toContain("if (bite?.ground) a.mats.push(bite.ground.material as THREE.Material);");
    expect(src).toContain("b.stain.visible = !b.bite && b.swapped && b.u.uDrain.value > 0;"); // the old blob only without a strip
    expect(src).toMatch(/u\.kind === KIND\.vampire && u\.state === STATE\.feeding/);
    expect(src).toMatch(/warmDrain\(key: string[^]*?biteStain\(/);
  });
});
