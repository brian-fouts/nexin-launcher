// Offline bake of Chonk Sticks' totem and mine sprites (inventory plan step 7, docs/art/chonk-sticks.md): the 3D
// builds in models.ts seen from the orcs' camera (iceBoardCamera TILT, like tools/wall-bake): ground points land 1:1 on
// the 2D map, a height h shows h * tan(TILT) higher; sun from the top left, shadow to the bottom right. Only the baked
// sprites ship (public/sprites/chonk-sticks/totem-*.webp, mine-*.webp); names and timings in src/games/chonkItemsLogic.ts.
//
// Run: the vite dev server for arcade-frontend, then
//   node tools/items-bake/save.mjs http://localhost:<port> public/sprites/chonk-sticks items [--debug-dir <dir>]
// Debug frames (never shipped): totem-debug / mine-debug, the r 14 body circle as a magenta outline (footprint check).
import * as THREE from "three";
import { TILT } from "../../src/games/iceBoardCamera";
import {
  BOOM_FRAME, BOOM_FRAMES, BOOM_SCALE, DIRS, GRAPNEL_FRAME, GRAPNEL_LEN, GRAPNEL_SCALE, ITEM_SCALE, LOOSE_FRAME, MINE_R, PLANT_FRAMES, PLANT_RAISE, POT_DEPTH, POT_FRAME, POT_SCALE,
  SETTLE_FRAMES, SETTLE_SINK, SMOKE_FRAMES, SNAP_DEG, SNAP_FRAMES, SPLASH_FRAMES, TOPPLE_DEG, TOPPLE_FRAMES, TOTEM_FRAME, TOTEM_R,
  boomSprite, grapnelSprite, potLooseSprite, potSettleSprite, potSprite, smokeSprite, splashSprite, totemPlantSprite, totemSnapSprite, totemSprite, totemToppleSprite,
} from "../../src/games/chonkItemsLogic";
import { boomFrame, smokeFrame, splashFrame } from "./fx2d";
import { grapnel, itemMats, pot, POT_PROFILE, totem, type ItemMats } from "./models";

type Box = { x0: number; y0: number; w: number; h: number };
/** Renders `obj` into the world box `box` at `scale` px per unit. `clip`: nothing below the ground (or the water);
 *  `ground`: the cast shadow's opacity on the ground (0: none); `debugR`: a magenta circle of that radius. */
function shot(obj: THREE.Object3D, box: Box, scale: number, o: { clip?: boolean; ground?: number; water?: boolean; debugR?: number } = {}): HTMLCanvasElement {
  const W = Math.round(box.w * scale), H = Math.round(box.h * scale);
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1); r.setSize(W, H); r.setClearColor(0x000000, 0);
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1;
  if (o.clip) r.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)];
  const scene = new THREE.Scene();
  scene.add(obj);
  scene.add(new THREE.HemisphereLight(o.water ? "#dfe8ff" : "#eef0ff", o.water ? "#4a5a70" : "#4a5a32", 2.0));
  const fill = new THREE.DirectionalLight("#cdd8ff", 0.9); fill.position.set(40, 80, 160); scene.add(fill);
  const sun = new THREE.DirectionalLight("#fff1dc", 2.8); // the Wall's and fountain's sun: top left of the screen, high
  sun.position.set(-50, 230, -62); sun.target.position.set(0, 0, 0);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -150, right: 150, top: 150, bottom: -150, near: 1, far: 700 });
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.4; sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  if (o.ground) {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.ShadowMaterial({ opacity: o.ground, color: "#000000" }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  }
  if (o.debugR) {
    const pts = Array.from({ length: 65 }, (_, i) => new THREE.Vector3(Math.cos(i / 64 * Math.PI * 2) * o.debugR!, 0.3, Math.sin(i / 64 * Math.PI * 2) * o.debugR!));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: "#ff00ff", depthTest: false }));
    line.renderOrder = 10; scene.add(line);
  }
  const cx = box.x0 + box.w / 2, cz = box.y0 + box.h / 2, c = Math.cos(TILT), dist = 1500;
  const cam = new THREE.OrthographicCamera(-box.w / 2, box.w / 2, (box.h / 2) * c, (-box.h / 2) * c, 1, 4000);
  cam.position.set(cx, dist * c, cz + dist * Math.sin(TILT)); cam.up.set(0, 1, 0); cam.lookAt(cx, 0, cz); cam.updateProjectionMatrix();
  r.render(scene, cam);
  const out = document.createElement("canvas"); out.width = W; out.height = H;
  out.getContext("2d")!.drawImage(r.domElement, 0, 0);
  r.dispose();
  return out;
}

/** The pot's radius at height y (its lathe profile, the belly side). */
const profileR = (y: number) => {
  for (let i = 1; i < POT_PROFILE.length; i++) { const [r0, y0] = POT_PROFILE[i - 1], [r1, y1] = POT_PROFILE[i]; if (y1 >= y && y0 <= y) return r0 + (r1 - r0) * ((y - y0) / (y1 - y0 || 1)); }
  return POT_PROFILE[POT_PROFILE.length - 1][0];
};
const RIVER_POT = 5.5; // in the river the pot sits deeper (on the bed): only its spiked top breaks the surface

