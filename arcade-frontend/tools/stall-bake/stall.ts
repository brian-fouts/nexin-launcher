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
import { loadRock } from "../../src/games/stoneShader";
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
/** Hide: tan leather, fine pores and long stretch marks (no blotches), two stitched seams, a darker sun-faded hem band.
 * `shift` nudges the pigment. */
const hide = (shift: number) => canvasTex(256, 256, (g, r) => {
  const gr = g.createLinearGradient(0, 0, 256, 0);
  gr.addColorStop(0, shift ? "#6f4f33" : "#7a5836"); gr.addColorStop(0.5, shift ? "#80603f" : "#8a6842"); gr.addColorStop(1, shift ? "#6a4b30" : "#735333");
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) { const v = r(); g.fillStyle = v < 0.5 ? "rgba(45,28,14,.18)" : "rgba(160,125,85,.14)"; g.fillRect(r() * 256, r() * 256, 1, 1); } // pores
  for (let i = 0; i < 40; i++) { const y = r() * 256; g.strokeStyle = `rgba(55,35,18,${0.06 + r() * 0.08})`; g.lineWidth = 0.6 + r(); g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(85, y + (r() - 0.5) * 10, 170, y + (r() - 0.5) * 10, 256, y + (r() - 0.5) * 6); g.stroke(); } // stretch marks
  for (const y of [86, 170]) { // seams: a ridge line and cross stitches
    g.strokeStyle = "rgba(35,20,10,.65)"; g.lineWidth = 2; g.beginPath(); g.moveTo(0, y); g.lineTo(256, y + 2); g.stroke();
    g.strokeStyle = "rgba(205,180,140,.7)"; g.lineWidth = 1;
    for (let x = 3; x < 256; x += 7) { g.beginPath(); g.moveTo(x, y - 3); g.lineTo(x + 3, y + 4); g.stroke(); }
  }
  g.fillStyle = "rgba(40,24,12,.35)"; g.fillRect(244, 0, 12, 256); // the hem band at the front edge (u = 1)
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

/** The castle's stone look (stoneShader.ts: toned grey, CC0 rock grain projected along each face's main axis), done with
 * box-projected UVs and a plain map: the rock file is so dark that the shader's grain barely shows. */
const STONE_SCALE = 0.08; // the castle's grain size (castleSprite.ts)
function rockAll(root: THREE.Object3D, rock: THREE.Texture) {
  root.updateMatrixWorld(true);
  const p = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3();
  const mat = new THREE.MeshStandardMaterial({ map: rock, color: new THREE.Color("#ada392").multiplyScalar(Number(new URLSearchParams(location.search).get("sgrey") ?? "1.2")), roughness: 0.95, metalness: 0, bumpMap: rock, bumpScale: 1.2 });
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry.clone().toNonIndexed(); g.computeVertexNormals();
    const pos = g.attributes.position, nor = g.attributes.normal, uv = new Float32Array(pos.count * 2);
    nm.getNormalMatrix(m.matrixWorld);
    for (let t = 0; t < pos.count; t += 3) { // one projection per triangle, from its face normal
      n.set(0, 0, 0); for (let k = 0; k < 3; k++) n.add(new THREE.Vector3().fromBufferAttribute(nor, t + k));
      n.applyMatrix3(nm).normalize();
      const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
      for (let k = 0; k < 3; k++) {
        p.fromBufferAttribute(pos, t + k).applyMatrix4(m.matrixWorld);
        const [u, v] = ax >= ay && ax >= az ? [p.z, p.y] : ay >= az ? [p.x, p.z] : [p.x, p.y];
        uv[(t + k) * 2] = u * STONE_SCALE; uv[(t + k) * 2 + 1] = v * STONE_SCALE;
      }
    }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    m.geometry = g; m.material = mat;
  });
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
  rockAll(base, rock);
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
  // the hide: sags between the beams, folds running down the slope, a heavy rolled hem along the front that dips between the pegs.
  // Kept inside the footprint: from x 1 (behind the back beam) to x 31 (over the counter).
  const AWN_X0 = 1, AWN_X1 = 31;
  const span = AWN_X1 - AWN_X0, rise = AWN_BACK - AWN_FRONT;
  const slope = Math.hypot(span, rise);
  const sheet = new THREE.PlaneGeometry(slope, FD + 4, 24, 30);
  const pos = sheet.attributes.position;
  const fold = (u: number, v: number) => Math.sin(v * Math.PI * 6 + 0.7) * 0.8 * (0.35 + u) + Math.sin(v * Math.PI * 13 + 2) * 0.3 * u;
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) / slope) + 0.5, v = pos.getY(i) / (FD + 4) + 0.5;
    const sag = Math.sin(u * Math.PI) * 3.2 * (0.6 + 0.4 * Math.sin(v * Math.PI)); // deepest mid-span
    const lip = u > 0.86 ? Math.pow((u - 0.86) / 0.14, 2) * (4 + Math.abs(Math.sin(v * Math.PI * 3)) * 3) : 0; // the front edge droops between pegs
    pos.setZ(i, -sag - fold(u, v) - lip);
  }
  sheet.computeVertexNormals();
  const awn = new THREE.Mesh(sheet, new THREE.MeshStandardMaterial({ map: hide(shift), bumpMap: WEAR, bumpScale: 0.4, roughness: 0.8, side: THREE.DoubleSide }));
  awn.rotation.set(-Math.PI / 2, 0, 0);
  const tilt = Math.atan2(rise, span);
  const holder = new THREE.Group();
  holder.add(awn);
  holder.rotation.z = -tilt;
  holder.position.set((AWN_X0 + AWN_X1) / 2, (AWN_BACK + AWN_FRONT) / 2 + 2.2, FD / 2);
  awn.castShadow = awn.receiveShadow = true;
  s.add(holder);
  // the rolled hem: a rope-thick roll of hide following the drooping front edge
  holder.updateMatrixWorld(true);
  const hemPts: THREE.Vector3[] = [];
  for (let k = 0; k <= 30; k++) { // the sheet's own front-edge vertices (u = 1), into stall space
    const v = k / 30, yv = (v - 0.5) * (FD + 4);
    const lip = 4 + Math.abs(Math.sin(v * Math.PI * 3)) * 3;
    hemPts.push(awn.localToWorld(new THREE.Vector3(slope / 2, yv, -fold(1, v) - lip - 0.6)));
  }
  const hem = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hemPts), 60, 1.1, 6), new THREE.MeshStandardMaterial({ color: shift ? "#4d3522" : "#553a24", roughness: 0.85 }));
  hem.castShadow = true;
  s.add(hem);
  // --- spare hooks on chains from the front beam, between the posts
  // (low over the counter, so their shadows land on the counter, not out on the grass)
  const arm = (z: number) => box(8, 1.6, 1.6, woodM, PX + 3, AWN_FRONT - 3, z); // short pegs out over the counter
  s.add(arm(FD * 0.3), arm(FD * 0.5), arm(FD * 0.7));
  s.add(hangingHook(PX + 6, AWN_FRONT - 4, FD * 0.3, 7, 0.3), hangingHook(PX + 6, AWN_FRONT - 4, FD * 0.5, 8, -0.4), hangingHook(PX + 6, AWN_FRONT - 4, FD * 0.7, 6, 0.9));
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
  lan.position.set(FW + 1, 66, 8);
  const lamArm = box(FW + 2 - PX, 1, 1, frame, (PX + FW + 2) / 2, 74, 8); lamArm.castShadow = true;
  const hang = box(0.5, 5, 0.5, frame, FW + 1, 72, 8);
  s.add(lan, lamArm, hang);
  if (lit) {
    const pl = new THREE.PointLight("#ffa040", 3000, 140, 1.1);
    pl.position.set(FW + 1, 63, 8);
    s.add(pl);
    // warm light pools: a strong one on the counter top under the lantern, a wide one on the ground in front of the counter
    const glow = (a0: number, seed: number) => canvasTex(128, 128, (g) => {
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, `rgba(255,170,80,${a0})`); gr.addColorStop(0.5, `rgba(250,135,45,${a0 * 0.6})`); gr.addColorStop(1, "rgba(240,120,30,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    }, seed);
    const pool = (w: number, d: number, a0: number, x: number, y: number, z: number) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: glow(a0, 1), transparent: true, depthWrite: false, toneMapped: false }));
      p.rotation.x = -Math.PI / 2; p.position.set(x, y, z); s.add(p);
    };
    pool(16, 34, 0.75, FW - 6, BASE_H + COUNTER_T + 0.3, 14); // on the counter
    pool(46, 64, 0.78, FW + 8, 0.3, 22); // on the ground in front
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
  // the castle's CC0 rock, levelled: the file is very dark (mean ~25/255), so its grain barely moves the castle shader.
  // Stretched to grey around 0.62 with +-0.22 per standard deviation, desaturated; the stone colour comes from the material.
  const img = (await loadRock()).image as HTMLImageElement;
  const rc = document.createElement("canvas"); rc.width = img.width; rc.height = img.height;
  const rg = rc.getContext("2d")!; rg.drawImage(img, 0, 0);
  const id = rg.getImageData(0, 0, rc.width, rc.height), d = id.data;
  let sum = 0, sq = 0; const N = d.length / 4;
  for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; sum += l; sq += l * l; }
  const mean = sum / N, sd = Math.sqrt(sq / N - mean * mean) || 1;
  for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; const v = Math.max(0, Math.min(255, 255 * (0.62 + ((l - mean) / sd) * 0.22))); d[i] = d[i + 1] = d[i + 2] = v; }
  rg.putImageData(id, 0, 0);
  const rock = new THREE.CanvasTexture(rc);
  rock.wrapS = rock.wrapT = THREE.RepeatWrapping; rock.colorSpace = THREE.SRGBColorSpace;
  const frames: Record<string, string> = {};
  for (const right of [false, true]) for (const lit of [false, true]) {
    const c = await frame(right, lit, rock);
    document.body.appendChild(c);
    frames[`${right ? "right" : "left"}-${lit ? "on" : "off"}`] = c.toDataURL("image/png");
  }
  (window as any).__bake = { frames };
}
bake();
