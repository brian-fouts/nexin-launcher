// Offline bake of the Chonk Sticks Wall (docs/art/chonk-sticks.md "Inventory plan step 6: the Wall"): an orc war-camp
// wall of rough stakes driven upright side by side, bark on, ends hacked to pale points, lashed with rope at two heights,
// a couple of rusted iron bands, one slanted prop on the back; dirt and moss at the foot on a bank, wet and dark below
// the waterline in the river. Four damage stages (fresh / chipped and cracked / split stakes and a band hanging loose /
// leaning, gaps and a stake broken off) and the fallen pose. Built here in code (three.js) with the CC0 ambientCG
// Bark007 and Wood049 scans (tools/wall-bake/tex, credits in public/sprites/chonk-sticks/CREDITS.txt); only the baked
// sprites ship. The orcs' camera (iceBoardCamera TILT, like tools/fountain-bake): ground points land 1:1 on the 2D map,
// a height h shows h * tan(TILT) higher; sun from the top left, shadow to the bottom right.
//
// Run: the vite dev server for arcade-frontend, then
//   node tools/wall-bake/save.mjs http://localhost:<port> public/sprites/chonk-sticks [--debug-dir <dir>]
// Frames: wall-s0..s3, wall-fallen (bank) and the same with -river; wall-debug (stage 0 with the 24 x 120 rect as a
// 1 px magenta outline: the ±6 footprint check, never shipped).
import * as THREE from "three";
import { TILT } from "../../src/games/iceBoardCamera";
import { WALL_FRAME, WALL_H, WALL_L, WALL_SCALE, WALL_W } from "../../src/games/chonkWallLogic";

const TEX = "/tools/wall-bake/tex/";
const rnd = (i: number, s: number) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const noise3 = (x: number, y: number, z: number) =>
  0.5 + 0.25 * Math.sin(x * 0.31 + y * 0.17 + 1.3) * Math.sin(z * 0.27 - x * 0.11) + 0.25 * Math.sin(y * 0.53 + z * 0.41 + x * 0.07);

async function tex(name: string, color: boolean, rx = 1, ry = 1): Promise<THREE.Texture> {
  const t = await new THREE.TextureLoader().loadAsync(TEX + name);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Bark: the scan's own detail on a dark weathered brown (Bark007 is lichen-grey; brief: matte, worn). */
function barkColour(scan: THREE.Texture): THREE.CanvasTexture {
  const im = scan.image as HTMLImageElement, c = document.createElement("canvas");
  c.width = im.width; c.height = im.height;
  const g = c.getContext("2d")!; g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const l = (0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2]) / 255, f = 0.35 + 0.95 * l * l;
    p[i] = Math.min(255, 118 * f); p[i + 1] = Math.min(255, 92 * f); p[i + 2] = Math.min(255, 66 * f);
  }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

/** Split/hacked wood: Wood049's grain, bleached grey-tan by weather. */
function paleWood(scan: THREE.Texture): THREE.CanvasTexture {
  const im = scan.image as HTMLImageElement, c = document.createElement("canvas");
  c.width = im.width; c.height = im.height;
  const g = c.getContext("2d")!; g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const l = (0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2]) / 255, f = 0.45 + 0.75 * l;
    p[i] = Math.min(255, 150 * f); p[i + 1] = Math.min(255, 128 * f); p[i + 2] = Math.min(255, 98 * f);
  }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Dark iron eaten by rust: orange-brown blooms and streaks running down. */
function rustTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 256; c.height = 32;
  const g = c.getContext("2d")!;
  g.fillStyle = "#3f3028"; g.fillRect(0, 0, 256, 32);
  for (let i = 0; i < 70; i++) {
    const x = rnd(i, 7) * 256, y = rnd(i, 8) * 32, r = 2 + rnd(i, 9) * 7;
    const gr = g.createRadialGradient(x, y, 0, x, y, r), hue = rnd(i, 10) < 0.55 ? "160,80,34" : "112,60,34";
    gr.addColorStop(0, `rgba(${hue},.85)`); gr.addColorStop(1, `rgba(${hue},0)`);
    g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** Rough-hewn: pushes each vertex in/out by smooth noise (no two stakes alike). */
function rough(geo: THREE.BufferGeometry, seed: number, amt: number) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + amt * (noise3(x * 2.3 + seed * 5, y * 0.7, z * 2.1 - seed) - 0.5);
    p.setXYZ(i, x * k, y, z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Vertex colours by world height: moss and dirt at the foot on a bank; wet and dark below the waterline in the river. */
function weather(mesh: THREE.Mesh, water: boolean) {
  mesh.updateMatrixWorld(true);
  const g = mesh.geometry, p = g.attributes.position, cols = new Float32Array(p.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
    const nz = noise3(v.x * 1.7, v.y, v.z * 1.3);
    let r = 1, gg = 1, b = 1;
    if (water) { // wet, dark and a little green below ~0.3 m (13 units), drying above
      const wet = 1 - THREE.MathUtils.smoothstep(v.y + (nz - 0.5) * 3, 10, 15);
      r = 1 - 0.55 * wet; gg = 1 - 0.5 * wet; b = 1 - 0.52 * wet;
    } else { // dirt splashed up the foot, moss in patches
      const foot = 1 - THREE.MathUtils.smoothstep(v.y + (nz - 0.5) * 5, 2, 10), moss = foot * THREE.MathUtils.smoothstep(nz, 0.45, 0.62);
      r = 1 - 0.3 * foot - 0.25 * moss; gg = 1 - 0.22 * foot + 0.05 * moss; b = 1 - 0.38 * foot - 0.3 * moss;
    }
    cols[i * 3] = r; cols[i * 3 + 1] = gg; cols[i * 3 + 2] = b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
}

type Mats = { bark: THREE.Material; pale: THREE.Material; rope: THREE.Material; iron: THREE.Material; dark: THREE.Material; dirt: THREE.Material; moss: THREE.Material };

const N = 8; // stakes along the 120-unit run
/** One stake: a rough barked log of radius r and height h, its top hacked to a faceted pale point (chipped: blunter,
 *  knocked askew); `broken`: snapped off at that height with a jagged pale break instead. */
function stake(m: Mats, r: number, h: number, seed: number, chipped: number, broken = 0): THREE.Group {
  const g = new THREE.Group(), tipH = 15 + rnd(seed, 3) * 6; // hacked to a long point: reads as a stake, not a disc
  const shaftH = broken > 0 ? broken : h - tipH;
  const shaft = new THREE.Mesh(rough(new THREE.CylinderGeometry(r, r * 1.06, shaftH, 11, 8), seed, 0.16), m.bark);
  shaft.position.y = shaftH / 2;
  const uv = shaft.geometry.attributes.uv; // its own patch of bark
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.7 + rnd(seed, 4), uv.getY(i) * shaftH / 60 + rnd(seed, 5));
  g.add(shaft);
  if (broken > 0) { // the snapped top: a jagged pale stump
    const top = new THREE.Mesh(rough(new THREE.ConeGeometry(r * 1.02, 6, 7, 2), seed + 9, 0.7), m.pale);
    top.position.y = shaftH + 1.5; top.rotation.set(rnd(seed, 6) * 0.6, 0, rnd(seed, 7) * 0.5); top.scale.y = -0.6;
    g.add(top);
  } else {
    const tip = new THREE.Mesh(rough(new THREE.ConeGeometry(r * 1.0, tipH * (1 - 0.45 * chipped), 5, 3), seed + 3, 0.3), m.pale);
    tip.position.y = shaftH + (tipH * (1 - 0.45 * chipped)) / 2; tip.rotation.set((rnd(seed, 8) - 0.5) * 0.25 * chipped, rnd(seed, 9) * 3, (rnd(seed, 10) - 0.5) * 0.35 * chipped);
    g.add(tip);
  }
  return g;
}

/** A crack in the bark facing the camera: a thin dark sliver. */
function crack(m: Mats, x: number, y: number, z: number, len: number, tilt: number): THREE.Mesh {
  const c = new THREE.Mesh(new THREE.BoxGeometry(0.7, len, 0.7), m.dark);
  c.position.set(x, y, z); c.rotation.z = tilt;
  return c;
}

/** A rope run along the wall on one side at height y, wrapping in and out round each stake and sagging between. */
function rope(m: Mats, side: number, y: number, xs: number[], zs: number[], rs: number[], sag: number): THREE.Mesh {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < xs.length; i++) {
    pts.push(new THREE.Vector3(xs[i] + side * (rs[i] + 0.6), y, zs[i] - 4));
    pts.push(new THREE.Vector3(xs[i] + side * (rs[i] + 0.9), y + 0.5, zs[i] + 4));
    if (i < xs.length - 1) pts.push(new THREE.Vector3((xs[i] + xs[i + 1]) / 2 + side * ((rs[i] + rs[i + 1]) / 2 - 1.2), y - sag, (zs[i] + zs[i + 1]) / 2));
  }
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 4, 0.7, 6), m.rope);
}

