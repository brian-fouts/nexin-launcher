// Offline bake of Bling My Grunt's shop item sprites (docs/art/arcade-shop.md): each icon is a render of what the
// item visibly adds to a grunt in the game (blingLook.ts / blingDress.ts on the Warrok model, makeAxe), all with one
// camera direction, one light rig and one material look, on a transparent background. Output: a 4 x 2 atlas of
// 160 px frames = public/sprites/bling-my-grunt/shop.json + shop.png. Runs in a browser, never in the game.
//
// Chonk: ?game=chonk-sticks&only=hook_length renders one cell (no private art needed for the prop icons); compose.py
// pastes it into the shipped atlas at its CHONK_CELLS place without touching the other frames.
// Run: start the arcade-frontend dev server with the private art in public/art (scripts/build-push.sh pulls it; locally
// copy it out of the image art.lock pins), open /tools/shop-bake/index.html, wait for window.__bake (a data: URL of the
// atlas + the frames) and save it, e.g. with tools/shop-bake/save.py (Playwright). The page also shows the atlas.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { makeAxe } from "../../src/td/art/handWeapon";
import { dress } from "../../src/games/blingDress";
import { lookFor, METALS, type Levels } from "../../src/games/blingLook";
import { modelUrl } from "../../src/td/render/horde";
import { SHOPS } from "../../src/games/shopLogic";
import { hookOutline } from "../../src/games/chonkArt";

const Q = new URLSearchParams(location.search);
const GAME = Q.get("game") ?? "bling-my-grunt"; // or chonk-sticks (docs/art/chonk-shop.md)
const HEAD_FROM = Number(new URLSearchParams(location.search).get("head") ?? "0.2"); // makeAxe: handle from y 0 up, head near the top
const BUST_TURN = Number(new URLSearchParams(location.search).get("bturn") ?? "-0.25");
const HEAD_UP = Number(new URLSearchParams(location.search).get("headup") ?? "0.45");
const CROP = Number(new URLSearchParams(location.search).get("crop") ?? "0.11");
const STRIDE = Number(new URLSearchParams(location.search).get("stride") ?? "-0.35");
const LEAN = Number(new URLSearchParams(location.search).get("lean") ?? "-0.6");
const REGEN_TURN = Number(new URLSearchParams(location.search).get("turn") ?? "-1.3");
const FRAME = 160; // px per sprite in the atlas
const SS = 3; // rendered at 3x, then downscaled (clean edges)
const COLS = 4;
/** Chonk's atlas cells (col, row): fixed, so adding an item never moves the shipped frames (docs/art/chonk-shop.md
 *  Part D: hook_length went in at (480, 0) when the atlas grew from 3 x 2 to 4 x 2; (480, 160) is free). */
const CHONK_CELLS: Record<string, [number, number]> = {
  hook_speed: [0, 0], hitbox: [1, 0], run_speed: [2, 0], hook_length: [3, 0], health: [0, 1], damage: [1, 1], armor: [2, 1],
};
/** ?only=a,b: render just these keys as single cells (compose.py pastes them into the shipped atlas, old pixels kept). */
const ONLY = (new URLSearchParams(location.search).get("only") ?? "").split(",").filter(Boolean);
const STEEL = METALS[2];
const FILL = 0.68; // the subject's share of the frame
const LOW = 0.51; // the subject's centre sits this far down the frame (slightly low)

// ------------------------------------------------------------------------------------------------ helpers
function rng(seed: number) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

function softTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.4, "rgba(255,255,255,.55)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const SOFT = softTex();

/** Wear for steel: mottled roughness with fine scratches (grey = roughness ~0.45 around which it varies). */
function wearTex(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const r = rng(5);
  g.fillStyle = "#737373"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) { // mottling
    const v = 90 + Math.floor(r() * 70);
    g.fillStyle = `rgba(${v},${v},${v},0.35)`;
    g.beginPath(); g.arc(r() * 256, r() * 256, 4 + r() * 18, 0, Math.PI * 2); g.fill();
  }
  g.lineWidth = 1;
  for (let i = 0; i < 140; i++) { // scratches: rougher lines
    const v = 150 + Math.floor(r() * 80), x = r() * 256, y = r() * 256, a = r() * Math.PI, l = 8 + r() * 40;
    g.strokeStyle = `rgba(${v},${v},${v},0.6)`;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const WEAR = wearTex();
/** Chonk's dark worn iron (the meat hook, the pauldron): same wear as the steel, roughness ~0.5. */
const iron = () => new THREE.MeshStandardMaterial({ color: "#5a5652", roughness: 1.1, roughnessMap: WEAR, metalness: 0.6, bumpMap: WEAR, bumpScale: 0.8, envMapIntensity: 0.6 });
const leather = () => new THREE.MeshStandardMaterial({ color: "#3b2516", roughness: 0.85, metalness: 0, bumpMap: WEAR, bumpScale: 0.4 });

/** Chonk's meat hook in 3D: chonkArt's outline (shank, curve to a needle point) extruded, an eye for the chain and a
 *  barb raking back from the point. Hook units as the 2D hook (about 40 long); shank along +x, the curve hangs below. */
function meatHook(): THREE.Group {
  const g = new THREE.Group();
  const pts = hookOutline(28);
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, -y)));
  const blade = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 3, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.6, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -1.5), iron());
  const eye = new THREE.Mesh(new THREE.TorusGeometry(4.5, 1.3, 10, 24), iron());
  eye.position.set(-16, 0, 0);
  const tip = pts[Math.floor(pts.length / 2)];
  const th = -Math.PI / 2 + Math.PI * 1.05, bx = 6 + Math.cos(th) * 8, by = 10 + Math.sin(th) * 8;
  const barb = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(bx + 1.5, -(by - 1.5)), new THREE.Vector2(bx - 6, -(by + 4.5)), new THREE.Vector2(bx + 2.5, -(by + 1.5))]),
    { depth: 2, bevelEnabled: false }).translate(0, 0, -1), iron());
  g.add(blade, eye, barb);
  g.userData.tip = new THREE.Vector3(tip[0], -tip[1], 0);
  return g;
}
/** An iron chain of `n` links from the origin along +x (links alternate flat / edge-on). */
function chain(n: number, ghost = 0): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const m = iron();
    if (ghost) { m.transparent = true; m.opacity = ghost; m.depthWrite = false; }
    const l = new THREE.Mesh(new THREE.TorusGeometry(2.8, 1.1, 8, 18), m);
    l.scale.set(1.5, 1, 1);
    l.position.x = 2.6 + i * 5.4;
    if (i % 2) l.rotation.x = Math.PI / 2;
    g.add(l);
  }
  return g;
}
/** Chain links laid along `curve` every `pitch` units (`scale` = link size vs chain()), alternating flat / edge-on
 *  around the tangent; `up(u, p)` is the normal of the flat links' plane (UP: flat on the ground; radial: on a drum). */
