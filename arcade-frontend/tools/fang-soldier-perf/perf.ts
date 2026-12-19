// Of Fire and Fang soldier CA8 measure (docs/art/of-fire-and-fang.md "### F2b", CA8): the B1 scene, night in the
// village, 12 soldiers (3 per weapon: bow, sword, axe, pike), half walking, half fighting, through the real FangScene
// and the game camera. Once the soldiers are drawn, 10 s of frames: window.__result = renderer.info (calls, triangles,
// textures and an estimate of their MB) and the CPU ms per frame spent in AnimationMixer.update + Skeleton.update
// (the mixer and skinning work). bench.mjs runs it in headless Chrome at a 4x CPU throttle.
import * as THREE from "three";
import { FangScene, MAP } from "../../src/games/fangScene";
import { HUMANS, KIND, STATE, WEAPON_CODE, WEAPONS, lookAt, type UnitRow } from "../../src/games/fangLogic";
import { DAY_S } from "../../src/games/fangSun";

const W = window as any;
let animMs = 0;
const timed = (proto: any, key: string) => {
  const f = proto[key];
  proto[key] = function (this: unknown, ...a: unknown[]) { const t0 = performance.now(); try { return f.apply(this, a); } finally { animMs += performance.now() - t0; } };
};
timed(THREE.AnimationMixer.prototype, "update");
timed(THREE.Skeleton.prototype, "update");

const scene = new FangScene();
document.body.append(scene.renderer.domElement);
const x0 = MAP.village.x, y0 = MAP.village.y;
const units: UnitRow[] = [];
for (let i = 0; i < 12; i++) {
  const w = WEAPONS[i % 4], row = Math.floor(i / 4);
  units.push({ uid: 100 + i, kind: KIND.soldier, code: WEAPON_CODE[w], w, x: x0 - 4.5 + (i % 4) * 3, y: y0 - 3 + row * 3, a: 0.3 * i,
    state: i % 2 ? STATE.moving : (w === "bow" ? STATE.shooting : STATE.attacking), hp: 100 });
}
const t = DAY_S + 60; // night
let last = performance.now(), frames = 0, from = -1, n = 0, ms = 0;
const loop = () => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
  scene.follow(x0, y0, frames === 0);
  scene.resize(innerWidth, innerHeight, 1);
  const a0 = animMs;
  scene.draw(now, dt, units, lookAt(t, "normal", HUMANS), { side: HUMANS });
  frames++;
  if (from < 0 && frames > 240 && scene.status === "ready") { from = now; n = 0; ms = 0; }
  if (from >= 0 && !W.__result) {
    n++; ms += animMs - a0;
    if (now - from >= 10000) {
      const info = scene.renderer.info; let texBytes = 0; const seenTex = new Set<unknown>();
      scene.scene.traverse((o: any) => { const m = o.material; for (const x of Array.isArray(m) ? m : m ? [m] : []) for (const v of Object.values(x)) { const im = (v as any)?.isTexture ? (v as any).image : null; if (im?.width && !seenTex.has(v)) { seenTex.add(v); texBytes += im.width * im.height * 4 * 1.33; } } });
      let skinned = 0; scene.scene.traverse((o: any) => { if (o.isSkinnedMesh && o.visible && /soldier/i.test(o.parent?.name + o.name + (o.parent?.parent?.name ?? ""))) skinned++; });
      let soldiers = 0; scene.scene.traverse((o: any) => { if (o.isSkinnedMesh) soldiers++; });
      W.__result = { skinnedMeshes: soldiers, frames: n, fps: +(n / ((now - from) / 1000)).toFixed(1), animMsPerFrame: +(ms / n).toFixed(3), calls: info.render.calls,
        triangles: info.render.triangles, textures: info.memory.textures, geometries: info.memory.geometries, textureMBEst: +(texBytes / 1048576).toFixed(1) };
    }
  }
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