/** The wall at a damage stage (0..3) or fallen (4), for a bank or the river. */
function wall(m: Mats, stage: number, water: boolean): THREE.Group {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const xs: number[] = [], zs: number[] = [], rs: number[] = [], hs: number[] = [];
  for (let i = 0; i < N; i++) {
    xs.push((rnd(i, 1) - 0.5) * 4.4); zs.push(-WALL_L / 2 + 7.5 + i * ((WALL_L - 15) / (N - 1)) + (rnd(i, 2) - 0.5) * 2);
    rs.push(6.4 + rnd(i, 3) * 1.6); hs.push(WALL_H - 9 + rnd(i, 4) * 13);
  }
  const fallen = stage === 4;
  const gone = stage >= 3 ? [2, 5] : [], split = stage >= 2 ? [1, 6] : [], brokenAt = stage >= 3 ? 4 : -1;
  for (let i = 0; i < N; i++) {
    if (gone.includes(i)) continue;
    const chipped = stage >= 1 && (i % 3 === 0 || stage >= 2) ? Math.min(1, 0.6 + 0.2 * stage) : 0;
    if (fallen) { // lying on the ground, toppled toward +x, a bit scattered
      const s = stake(m, rs[i], hs[i], i, 0.8);
      if (i % 3 === 1) continue; // a few rolled away or under the others: gaps in the heap
      s.rotation.set((rnd(i, 11) - 0.5) * 0.2, (rnd(i, 12) - 0.5) * 0.9, -Math.PI / 2 + (rnd(i, 13) - 0.5) * 0.1);
      s.position.set(xs[i] - 6 + rnd(i, 14) * 10, rs[i] * 0.85, zs[i] + (rnd(i, 15) - 0.5) * 6);
      body.add(s);
      continue;
    }
    if (split.includes(i)) { // split down the middle: two halves sprung apart
      for (const sd of [-1, 1]) {
        const s = stake(m, rs[i] * 0.72, hs[i] - 4, i * 7 + sd, chipped);
        s.position.set(xs[i] + sd * 1.2, 0, zs[i] + sd * 3.4); s.rotation.set(sd * 0.06, 0, sd * 0.07);
        body.add(s);
      }
      continue;
    }
    const s = stake(m, rs[i], hs[i], i, chipped, i === brokenAt ? 24 : 0);
    s.position.set(xs[i], 0, zs[i]);
    s.rotation.set((rnd(i, 5) - 0.5) * (0.03 + 0.03 * stage), 0, (rnd(i, 6) - 0.5) * (0.03 + 0.03 * stage));
    body.add(s);
  }
  if (!fallen) {
    const keep = (a: number[]) => a.filter((_, i) => !gone.includes(i));
    const kx = keep(xs), kz = keep(zs), kr = keep(rs);
    for (const [side, y] of [[1, 17], [-1, 17], [1, 43], [-1, 45]] as const) body.add(rope(m, side, y - (stage >= 3 ? 3 : 0), kx, kz, kr, 1.2 + stage * 0.8));
    // the iron bands: across the front faces on the +x side (one hangs loose from stage 2, further at 3)
    const band = (y: number, z0: number, z1: number, loose: number) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.2, z1 - z0), m.iron), pivot = new THREE.Group();
      b.position.set(0, 0, (z1 - z0) / 2); pivot.add(b);
      pivot.position.set(9.6, y, z0); pivot.rotation.x = -loose; // hinged at its z0 end: the far end drops
      body.add(pivot);
    };
    band(30, -WALL_L / 2 + 2, WALL_L / 2 - 6, 0);
    band(52, -WALL_L / 2 + 8, 10, stage >= 3 ? 0.75 : stage >= 2 ? 0.4 : 0);
    // nails holding the bands: dark studs
    for (let i = 0; i < N; i += 2) { const n = new THREE.Mesh(new THREE.SphereGeometry(0.9, 6, 4), m.iron); n.position.set(10.4, 30, zs[i]); body.add(n); }
    // the prop on the back: a slanted pole braced from the ground to the upper rope
    const prop = stake(m, 3.4, 36, 41, 0); // a short pole from the ground behind (-x, within the footprint's 6) to the top rope
    prop.rotation.set(0, 0, -0.36); prop.position.set(-17.5, 0, 6); // (rotation.z < 0 tips its top toward +x, the wall)
    if (stage >= 3) { prop.rotation.z = -0.62; prop.position.x = -16; } // slipped
    body.add(prop);
    if (stage >= 1) { // cracks facing the camera (+z sides and the fronts)
      const n = stage === 1 ? 4 : stage === 2 ? 8 : 11;
      for (let k = 0; k < n; k++) {
        const i = (k * 3) % N; if (gone.includes(i)) continue;
        body.add(crack(m, xs[i] + (rnd(k, 20) - 0.5) * rs[i] * 1.2, 18 + rnd(k, 21) * 30, zs[i] + rs[i] * 0.85, 8 + rnd(k, 22) * 10, (rnd(k, 23) - 0.5) * 0.4));
      }
    }
    if (stage >= 3) body.rotation.z = -0.1; // leaning toward +x
  } else { // the bands and a rope fallen with them
    const b = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.2, 90), m.iron); b.position.set(22, 1.5, 0); b.rotation.set(Math.PI / 2 - 0.1, 0.2, 0.1); body.add(b);
    body.add(rope(m, 1, 2, xs.map((x) => x + 20), zs, rs.map(() => 2), 0.5));
  }
  if (!water) { // dirt mounded at the foot and moss on it (bank only; nothing round the wall in the river)
    for (let k = 0; k < 14; k++) {
      const d = new THREE.Mesh(rough(new THREE.SphereGeometry(4 + rnd(k, 30) * 3, 9, 6), k, 0.4), rnd(k, 31) < 0.25 ? m.moss : m.dirt);
      d.scale.set(1, 0.16, 1.3); d.position.set((rnd(k, 32) - 0.5) * 14, 0, -WALL_L / 2 + 6 + k * ((WALL_L - 12) / 13));
      root.add(d);
    }
  }
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) { const me = o as THREE.Mesh; me.castShadow = me.receiveShadow = true; }
  });
  root.updateMatrixWorld(true);
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) weather(o as THREE.Mesh, water); });
  return root;
}