function chainAlong(curve: THREE.Curve<THREE.Vector3>, pitch: number, scale: number, up: (u: number, p: THREE.Vector3) => THREE.Vector3): THREE.Group {
  const g = new THREE.Group();
  const n = Math.floor(curve.getLength() / pitch);
  for (let i = 0; i <= n; i++) {
    const u = Math.min(1, (i * pitch) / curve.getLength());
    const p = curve.getPointAt(u), t = curve.getTangentAt(u).normalize();
    let nrm = up(u, p).clone(); nrm.sub(t.clone().multiplyScalar(nrm.dot(t))).normalize(); // ring plane's normal
    if (i % 2) nrm = new THREE.Vector3().crossVectors(t, nrm).normalize();
    const y = new THREE.Vector3().crossVectors(nrm, t);
    const l = new THREE.Mesh(new THREE.TorusGeometry(2.8, 1.1, 8, 18), iron());
    l.scale.set(1.5 * scale, scale, scale);
    l.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(t, y, nrm));
    l.position.copy(p);
    g.add(l);
  }
  return g;
}
/** Dark weathered timber: brown-grey staves with grain streaks and darker seams (made in code, no texture file). */
function timberTex(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const r = rng(21);
  g.fillStyle = "#3d3126"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 220; i++) { // grain: long thin streaks along u
    const v = r();
    g.strokeStyle = `rgba(${40 + v * 50},${32 + v * 38},${24 + v * 28},0.5)`;
    g.lineWidth = 0.6 + r() * 1.8;
    const y = r() * 256; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(85, y + (r() - 0.5) * 8, 170, y + (r() - 0.5) * 8, 256, y + (r() - 0.5) * 6); g.stroke();
  }
  g.fillStyle = "rgba(14,10,7,0.85)"; // stave seams
  for (let k = 0; k < 8; k++) g.fillRect(0, k * 32, 256, 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/** A winch drum: timber barrel between two timber flanges, two iron hoops, an iron axle and crank on the +x end.
 *  Axis along +x, radius `r`, length `len`, centred on the origin. */
function winchDrum(r: number, len: number): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ map: timberTex(), color: "#948a7e", roughness: 0.9, metalness: 0, bumpMap: WEAR, bumpScale: 0.6 });
  const endGrain = new THREE.MeshStandardMaterial({ color: "#3b3027", roughness: 0.92, metalness: 0, bumpMap: WEAR, bumpScale: 1.2 }); // the flange faces: plain worn end grain
  const toX = (m: THREE.Mesh) => { m.rotation.z = -Math.PI / 2; return m; };
  g.add(toX(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 32, 1, false), wood)));
  for (const sx of [-1, 1]) {
    const fl = toX(new THREE.Mesh(new THREE.CylinderGeometry(r * 1.6, r * 1.6, 3.2, 36), [wood, endGrain, endGrain])); fl.position.x = sx * (len / 2 + 1.6); g.add(fl);
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(r * 1.6, 1.6, 8, 40), iron()); hoop.rotation.y = Math.PI / 2; hoop.position.x = sx * (len / 2 + 1.6); g.add(hoop);
  }
  const axle = toX(new THREE.Mesh(new THREE.CylinderGeometry(2, 2, len + 16, 14), iron())); g.add(axle);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(2.4, r * 1.1, 2.4), iron()); arm.position.set(len / 2 + 8, -r * 0.5, 0); g.add(arm); // crank arm, down
  const grip = toX(new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 7, 10), iron())); grip.position.set(len / 2 + 11, -r * 1.05, 0); g.add(grip);
  return g;
}
/** Raw meat: deep red with pale fat marbling. */
function meatTex(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  const r = rng(9);
  g.fillStyle = "#5c231e"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 400; i++) { const v = r(); g.fillStyle = `rgba(${80 + v * 60},${22 + v * 18},${20 + v * 14},0.35)`; g.beginPath(); g.arc(r() * 256, r() * 256, 3 + r() * 14, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = "rgba(214,190,170,0.22)"; // faint fat seams
  for (let i = 0; i < 40; i++) { g.lineWidth = 0.6 + r() * 1.4; g.beginPath(); let x = r() * 256, y = r() * 256; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 18; y += 6 + r() * 8; g.lineTo(x, y); } g.stroke(); }
  g.fillStyle = "rgba(225,205,180,0.8)"; g.fillRect(0, 0, 256, 22); // the fat cap at the wide end
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** A haunch of meat: a fat ham shape (lathe) with its bone sticking out of the narrow end. Long axis +y, ~30 units. */
function haunch(): THREE.Group {
  const g = new THREE.Group();
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 16; i++) { const t = i / 16; prof.push(new THREE.Vector2(Math.max(0.01, Math.sin(Math.PI * Math.pow(t, 0.75)) * 11 * (1 - 0.55 * t)), -13 + t * 26)); }
  const meat = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), new THREE.MeshStandardMaterial({ map: meatTex(), roughness: 0.5, metalness: 0, bumpMap: WEAR, bumpScale: 1.5 }));
  meat.scale.set(1, 1, 0.85);
  const boneM = new THREE.MeshStandardMaterial({ color: "#c9b994", roughness: 0.75, bumpMap: WEAR, bumpScale: 1 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2, 11, 12), boneM); shaft.position.y = 17;
  const knob = new THREE.Mesh(new THREE.SphereGeometry(2.6, 12, 10), boneM); knob.scale.set(1.3, 0.8, 1); knob.position.y = 22.5;
  g.add(meat, shaft, knob);
  return g;
}
/** Dark blood drops (the game has blood; nothing beyond drips). */
function drips(at: THREE.Vector3[], size: number): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: "#5e0606", roughness: 0.2, metalness: 0 });
  at.forEach((p, i) => { const d = new THREE.Mesh(new THREE.SphereGeometry(size * (1 - 0.15 * (i % 3)), 10, 8), m); d.scale.set(1, 1.7, 1); d.position.copy(p); g.add(d); });
  return g;
}
/** A layered pauldron: three overlapping riveted lames (flattened dome caps with rolled lips) stepping down and out;
 *  Chonk's in rough iron strapped on with leather and studs, Bling's in steel. */
