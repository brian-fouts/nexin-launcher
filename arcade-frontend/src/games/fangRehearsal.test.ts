// Of Fire and Fang (cto R4; owner 2026-12-31, feedback 6660c761): every shader program is there before the match starts, and
// there are few of them. A figure's looks are one program (art/fangBodyShader), and the scene draws one of everything behind
// the loading screen (fangRehearsal). The whole of it, in a browser: scripts/fang-firsts.mjs.
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { dyeMaterials } from "../art/characterDye";
import { TEXEL, withLook } from "../art/fangBodyShader";
import { drainedMaterial } from "../art/fangBodies";
import { POINTS_IF, addPools, makePools, torchShadows } from "../art/fangMaterials";
import { leavingMaterial } from "./fangLeave";
import { ownFloorMaterial } from "./fangOwnFloor";
import { FangScene, figureMaterial, hideMaterial } from "./fangScene";
import { Rehearsal, cast, programKey } from "./fangRehearsal";
// @ts-ignore node:fs (vitest only; the app has no @types/node)
import { readFileSync } from "node:fs";

const scene = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8") as string;
const compiled = (m: THREE.Material) => {
  const sh = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} as Record<string, { value: any }> };
  m.onBeforeCompile(sh as any, {} as any);
  return sh;
};
const maps = (m: THREE.Material) => { const s = m as THREE.MeshStandardMaterial; return [s.map, s.normalMap, s.roughnessMap, s.metalnessMap, s.emissiveMap].map((t) => (t ? t.channel : -1)).join() + (s.alphaTest > 0); };

describe("a figure's looks are one shader program", () => {
  const make = (name: string, dye = false) => {
    let m: THREE.Material = new THREE.MeshStandardMaterial({ name, map: new THREE.Texture() });
    if (dye) { const mesh = new THREE.Mesh(new THREE.BoxGeometry(), m); dyeMaterials(mesh, "#aa3322"); m = mesh.material as THREE.Material; }
    return addPools(figureMaterial(m), pools);
  };
  const pools = makePools();
  torchShadows(pools, true);
  const drain = { uDrain: { value: 0.5 } }, own = { uOwnFloor: { value: 2 } }, leave = { uLeave: { value: 0.3 } }, hide = { uHide: { value: 1 }, uDark: { value: 0.5 }, uRim: { value: 0.1 } };

  it("dyed or not, whoever wears it, and in every look: the same source and the same key", () => {
    const hero = make("fang-hero", true), worker = make("fang-worker");
    expect(hero.userData.uDye).toBeTruthy(); expect(worker.userData.uDye).toBeFalsy();
    const all = [hero, worker, drainedMaterial(hero, drain), ownFloorMaterial(hero, own), hideMaterial(ownFloorMaterial(worker, own), hide), leavingMaterial(drainedMaterial(worker, drain), leave)];
    const a = compiled(hero);
    for (const m of all) {
      const b = compiled(m);
      expect(b.fragmentShader).toBe(a.fragmentShader); expect(b.vertexShader).toBe(a.vertexShader);
      expect(m.customProgramCacheKey()).toBe(hero.customProgramCacheKey()); expect(maps(m)).toBe(maps(hero));
    }
    for (const u of ["uDye", "uDyeRect", "uLeave", "uScorch", "uNvLift", "uOwnFloor", "uHide", "uDrain"]) expect(a.fragmentShader.split(new RegExp(`uniform \\w+ ${u};`)).length, u).toBe(2);
  });
  it("a look is its own values; the rest stay at the ones that change nothing", () => {
    const hero = make("fang-hero", true), both = compiled(drainedMaterial(ownFloorMaterial(hero, own), drain)).uniforms, plain = compiled(hero).uniforms;
    expect(both.uDrain).toBe(drain.uDrain); expect(both.uOwnFloor).toBe(own.uOwnFloor); // the very objects: a change shows at once
    expect([plain.uDrain, plain.uOwnFloor, plain.uLeave, plain.uScorch, plain.uNvLift, plain.uHide].map((u) => u.value)).toEqual([0, 1, 0, 0, 0, 0]);
    expect(plain.uDye).toBe(hero.userData.uDye);
    const none = compiled(make("deer")).uniforms.uDyeRect.value; expect(none.x).toBeGreaterThan(1); // no texel lies there
  });
  it("maps it lacks are one texel that changes nothing", () => {
    expect([...(TEXEL.normal.image.data as Float32Array)]).toEqual([0.5, 0.5, 1, 1]); // straight up, to the last bit
    expect([...(TEXEL.one.image.data as Float32Array)]).toEqual([1, 1, 1, 1]); expect([...(TEXEL.dark.image.data as Float32Array)]).toEqual([0, 0, 0, 1]);
  });
  it("a material with a shader change of its own is left alone, and has no shared looks", () => {
    const m = new THREE.MeshStandardMaterial(); m.onBeforeCompile = () => {};
    figureMaterial(m); expect(m.userData.fangBody).toBeUndefined(); expect(withLook(m, drain)).toBeNull();
  });
  it("in a match the pools stand for the point lights: their part of the shader is left out", () => {
    expect(THREE.ShaderChunk.lights_fragment_begin.split(POINTS_IF)).toHaveLength(2); // three's own line, once
    expect(compiled(make("fang-worker")).fragmentShader).toContain(`${POINTS_IF} && ! defined( FANG_LS )`);
  });
});

