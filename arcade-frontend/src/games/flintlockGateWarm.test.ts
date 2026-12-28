// L9 (docs/tech/flintlock-flags.md, cto step 8 FAIL): the flag rooms and every props pool are built inside the load
// gate, before its one compile and one hidden draw, so no shader program links after "ready" (live: 3-8 programs and
// 106-232 ms on the first frames, then a 400-570 ms stall). FlintScene runs here on a fake renderer that keys programs
// like three.js does (material x object kind: mesh / instanced / instanced+colour / points), compile() over every
// object (three r186 compiles invisible ones too), render() over what is drawn.
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { ARENA_FIXTURES } from "./flintlockArena.fixture";
import { POWER_LOOK } from "./flintlockLogic";

const { FakeRenderer } = vi.hoisted(() => {
  const programKey = (o: any, m: THREE.Material) =>
    `${m.uuid}|${o.isPoints ? "P" : o.isInstancedMesh ? (o.instanceColor ? "IC" : "I") : o.isSkinnedMesh ? "S" : "M"}`;
  const mats = (o: any): THREE.Material[] => (o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []);
  const drawable = (o: any) => o.isMesh || o.isPoints || o.isLine || o.isSprite;

  class FakeRenderer {
    static last: FakeRenderer;
    domElement = { width: 1, height: 1 };
    capabilities = { getMaxAnisotropy: () => 16 };
    programs = new Set<string>();
    info = { programs: [] as string[] };
    drawnAfterReady = new Set<string>();
    toneMapping = 0; toneMappingExposure = 1;
    constructor() { FakeRenderer.last = this; }
    setClearColor() {} setSize() {} setPixelRatio() {} dispose() {} initTexture() {}
    private link(k: string) { this.programs.add(k); this.info.programs = [...this.programs]; }
    compile(scene: THREE.Object3D) {
      scene.traverse((o: any) => { if (drawable(o)) for (const m of mats(o)) this.link(programKey(o, m)); });
    }
    compileAsync(scene: THREE.Object3D) { this.compile(scene); return Promise.resolve(); }
    render(scene: THREE.Object3D) {
      scene.traverseVisible((o: any) => {
        if (!drawable(o) || (o.isInstancedMesh && o.count === 0)) return;
        for (const m of mats(o)) { this.link(programKey(o, m)); this.drawnAfterReady.add(o.name); }
      });
    }
  }
  return { FakeRenderer };
});

vi.mock("three", async (orig) => {
  const T = await orig<typeof import("three")>();
  class TextureLoader { loadAsync() { return Promise.resolve(new T.Texture()); } }
  class FileLoader {
    setResponseType() { return this; }
    loadAsync(url: string) { // the kit GLBs and the brazier, from disk
      const kit = /models\/castle\/([\w-]+)\.glb/.exec(url);
      const b: Uint8Array = readFileSync(new URL(kit ? `../../public/models/castle/${kit[1]}.glb` : "../../public/art-textures/flintlock/brazier.glb", import.meta.url));
      return Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
    }
  }
  return { ...T, WebGLRenderer: FakeRenderer, TextureLoader, FileLoader };
});
vi.mock("three/examples/jsm/loaders/GLTFLoader.js", async () => {
  const T = await import("three");
  return { GLTFLoader: class { loadAsync() {
    const scene = new T.Group();
    scene.add(new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ map: new T.Texture() })));
    return Promise.resolve({ scene });
  } } };
});
vi.mock("./flintlockAssets", async (orig) => {
  const T = await import("three");
  return { ...(await orig<object>()), loadTex: () => Promise.resolve(new T.Texture()),
    kitPiece: () => Promise.resolve(new T.PlaneGeometry(0.5, 0.87, 4, 6).translate(0.25, 0.43, 0)) };
});
// the Gunners have their own warm-up (flintlockSceneWarm.test.ts); here they never load, so only the arena and props draw
vi.mock("./flintlockGunner", async (orig) => ({ ...(await orig<object>()), loadGunnerArt: () => new Promise(() => {}) }));

const { FlintScene } = await import("./flintlockScene");

async function readyScene(arena: "Quarry" | "Old Fort") {
  const scene = new FlintScene();
  const r = FakeRenderer.last;
  scene.arena(ARENA_FIXTURES[arena] as any);
  for (let i = 0; i < 400 && (scene as any).arenaState !== "ready"; i++) await new Promise((f) => setTimeout(f, 0));
  expect((scene as any).arenaState).toBe("ready");
  return { scene, r };
}