function pauldron(mat: () => THREE.Material, straps: boolean): THREE.Group {
  const plate = new THREE.Group();
  [[0.2, 0, 0], [0.23, -0.07, 0.03], [0.26, -0.14, 0.06]].reverse().forEach(([r, y, z]) => {
    const lame = new THREE.Group();
    const th = 1.15;
    lame.add(new THREE.Mesh(new THREE.SphereGeometry(r, 40, 14, 0, Math.PI * 2, 0, th), mat()));
    const lip = new THREE.Mesh(new THREE.TorusGeometry(r * Math.sin(th), 0.013, 8, 48), mat());
    lip.rotation.x = Math.PI / 2; lip.position.y = r * Math.cos(th);
    lame.add(lip);
    for (let k = 0; k < (straps ? 9 : 6); k++) { // rivets (studs on the iron one) just above the lip
      const ph = (k / (straps ? 9 : 6)) * Math.PI * 2, t2 = th - 0.1;
      const rv = new THREE.Mesh(straps ? new THREE.ConeGeometry(0.016, 0.03, 8) : new THREE.SphereGeometry(0.012, 8, 6), mat());
      const n = new THREE.Vector3(Math.cos(ph) * Math.sin(t2), Math.cos(t2), Math.sin(ph) * Math.sin(t2));
      rv.position.copy(n).multiplyScalar(r * 1.01);
      rv.quaternion.setFromUnitVectors(UP, n);
      lame.add(rv);
    }
    if (straps) for (const a of [Math.PI * 0.5 - 0.6, Math.PI * 0.5 + 0.6]) // two leather straps over every lame
      lame.add(new THREE.Mesh(new THREE.SphereGeometry(r * 1.03, 6, 14, a - 0.13, 0.26, 0, th + 0.02), leather()));
    lame.scale.y = 0.55;
    lame.position.set(0, y, z);
    plate.add(lame);
  });
  return plate;
}
// blingDress's steel (roughness 0.45) with wear: mottled roughness, scratches and a faint bump, so it reads as worn metal
const steel = (glow = 0) => new THREE.MeshStandardMaterial({ color: STEEL, roughness: 1, roughnessMap: WEAR, metalness: 0.75,
  bumpMap: WEAR, bumpScale: 0.6, emissive: glow ? new THREE.Color("#ff6a00") : new THREE.Color(0), emissiveIntensity: glow * 2.2, envMapIntensity: 0.9 });

/** An axe with its head in steel (as blingDress does), optionally burning. */
function steelAxe(burn = 0) {
  const axe = makeAxe();
  axe.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.MeshStandardMaterial).metalness > 0.3) m.material = steel(burn); });
  return axe;
}

const bone = (root: THREE.Object3D, name: string) => {
  let hit: THREE.Object3D | null = null;
  root.traverse((o) => { if (!hit && o.name.replace(/^mixamorig:?/, "") === name) hit = o; });
  if (!hit) throw new Error(`no bone ${name}`);
  return hit as THREE.Object3D;
};
const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3());
/** Points of `obj` whose position in obj's own frame passes `keepLocal` (e.g. just the axe's head end). */
function localPts(obj: THREE.Object3D, keepLocal: (v: THREE.Vector3) => boolean) {
  obj.updateMatrixWorld(true);
  const inv = obj.matrixWorld.clone().invert();
  const out = pointsOf(obj, [], 1).filter((v) => keepLocal(v.clone().applyMatrix4(inv)));
  for (let y = -0.2; y < 0.65; y += 0.02) { // the haft's cylinder has vertices only at its ends: sample its axis too
    const v = new THREE.Vector3(0, y, 0);
    if (keepLocal(v)) out.push(v.applyMatrix4(obj.matrixWorld));
  }
  return out;
}

/** Soft particles (fire, glow, dust): camera-facing sprites, normal blending so the alpha stays correct. */
function puffs(n: number, seed: number, f: (r: () => number, i: number) => { p: THREE.Vector3; size: number; color: THREE.Color; alpha: number }) {
  const g = new THREE.Group();
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const s = f(r, i);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: SOFT, color: s.color, transparent: true, opacity: s.alpha, depthWrite: false }));
    sp.position.copy(s.p);
    sp.scale.setScalar(s.size);
    sp.renderOrder = 2;
    g.add(sp);
  }
  return g;
}

// fire ramp (the Effects page's "fire": white-hot core, orange flame, red tips, smoke)
const FIRE: [number, [number, number, number]][] = [[0, [1, 0.95, 0.75]], [0.25, [1, 0.6, 0.15]], [0.6, [0.85, 0.2, 0.05]], [1, [0.2, 0.18, 0.17]]];
function fireColor(t: number) {
  for (let i = 1; i < FIRE.length; i++) {
    const [t1, c1] = FIRE[i], [t0, c0] = FIRE[i - 1];
    if (t <= t1) { const k = (t - t0) / (t1 - t0); return new THREE.Color(c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k); }
  }
  return new THREE.Color(...FIRE[FIRE.length - 1][1]);
}

// ------------------------------------------------------------------------------------------------ the rig
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(FRAME * SS, FRAME * SS, false);
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.6;
renderer.localClippingEnabled = true;
/** What metal reflects: a pale sky above a sharp horizon and dark ground below (so steel reads as steel, not white). */
function skyEnv(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 128;
  const g = c.getContext("2d")!;
  const v = g.createLinearGradient(0, 0, 0, 128);
  v.addColorStop(0, "#b9c2cf"); v.addColorStop(0.42, "#8d939b"); v.addColorStop(0.5, "#5a564f"); v.addColorStop(0.53, "#2b2723"); v.addColorStop(1, "#141210");
  g.fillStyle = v; g.fillRect(0, 0, 256, 128);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.PMREMGenerator(renderer).fromEquirectangular(t).texture;
}
const ENV = skyEnv();
renderer.outputColorSpace = THREE.SRGBColorSpace;

// one camera direction for every sprite: three-quarter, 25 degrees above, from the front-right
const EL = THREE.MathUtils.degToRad(25), AZ = THREE.MathUtils.degToRad(30);
const VIEW = new THREE.Vector3(Math.sin(AZ) * Math.cos(EL), Math.sin(EL), Math.cos(AZ) * Math.cos(EL)); // towards the camera
const UP = new THREE.Vector3(0, 1, 0);
const RIGHT = new THREE.Vector3().crossVectors(UP, VIEW).normalize();
const SCREEN_UP = new THREE.Vector3().crossVectors(VIEW, RIGHT).normalize();

