// Offline bake of the Chonk Sticks shop stall: the shared merchant's bazaar stall (src/games/merchantStall.ts,
// docs/art/shop-stall.md; it replaced the orc war-camp stall of docs/art/chonk-shop.md Part A). Four frames: left /
// right bank x lanterns off / on. Rendered with the orcs' camera (iceBoardCamera tiltCamera, TILT): ground points land
// 1:1 on the 2D map, a height h shows h * tan(TILT) higher. Sun from the top left, like the rocks.
//
// Run: the vite dev server for arcade-frontend, then
//   python3 tools/stall-bake/save.py http://localhost:5300 public/sprites/chonk-sticks
// Units are world px (the arena's); y is up; the left stall's rect is x 0..36, z 0..60 with its counter facing +x.
import * as THREE from "three";
import { TILT } from "../../src/games/iceBoardCamera";
import { STALL_FOOT, STALL_FRAME, STALL_SCALE } from "../../src/games/chonkStallLogic";
import { buildMerchantStall } from "../../src/games/merchantStall";

const FW = STALL_FOOT.w, FD = STALL_FOOT.h; // footprint 36 x 60 (the server's solid rect)

/** The stall plus, when lit, a warm light pool on the ground in front of the counter (the in-reach tell). */
function stall(lit: boolean): THREE.Group {
  const s = buildMerchantStall({ w: FW, d: FD, lit });
  if (lit) {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d")!, gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,170,80,.7)"); gr.addColorStop(0.5, "rgba(250,135,45,.4)"); gr.addColorStop(1, "rgba(240,120,30,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const p = new THREE.Mesh(new THREE.PlaneGeometry(40, 70), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
    p.rotation.x = -Math.PI / 2; p.position.set(FW + 8, 0.3, FD / 2); s.add(p);
  }
  return s;
}

async function frame(right: boolean, lit: boolean): Promise<HTMLCanvasElement> {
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
  const s = stall(lit);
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
  const frames: Record<string, string> = {};
  for (const right of [false, true]) for (const lit of [false, true]) {
    const c = await frame(right, lit);
    document.body.appendChild(c);
    frames[`${right ? "right" : "left"}-${lit ? "on" : "off"}`] = c.toDataURL("image/png");
  }
  (window as any).__bake = { frames };
}
bake();
