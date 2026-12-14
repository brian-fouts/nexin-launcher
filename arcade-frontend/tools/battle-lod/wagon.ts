// Catapult Wagon battle LOD review (docs/art/castle-squabble.md step 10): the merged wagon (catapultWagon.ts, one draw)
// against the per-kit-mesh batches it replaced (catapultWagonOld.ts, never committed: make it with
//   git show 0978fc05:arcade-frontend/src/games/catapultWagon.ts | sed 's#from "\./#from "../../src/games/#g' > tools/battle-lod/catapultWagonOld.ts),
// driven by the same WagonDraw list and clock, side camera and game camera, old | battle. Per clip: frames + the A/B
// numbers (lit pixels > 24/255, mean). ?mode=wagon&clip=move|march|attack|hit|die&frames=12
import * as THREE from "three";
import { WagonFleet, wagonLights } from "../../src/games/catapultWagon";
import { WagonFleet as OldFleet } from "./catapultWagonOld";
import { WAGON_HEIGHT, THROW, WRECK, WAGON_RIG } from "../../src/games/catapultWagonLogic";

const SIDES = ["#e8343a", "#3b8cff"];

export async function wagonReview(q: URLSearchParams) {
  const clip = q.get("clip") ?? "move", nF = Number(q.get("frames") ?? 12), tier = Number(q.get("tier") ?? 1);
  const fleets = [new OldFleet(4) as unknown as WagonFleet, new WagonFleet(4)];
  await Promise.all(fleets.map((f) => f.load()));
  const scenes = fleets.map((f) => { const s = new THREE.Scene(); s.add(f.group, ...wagonLights()); return s; });
  const PX = 360;
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.setSize(PX * 2, PX * 2);
  r.setClearColor("#6b7a52", 1);
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = (WAGON_RIG as { exposure?: number }).exposure ?? 1;
  const H = WAGON_HEIGHT, box = q.get("zoom") ? 360 / Number(q.get("zoom")) : H * 3.2, top = H * 0.5; // (default ~2.6 px a unit: a close-up)
  const side = new THREE.OrthographicCamera(-box / 2, box / 2, top + box / 2, top - box / 2, 1, 50000);
  side.position.set(0, top, 5000); side.lookAt(0, top, 0); side.updateProjectionMatrix();
  const game = new THREE.OrthographicCamera(-box / 2, box / 2, box / 2, -box / 2, 1, 50000);
  game.position.set(0, 4000, 2400); game.lookAt(0, top * 0.5, 0); game.updateProjectionMatrix();
  const speed = clip === "march" ? 260 : clip === "move" ? 90 : 0;
  const dur = clip === "attack" ? THROW.up + THROW.hold + THROW.down : clip === "die" ? WRECK.fall + 1.2 : clip === "hit" ? 1 : 1.2;
  const dt = dur / nF;
  const color = SIDES[Number(q.get("side") ?? 0)];
  const frames: string[] = [];
  let worst = { over: 0, mean: 0 };
  // a few frames of settling first (same for both)
  const step = (x: number, hp: number, list: boolean) => fleets.forEach((f) => f.update(list ? [{ id: 1, x, z: 0, heading: 0, speed, attacking: false, hp, color, tier }] : [], dt));
  let x = -speed * dur / 2;
  for (let i = 0; i < 3; i++) step(x, 1, true);
  if (clip === "attack") fleets.forEach((f) => f.fire(1, x + 900, 0));
  let hp = 1;
  if (clip === "hit") hp = 0.6;
  for (let f = 0; f < nF; f++) {
    if (clip === "die" && f === 0) { fleets.forEach((fl) => fl.update([], 0)); }
    else step(x, hp, true);
    if (clip === "die" && f > 0) fleets.forEach((fl) => fl.update([], dt));
    x += speed * dt;
    // the camera follows the wagon
    for (const c of [side, game]) { c.position.x = x; }
    side.lookAt(x, top, 0); game.lookAt(x, top * 0.5, 0);
    r.setScissorTest(false); r.autoClear = false; r.clear();
    const px: Uint8Array[] = [];
    for (let k = 0; k < 2; k++) for (const [cam, vy] of [[side, PX], [game, 0]] as const) {
      r.setViewport(k * PX, vy, PX, PX); r.setScissor(k * PX, vy, PX, PX); r.setScissorTest(true);
      r.render(scenes[k], cam);
    }
    const gl = r.getContext();
    for (let k = 0; k < 2; k++) { const b = new Uint8Array(PX * 2 * PX * 4); gl.readPixels(k * PX, 0, PX, PX * 2, gl.RGBA, gl.UNSIGNED_BYTE, b); px.push(b); }
    const bg = [0x6b, 0x7a, 0x52];
    let lit = 0, over = 0, sum = 0;
    for (let i = 0; i < px[0].length; i += 4) {
      const a = px[0], b = px[1];
      const isBg = (p: Uint8Array) => Math.abs(p[i] - bg[0]) + Math.abs(p[i + 1] - bg[1]) + Math.abs(p[i + 2] - bg[2]) < 6;
      if (isBg(a) && isBg(b)) continue;
      lit++;
      let m = 0;
      for (let c = 0; c < 3; c++) { const d = Math.abs(a[i + c] - b[i + c]); m = Math.max(m, d); sum += d / 3; }
      if (m > 24) over++;
    }
    const o = lit ? (over / lit) * 100 : 0, mean = lit ? sum / lit : 0;
    if (o > worst.over) worst = { over: +o.toFixed(2), mean: +mean.toFixed(2) };
    worst.mean = Math.max(worst.mean, +mean.toFixed(2));
    frames.push(r.domElement.toDataURL("image/png").split(",")[1]);
  }
  return { frames, clip: { name: clip, dur, n: nF, worst, draws: fleets.map((f) => f.batchCount) } };
}
