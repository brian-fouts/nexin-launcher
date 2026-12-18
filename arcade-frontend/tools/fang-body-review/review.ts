// Of Fire and Fang body review (art 6.3, art-director round 2): the game's own scene and camera, a drained body (fed
// on: pale ash, neck stain), a never-fed body beside it and the vampire, by day (?phase=day) or at night beside a
// torch (?phase=night). Needs the arcade-frontend dev server with the private art at /art. window.__ready when drawn.
import { FangScene, MAP } from "../../src/games/fangScene";
import { HUMANS, KIND, STATE, lookAt, type UnitRow } from "../../src/games/fangLogic";
import { DAY_S } from "../../src/games/fangSun";

const q = new URLSearchParams(location.search), night = q.get("phase") === "night";
const scene = new FangScene();
document.body.append(scene.renderer.domElement);
const x0 = MAP.village.x + 14, y0 = MAP.village.y + 10; // open meadow just outside the village
const units: UnitRow[] = [
  { uid: 1, kind: KIND.villager, x: x0, y: y0, a: 0.4, state: STATE.drained, hp: 0 },
  { uid: 2, kind: KIND.villager, x: x0 + 2.2, y: y0 + 0.6, a: 2.0, state: STATE.dead, hp: 0 },
  { uid: 3, kind: KIND.vampire, x: x0 - 2.6, y: y0 + 1.6, a: 0.9, state: STATE.idle, hp: 100 },
];
if (night) scene.setLights([[x0 + 3, y0 - 2.5, 10, 1]]);
const t = night ? DAY_S + 60 : 120;
let last = performance.now(), frames = 0;
const loop = () => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
  scene.follow(x0, y0, frames === 0);
  scene.resize(innerWidth, innerHeight, 1);
  scene.draw(now, dt, units, lookAt(t, "normal", HUMANS), { side: HUMANS });
  if (++frames > 240 && scene.status === "ready" && scene.heroModel() !== "loading") (window as any).__ready = true;
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
