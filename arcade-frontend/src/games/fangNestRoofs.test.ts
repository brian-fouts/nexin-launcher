// Feedback 6517f251 (plan step 13): walking into a cave, the roof turns see-through so you see your character. The
// nest models are built and placed as the game does (fangNestModels), at every nest spot, and the RoofCut runs on
// them from the game camera (fangScene CAM, from the south).
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { TexCache } from "../art/fangMaterials";
import { DEN_KEEP_M, HOLLOW_ROCKS, nestParts, rand } from "../art/fangLand";
import { CUT_FADE_S, CUT_MAX, LIFT_K, RoofCut, cutawayMaterial } from "../art/fangCutaway";
import { addPools, liftDirShadow, makePools } from "../art/fangMaterials";
import { nestPlaces, type NestModel, type NestPlace } from "./fangNests";
import { mergeNest, nestCasts, nestSink, placeNest, roofPieces } from "./fangNestModels";
import { toScene } from "./fangLogic";
import { CAM } from "./fangScene";

const tex = { get: () => new THREE.Texture() } as unknown as TexCache;

/** The nests as the game builds them; `merge` (the game's way, cto FB4): each model's parts merged per material with
 *  one hidden caster (mergeNest), before it is cloned per spot. */
function build(merge = true) {
  const places = nestPlaces();
  const built = new Map<NestModel, { group: THREE.Group; shape: ReturnType<typeof nestParts> }>();
  const root = new THREE.Group();
  const cut = new RoofCut();
  const models: { p: NestPlace; g: THREE.Object3D }[] = [];
  for (const p of places) {
    let b = built.get(p.model);
    if (!b) {
      const group = new THREE.Group();
      const shape = nestParts(p.model, tex, nestSink(group, () => new THREE.MeshStandardMaterial()), rand(p.model.length * 31 + 7), true);
      if (merge) mergeNest(group, (m) => nestCasts(p.model, m));
      built.set(p.model, (b = { group, shape }));
    }
    const g = b.group.parent ? b.group.clone() : b.group;
    placeNest(g, p, b.shape, 0);
    root.add(g);
    cut.addNest(roofPieces(g, g !== b.group), 0);
    models.push({ p, g });
  }
  root.updateMatrixWorld(true);
  return { root, cut, models };
}

const camOf = (f: THREE.Vector3) => new THREE.Vector3(f.x, f.y + CAM.up, f.z + CAM.back);
/** Runs the cut with the hero at `f` for `s` seconds of 60 fps frames. */
function stand(cut: RoofCut, f: THREE.Vector3, s: number, clock: { t: number }) {
  for (let k = 0; k <= Math.ceil(s * 60); k++) cut.update(camOf(f), f, (clock.t += 1000 / 60));
}
const sleeperAt = (p: NestPlace) => { const [x, z] = toScene(p.x, p.y); return new THREE.Vector3(x, 0, z); };
const cutOf = (m: THREE.Mesh) => m.geometry.getAttribute("aCut") as THREE.BufferAttribute | undefined;
function meshes(g: THREE.Object3D) { const out: THREE.Mesh[] = []; g.traverse((c) => { if ((c as THREE.Mesh).isMesh) out.push(c as THREE.Mesh); }); return out; }
/** Vertex i is a roof vertex of mesh m. */
const isRoof = (m: THREE.Mesh, i: number) => ((m.userData.roof ?? []) as [number, number][]).some(([s, n]) => i >= s && i < s + n);

/** What stands between the game camera and points on the hero (feet + 0.3 .. 1.8 m, +-0.3 m to the sides) and is
 *  still drawn: hits on faded (aCut 1) triangles don't count. */
