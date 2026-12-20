// Of Fire and Fang workers review (art §17 Step C2, earth tones): the game's own scene and camera with the man (even
// uid) and the girl (odd uid) each at the eight game headings, and a bow soldier and the hero at the end of the rows
// for the crowd check (the worker is the brown and oat one, the soldier the blue one, the hero the crimson one).
// ?phase=day (default) or ?phase=dusk; ?state=moving films the walk instead of standing. window.__ready when drawn.
import { FangScene, MAP } from "../../src/games/fangScene";
import { HUMANS, KIND, STATE, WEAPON_CODE, lookAt, type UnitRow } from "../../src/games/fangLogic";
import { DAY_S, EDGE_S } from "../../src/games/fangSun";

const q = new URLSearchParams(location.search), dusk = q.get("phase") === "dusk";
const state = q.get("state") === "moving" ? STATE.moving : STATE.idle;
const scene = new FangScene();
document.body.append(scene.renderer.domElement);
const x0 = MAP.village.x + Number(q.get("dx") ?? -6), y0 = MAP.village.y + Number(q.get("dy") ?? 14); // open meadow just outside the village
const GAP = 1.7, units: UnitRow[] = [];
for (let k = 0; k < 8; k++) {
  const a = k * 45; // the game heading in degrees (the rows carry degrees), 45 apart
  units.push({ uid: 2 + 2 * k, kind: KIND.villager, x: x0 + k * GAP, y: y0, a, state, hp: 100 });
  units.push({ uid: 3 + 2 * k, kind: KIND.villager, x: x0 + k * GAP, y: y0 + 2.4, a, state, hp: 100 });
}
units.push({ uid: 40, kind: KIND.soldier, code: WEAPON_CODE.bow, w: "bow", x: x0 + 8 * GAP, y: y0, a: 180, state, hp: 100 });
units.push({ uid: 41, kind: KIND.hero, x: x0 + 8 * GAP, y: y0 + 2.4, a: 180, state, hp: 100 });
const t = dusk ? DAY_S - EDGE_S / 2 : 120;
let last = performance.now(), frames = 0;
const loop = () => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
  scene.follow(x0 + 4 * GAP, y0 + 1.2, frames === 0);
  scene.resize(innerWidth, innerHeight, 1);
  scene.draw(now, dt, units, lookAt(t, "normal", HUMANS), { side: HUMANS });
  if (++frames > 240 && scene.status === "ready") (window as any).__ready = true;
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