/** Characters are darker than the props: their scenes raise key and rim (same rig, same directions). */
let BOOST = 1;
const CHARACTERS = new Set(["health", "regen", "move_speed", "count"]);
const CHAR_BOOST = Number(new URLSearchParams(location.search).get("boost") ?? "2.1");
function rig(scene: THREE.Scene, centre: THREE.Vector3, size: number) {
  const place = (l: THREE.DirectionalLight, r: number, u: number, v: number) => {
    l.position.copy(centre).addScaledVector(RIGHT, r * size).addScaledVector(SCREEN_UP, u * size).addScaledVector(VIEW, v * size);
    l.target.position.copy(centre);
    scene.add(l, l.target);
  };
  place(new THREE.DirectionalLight("#ffe3c2", 2.4 * BOOST), -4, 5, 4); // warm key (~5200 K) from the upper left, like the HUD
  place(new THREE.DirectionalLight("#bcd0ff", 0.7), 5, 0.5, 3); // soft cool fill
  place(new THREE.DirectionalLight("#dfe8ff", 2.2 * BOOST * BOOST), 3, 3, -5); // thin rim from behind, separates dark metal / green skin from the stone
  scene.add(new THREE.HemisphereLight("#c9d6ef", "#3b3128", 0.9 * BOOST));
  scene.environment = ENV;
  scene.environmentIntensity = 0.5;
}

/** Renders `scene` framing the points `pts` (subject ~FILL of the frame, centred slightly low) into a FRAME px canvas. */
function shoot(scene: THREE.Scene, pts: THREE.Vector3[], perspective = 0): HTMLCanvasElement {
  const box = new THREE.Box3().setFromPoints(pts);
  const centre = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  rig(scene, centre, radius);
  let cam: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  if (perspective) {
    const dist = radius / Math.sin(THREE.MathUtils.degToRad(perspective / 2)) * 1.1;
    cam = new THREE.PerspectiveCamera(perspective, 1, dist * 0.1, dist * 4);
    cam.position.copy(centre).addScaledVector(VIEW, dist);
  } else {
    cam = new THREE.OrthographicCamera(-radius * 1.5, radius * 1.5, radius * 1.5, -radius * 1.5, 0.01, radius * 20);
    cam.position.copy(centre).addScaledVector(VIEW, radius * 8);
  }
  cam.up.copy(UP);
  cam.lookAt(centre);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  // the box's corners on a virtual 1000 px frame, then crop to the subject with setViewOffset
  const F = 1000;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of pts) {
    const p = q.clone().project(cam);
    const x = (p.x + 1) / 2 * F, y = (1 - p.y) / 2 * F;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const s = Math.max(x1 - x0, y1 - y0) / FILL;
  cam.setViewOffset(F, F, (x0 + x1) / 2 - s / 2, (y0 + y1) / 2 - s * LOW, s, s);
  renderer.render(scene, cam);
  const out = document.createElement("canvas");
  out.width = out.height = FRAME;
  const g = out.getContext("2d")!;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(renderer.domElement, 0, 0, FRAME, FRAME);
  if (location.search.includes("debug")) { const big = document.createElement("canvas"); big.width = big.height = 320; big.getContext("2d")!.drawImage(renderer.domElement, 0, 0, 320, 320); big.style.background = "#3a3836"; document.body.append(big); }
  return out;
}

/** World positions of `obj`'s vertices (skinned meshes as posed), those kept by `planes` (the clipping), every `step`th. */
function pointsOf(obj: THREE.Object3D, planes: THREE.Plane[] = [], step = 3): THREE.Vector3[] {
  obj.updateMatrixWorld(true);
  const out: THREE.Vector3[] = [];
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry?.attributes.position || !o.visible) return;
    if ((m.material as THREE.Material).depthWrite === false) return;
    const n = m.geometry.attributes.position.count;
    for (let i = 0; i < n; i += step) {
      const v = m.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(m.matrixWorld);
      if (planes.every((pl) => pl.distanceToPoint(v) >= 0)) out.push(v);
    }
  });
  return out;
}

// ------------------------------------------------------------------------------------------------ Warrok
type Orc = { root: THREE.Object3D; h: number };
/** Cuts everything outside `planes` away (all of `root`'s materials): isolates a fist or a foot. */
function clip(root: THREE.Object3D, planes: THREE.Plane[]) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    for (const x of Array.isArray(m.material) ? m.material : [m.material]) { x.clippingPlanes = planes; x.side = THREE.DoubleSide; }
  });
}
/** A plane that keeps the side `normal` points to, through `p`. */
const keep = (normal: THREE.Vector3, p: THREE.Vector3) => new THREE.Plane().setFromNormalAndCoplanarPoint(normal.clone().normalize(), p);
let template: { scene: THREE.Object3D; clips: THREE.AnimationClip[]; h: number } | null = null;

async function loadOrc() {
  const g = await new GLTFLoader().loadAsync(modelUrl("warrok"));
  g.scene.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(g.scene, true);
  template = { scene: g.scene, clips: g.animations, h: b.max.y - b.min.y };
}

/** A dressed orc (blingDress, at upgrade levels `lv`) posed at `t` seconds into `clip`, feet on the ground. */
function orc(lv: Levels, clip: string, t: number, tint?: THREE.Color, axe = true): Orc {
  const root = SkeletonUtils.clone(template!.scene);
  const look = lookFor(lv);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.frustumCulled = false;
    const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((x) => {
      const c = (x as THREE.MeshStandardMaterial).clone();
      if (tint) c.emissive = (c.emissive ?? new THREE.Color()).clone().add(tint.clone().multiplyScalar(0.15)); // as horde.ts tints regen (less: the glow sprites carry the green, the skin stays readable)
      return c;
    });
    m.material = Array.isArray(m.material) ? mats : mats[0];
  });
  // the pose first (the dress sticks to the bones where they are), then the look
  const mixer = new THREE.AnimationMixer(root);
  const c = template!.clips.find((x) => x.name === clip)!;
  mixer.clipAction(c).play();
  mixer.setTime(t);
  root.updateMatrixWorld(true);
  dress(root, template!.h, look);
  if (!axe) { const gone: THREE.Object3D[] = []; root.traverse((o) => { if (o.userData.blingAxe) gone.push(o); }); gone.forEach((o) => o.parent?.remove(o)); }
  mixer.setTime(t);
  root.scale.setScalar(look.bulk);
  const wrap = new THREE.Group();
  wrap.add(root);
  wrap.updateMatrixWorld(true);
  return { root: wrap, h: template!.h * look.bulk };
}

/** The clip time where `pick` is largest (e.g. the right fist highest in the roar). */
function bestTime(clip: string, pick: (r: THREE.Object3D) => number) {
  const root = SkeletonUtils.clone(template!.scene);
  const mixer = new THREE.AnimationMixer(root);
  const c = template!.clips.find((x) => x.name === clip)!;
  mixer.clipAction(c).play();
  let best = 0, bv = -Infinity;
  for (let i = 0; i <= 60; i++) {
    const t = (c.duration * i) / 60;
    mixer.setTime(t);
    root.updateMatrixWorld(true);
    const v = pick(root);
    if (v > bv) { bv = v; best = t; }
  }
  return best;
}