const HERO_PTS = [0.3, 1, 1.8].flatMap((dy) => [-0.3, 0, 0.3].map((dx) => new THREE.Vector3(dx, dy, 0)));
/** A vampire lying at its rest, any heading: its 1.8 m body within 0.9 m of the spot, 0.15-0.4 m up (art 17 B). */
const LYING_PTS = [0.15, 0.4].flatMap((dy) => [new THREE.Vector3(0, dy, 0), ...Array.from({ length: 8 }, (_, k) => new THREE.Vector3(Math.cos((k * Math.PI) / 4) * 0.9, dy, Math.sin((k * Math.PI) / 4) * 0.9))]);
function blockers(root: THREE.Object3D, f: THREE.Vector3, pts = HERO_PTS) {
  const ray = new THREE.Raycaster(), cam = camOf(f), out: string[] = [];
  for (const o of pts) {
    const dy = o.y, p = f.clone().add(o), d = p.clone().sub(cam), far = d.length() - 0.05;
    ray.set(cam, d.normalize());
    ray.far = far;
    for (const h of ray.intersectObject(root, true)) {
      const m = h.object as THREE.Mesh, a = cutOf(m), keep = (m.material as THREE.Material).userData.fangCutKeep as number | undefined;
      const pos = m.geometry.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
      const above = (i: number) => keep === undefined || v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).y - m.matrixWorld.elements[13] >= keep; // the root hollow keeps what is low
      if (a && h.face && [h.face.a, h.face.b, h.face.c].every((i) => a.getX(i) >= 0.999 && above(i))) continue;
      out.push(`${(m.parent?.userData.nest as NestPlace)?.model} ${m.userData.roof ? "roof" : "wall"} at ${dy}`);
    }
  }
  return out;
}

