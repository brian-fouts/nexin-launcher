// Offline bake of the Chonk Sticks shop stall (docs/art/chonk-shop.md Part A): an orc war-camp trader's stall on a
// squat base of castle stone (Kenney Castle Kit wall pieces with the game's stone look), a heavy timber counter, a hide
// awning on rough posts, spare meat hooks on chains, a rack with a haunch, and a lantern that is lit while you can shop.
// Four frames: left / right bank x lantern off / on. Rendered with the orcs' camera (iceBoardCamera tiltCamera, TILT):
// ground points land 1:1 on the 2D map, a height h shows h * tan(TILT) higher. Sun from the top left, like the rocks.
//
// Run: the vite dev server for arcade-frontend, then
//   python3 tools/stall-bake/save.py http://localhost:5300 public/sprites/chonk-sticks
// Units are world px (the arena's); y is up; the left stall's rect is x 0..36, z 0..60 with its counter facing +x.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { TILT } from "../../src/games/iceBoardCamera";
import { loadRock, stoneAll } from "../../src/games/stoneShader";
import { STALL_FOOT, STALL_FRAME, STALL_SCALE } from "../../src/games/chonkStallLogic";

const FW = STALL_FOOT.w, FD = STALL_FOOT.h; // footprint 36 x 60 (the server's solid rect)
const BASE_H = 34; // stone base; counter top ~ 44 = an orc's waist (orcs are ~ 99 tall)
const COUNTER_T = 9;
const TOP = BASE_H + COUNTER_T;
const AWN_FRONT = 86, AWN_BACK = 98;
const PX = 23; // the front posts / beam stand behind the counter, so the counter, hooks and lantern stay in view from above // awning ~ an orc's head height, sloping down toward the counter

