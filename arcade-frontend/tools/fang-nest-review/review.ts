// Of Fire and Fang nest review (art 6.5): the game's own scene and default camera on one nest spot (?spot=0..8, the
// map's nest spots in order) with its vampire asleep there at noon (?t= clock seconds), seen by its own player
// (?side=1, the default) or a human (?side=0). ?keepOld=1 keeps the map occluders the south-facing models replace
// (the server boxes are the game-dev's: fangNests.nestOccluders); ?clearTrees=1 drops the map trees standing
// in a Deep Wood root hollow. window.__ready when drawn.
import { MAP } from "../../src/games/fangScene";
import { KIND, STATE, lookAt, type UnitRow } from "../../src/games/fangLogic";
import { nestOccluders, nestPlaces } from "../../src/games/fangNests";

const q = new URLSearchParams(location.search);
const places = nestPlaces(), p = places[Number(q.get("spot") ?? 0)], side = Number(q.get("side") ?? 1);
if (q.get("keepOld") !== "1") {
  // drop the old map boxes that stand in a nest's boxes or its way in (south of the spot, 4.2 m wide)
  const lanes = [...nestOccluders(places), ...places.map((n) => ({ x0: n.x - 2.1, x1: n.x + 2.1, y0: n.y - 8, y1: n.y }))];
  const hit = (o: any) => lanes.some((b) => o.x0 < b.x1 && o.x1 > b.x0 && o.y0 < b.y1 && o.y1 > b.y0);
  (MAP as any).occluders = (MAP as any).occluders.filter((o: any) => !hit(o));
}
if (q.get("clearTrees") === "1") // preview: no map tree inside a Deep Wood root hollow (7 m round its spot)
  for (const t of (MAP as any).trees as number[][]) // scaled to nothing, never removed (the crown tables index them)
    if (places.some((n) => n.model === "deepwood" && Math.hypot(t[0] - n.x, t[1] - n.y) < 7)) t[2] = 0.001;
const { FangScene } = await import("../../src/games/fangScene"); // after the map edit: the scene reads it when built
const scene = new FangScene();
document.body.append(scene.renderer.domElement);
const units: UnitRow[] = [{ uid: 7, kind: KIND.vampire, x: p.x, y: p.y, a: 0, state: STATE.sleeping, hp: 100 }];
const t = Number(q.get("t") ?? 150);
let last = performance.now(), frames = 0;
const loop = () => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
  scene.follow(p.x, p.y, frames === 0);
  scene.resize(innerWidth, innerHeight, 1);
  scene.draw(now, dt, units, lookAt(t, "normal", side), side === 1 ? { side, uid: 7, hidden: true } : { side });
  if (++frames > 240 && scene.status === "ready") (window as any).__ready = true;
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);