describe("cave roofs turn see-through over your hero (6517f251)", () => {
  it("every nest model has roof pieces, and only they can fade: walls, floors and inner shells carry none", () => {
    const { cut, models } = build(false); // the parts as nestParts makes them (the merged build runs every test below)
    expect(cut.nestCount).toBe(models.length);
    const hollow = models.find((m) => m.p.model === "hollow")!.g;
    const roofMeshes = meshes(hollow).filter((m) => m.userData.roof);
    expect(roofMeshes.length).toBe(4); // the rock pile (its shelf only), the lip lumps, the inner shell, the dark floor
    const pile = roofMeshes.find((m) => m.userData.roof[0][0] > 0)!;
    expect(pile.userData.roof.length).toBe(1); // HOLLOW_ROCKS[3], the shelf, not the side and back rocks
    expect(pile.geometry.attributes.position.count / HOLLOW_ROCKS.length).toBe(pile.userData.roof[0][1]);
    // art 16: every dark inner shell goes with its roof (the Hollow's black hole, the Crypt's dark walls, the root
    // hollow's floating arc); the Hollow's lit rock floor and the side and back rocks stay
    for (const { g } of models) for (const m of meshes(g)) if ((m.material as THREE.Material).side === THREE.BackSide) expect(m.userData.roof).toEqual([[0, m.geometry.attributes.position.count]]);
  });

  it("without the cut, the roof hides a hero at the sleeper's place in every model (the owner's report)", () => {
    const { root, models } = build();
    for (const model of ["hollow", "crypt", "deepwood"] as const) {
      const f = sleeperAt(models.find((m) => m.p.model === model)!.p);
      expect(blockers(root, f).some((b) => b.includes("roof")), model).toBe(true);
    }
  });

  it("inside each nest, from the mouth to the sleeper, nothing drawn stands between the camera and your hero", () => {
    const { root, cut, models } = build();
    const clock = { t: 1000 };
    for (const { p } of models) {
      const s = sleeperAt(p);
      for (let dz = 0; dz <= 4; dz += 1) { // the way in runs south (scene +z) to the sleeper's place
        const f = s.clone().add(new THREE.Vector3(0, 0, dz));
        stand(cut, f, CUT_FADE_S + 0.05, clock);
        expect(blockers(root, f), `${p.area} ${p.kind} ${dz} m in front of the sleeper`).toEqual([]);
      }
    }
  });

  it("only the nest you are in fades; walls stay; the roof comes back when you leave", () => {
    const { cut, models } = build();
    const clock = { t: 1000 };
    const caves = models.filter((m) => m.p.model === "hollow");
    expect(caves.length).toBeGreaterThan(1);
    const [inA, other] = caves;
    stand(cut, sleeperAt(inA.p), CUT_FADE_S + 0.05, clock);
    const cutVerts = (g: THREE.Object3D, roof: boolean) => meshes(g).flatMap((m) => { const a = cutOf(m); if (!a) return []; const v: number[] = []; for (let i = 0; i < a.count; i++) if (isRoof(m, i) === roof) v.push(a.getX(i)); return v; });
    const pile = meshes(inA.g).find((m) => m.userData.roof?.[0][0] > 0)!, [s0, n0] = pile.userData.roof[0];
    for (let i = s0; i < s0 + n0; i++) expect(cutOf(pile)!.getX(i)).toBe(1); // the shelf over you: gone
    expect(cutVerts(inA.g, true).every((v) => v === 0 || v === 1)).toBe(true); // at rest: gone or solid, no dither
    expect(cutVerts(inA.g, false).every((v) => v === 0)).toBe(true); // side and back rocks: solid
    expect(cutVerts(other.g, true).every((v) => v === 0)).toBe(true); // the other cave: untouched (own geometry)
    const [vx, vz] = toScene(91, 64.5); // walked out, to the storehouse
    stand(cut, new THREE.Vector3(vx, 0, vz), CUT_FADE_S + 0.05, clock);
    for (const { g } of models) expect(cutVerts(g, true).every((v) => v === 0)).toBe(true);
  });

  it("standing outside next to a nest (beside or behind it) cuts nothing", () => {
    const { cut, models } = build();
    const clock = { t: 1000 };
    let tried = 0;
    for (const { p } of models.filter((m) => m.p.model !== "deepwood")) {
      for (const d of [new THREE.Vector3(9, 0, 0), new THREE.Vector3(-9, 0, 0), new THREE.Vector3(0, 0, -9)]) {
        const f = sleeperAt(p).add(d);
        if (models.some((o) => o.p !== p && sleeperAt(o.p).distanceTo(f) < 12)) continue; // that's the next nest
        stand(cut, f, CUT_FADE_S + 0.05, clock);
        expect(cut.cut, `${p.kind} at ${d.toArray()}`).toBe(0);
        tried++;
      }
    }
    expect(tried).toBeGreaterThanOrEqual(8);
  });

  it("fades over 0.25 s (no pop), the program never changes, and the roofs still cast (the shade stays)", () => {
    const { cut, models } = build();
    const crypt = models.find((m) => m.p.model === "crypt")!.g;
    const roof = meshes(crypt).find((m) => m.userData.roof)!;
    const key = roof.material as THREE.Material, before = key.customProgramCacheKey();
    expect(before).toContain("|fang-cut"); // compiled with the scene at the load gate: no swap later
    const clock = { t: 1000 }, f = sleeperAt(models.find((m) => m.p.model === "crypt")!.p);
    const a = cutOf(roof)!, [s] = roof.userData.roof[1]; // a roof half
    stand(cut, f, 0.1, clock);
    expect(a.getX(s)).toBeGreaterThan(0);
    expect(a.getX(s)).toBeLessThan(1);
    stand(cut, f, CUT_FADE_S, clock);
    expect(a.getX(s)).toBe(1);
    expect(key.customProgramCacheKey()).toBe(before);
    expect(roof.customDepthMaterial).toBeUndefined(); // the shadow pass uses three's own depth material: never cut
  });

  it("art 16: inside a cut nest the sun's / moon's shadow is lifted on a soft disc over the nest, fading with the roof", () => {
    const { cut, models } = build();
    const clock = { t: 1000 };
    expect(cut.lift()).toBeNull();
    for (const { p } of models) {
      const f = sleeperAt(p);
      stand(cut, f, 0.1, clock);
      const mid = cut.lift()!;
      expect(mid.v).toBeGreaterThan(0); // fades in with the roof: no pop
      expect(mid.v).toBeLessThan(1);
      stand(cut, f, CUT_FADE_S, clock);
      const l = cut.lift()!;
      expect(l.v).toBe(1);
      expect(Math.hypot(f.x - l.x, f.z - l.z)).toBeLessThan(l.r * 0.6); // the sleeper's place gets the full lift
      const [vx, vz] = toScene(91, 64.5);
      stand(cut, new THREE.Vector3(vx, 0, vz), CUT_FADE_S + 0.05, clock);
      expect(cut.lift()).toBeNull();
    }
    expect(LIFT_K).toBeGreaterThanOrEqual(0.6);
  });
  it("art 16: the lift patches the directional light's shadow in three's lights chunk, once, and the pool materials carry it", () => {
    const a = THREE.ShaderChunk.lights_fragment_begin, b = liftDirShadow(a);
    expect(b).not.toBe(a);
    expect(b.match(/mix\( getShadow\(/g)?.length).toBe(1);
    expect(b.indexOf("fangLiftK")).toBeGreaterThan(b.indexOf("directionalLightShadow = directionalLightShadows"));
    const pools = makePools(), m = addPools(cutawayMaterial(new THREE.MeshStandardMaterial()), pools) as THREE.MeshStandardMaterial;
    const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} as Record<string, unknown> };
    m.onBeforeCompile(shader as any, {} as any);
    expect(shader.fragmentShader).toContain("float fangLiftK = fangLiftAt(");
    expect(shader.uniforms.gLift).toBe(pools.gLift);
  });
  it("art 16: the root hollow keeps its root stubs and trunk's low end; the stubs ring the den, the way in open", () => {
    const { cut, models } = build();
    const dw = models.find((m) => m.p.model === "deepwood")!;
    const bark = meshes(dw.g).filter((m) => m.userData.roof && (m.material as THREE.Material).userData.fangCutKeep === DEN_KEEP_M);
    expect(bark.length).toBe(2); // trunk + roots (bark, merged: cto FB4) and the plate (earth)
    expect(bark.flatMap((m) => m.userData.roof).length).toBe(3); // still trunk, plate and roots, faded as one nest
    expect(DEN_KEEP_M).toBeLessThanOrEqual(1.6);
    const s = sleeperAt(dw.p), clock = { t: 1000 };
    stand(cut, s, CUT_FADE_S + 0.05, clock);
    // what stays drawn: below DEN_KEEP_M within 3 m of the sleeper, in at least 6 directions, none to the south (the way in)
    const dirs = new Set<number>();
    const v = new THREE.Vector3();
    for (const m of bark) {
      const pos = m.geometry.attributes.position as THREE.BufferAttribute, a = cutOf(m)!;
      // every roof span (merged per material: trunk and roots share one mesh, cto FB4); the plate's mesh also carries
      // the root mound outside its span (never cut, section 19)
      for (const [s0, n] of m.userData.roof as [number, number][]) for (let i = s0; i < s0 + n; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        expect(a.getX(i)).toBe(CUT_MAX);
        if (v.y > DEN_KEEP_M || Math.hypot(v.x - s.x, v.z - s.z) > 3) continue;
        const ang = Math.atan2(v.z - s.z, v.x - s.x);
        dirs.add(Math.round((ang / Math.PI) * 6));
      }
    }
    expect(dirs.size).toBeGreaterThanOrEqual(6);
    expect(dirs.has(3)).toBe(false); // scene +z is south: the way in stays open
    const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} as Record<string, unknown> };
    const mat = bark[0].material as THREE.Material;
    mat.onBeforeCompile(shader as any, {} as any);
    expect(shader.vertexShader).toContain("vFangCutY = (modelMatrix * vec4(transformed, 1.0)).y - modelMatrix[3].y;");
    expect(shader.fragmentShader).toContain(`step(${DEN_KEEP_M.toFixed(2)}, vFangCutY)`);
    expect(mat.customProgramCacheKey()).toContain(`|fang-cut-keep${DEN_KEEP_M}`);
  });
  it("art 17 B: your vampire resting under the Hollow's boulder (and in every nest) is in full view once the roof is cut", () => {
    const { root, cut, models } = build();
    const clock = { t: 1000 };
    for (const { p } of models) {
      const s = sleeperAt(p);
      if (p.model === "hollow") expect(blockers(root, s, LYING_PTS).some((b) => b.includes("roof")), "the audit case: hidden without the cut").toBe(true);
      stand(cut, s, CUT_FADE_S + 0.05, clock);
      expect(blockers(root, s, LYING_PTS), `${p.area} ${p.kind}`).toEqual([]);
    }
  });
});

