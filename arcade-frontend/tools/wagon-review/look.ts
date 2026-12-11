// The Catapult Wagon's look in the game vs in the Menagerie, same pose, same camera (owner: in matches the wagon reads
// faded/see-through, the Menagerie one is "good"). Left: exactly as castle.ts draws it (paving + CastleUnits' layer).
// Right: the Menagerie's rig (menagerieScene.ts: ACES exposure 1, sun 2.8, hemisphere 1.2; the fleet scaled to metres
// and its materials' colour set to WAGON.tone, menagerieWagon.ts) on the same paving. Run like review.ts (dev server),
// then `python3 save.py <base url> <out dir> look`.
import * as THREE from "three";
import { CastleUnits } from "../../src/games/castleUnits";
import { WagonFleet } from "../../src/games/catapultWagon";
import { pavingFill, pavingReady, pavingTone } from "../../src/games/castleGround";
import { CAMERA_DIST, PAD } from "../../src/games/castleUnitsLogic";
import { tiltCamera } from "../../src/games/iceBoardCamera";

const W = 200, H = 120, S = 4; // field (game units), px per unit
const METRES = 1.8 / 80; // menagerieLogic WAGON.metres
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const wagon = { id: 10, kind: "catapult", tm: 0, x: 100, y: 60, fight: false, hp: 1, col: "#e03131" };

function ground(g: CanvasRenderingContext2D) {
  g.fillStyle = pavingFill(g, S); g.fillRect(0, 0, W, H); pavingTone(g);
}

async function run() {
  for (let i = 0; i < 600 && !pavingReady(); i++) await wait(50);
  const fw = W * S, fh = H * S;
  const c = document.createElement("canvas");
  c.width = fw * 2 + 8; c.height = fh;
  const g = c.getContext("2d")!;
  // the game
  const units = new CastleUnits();
  for (let i = 0; i < 600 && !units.has("catapult"); i++) await wait(50);
  let img: HTMLCanvasElement | null = null;
  for (let i = 0; i < 5; i++) img = units.render([wagon], [W, H], (W + 2 * PAD) * S, (H + 2 * PAD) * S, 1 / 30, [0, 0]);
  g.save(); g.scale(S, S); ground(g);
  if (img) g.drawImage(img, -PAD, -PAD, W + 2 * PAD, H + 2 * PAD);
  g.restore();
  // the Menagerie's rig
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setClearColor(0, 0);
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.setSize((W + 2 * PAD) * S, (H + 2 * PAD) * S, false);
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight("#fff1dc", 2.8);
  sun.position.set(6, 12, 5);
  scene.add(sun, sun.target, new THREE.HemisphereLight("#dfe8f4", "#5c5444", 1.2));
  const fleet = new WagonFleet(4);
  await fleet.load();
  fleet.group.scale.setScalar(METRES);
  scene.add(fleet.group);
  for (let i = 0; i < 5; i++) fleet.update([{ id: 1, x: wagon.x, z: wagon.y, heading: 0, speed: 0, attacking: false, hp: 1, color: wagon.col }], 1 / 30);
  fleet.group.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.color) m.color.setScalar(1); });
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);
  tiltCamera(cam, (W / 2) * METRES, (H / 2) * METRES, (W / 2 + PAD) * METRES, (H / 2 + PAD) * METRES, undefined, CAMERA_DIST * METRES);
  r.render(scene, cam);
  g.save(); g.translate(fw + 8, 0); g.scale(S, S); ground(g);
  g.drawImage(r.domElement, -PAD, -PAD, W + 2 * PAD, H + 2 * PAD);
  g.restore();
  g.font = "14px sans-serif"; g.fillStyle = "#fff";
  g.fillText("game (units layer)", 6, 16); g.fillText("Menagerie rig", fw + 14, 16);
  const pre = document.createElement("pre");
  pre.id = "out";
  pre.textContent = JSON.stringify({ look: c.toDataURL("image/png") });
  document.body.append(pre);
}
run().catch((e) => document.body.append(`ERROR ${e}`));