// ------------------------------------------------------------------------------------------------ the sprites
/** Warrok head and shoulders, upright, front three-quarter, bright key + strong rim (health, Bling and Chonk alike). */
function healthBust() {
  const s = new THREE.Scene();
  const o = orc({}, "idle", 0.4, undefined, false);
  o.root.rotation.set(-0.42, AZ + BUST_TURN, 0, "YXZ"); // leaned back: Warrok's idle hunch, stood up straight
  s.add(o.root);
  bone(o.root, "Head").rotation.x -= HEAD_UP; // chin up
  o.root.updateMatrixWorld(true);
  const neck = at(bone(o.root, "Neck")), chest = at(bone(o.root, "Spine1"));
  // crop: his red shoulder pad (screen left) is cut by a plane seen edge-on, so it reads as the picture's edge
  const crop = keep(RIGHT.clone(), neck.clone().addScaledVector(RIGHT, -o.h * CROP));
  const cut = keep(UP, chest.lerp(neck, 0.45));
  clip(o.root, [cut, crop]);
  return shoot(s, pointsOf(o.root, [cut, crop], 2));
}
/** Drops alpha islands smaller than `min` px (stray slivers of a clipped model). */
function despeck(c: HTMLCanvasElement, min = 40, solid = 6) { // `solid`: alpha that counts as connected (soft puffs must not join the slivers)
  const g = c.getContext("2d")!;
  const im = g.getImageData(0, 0, c.width, c.height), d = im.data, W = c.width, H = c.height;
  const seen = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (seen[i] || d[i * 4 + 3] < solid) continue;
    const comp: number[] = [i]; seen[i] = 1;
    for (let k = 0; k < comp.length; k++) {
      const j = comp[k], x = j % W, y = (j / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, n = ny * W + nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen[n] || d[n * 4 + 3] < solid) continue;
        seen[n] = 1; comp.push(n);
      }
    }
    if (comp.length < min) for (const j of comp) d[j * 4 + 3] = 0;
  }
  g.putImageData(im, 0, 0);
  return c;
}
const BLING: Record<string, () => HTMLCanvasElement> = {
  damage() { // one big steel axe, diagonal, framed on its head; the handle runs out of the frame
    const s = new THREE.Scene();
    const axe = steelAxe();
    axe.rotation.set(0, -AZ + Math.PI / 2, -0.72);
    s.add(axe);
    return shoot(s, localPts(axe, (v) => v.y > HEAD_FROM + 0.1));
  },
  atk_speed() { // two axes crossed (the twin-axe look from attack speed 10), framed on the heads
    const s = new THREE.Scene();
    const a = steelAxe(), b = steelAxe();
    a.rotation.set(0, -AZ + Math.PI / 2, -0.7);
    a.position.copy(RIGHT).multiplyScalar(-0.2).addScaledVector(VIEW, 0.03);
    a.updateMatrix();
    const n = RIGHT; // b = a mirrored left-right on screen: its bit faces out to the left
    const mirror = new THREE.Matrix4().set(1 - 2 * n.x * n.x, -2 * n.x * n.y, -2 * n.x * n.z, 0, -2 * n.y * n.x, 1 - 2 * n.y * n.y, -2 * n.y * n.z, 0,
      -2 * n.z * n.x, -2 * n.z * n.y, 1 - 2 * n.z * n.z, 0, 0, 0, 0, 1);
    b.matrixAutoUpdate = false;
    b.matrix.multiplyMatrices(mirror, a.matrix);
    b.matrix.premultiply(new THREE.Matrix4().makeTranslation(VIEW.x * -0.06, VIEW.y * -0.06, VIEW.z * -0.06));
    b.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) (m.material as THREE.Material).side = THREE.DoubleSide; });
    s.add(a, b);
    return shoot(s, [...localPts(a, (v) => v.y > HEAD_FROM - 0.12), ...localPts(b, (v) => v.y > HEAD_FROM - 0.12)]);
  },
  splash() { // the axe head wrapped in fire about its own size (splash 20: glowing head + flame)
    const s = new THREE.Scene();
    const axe = steelAxe(0.45);
    axe.rotation.set(0, -AZ + Math.PI / 2, -0.72);
    s.add(axe);
    const pts = localPts(axe, (v) => v.y > HEAD_FROM + 0.08);
    const hb = new THREE.Box3().setFromPoints(localPts(axe, (v) => v.y > 0.5));
    const head = hb.getCenter(new THREE.Vector3()), hs = hb.getSize(new THREE.Vector3()).length() / 2;
    s.add(puffs(240, 7, (r) => {
      const t = Math.pow(r(), 1.5); // 0 = hot core round the head, 1 = smoke at the tips
      const a = r() * Math.PI * 2, rad = hs * (0.3 + 0.45 * r()) * (1 - 0.4 * t);
      const front = r() < 0.35; // a few tongues in front; most lick round the sides and behind, so the steel shows
      return { p: head.clone().addScaledVector(RIGHT, Math.cos(a) * rad).addScaledVector(SCREEN_UP, Math.sin(a) * rad * 0.8 + t * hs * 0.9).addScaledVector(VIEW, front ? hs * 0.5 : -hs * 0.5),
        size: hs * (0.22 + 0.25 * r()) * (1 - 0.4 * t), color: fireColor(0.35 + 0.55 * t), alpha: t > 0.8 ? 0.2 : (front ? 0.45 : 0.85) - 0.35 * t };
    }));
    pts.push(head.clone().addScaledVector(SCREEN_UP, hs * 1.6), head.clone().addScaledVector(RIGHT, hs * 1.1), head.clone().addScaledVector(RIGHT, -hs * 1.1));
    return shoot(s, pts);
  },
  armor() { // a layered steel pauldron (cap + two lames, riveted) in front of the spiked helmet
    const s = new THREE.Scene();
    // worn steel (brief: roughness ~0.5, wear showing): darker than the axe steel, scratches raised
    const worn = iron; // the same worn iron as Chonk's pauldron (brief: roughness ~0.5, darker, scratched; no chrome)
    const plate = pauldron(worn, false);
    plate.rotation.set(0.35, AZ, -0.35);
    plate.position.set(0.1, -0.03, 0.16);
    const helm = new THREE.Group();
    helm.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 36, 18, 0, Math.PI * 2, 0, Math.PI / 1.8), worn()));
    const brim = new THREE.Mesh(new THREE.TorusGeometry(0.2 * Math.sin(Math.PI / 1.8), 0.016, 10, 40), worn());
    brim.rotation.x = Math.PI / 2; brim.position.y = 0.2 * Math.cos(Math.PI / 1.8);
    helm.add(brim);
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.2, 16), worn());
    spike.position.y = 0.27;
    helm.add(spike);
    helm.position.set(-0.1, 0.07, -0.12);
    s.add(plate, helm);
    s.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) (m.material as THREE.Material).side = THREE.DoubleSide; });
    return shoot(s, pointsOf(s, [], 1));
  },
  health: healthBust,
  regen() { // Warrok raising his fist (the swing's wind-up), the fist and forearm in the green life glow (regen 20)
    const s = new THREE.Scene();
    const t = bestTime("attack", (r) => at(bone(r, "RightHand")).y - at(bone(r, "Head")).y);
    const o = orc({ regen: 20 }, "attack", t, undefined, false); // his own skin: the green is the glow round it
    o.root.rotation.y = AZ + REGEN_TURN;
    s.add(o.root);
    o.root.updateMatrixWorld(true);
    const r = o.root;
    const hand = at(bone(r, "RightHand")), elbow = at(bone(r, "RightForeArm")), shoulder = at(bone(r, "RightArm"));
    const cut = keep(hand.clone().sub(shoulder), elbow.clone().lerp(shoulder, 0.45)); // the forearm and fist, cut above the elbow
    clip(r, [cut]);
    const pts = pointsOf(r, [cut], 1);
    const back = puffs(26, 13, (rr) => ({ p: hand.clone().lerp(elbow, rr() * 0.8).add(new THREE.Vector3(rr() - 0.5, rr() - 0.5, rr() - 0.5).multiplyScalar(o.h * 0.08)).addScaledVector(VIEW, -o.h * 0.1),
      size: o.h * (0.14 + 0.1 * rr()), color: new THREE.Color(0.04, 0.55, 0.12), alpha: 0.5 }));
    s.add(back); // the glow behind the arm: a green halo round its outline
    s.add(puffs(26, 11, (rr) => { // a few motes of life drifting up in front
      const k = rr();
      return { p: hand.clone().lerp(elbow, k).add(new THREE.Vector3(rr() - 0.5, rr() - 0.2, rr() - 0.5).multiplyScalar(o.h * 0.14)).addScaledVector(VIEW, o.h * 0.08),
        size: o.h * (0.012 + 0.018 * rr()), color: new THREE.Color(0.6, 1, 0.6), alpha: 0.7 };
    }));
    return shoot(s, pts);
  },
  move_speed() { // one steel boot (and the foot in it), side view, with the dust puff behind the heel (move speed 5+)
    const s = new THREE.Scene();
    const o = orc({ move_speed: 14 }, "idle", 0.4, undefined, false);
    o.root.rotation.y = AZ + Math.PI / 2; // his right side to the camera, toes to the right
    s.add(o.root);
    o.root.updateMatrixWorld(true);
    const r = o.root;
    const ankle = at(bone(r, "RightFoot")), toe = at(bone(r, "RightToe_End")), knee = at(bone(r, "RightLeg")), other = at(bone(r, "LeftFoot"));
    const side = ankle.clone().sub(other); side.y = 0;
    const fwd = toe.clone().sub(ankle); fwd.y = 0; fwd.normalize();
    const top = knee.clone().lerp(ankle, 0.45);
    const sideN = side.clone().normalize();
    const cuts = [keep(side, ankle.clone().lerp(other, 0.5)), keep(sideN.clone().negate(), ankle.clone().addScaledVector(sideN, o.h * 0.05)),
      keep(fwd.clone().negate(), toe.clone()), keep(fwd, ankle.clone().addScaledVector(fwd, -o.h * 0.06))];
    // the steel boot: cut the leg just above it, leave the boot whole and close its top with a steel cap
    let boot: THREE.Mesh | null = null;
    bone(r, "RightFoot").traverse((x) => { const m = x as THREE.Mesh; if (!boot && m.isMesh && m.geometry.type === "CylinderGeometry") boot = m; });
    const bb = new THREE.Box3().setFromObject(boot!);
    const bc = bb.getCenter(new THREE.Vector3()), bsz = bb.getSize(new THREE.Vector3());
    top.y = bb.max.y - bsz.y * 0.3; // the leg ends inside the boot ...
    cuts.push(keep(UP.clone().negate(), top));
    clip(r, cuts);
    const bm = boot! as THREE.Mesh;
    bm.material = steel(); // the brief's steel (the left boot keeps the shared, clipped material)
    const cap = new THREE.Mesh(new THREE.CircleGeometry(Math.min(bsz.x, bsz.z) * 0.42, 24), steel()); // ... and a steel lid closes the cuff
    (cap.material as THREE.MeshStandardMaterial).color.set(location.search.includes("debug") ? "#ff0000" : "#8d929a");
    cap.rotation.x = -Math.PI / 2;
    cap.position.set(bc.x, top.y, bc.z);
    s.add(cap);
    const pts = pointsOf(r, cuts, 1);
    const back = ankle.clone().sub(toe); back.y = 0; back.normalize();
    const heel = ankle.clone().addScaledVector(back, o.h * 0.03); heel.y = o.h * 0.02;
    s.add(puffs(46, 5, (rr) => {
      const k = rr();
      return { p: heel.clone().addScaledVector(back, o.h * (0.02 + 0.15 * k)).add(new THREE.Vector3(0, o.h * 0.06 * k * rr(), 0)).addScaledVector(RIGHT, 0),
        size: o.h * (0.035 + 0.07 * k), color: new THREE.Color("#a5967c"), alpha: 0.5 - 0.32 * k };
    }));
    pts.push(heel.clone().addScaledVector(back, o.h * 0.15));
    return despeck(shoot(s, pts));
  },
  count() { // three whole grunts in a staggered row, nearest largest, soft contact shadows
    const s = new THREE.Scene();
    const flatView = new THREE.Vector3(VIEW.x, 0, VIEW.z).normalize();
    const pts: THREE.Vector3[] = [];
    [0.2, 0.9, 1.6].forEach((t, i) => { // left = back, right = front (nearest, so largest)
      const o = orc({ damage: 10 }, "idle", t);
      const p = new THREE.Vector3().addScaledVector(RIGHT, (i - 1) * 0.5 * o.h).addScaledVector(flatView, (i - 1) * 0.45 * o.h);
      const x = p.x / o.h, z = p.z / o.h;
      o.root.position.set(p.x, 0, p.z);
      o.root.rotation.y = AZ + 0.2 - i * 0.15;
      s.add(o.root);
      pts.push(...pointsOf(o.root, [], 4));
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(o.h * 0.5, o.h * 0.5), new THREE.MeshBasicMaterial({ map: SOFT, color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }));
      sh.rotation.x = -Math.PI / 2;
      sh.position.set(x * o.h, 0.5, z * o.h);
      s.add(sh);
    });
    return shoot(s, pts, 30);
  },
};

