// Live review r1 check: every walking kind's march clip against the run it is built from (marchStretch.ts): no vertex
// torn > 0.1 heights from its bone, nothing but the legs hanging > 0.1 heights lower under the hips, and no vertex
// left below the feet while airborne. Game LODs (./.out/art, through loadCharacter) and, with FULL=1, the Menagerie's
// full models (./.out/art-full, GLTFLoader + undress's stowSpareArrow). Exits 1 on a failure.
// Usage (arcade-frontend container): npx vite-node tools/march-review/stretch-check.ts [kinds]
import * as THREE from "three";
import fs from "node:fs";
import path from "node:path";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { serveArt, stripTextures } from "./node-art";
import { loadCharacter, modelUrl } from "../../src/td/render/horde";
import { CASTLE_ROSTER } from "../../src/games/castleUnitsLogic";
import { MARCH_LOOKS, marchClip, mixamoBone, stowSpareArrow } from "../../src/games/marchClips";
import { marchStretch } from "../../src/games/marchStretch";

const g = globalThis as any; g.self ??= globalThis; g.window ??= globalThis;
const here = (p: string) => new URL(p, import.meta.url).pathname;
serveArt(here("./.out/art"));
const full = process.env.FULL === "1", LIMIT = 0.1;
let failed = false;
for (const kind of (process.argv[2] ?? "footman,raider,knight,troll,bowman,wizard").split(",")) {
  const spec = CASTLE_ROSTER[kind];
  let model: THREE.Object3D, clips: THREE.AnimationClip[], unit: number;
  if (full) {
    const buf = stripTextures(fs.readFileSync(path.join(here("./.out/art-full"), spec.model + ".glb")));
    const gl = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer, "");
    model = gl.scene; clips = gl.animations; unit = 1.8;
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model, true), h = box.max.y - box.min.y;
    model.scale.multiplyScalar(unit / h); model.position.y = -box.min.y * (unit / h); model.updateMatrixWorld(true);
  } else {
    const c = await loadCharacter("http://x" + modelUrl(spec.model), spec);
    model = c.model; clips = [...c.clips.values()]; unit = c.unit;
  }
  stowSpareArrow(model);
  const run = clips.find((c) => c.name === "run")!;
  const look = { ...MARCH_LOOKS[spec.model], ...(process.env.TRAIL ? { trail: Number(process.env.TRAIL) } : {}) };
  const march = marchClip(model, run, unit, look)!;
  const r = marchStretch(model, run, march, unit, LIMIT);
  // anything below both feet while airborne (the review's "strands to the ground", "arrow on the ground")
  const feet = ["LeftToeBase", "RightToeBase"].map((n) => mixamoBone(model, n)!);
  const meshes: THREE.SkinnedMesh[] = []; model.traverse((o) => { if ((o as any).isSkinnedMesh) meshes.push(o as any); });
  const mixer = new THREE.AnimationMixer(model); mixer.clipAction(march).play();
  const v = new THREE.Vector3(); let under = 0, underBone = "";
  for (let s = 0; s < 48; s++) {
    mixer.setTime((march.duration * s) / 48); model.updateMatrixWorld(true);
    const foot = Math.min(...feet.map((b) => b.getWorldPosition(v).y));
    if (foot < 0.08 * unit) continue;
    for (const m of meshes) {
      const w = m.geometry.attributes.skinWeight, ix = m.geometry.attributes.skinIndex;
      for (let i = 0; i < m.geometry.attributes.position.count; i += 2) {
        m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
        const d = (foot - v.y) / unit;
        if (d <= 0.05) continue;
        let best = -1, bi = 0; for (let k = 0; k < 4; k++) if (w.getComponent(i, k) > best) { best = w.getComponent(i, k); bi = ix.getComponent(i, k); }
        const bone = m.skeleton.bones[bi]?.name ?? "?";
        if (/Leg|Foot|Toe/.test(bone)) continue; // a heel swung low behind is the gait, not gear
        if (d > under) { under = d; underBone = bone; }
      }
    }
  }
  mixer.stopAllAction(); mixer.uncacheRoot(model);
  const ok = r.count === 0 && r.sag <= LIMIT && under <= LIMIT;
  if (!ok) failed = true;
  console.log(`${ok ? "PASS" : "FAIL"} ${kind}${full ? " (full)" : ""}: torn ${r.worst.toFixed(3)} h (${r.count} > ${LIMIT}), sag ${r.sag.toFixed(3)} h ${r.sagBone}, under the feet airborne ${under.toFixed(3)} h ${underBone}`);
}
process.exit(failed ? 1 : 0);