async function bake() {
  const m: ItemMats = await itemMats(), frames: Record<string, string> = {};
  const put = (name: string, c: HTMLCanvasElement) => { document.body.appendChild(c); frames[name.replace(".webp", "")] = c.toDataURL("image/webp", 0.8); };
  const T = (pose: Parameters<typeof totem>[2], water = false, debug = false) =>
    shot(totem(m, water, pose), TOTEM_FRAME, ITEM_SCALE, { clip: true, ground: water ? 0.34 : 0.46, water, debugR: debug ? TOTEM_R : 0 });
  for (const water of [false, true]) {
    put(totemSprite(water), T({}, water));
    for (let k = 1; k <= PLANT_FRAMES; k++) put(totemPlantSprite(k, water), T({ raise: PLANT_RAISE[k - 1] }, water));
  }
  for (let k = 1; k <= TOPPLE_FRAMES; k++) put(totemToppleSprite(k), T({ topple: { d: "e", deg: TOPPLE_DEG[k - 1] } }));
  for (const d of DIRS) for (let k = 1; k <= SNAP_FRAMES; k++) put(totemSnapSprite(d, k), T({ snap: { d, deg: SNAP_DEG[k - 1] } }));
  frames["totem-debug"] = T({}, false, true).toDataURL("image/png");

  const P = (sink: number, water: boolean, debug = false) => { // sink: 0 = on the surface .. 1 = home to its shoulder
    const g = pot(m, { wet: water, collar: water ? 0 : sink });
    g.position.y = (1 - sink) * POT_DEPTH - (water ? RIVER_POT * sink : 0);
    if (water) { // the waterline cut clean round the pot: a thin dark wet line where the surface meets it (no ripple, no bright ring)
      const y = -g.position.y, r = profileR(y) + 0.25;
      const line = new THREE.Mesh(new THREE.TorusGeometry(r, 0.3, 6, 40), new THREE.MeshBasicMaterial({ color: "#2a3440", transparent: true, opacity: 0.45, depthWrite: false }));
      line.rotation.x = Math.PI / 2; line.position.y = y + 0.15; line.scale.z = 0.4; g.add(line);
    }
    return shot(g, POT_FRAME, POT_SCALE, { clip: true, ground: water ? 0.34 : 0.46, water, debugR: debug ? MINE_R : 0 });
  };
  for (const water of [false, true]) {
    put(potSprite(water), P(1, water));
    for (let k = 1; k <= SETTLE_FRAMES; k++) put(potSettleSprite(k, water), P(water ? 0.55 + 0.45 * SETTLE_SINK[k - 1] : SETTLE_SINK[k - 1], water));
  }
  frames["mine-debug"] = P(1, false, true).toDataURL("image/png");
  { // hanging from the hook by a rim spike: the hang point at the origin, the pot below it, tilted
    const g = pot(m, { dirty: true }), hang = new THREE.Group();
    g.rotation.z = 0.61; g.rotation.y = 0.5; hang.add(g); g.updateMatrixWorld(true);
    const rim = new THREE.Vector3(9.4, 7.4, 0).applyMatrix4(g.matrix); g.position.sub(rim);
    put(potLooseSprite, shot(hang, LOOSE_FRAME, POT_SCALE, {}));
  }
  { // the grapnel (step 7 F) lying on its side, crown at the origin, eye trailing at -x (drawn turned to its heading)
    const g = grapnel(m), lie = new THREE.Group();
    g.rotation.z = Math.PI / 2; g.scale.setScalar(GRAPNEL_LEN); lie.add(g); // (no lift: the client puts it at its height)
    put(grapnelSprite, shot(lie, GRAPNEL_FRAME, GRAPNEL_SCALE, {}));
  }
  // the blast, smoke and water column: textured flipbooks painted in 2D (fx2d.ts)
  for (let k = 1; k <= BOOM_FRAMES; k++) put(boomSprite(k), boomFrame(BOOM_FRAME, BOOM_SCALE, (k - 0.5) / BOOM_FRAMES));
  for (let k = 1; k <= SMOKE_FRAMES; k++) put(smokeSprite(k), smokeFrame(BOOM_FRAME, BOOM_SCALE, (k - 0.5) / SMOKE_FRAMES));
  for (let k = 1; k <= SPLASH_FRAMES; k++) put(splashSprite(k), splashFrame(BOOM_FRAME, BOOM_SCALE, (k - 0.5) / SPLASH_FRAMES));
  frames["items-sheet-debug"] = await sheet(frames);
  (window as any).__bake = { frames };
}

/** Review only: every frame on a grass / river / sky tile, 8 to a row (never shipped). */
async function sheet(frames: Record<string, string>): Promise<string> {
  const names = Object.keys(frames).filter((n) => !n.endsWith("-debug"));
  const ims = await Promise.all(names.map((n) => new Promise<HTMLImageElement>((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = frames[n]; })));
  const cw = 340, ch = 360, cols = 8, c = document.createElement("canvas");
  c.width = cols * cw; c.height = Math.ceil(names.length / cols) * ch;
  const g = c.getContext("2d")!;
  names.forEach((n, i) => {
    const x = (i % cols) * cw, y = Math.floor(i / cols) * ch, im = ims[i];
    g.fillStyle = n.includes("river") || n.includes("splash") ? "#4f6f7c" : "#6b7a52"; g.fillRect(x, y, cw - 2, ch - 2);
    const k = Math.min((cw - 10) / im.width, (ch - 24) / im.height, 2);
    g.drawImage(im, x + 5, y + 5, im.width * k, im.height * k);
    g.fillStyle = "#fff"; g.font = "13px sans-serif"; g.fillText(n, x + 6, y + ch - 8);
  });
  return c.toDataURL("image/png");
}
bake().catch((e) => { (window as any).__bake = { error: String(e?.stack ?? e) }; });