// ------------------------------------------------------------------------------------------------ bake
// Chonk Sticks (docs/art/chonk-shop.md Part B): upgrades don't change the orc's look, so the icons show the game's own
// props (the meat hook and chain, Warrok) doing what the upgrade means.
const HOOK_DIR = new THREE.Vector3().addScaledVector(RIGHT, 1).addScaledVector(SCREEN_UP, 0.75).normalize(); // up and to the right on screen
/** Turns `o` (+x along its shank) to point along `dir`, flat side to the camera. */
function aim(o: THREE.Object3D, dir: THREE.Vector3) {
  const z = VIEW.clone(), x = dir.clone().sub(z.clone().multiplyScalar(dir.dot(z))).normalize(), y = new THREE.Vector3().crossVectors(z, x);
  o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
const CHONK: Record<string, () => HTMLCanvasElement> = {
  hook_speed() { // the hook in flight, chain stretched out diagonally behind it, motion blur on the chain only
    const s = new THREE.Scene();
    const h = meatHook(); aim(h, HOOK_DIR); h.scale.setScalar(1.35); s.add(h);
    const c = chain(10); aim(c, HOOK_DIR.clone().negate()); c.position.copy(HOOK_DIR).multiplyScalar(-20); s.add(c);
    for (let k = 1; k <= 7; k++) { // the blur: fading copies of the chain smeared back along its line
      const gch = chain(10, 0.4 - 0.05 * k); aim(gch, HOOK_DIR.clone().negate()); gch.position.copy(HOOK_DIR).multiplyScalar(-20 - k * 1.8); s.add(gch);
    }
    return shoot(s, [...pointsOf(h, [], 1), ...pointsOf(c, [], 2)]);
  },
  hitbox() { // an oversized hook with a wide bill, a normal one next to it for scale
    const s = new THREE.Scene();
    const up = SCREEN_UP.clone().addScaledVector(RIGHT, 0.2);
    const big = meatHook(); aim(big, up); big.scale.set(1.3, 1.9, 1.4); // the bill (the curve) much wider
    const small = meatHook(); aim(small, up); small.scale.setScalar(0.5);
    small.position.copy(RIGHT).multiplyScalar(-30).addScaledVector(SCREEN_UP, -8);
    s.add(big, small);
    return shoot(s, [...pointsOf(big, [], 1), ...pointsOf(small, [], 1)]);
  },
  run_speed() { // Warrok's bare shin and clawed foot in profile, mid-stride (heel up, pushing off), dust off the heel
    const s = new THREE.Scene();
    const o = orc({}, "idle", 0.4, undefined, false);
    o.root.rotation.y = AZ + Math.PI / 2; // his right side to the camera, toes to the right
    s.add(o.root);
    o.root.updateMatrixWorld(true);
    const r = o.root;
    const toe0 = at(bone(r, "RightToe_End")), hipR0 = at(bone(r, "RightUpLeg")), hipL0 = at(bone(r, "LeftUpLeg"));
    const side0 = hipR0.clone().sub(hipL0); side0.y = 0; side0.normalize();
    // the push-off: tip him forward over his toes, so the heel comes up and the shin leans into the stride
    const pivot = new THREE.Group(); pivot.position.copy(toe0); s.add(pivot); pivot.updateMatrixWorld(true);
    pivot.attach(r);
    pivot.rotateOnWorldAxis(side0, STRIDE);
    pivot.updateMatrixWorld(true);
    const ankle = at(bone(r, "RightFoot")), toe = at(bone(r, "RightToe_End")), knee = at(bone(r, "RightLeg"));
    const hipR = at(bone(r, "RightUpLeg")), hipL = at(bone(r, "LeftUpLeg"));
    const sideN = side0;
    const fwd = toe.clone().sub(ankle); fwd.y = 0; fwd.normalize();
    const cuts = [keep(sideN, hipR.clone().lerp(hipL, 0.5)), // only his right leg ...
      keep(sideN.clone().negate(), knee.clone().addScaledVector(sideN, o.h * 0.05)), // ... not the hand hanging beside it
      keep(UP.clone().negate().addScaledVector(VIEW, LEAN), hipR.clone().lerp(knee, 0.9))]; // knee down; leans away from the camera (no hollow leg)
    clip(r, cuts);
    const pts = pointsOf(r, cuts, 1);
    const heel = ankle.clone().addScaledVector(fwd, -o.h * 0.03); heel.y = o.h * 0.015;
    const dust = new THREE.Scene(); // its own pass: the soft puff must not join the leg in despeck
    dust.add(puffs(46, 5, (rr) => {
      const k = rr();
      return { p: heel.clone().addScaledVector(fwd, -o.h * (0.01 + 0.08 * k)).add(new THREE.Vector3(0, o.h * 0.05 * k * rr(), 0)),
        size: o.h * (0.03 + 0.05 * k), color: new THREE.Color("#a5967c"), alpha: 0.5 - 0.32 * k };
    }));
    pts.push(heel.clone().addScaledVector(fwd, -o.h * 0.09));
    const leg = despeck(shoot(s, pts), 1500);
    const puff = shoot(dust, pts); // same points, same framing
    const g = leg.getContext("2d")!; g.globalCompositeOperation = "destination-over"; g.drawImage(puff, 0, 0);
    return leg;
  },
  hook_length() { // a long slack chain paying out from a winch drum (coils still wound), the hook resting at its end
    const s = new THREE.Scene();
    const F = new THREE.Vector3(VIEW.x, 0, VIEW.z).normalize(), R = RIGHT.clone(); // on the ground: towards the camera, screen right
    const R0 = Number(Q.get("dr") ?? "13"), LEN = Number(Q.get("dl") ?? "24"), SC = Number(Q.get("sc") ?? "1.9"), PITCH = 5.4 * SC;
    const flangeR = R0 * 1.6;
    const axis = R.clone().multiplyScalar(Number(Q.get("dax") ?? "0.55")).addScaledVector(F, -1).normalize(); // end face half to the camera
    const centre = R.clone().multiplyScalar(Number(Q.get("dx") ?? "25")).addScaledVector(F, Number(Q.get("dz") ?? "-70")).setY(flangeR);
    const drum = winchDrum(R0, LEN);
    drum.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), axis.clone().negate()); // crank end towards the camera
    drum.position.copy(centre); s.add(drum);
    // coils still wound: a helix of links round the barrel, between the flanges
    const side = new THREE.Vector3().crossVectors(axis, UP).normalize(); // horizontal, across the drum
    const helix: THREE.Vector3[] = [], TURNS = 3.2, cr = R0 + 1.3 * SC; // links snug on the barrel, inside the flanges
    for (let k = 0; k <= 160; k++) {
      const t = k / 160, a = t * TURNS * Math.PI * 2 + Math.PI / 2;
      helix.push(centre.clone().addScaledVector(axis, (t - 0.5) * (LEN - 6)).addScaledVector(UP, Math.cos(a) * cr).addScaledVector(side, Math.sin(a) * cr));
    }
    const coil = chainAlong(new THREE.CatmullRomCurve3(helix), PITCH, SC, (_u, p) => p.clone().sub(centre).sub(axis.clone().multiplyScalar(p.clone().sub(centre).dot(axis))));
    s.add(coil);
    // the hook resting at the front left, shank level, curve below, point up, eye towards the drum
    const h = meatHook();
    aim(h, R.clone().negate()); h.scale.set(1, -1, 1).multiplyScalar(Number(Q.get("hs") ?? "1")); // mirrored: eye to the right, curve still hangs down
    const hookAt = R.clone().multiplyScalar(Number(Q.get("hx") ?? "-30")).addScaledVector(F, Number(Q.get("hz") ?? "60")).setY(Number(Q.get("hy") ?? "23"));
    h.position.copy(hookAt); s.add(h);
    h.updateMatrixWorld(true);
    const eye = new THREE.Vector3(-16, 0, 0).applyMatrix4(h.matrixWorld);
    // the paid-out chain: from the bottom of the drum's front, a loose S across the ground to the hook's eye
    const leave = helix[helix.length - 1];
    const ground = 1.8 * SC, A = Number(Q.get("amp") ?? "26"); // the S swings across the run, drum to hook
    const start = leave.clone().setY(ground), end = eye.clone().setY(ground);
    const run = end.clone().sub(start), across = new THREE.Vector3().crossVectors(UP, run).normalize();
    const along = (t: number, sw: number) => start.clone().addScaledVector(run, t).addScaledVector(across, sw * A);
    const path = [leave, along(0.08, 0.2).setY(ground + 2), along(0.3, 1), along(0.55, 0), along(0.76, -0.9), along(0.9, -0.5).setY(ground + (eye.y - ground) * 0.45), eye]; // rises gently to the eye
    const pay = chainAlong(new THREE.CatmullRomCurve3(path, false, "centripetal"), PITCH, SC, () => UP);
    s.add(pay);
    console.log("hook_length: paid-out chain", pay.children.length, "links,", Math.round(new THREE.CatmullRomCurve3(path).getLength()), "units; hook", Math.round(40 * h.scale.x), "units");
    return shoot(s, [...pointsOf(drum, [], 1), ...pointsOf(h, [], 1), ...pointsOf(pay, [], 2), ...pointsOf(coil, [], 4)]);
  },
  health: healthBust,
  damage() { // the meat hook through a raw haunch, a few dark drips
    const s = new THREE.Scene();
    const ham = haunch();
    ham.scale.setScalar(1.25);
    ham.rotation.set(0.2, AZ, 0.35);
    s.add(ham);
    const h = meatHook(); aim(h, SCREEN_UP.clone().addScaledVector(RIGHT, -0.15)); // shank up, the point through the meat
    h.scale.setScalar(1.15);
    h.position.copy(SCREEN_UP).multiplyScalar(12).addScaledVector(RIGHT, -6);
    // the point comes out of the meat's front: the part of the curve inside the ham is hidden by it
    s.add(h);
    ham.updateMatrixWorld(true);
    const low = new THREE.Box3().setFromObject(ham).min;
    s.add(drips([new THREE.Vector3(0.2, low.y + 1, 2), new THREE.Vector3(-3, low.y - 3, 1), new THREE.Vector3(3.5, low.y + 3, 3)].map((p) => p.add(new THREE.Vector3(0, 0, 0))), 1.1));
    return shoot(s, [...pointsOf(ham, [], 1), ...pointsOf(h, [], 1), new THREE.Vector3(0, low.y - 5, 0)]);
  },
  armor() { // a rough iron pauldron strapped on with leather, studded, scratched
    const s = new THREE.Scene();
    const p = pauldron(iron, true);
    p.rotation.set(0.35, AZ, -0.35);
    s.add(p);
    s.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) (m.material as THREE.Material).side = THREE.DoubleSide; });
    return shoot(s, pointsOf(s, [], 1));
  },
};
const SPRITES = GAME === "chonk-sticks" ? CHONK : BLING;
/** Dark iron on dark cells: these get a brighter key and a much stronger rim. */
const IRON_LIT = new Set(GAME === "chonk-sticks" ? ["hook_speed", "hitbox", "hook_length", "damage", "armor"] : ["armor"]);
if (GAME === "chonk-sticks") { CHARACTERS.add("run_speed"); CHARACTERS.delete("move_speed"); CHARACTERS.delete("count"); CHARACTERS.delete("regen"); }

