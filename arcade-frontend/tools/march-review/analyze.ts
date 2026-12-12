// Measures the walking kinds' gait clips (stride, stance share, contact phase) and the fliers' wingbeats per clip, from
// the private game LODs, with the game's own loader. Usage (arcade-frontend container): npx vite-node tools/march-review/analyze.ts
import * as THREE from "three";
import { serveArt } from "./node-art";
import { loadCharacter, modelUrl } from "../../src/td/render/horde";
import { CASTLE_ROSTER } from "../../src/games/castleUnitsLogic";
import { MARCH_LOOKS, gaitProfile, marchClip } from "../../src/games/marchClips";
import { MARCH_STRIDE } from "../../src/games/castleUnitsLogic";

serveArt(new URL("./.out/art", import.meta.url).pathname);
const kinds = (process.argv[2] ?? "footman,raider,knight,archer,troll,bowman,wizard,wyrm,drake").split(",");
for (const kind of kinds) {
  const spec = CASTLE_ROSTER[kind];
  const c = await loadCharacter("http://x" + modelUrl(spec.model), spec);
  console.log(`\n== ${kind} (${spec.model}) unit ${c.unit.toFixed(2)} clips ${[...c.clips.keys()].join(",")}`);
  if (spec.gait === "fly") {
    const fly = c.clips.get("fly")!;
    const tips: THREE.Object3D[] = [];
    c.model.traverse((o) => { if (/wing|Wing/.test(o.name) && o.children.length === 0) tips.push(o); });
    const m = new THREE.AnimationMixer(c.model); m.clipAction(fly).play();
    const ys: number[] = [], v = new THREE.Vector3(), N = 240;
    for (let i = 0; i < N; i++) { m.setTime((fly.duration * i) / N); c.model.updateMatrixWorld(true); ys.push(tips.reduce((s, o) => s + o.getWorldPosition(v).y, 0) / Math.max(1, tips.length)); }
    let peaks = 0; const at: string[] = [], lows: string[] = [];
    for (let i = 0; i < N; i++) if (ys[i] > ys[(i + N - 1) % N] && ys[i] >= ys[(i + 1) % N]) { peaks++; at.push((i / N).toFixed(3)); }
    for (let i = 0; i < N; i++) if (ys[i] < ys[(i + N - 1) % N] && ys[i] <= ys[(i + 1) % N]) lows.push((i / N).toFixed(3));
    console.log("wings up at", at.join(" "), "down at", lows.join(" "), "names", tips.map((o) => o.name).slice(0, 8).join(","));
    console.log(`fly ${fly.duration.toFixed(2)} s, ${tips.length} wing tips, ${peaks} beats a clip -> ${(peaks / fly.duration).toFixed(2)} beats/s at rate 1`);
    continue;
  }
  const look = MARCH_LOOKS[spec.model], run = c.clips.get("run");
  if (look && run) {
    const t0 = performance.now();
    const m = marchClip(c.model, run, c.unit, look);
    if (m) c.clips.set("march", m);
    console.log(`march built in ${(performance.now() - t0).toFixed(0)} ms, target stride ${MARCH_STRIDE[kind]} u = ${(MARCH_STRIDE[kind] / spec.height).toFixed(2)} h`);
  }
  { // VAT bytes as castleVat bakes them: move, attack, die (15 fps) + march (30 fps); 8 B position + 4 B normal a texel
    let verts = 0; c.model.traverse((o: any) => { if (o.isSkinnedMesh) verts += o.geometry.attributes.position.count; });
    const d = (n: string) => c.clips.get(n)?.duration ?? 0, march = c.clips.get("gallop") ?? c.clips.get("march");
    const frames = [d(spec.gait === "fly" ? "fly" : spec.gait), d("attack"), d("die")].reduce((a, x) => a + Math.max(1, Math.round(x * 15)) + 1, 0)
      + (march ? Math.round(march.duration * 30) + 1 : 0);
    console.log(`VAT ~${((verts * frames * 12) / 1048576).toFixed(2)} MB (${verts} verts, ${frames} frames)`);
  }
  for (const name of ["walk", "run", "march", "gallop"]) {
    const clip = c.clips.get(name);
    if (!clip) continue;
    const p = gaitProfile(c.model, clip, c.unit);
    if (!p) { console.log(name, "no feet"); continue; }
    console.log(`${name.padEnd(6)} ${clip.duration.toFixed(2)} s  stride ${p.strideH.toFixed(2)} h (${(p.strideH * spec.height).toFixed(0)} u at h ${spec.height})` +
      `  stance ${p.stance.toFixed(2)}  sweep ${p.sweepH.toFixed(2)} h  L-contact at ${p.contact.toFixed(2)} of the cycle  drift ${p.driftH.toFixed(3)} h  spread ${p.spreadH.toFixed(2)} h  lean ${p.leanDeg.toFixed(0)}  bob ${p.bobH.toFixed(3)} h`);
  }
}