async function mats(): Promise<Mats> {
  const [bc, bn, wc] = await Promise.all([tex("bark007_color_512.jpg", true), tex("bark007_normal_512.jpg", false), tex("wood049_color_512.jpg", true)]);
  const vc = { vertexColors: true };
  return {
    bark: new THREE.MeshStandardMaterial({ map: barkColour(bc), normalMap: bn, normalScale: new THREE.Vector2(1.3, 1.3), roughness: 0.95, ...vc }),
    pale: new THREE.MeshStandardMaterial({ map: paleWood(wc), roughness: 0.9, ...vc }),
    rope: new THREE.MeshStandardMaterial({ color: "#5c4c34", roughness: 1, ...vc }),
    iron: new THREE.MeshStandardMaterial({ map: rustTexture(), roughness: 0.7, metalness: 0.5, ...vc }),
    dark: new THREE.MeshStandardMaterial({ color: "#17110c", roughness: 1 }),
    dirt: new THREE.MeshStandardMaterial({ color: "#4e3e2c", roughness: 1, ...vc }),
    moss: new THREE.MeshStandardMaterial({ color: "#4c5a2a", roughness: 1, ...vc }),
  };
}

async function frame(m: Mats, stage: number, water: boolean, debug: boolean): Promise<HTMLCanvasElement> {
  const { x0, y0, w, h } = WALL_FRAME;
  const W = Math.round(w * WALL_SCALE), H = Math.round(h * WALL_SCALE);
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1); r.setSize(W, H); r.setClearColor(0x000000, 0);
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.1;
  const scene = new THREE.Scene();
  scene.add(wall(m, stage, water));
  scene.add(new THREE.HemisphereLight(water ? "#dfe8ff" : "#eef0ff", water ? "#4a5a70" : "#4a5a32", 2.0));
  const fill = new THREE.DirectionalLight("#cdd8ff", 0.9); fill.position.set(40, 80, 160); scene.add(fill);
  const sun = new THREE.DirectionalLight("#fff1dc", 2.8); // the stall's and fountain's sun: top left of the screen, high
  sun.position.set(-50, 230, -62); sun.target.position.set(0, 0, 0);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -120, right: 120, top: 120, bottom: -120, near: 1, far: 600 });
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.5; sun.shadow.radius = 5;
  scene.add(sun, sun.target);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.ShadowMaterial({ opacity: water ? 0.36 : 0.46, color: "#000000" }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  if (debug) {
    const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([a, b]) => new THREE.Vector3(a * WALL_W / 2, 0.3, b * WALL_L / 2));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: "#ff00ff", depthTest: false }));
    line.renderOrder = 10; scene.add(line);
  }
  const cx = x0 + w / 2, cz = y0 + h / 2, c = Math.cos(TILT), dist = 1500;
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, (h / 2) * c, (-h / 2) * c, 1, 4000);
  cam.position.set(cx, dist * c, cz + dist * Math.sin(TILT)); cam.up.set(0, 1, 0); cam.lookAt(cx, 0, cz); cam.updateProjectionMatrix();
  r.render(scene, cam);
  const out = document.createElement("canvas"); out.width = W; out.height = H;
  out.getContext("2d")!.drawImage(r.domElement, 0, 0);
  r.dispose();
  return out;
}

async function bake() {
  const m = await mats(), frames: Record<string, string> = {};
  for (const water of [false, true]) for (let s = 0; s <= 4; s++) {
    const c = await frame(m, s, water, false);
    document.body.appendChild(c);
    frames[`wall-${s === 4 ? "fallen" : "s" + s}${water ? "-river" : ""}`] = c.toDataURL("image/webp", 0.86);
  }
  frames["wall-debug"] = (await frame(m, 0, false, true)).toDataURL("image/png");
  (window as any).__bake = { frames };
}
bake().catch((e) => { (window as any).__bake = { error: String(e) }; });
