// Prints the Fire Dragon's main bones' world positions in its fly clip (ground plane x, z and height y), to see which
// way its body points. Usage (arcade-frontend container): npx vite-node tools/march-review/dragon-bones.ts
import * as THREE from "three";
import { serveArt } from "./node-art";
import { loadCharacter, modelUrl } from "../../src/td/render/horde";
import { CASTLE_ROSTER } from "../../src/games/castleUnitsLogic";

serveArt(new URL("./.out/art", import.meta.url).pathname);
const spec = CASTLE_ROSTER.drake;
const c = await loadCharacter("http://x" + modelUrl(spec.model), spec);
const clip = c.clips.get("fly")!;
const m = new THREE.AnimationMixer(c.model); m.clipAction(clip).play(); m.setTime(0); c.model.updateMatrixWorld(true);
const v = new THREE.Vector3();
c.model.traverse((o) => { if (/^DEF-(spine|neck|head|tail|pelvis|hips|Teeth)/i.test(o.name)) { o.getWorldPosition(v); console.log(o.name.padEnd(24), (v.x / c.unit).toFixed(2), (v.y / c.unit).toFixed(2), (v.z / c.unit).toFixed(2)); } });
const box = new THREE.Box3().setFromObject(c.model, true); console.log("box", box.min.toArray().map((n) => (n / c.unit).toFixed(2)), box.max.toArray().map((n) => (n / c.unit).toFixed(2)));