async function bake() {
  const keys = ONLY.length ? ONLY : GAME === "chonk-sticks" ? Object.keys(CHONK_CELLS) : SHOPS[GAME].items.map((i) => i.key);
  if (keys.some((k) => CHARACTERS.has(k))) await loadOrc(); // only the Warrok renders need the private art
  const cell = (k: string, i: number): [number, number] => GAME === "chonk-sticks" ? CHONK_CELLS[k] : [i % COLS, Math.floor(i / COLS)];
  const cols = GAME === "chonk-sticks" ? 4 : COLS, rows = GAME === "chonk-sticks" ? 2 : Math.ceil(keys.length / COLS);
  const atlas = document.createElement("canvas");
  atlas.width = cols * FRAME; atlas.height = rows * FRAME;
  const g = atlas.getContext("2d")!;
  const frames: Record<string, { x: number; y: number; w: number; h: number }> = {};
  const cells: Record<string, string> = {};
  keys.forEach((k, i) => {
    const f = SPRITES[k];
    if (!f) throw new Error(`no sprite recipe for ${k}`);
    const [cx, cy] = cell(k, i), x = cx * FRAME, y = cy * FRAME;
    BOOST = CHARACTERS.has(k) ? CHAR_BOOST : IRON_LIT.has(k) ? 1.5 : 1;
    const c = f();
    g.drawImage(c, x, y);
    cells[k] = c.toDataURL("image/png");
    frames[k] = { x, y, w: FRAME, h: FRAME };
  });
  document.body.append(atlas);
  const json = { image: "shop.png", width: atlas.width, height: atlas.height, frames };
  (window as any).__bake = ONLY.length ? { cells, json } : { png: atlas.toDataURL("image/png"), json };
}

bake().catch((e) => { (window as any).__bake = { error: String(e?.stack ?? e) }; document.body.append(String(e)); });
