// Of Fire and Fang body review (art 6.3, art-director round 2): the game's own scene and camera, a drained body (fed
// on: pale ash, neck stain), a never-fed body beside it and the vampire, by day (?phase=day) or at night beside a
// torch (?phase=night). Needs the arcade-frontend dev server with the private art at /art. window.__ready when drawn.
import { FangScene, MAP } from "../../src/games/fangScene";
import { HUMANS, KIND, MODEL, MODELS, STATE, VAMPIRES, lookAt, type UnitRow } from "../../src/games/fangLogic";
import { DAY_S } from "../../src/games/fangSun";

const q = new URLSearchParams(location.search), night = q.get("phase") === "night";
// ?burn=1 (art 6.2 / 6b live review): the vampire alone on the open meadow at midday, in the sun from __ready on;
// window.__burnT = its seconds in the sun (the smoke column grows to full by BURN.fullS)
const burnMode = q.get("burn") === "1";
// W3a line-up (docs/art/of-fire-and-fang.md 8.5): ?vamp=1 the vampire alone (?vamp=0: the empty meadow, for the
// silhouette mask), ?stage=s3 wears fang-vampire-s3, ?a=<deg> his facing (the game's heading), ?torch=0 moonlight only, ?nv=1 night vision
const vampOnly = q.has("vamp"), stage = q.get("stage"), nv = q.get("nv") === "1", torch = q.get("torch") !== "0";
if (stage === "s3") { MODEL[KIND.vampire] = "fang-vampire-s3"; MODELS.push("fang-vampire-s3"); }
const scene = new FangScene();
document.body.append(scene.renderer.domElement);
const x0 = MAP.village.x + 14, y0 = MAP.village.y + 10; // open meadow just outside the village
const units: UnitRow[] = [
  { uid: 1, kind: KIND.villager, x: x0, y: y0, a: 0.4, state: STATE.drained, hp: 0 },
  { uid: 2, kind: KIND.villager, x: x0 + 2.2, y: y0 + 0.6, a: 2.0, state: STATE.dead, hp: 0 },
  { uid: 3, kind: KIND.vampire, x: x0 - 2.6, y: y0 + 1.6, a: 0.9, state: STATE.idle, hp: 100 },
];
if (burnMode) units.splice(0, 2);
if (vampOnly) { units.splice(0, 2); if (q.has("a")) units[0].a = Number(q.get("a")); if (q.get("vamp") === "0") units.splice(0, 1); }
if (night && torch) scene.setLights([[x0 + 3, y0 - 2.5, 10, 1]]);
const t = night ? DAY_S + 60 : 120;
let last = performance.now(), frames = 0, burnFrom = -1;
const loop = () => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
  const fx = burnMode || vampOnly ? x0 - 2.6 : x0, fy = burnMode || vampOnly ? y0 + 1.6 : y0;
  scene.follow(fx, fy, frames === 0);
  scene.resize(innerWidth, innerHeight, 1);
  const ready = !!(window as any).__ready;
  if (burnMode && ready && burnFrom < 0) burnFrom = now;
  const burnT = burnFrom < 0 ? -1 : (now - burnFrom) / 1000;
  (window as any).__burnT = burnT;
  const side = nv ? VAMPIRES : HUMANS;
  scene.draw(now, dt, units, lookAt(burnMode ? DAY_S / 2 : t, "normal", side), { side, ...(burnT >= 0 ? { burn: new Map([[3, burnT]]) } : {}) });
  if (++frames > 240 && scene.status === "ready" && scene.heroModel() !== "loading") (window as any).__ready = true;
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