describe.each(["Quarry", "Old Fort"] as const)("L9 %s: everything compiles inside the load gate", (arena) => {
  it("no program links from ready through frame 60 of a match with fire, a blast, tar, a flag pickup and a locked flag", async () => {
    const { scene, r } = await readyScene(arena);
    const atReady = r.info.programs.length;
    expect(atReady).toBeGreaterThan(5);
    r.drawnAfterReady.clear();
    const T = ARENA_FIXTURES[arena].tile, cx = 10 * T, cy = 10 * T, k = Object.keys(POWER_LOOK)[0];
    let now = 1000;
    for (let f = 1; f <= 60; f++) {
      now += 1000 / 60;
      const pickup = f >= 30; // frame 30: a Gunner picks up the enemy flag
      const players = [{ id: "a", tm: 0, x: cx, y: cy, a: 0, moving: true, jz: 0, firing: true, carry: pickup ? 1 : -1, shield: 0, buffs: [] }];
      const g = {
        pr: [[f, cx + f * 9, cy, 40, 2600, 0, 0, "ball"], [f + 100, cx, cy + f * 9, 40, 0, 650, 0, "pellet"],
          [f + 200, cx - f * 5, cy, 60, -300, 0, 50, "tar"], [f + 300, cx, cy - f * 5, 60, 0, -300, 50, "shell"]],
        br: [[cx + 80, cy]], kg: [{ x: cx - 80, y: cy }], m: [{ r: [cx, cy + 120, 80, 20] }], pu: [{ k, x: cx + 40, y: cy + 40 }],
        fl: [{ tm: 0, st: "home", x: cx - 200, y: cy, ...(f >= 45 ? { lk: 5 } : {}) }, // frame 45: just captured, locked
           { tm: 1, st: pickup ? "carried" : "home", x: cx + 200, y: cy }],
      };
      if (f === 10) { scene.boom(cx, cy, 160, now); scene.puff(cx, cy); scene.blocked(cx, cy); }
      if (f === 20) scene.splat(cx + 60, cy, 50, now);
      scene.draw(now, 1 / 60, players as any, g);
    }
    for (const n of ["ff-balls", "ff-irons", "ff-pots", "ff-scorch", "ff-tar", "ff-barrels", "ff-kegs", "ff-mantlets",
      "ff-flask", "ff-liquid", "ff-cork", "ff-carried-0", "ff-locked-0", "ff-baseflag-0", "ff-banners-0"]) expect(r.drawnAfterReady, n).toContain(n);
    expect(r.info.programs.length).toBe(atReady);
    scene.destroy();
  });

  it("the fake counts a late program (the check can fail): a new material after ready links one", async () => {
    const { scene, r } = await readyScene(arena);
    const n = r.info.programs.length;
    scene.props.group.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
    scene.draw(2000, 1 / 60, [], {});
    expect(r.info.programs.length).toBe(n + 1);
    scene.destroy();
  });

  it("the Gunners' muzzle-FX pool and a spawn-grace ring exist before the compile (live: 1 late ShaderMaterial program)", async () => {
    const { scene, r } = await readyScene(arena);
    const metres = (scene as any).metres as THREE.Object3D;
    const fx: any[] = [];
    metres.traverse((o: any) => { if (o.isPoints && o.material?.isShaderMaterial) fx.push(o); });
    expect(fx.length).toBeGreaterThan(0);
    expect(scene.grace.size).toBeGreaterThan(0);
    for (const o of fx) expect(r.info.programs).toContain(`${o.material.uuid}|P`);
    scene.grace.group.traverse((o: any) => { if (o.isMesh) expect(o.visible).toBe(false); });
    scene.destroy();
  });

  it("after the gate every pool is back to empty and the carried flags hidden (the warm draw is never seen)", async () => {
    const { scene } = await readyScene(arena);
    for (const o of scene.props.pools()) {
      if ((o as THREE.InstancedMesh).isInstancedMesh) expect((o as THREE.InstancedMesh).count, o.name).toBe(0);
      else expect(o.visible, o.name).toBe(false);
    }
    scene.destroy();
  });
});