function rng(seed: number) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function canvasTex(w: number, h: number, paint: (g: CanvasRenderingContext2D, r: () => number) => void, seed: number, srgb = true) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  paint(c.getContext("2d")!, rng(seed));
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
/** Dark, weathered timber: long grain, a few knots, adze marks. */
const WOOD = canvasTex(256, 256, (g, r) => {
  g.fillStyle = "#4a3320"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 140; i++) {
    const y = r() * 256, v = r();
    g.strokeStyle = `rgba(${v < 0.5 ? "30,20,12" : "110,82,54"},${0.25 + r() * 0.35})`;
    g.lineWidth = 0.6 + r() * 2;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= 256; x += 32) g.lineTo(x, y + Math.sin(x / 40 + v * 6) * 2 + (r() - 0.5) * 1.5);
    g.stroke();
  }
  for (let k = 0; k < 4; k++) { const x = r() * 256, y = r() * 256; g.fillStyle = "rgba(25,15,8,.6)"; g.beginPath(); g.ellipse(x, y, 7, 3, 0, 0, Math.PI * 2); g.fill(); }
}, 3);
/** Hide: tan leather with darker blotches, stitched seams and scorch at the edge. `shift` nudges the pigment. */
const hide = (shift: number) => canvasTex(256, 256, (g, r) => {
  g.fillStyle = shift ? "#7d5a3a" : "#86623d"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${50 + r() * 40},${30 + r() * 25},${15 + r() * 15},${0.12 + r() * 0.2})`; g.beginPath(); g.arc(r() * 256, r() * 256, 8 + r() * 34, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = "rgba(40,24,12,.7)"; g.lineWidth = 2; g.setLineDash([5, 4]);
  for (const x of [85, 171]) { g.beginPath(); g.moveTo(x + (r() - 0.5) * 6, 0); g.lineTo(x + (r() - 0.5) * 6, 256); g.stroke(); }
  g.setLineDash([]);
}, 11 + shift);
const WEAR = canvasTex(128, 128, (g, r) => {
  g.fillStyle = "#808080"; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 300; i++) { const v = Math.floor(90 + r() * 90); g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(r() * 128, r() * 128, 1 + r() * 3, 1 + r() * 3); }
}, 5, false);

const woodM = new THREE.MeshStandardMaterial({ map: WOOD, roughness: 0.9, metalness: 0, bumpMap: WOOD, bumpScale: 0.5 });
const ironM = new THREE.MeshStandardMaterial({ color: "#3f3c39", roughness: 1, roughnessMap: WEAR, metalness: 0.6 });
const ropeM = new THREE.MeshStandardMaterial({ color: "#6b5a3e", roughness: 1 });

function box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, map?: [number, number]) {
  const geo = new THREE.BoxGeometry(w, h, d);
  if (map) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * map[0], uv.getY(i) * map[1]); }
  const b = new THREE.Mesh(geo, m);
  b.position.set(x, y, z);
  b.castShadow = b.receiveShadow = true;
  return b;
}
/** A rough post: a slightly tapered, slightly leaning log. */
function post(x: number, z: number, h: number, lean: number) {
  const p = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.7, h, 7), woodM);
  p.position.set(x, TOP + h / 2, z);
  p.rotation.z = lean;
  p.castShadow = p.receiveShadow = true;
  return p;
}
/** A meat hook on a short chain, hanging from (x, y, z): iron, worn, barbed, like the thrown one. */
function hangingHook(x: number, y: number, z: number, links: number, turn: number) {
  const g = new THREE.Group();
  for (let i = 0; i < links; i++) {
    const l = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.45, 6, 12), ironM);
    l.scale.set(1, 1.5, 1);
    l.position.y = -1.9 - i * 2.9;
    l.rotation.y = i % 2 ? Math.PI / 2 : 0;
    l.castShadow = true;
    g.add(l);
  }
  const bottom = -2 - links * 2.9;
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 6, 6), ironM);
  shank.position.y = bottom - 3; shank.castShadow = true;
  const curve = new THREE.Mesh(new THREE.TorusGeometry(3, 0.75, 6, 16, Math.PI * 1.3), ironM);
  curve.rotation.z = Math.PI; curve.position.set(3, bottom - 6, 0); curve.castShadow = true;
  const barb = new THREE.Mesh(new THREE.ConeGeometry(0.6, 2.4, 5), ironM);
  barb.position.set(5.6, bottom - 4.6, 0); barb.rotation.z = 0.5;
  g.add(shank, curve, barb);
  g.position.set(x, y, z);
  g.rotation.y = turn;
  return g;
}
/** Raw meat with a pale fat cap and its bone: the haunch on the rack. */
function haunch() {
  const tex = canvasTex(128, 128, (g, r) => {
    g.fillStyle = "#6a241d"; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 160; i++) { const v = r(); g.fillStyle = `rgba(${90 + v * 60},${25 + v * 18},${22 + v * 12},.4)`; g.beginPath(); g.arc(r() * 128, r() * 128, 2 + r() * 8, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = "rgba(220,198,170,.75)"; g.fillRect(0, 0, 128, 14);
  }, 21);
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 12; i++) { const t = i / 12; prof.push(new THREE.Vector2(Math.max(0.01, Math.sin(Math.PI * Math.pow(t, 0.75)) * 6 * (1 - 0.55 * t)), -7 + t * 14)); }
  const g = new THREE.Group();
  const meat = new THREE.Mesh(new THREE.LatheGeometry(prof, 18), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 }));
  meat.scale.z = 0.85; meat.castShadow = true;
  const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 6, 8), new THREE.MeshStandardMaterial({ color: "#c9b994", roughness: 0.75 }));
  bone.position.y = 9.5; bone.castShadow = true;
  g.add(meat, bone);
  return g;
}

async function kitWall(): Promise<THREE.Object3D> {
  const g = await new GLTFLoader().loadAsync("/models/castle/wall.glb");
  return g.scene;
}

/** The stall, left bank (counter toward +x). `lit`: the lantern burns. */
async function stall(lit: boolean, shift: number, rock: THREE.Texture): Promise<THREE.Group> {
  const s = new THREE.Group();
  // --- the stone base: Castle Kit wall pieces around the footprint, stone look, then a stone fill inside
  const wall = await kitWall();
  const wb = new THREE.Box3().setFromObject(wall), ws = wb.getSize(new THREE.Vector3());
  const piece = (len: number, x: number, z: number, rotY: number) => {
    const w = wall.clone(true);
    w.scale.set(len / ws.x, BASE_H / ws.y, 6 / ws.z);
    const holder = new THREE.Group();
    w.position.set(-(wb.min.x + ws.x / 2) * len / ws.x, -wb.min.y * BASE_H / ws.y, -(wb.min.z + ws.z / 2) * 6 / ws.z);
    holder.add(w);
    holder.position.set(x, 0, z);
    holder.rotation.y = rotY;
    holder.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = m.receiveShadow = true; } });
    return holder;
  };
  const base = new THREE.Group();
  base.add(piece(FD / 2, FW - 3, FD / 4, Math.PI / 2), piece(FD / 2, FW - 3, (3 * FD) / 4, Math.PI / 2)); // front (two pieces)
  base.add(piece(FD / 2, 3, FD / 4, Math.PI / 2), piece(FD / 2, 3, (3 * FD) / 4, Math.PI / 2)); // back
  base.add(piece(FW, FW / 2, 3, 0), piece(FW, FW / 2, FD - 3, 0)); // ends
  base.add(box(FW - 8, BASE_H - 2, FD - 8, new THREE.MeshStandardMaterial({ color: "#8f8a80" }), FW / 2, (BASE_H - 2) / 2, FD / 2));
  stoneAll(base, rock, 0.11);
  s.add(base);
  // --- the counter: a heavy timber slab, overhanging the stone a little toward the buyer, and a plank deck behind it
  s.add(box(12, COUNTER_T, FD + 2, woodM, FW - 6, BASE_H + COUNTER_T / 2, FD / 2, [1, 3]));
  s.add(box(FW - 12, 3, FD - 4, woodM, (FW - 12) / 2 + 1, BASE_H + 1.5, FD / 2, [1, 2]));
  // --- posts and the awning: two rough posts at the counter, two taller at the back
  const postH = (top: number) => top - TOP;
  s.add(post(PX, 4, postH(AWN_FRONT), -0.03), post(PX, FD - 4, postH(AWN_FRONT), 0.02));
  s.add(post(3, 5, postH(AWN_BACK), 0.02), post(3, FD - 5, postH(AWN_BACK), -0.02));
  const beamF = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, FD + 4, 7), woodM);
  beamF.rotation.x = Math.PI / 2; beamF.position.set(PX, AWN_FRONT, FD / 2); beamF.castShadow = true;
  const beamB = beamF.clone(); beamB.position.set(3, AWN_BACK, FD / 2);
  s.add(beamF, beamB);
  // the hide: a sagging sheet from the back beam to past the front beam (the far edge hangs ragged)
  const span = PX + 10, rise = AWN_BACK - AWN_FRONT;
  const slope = Math.hypot(span, rise);
  const sheet = new THREE.PlaneGeometry(slope, FD + 8, 10, 12);
  const pos = sheet.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) / slope) + 0.5, v = pos.getY(i) / (FD + 8) + 0.5;
    const sag = Math.sin(u * Math.PI) * 2.2 + Math.sin(v * Math.PI * 3) * 0.6 * u; // sags between the beams, ripples
    pos.setZ(i, -sag);
  }
  sheet.computeVertexNormals();
  const awn = new THREE.Mesh(sheet, new THREE.MeshStandardMaterial({ map: hide(shift), roughness: 0.85, side: THREE.DoubleSide }));
  awn.rotation.order = "YXZ";
  awn.rotation.set(-Math.PI / 2, 0, 0);
  const tilt = Math.atan2(rise, span);
  const holder = new THREE.Group();
  holder.add(awn);
  holder.rotation.z = -tilt;
  holder.position.set(PX - span / 2 + 3, (AWN_BACK + AWN_FRONT) / 2 + 2.5, FD / 2);
  awn.castShadow = awn.receiveShadow = true;
  s.add(holder);
  // --- spare hooks on chains from the front beam, between the posts
  const arm = (z: number) => box(13, 1.6, 1.6, woodM, PX + 6, AWN_FRONT - 3, z); // short pegs out over the counter
  s.add(arm(FD * 0.3), arm(FD * 0.5), arm(FD * 0.7));
  s.add(hangingHook(PX + 11, AWN_FRONT - 4, FD * 0.3, 5, 0.3), hangingHook(PX + 11, AWN_FRONT - 4, FD * 0.5, 7, -0.4), hangingHook(PX + 11, AWN_FRONT - 4, FD * 0.7, 4, 0.9));
  // --- a rack at the back end with a haunch hung on it
  s.add(box(2.4, 34, 2.4, woodM, 6, TOP + 17, FD - 12), box(2.4, 34, 2.4, woodM, 16, TOP + 17, FD - 12), box(14, 2, 2.6, woodM, 11, TOP + 33, FD - 12));
  const ham = haunch(); ham.rotation.z = Math.PI; ham.position.set(11, TOP + 21, FD - 12);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 4, 5), ropeM); cord.position.set(11, TOP + 30.5, FD - 12);
  s.add(ham, cord);
  // --- the lantern: on an iron arm off the front post nearest the buyer
  const lan = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ color: "#2e2b28", roughness: 0.7, metalness: 0.6 });
  const glassM = new THREE.MeshStandardMaterial({ color: lit ? "#ffd58a" : "#3a3530", emissive: lit ? new THREE.Color("#ffb347") : new THREE.Color(0), emissiveIntensity: lit ? 3.2 : 0, roughness: 0.3, transparent: !lit, opacity: lit ? 1 : 0.85 });
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 6, 6), glassM);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(3.4, 3, 6), frame); cap.position.y = 4.4;
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 1.2, 6), frame); foot.position.y = -3.6;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.3, 5, 10), frame); ring.position.y = 6.6;
  lan.add(glass, cap, foot, ring);
  lan.traverse((o) => { (o as THREE.Mesh).castShadow = true; });
  lan.position.set(FW + 5, 66, 8);
  const lamArm = box(FW + 6 - PX, 1, 1, frame, (PX + FW + 6) / 2, 74, 8); lamArm.castShadow = true;
  const hang = box(0.5, 5, 0.5, frame, FW + 5, 72, 8);
  s.add(lan, lamArm, hang);
  if (lit) {
    const pl = new THREE.PointLight("#ffb050", 900, 90, 1.2);
    pl.position.set(FW + 5, 64, 8);
    s.add(pl);
    // the warm pool on the ground in front of the counter
    const pool = canvasTex(128, 128, (g) => {
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, "rgba(255,190,100,.42)"); gr.addColorStop(0.5, "rgba(255,170,80,.18)"); gr.addColorStop(1, "rgba(255,160,70,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    }, 1);
    const p = new THREE.Mesh(new THREE.PlaneGeometry(56, 70), new THREE.MeshBasicMaterial({ map: pool, transparent: true, depthWrite: false }));
    p.rotation.x = -Math.PI / 2; p.position.set(FW + 16, 0.3, 22);
    s.add(p);
  }
  return s;
}

async function frame(right: boolean, lit: boolean, rock: THREE.Texture): Promise<HTMLCanvasElement> {
  const { x0, y0, w, h } = STALL_FRAME;
  const W = Math.round(w * STALL_SCALE), H = Math.round(h * STALL_SCALE);
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1);
  r.setSize(W, H);
  r.setClearColor(0x000000, 0);
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  const s = await stall(lit, right ? 1 : 0, rock);
  if (right) { s.scale.x = -1; s.position.x = FW; } // the mirror image; same sun
  scene.add(s);
  scene.add(new THREE.HemisphereLight("#dfe8ff", "#6b7a53", lit ? 1.7 : 1.9));
  const fill = new THREE.DirectionalLight("#cdd8ff", 0.7); fill.position.set(FW / 2 + 40, 80, FD / 2 + 160); scene.add(fill); // sky fill on the faces toward the camera
  const sun = new THREE.DirectionalLight("#fff1dc", 2.6);
  sun.position.set(FW / 2 - 50, 230, FD / 2 - 62); // top left of the screen (-x, -z) and high: shadow to the bottom right
  sun.target.position.set(FW / 2, 0, FD / 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -120, right: 120, top: 120, bottom: -120, near: 1, far: 500 });
  sun.shadow.bias = -0.0005;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: 0.38 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(FW / 2, 0, FD / 2); ground.receiveShadow = true;
  scene.add(ground);
  // the orcs' camera: orthographic, tilted TILT from straight down, ground 1:1 with the 2D map
  const cx = x0 + w / 2, cz = y0 + h / 2, c = Math.cos(TILT), dist = 1500;
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, (h / 2) * c, (-h / 2) * c, 1, 4000);
  cam.position.set(cx, dist * c, cz + dist * Math.sin(TILT));
  cam.up.set(0, 1, 0);
  cam.lookAt(cx, 0, cz);
  cam.updateProjectionMatrix();
  if (location.search.includes("debug")) { // the footprint outline, to check the ground lands on the rect
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(FW, FD)), new THREE.LineBasicMaterial({ color: "#ff00ff" }));
    e.rotation.x = -Math.PI / 2; e.position.set(FW / 2, 0.5, FD / 2);
    scene.add(e);
  }
  r.render(scene, cam);
  const out = document.createElement("canvas");
  out.width = W; out.height = H;
  out.getContext("2d")!.drawImage(r.domElement, 0, 0);
  r.dispose();
  return out;
}

async function bake() {
  const rock = await loadRock();
  const frames: Record<string, string> = {};
  for (const right of [false, true]) for (const lit of [false, true]) {
    const c = await frame(right, lit, rock);
    document.body.appendChild(c);
    frames[`${right ? "right" : "left"}-${lit ? "on" : "off"}`] = c.toDataURL("image/png");
  }
  (window as any).__bake = { frames };
}
bake();