describe("the rehearsal: one of everything is drawn before the match starts", () => {
  const mat = () => new THREE.MeshStandardMaterial(), geo = new THREE.BoxGeometry();
  it("takes one object of each kind, hidden ones too, and tells apart what needs a program of its own", () => {
    const a = mat(), root = new THREE.Group(), hidden = new THREE.Group();
    const same = [new THREE.Mesh(geo, a), new THREE.Mesh(geo, a)], many = new THREE.InstancedMesh(geo, a, 4), lit = new THREE.Mesh(geo, a), other = new THREE.Mesh(geo, mat());
    lit.receiveShadow = true; hidden.visible = false; hidden.add(other); root.add(...same, many, lit, hidden);
    expect(cast([root])).toEqual([same[0], many, lit, other]);
    expect(cast([], [root])).toEqual([same[0], many, lit]); // of `shown` only what a match shows
    expect(programKey(same[0])).toBe(programKey(same[1]));
  });

  const stageOf = (parallel: boolean) => {
    const drawn: { o: THREE.Object3D; visible: boolean; culled: boolean; count?: number; lights: boolean; shadows: boolean }[] = [], asked: THREE.Object3D[][] = [];
    let built = () => {};
    const renderer: any = { extensions: { has: () => parallel }, shadowMap: { needsUpdate: false },
      compileAsync: (s: THREE.Scene) => { asked.push([...s.children]); return new Promise<void>((r) => { built = r; }); },
      render: (s: THREE.Scene) => { const [l, o] = s.children as any[]; drawn.push({ o, visible: o.visible, culled: o.frustumCulled, count: o.count, lights: l.name === "lights", shadows: renderer.shadowMap.needsUpdate }); renderer.shadowMap.needsUpdate = false; } };
    const world = new THREE.Scene(), home = new THREE.Group(), lights = new THREE.Group(); lights.name = "lights"; world.add(home, lights);
    const one = new THREE.Mesh(geo, mat()), none = new THREE.InstancedMesh(geo, mat(), 3); one.visible = false; none.count = 0; home.add(one, none);
    return { r: new Rehearsal([one, none], lights, world), renderer, drawn, asked, built: () => built(), one, none, home, world, lights };
  };
  it("draws each once, seen, in the picture and the shadow pass, and gives it back as it was", () => {
    const t = stageOf(false), cam = new THREE.PerspectiveCamera();
    expect(t.r.step(t.renderer, cam, 0, 1000, () => 0)).toBe(true);
    expect(t.asked).toHaveLength(0); // no side by side building here: asked together they would be one standstill
    expect(t.drawn).toEqual([{ o: t.one, visible: true, culled: false, count: 1, lights: true, shadows: true }, { o: t.none, visible: true, culled: false, count: 1, lights: true, shadows: true }]);
    expect([t.one.visible, t.one.frustumCulled, t.none.count, t.one.parent, t.lights.parent]).toEqual([false, true, 0, t.home, t.world]);
  });
  it("one at a time when each takes long, so the loading screen goes on", () => {
    const t = stageOf(false); let clock = 0; const slow = () => (clock += 100);
    expect(t.r.step(t.renderer, new THREE.PerspectiveCamera(), 0, 24, slow)).toBe(false); expect(t.drawn).toHaveLength(1);
    expect(t.r.step(t.renderer, new THREE.PerspectiveCamera(), 16, 24, slow)).toBe(true); expect(t.drawn).toHaveLength(2);
  });
  it("where the browser builds side by side: all asked for first, drawn when they are there, or after the longest wait", async () => {
    for (const late of [false, true]) {
      const t = stageOf(true), cam = new THREE.PerspectiveCamera();
      expect(t.r.step(t.renderer, cam, 0)).toBe(false); expect(t.asked).toEqual([[t.lights, t.one, t.none]]); expect(t.drawn).toHaveLength(0);
      expect(t.r.step(t.renderer, cam, 100)).toBe(false);
      if (!late) { t.built(); await Promise.resolve(); await Promise.resolve(); }
      expect(t.r.step(t.renderer, cam, late ? 31_000 : 200)).toBe(true); expect(t.asked).toHaveLength(1);
    }
  });
  it("something it can't draw never holds the match up", () => {
    const log = console.error; console.error = () => {};
    try {
      let closed = 0;
      const self: any = Object.assign(Object.create(FangScene.prototype), { status: "loading", frameNo: 5, casters: 0, village: { rehearsed: () => { closed++; } },
        renderer: { getViewport: (v: unknown) => v, setViewport() {}, getRenderTarget: () => null, setRenderTarget() {} }, rehearsal: { step: () => { throw new Error("lost"); } } });
      self.rehearse(0); expect(self.status).toBe("ready"); expect(closed).toBe(1);
    } finally { console.error = log; }
  });
  it("the scene is loading until it is through, draws nothing before, and uses one way of drawing per side", () => {
    expect(scene.match(/this\.status = "ready"/g)).toHaveLength(1); // rehearse() alone says so
    expect(scene).toMatch(/if \(this\.status !== "ready"\) \{ this\.rehearse\(viewer\.side\); if \(\(this\.status as string\) !== "ready"\) return; \}/);
    expect(scene).toContain("if (look.grade <= 0.01 && viewer.side !== VAMPIRES)"); // a vampire's page: night vision's target by day too
    expect(scene).toContain("shadowMap.type = THREE.PCFShadowMap;"); // PCFSoft is swapped for it at the first shadow pass, and everything is built twice
    expect(scene).not.toContain("compileAsync"); // no look has a warm-up of its own any more
  });
});
