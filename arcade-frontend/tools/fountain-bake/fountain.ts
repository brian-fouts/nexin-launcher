// Offline bake of the Chonk Sticks river fountain (docs/art/chonk-sticks.md "Inventory plan step 3b"): a squat,
// crude well-head of rough wet stone blocks in the river, bound with a rusted iron band, a carved boar-skull spout on
// the upstream rim, an old meat hook on a chain over the side and two bones wedged in the stones. Everything is made
// here in code (three.js) with the CC0 Rock035 scan (ambientCG, public/art-textures/ice) on the stone; only the baked
// sprite ships. Rendered with the orcs' camera (iceBoardCamera TILT, like tools/stall-bake): ground points land 1:1 on
// the 2D map, a height h shows h * tan(TILT) higher; sun from the top left, shadow to the bottom right.
//
// Run: the vite dev server for arcade-frontend, then
//   node tools/fountain-bake/save.mjs http://localhost:<port> public/sprites/chonk-sticks
// Frames: fountain (the game's) and fountain-debug (the r 45 collision circle as a 1 px magenta outline: the ±6 check).
import * as THREE from "three";
import { TILT } from "../../src/games/iceBoardCamera";
import { BASIN, FOUNTAIN_FRAME, FOUNTAIN_R, FOUNTAIN_SCALE, RIM_H } from "../../src/games/chonkFountainLogic";

const TEX = "/art-textures/ice/";
const rnd = (i: number, s: number) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const noise3 = (x: number, y: number, z: number) => // cheap smooth-ish noise for vertex colours and chipping
  0.5 + 0.25 * Math.sin(x * 0.31 + y * 0.17 + 1.3) * Math.sin(z * 0.27 - x * 0.11) + 0.25 * Math.sin(y * 0.53 + z * 0.41 + x * 0.07);

async function tex(name: string, color: boolean): Promise<THREE.Texture> {
  const t = await new THREE.TextureLoader().loadAsync(TEX + name);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Colours each vertex by its world height: green-black slime and moss low down, wet and dark to the waterline, dry
 *  and paler on top (brief A: darker and glossier up to the waterline, matte on the rim). */
function weather(g: THREE.BufferGeometry, m: THREE.Matrix4, dry = 1) {
  const p = g.attributes.position, n = g.attributes.normal, cols = new Float32Array(p.count * 3), v = new THREE.Vector3(), nn = new THREE.Vector3();
  const nm = new THREE.Matrix3().getNormalMatrix(m);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(m);
    nn.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
    const nz = noise3(v.x, v.y, v.z), y = v.y + (nz - 0.5) * 6;
    const wet = 1 - THREE.MathUtils.smoothstep(y, 4, 18); // 1 at the water, 0 by the middle course
    const moss = (1 - THREE.MathUtils.smoothstep(y, 2, 14)) * THREE.MathUtils.smoothstep(nz, 0.3, 0.55);
    const top = Math.max(0, nn.y) * THREE.MathUtils.smoothstep(v.y, RIM_H - 6, RIM_H); // the rim's upper faces: dry, sunlit
    const r = 1, gg = 1, b = 1, _w = wet + moss; void _w; // (wet and moss: per pixel in wetStone)
    const lift = 1 + 0.1 * top * dry;
    cols[i * 3] = r * lift; cols[i * 3 + 1] = gg * lift; cols[i * 3 + 2] = b * lift;
  }
  g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
}

/** Chips the block's corners: pushes each vertex in by a hash of its position (crude, hand-cut stone). */
function chip(g: THREE.BufferGeometry, seed: number, amt: number) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = noise3(x * 3 + seed, y * 3, z * 3 - seed);
    p.setXYZ(i, x * (1 - amt * k * 0.008), y * (1 - amt * k * 0.008), z - amt * (k - 0.5) * 0.6);
  }
  g.computeVertexNormals();
}

/** One curved block: an annular sector a0..a1 (radians round y), radii rIn..rOut, from y0 up h. */
function block(a0: number, a1: number, rIn: number, rOut: number, y0: number, h: number, seed: number, mat: THREE.Material): THREE.Mesh {
  const bev = 1.3, s = new THREE.Shape();
  const ri = rIn + bev, ro = rOut - bev, b0 = a0 + bev / rOut, b1 = a1 - bev / rOut;
  s.absarc(0, 0, ro, b0, b1, false);
  s.absarc(0, 0, ri, b1, b0, true);
  const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 5 });
  chip(g, seed, 2.2);
  // (shape x, y) -> world (x, -z): rotate so the extrusion stands up
  g.rotateX(-Math.PI / 2); g.translate(0, y0 + bev, 0);
  const uv = g.attributes.uv; // its own patch of the scan: no two blocks alike
  const ou = rnd(seed, 1) * 3, ov = rnd(seed, 2) * 3;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 60 + ou, uv.getY(i) / 60 + ov);
  const m = new THREE.Mesh(g, mat);
  m.rotation.set((rnd(seed, 3) - 0.5) * 0.03, (rnd(seed, 4) - 0.5) * 0.02, (rnd(seed, 5) - 0.5) * 0.03);
  m.updateMatrix();
  weather(g, m.matrix);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** A canvas texture of dark iron eaten by rust: orange-brown blooms and streaks running down. */
function rustTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 256; c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#4a382c"; g.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 90; i++) {
    const x = rnd(i, 7) * 256, y = rnd(i, 8) * 64, r = 2 + rnd(i, 9) * 9;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    const hue = rnd(i, 10) < 0.55 ? "170,84,34" : "120,64,36";
    gr.addColorStop(0, `rgba(${hue},.85)`); gr.addColorStop(1, `rgba(${hue},0)`);
    g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  g.strokeStyle = "rgba(110,52,22,.45)";
  for (let i = 0; i < 30; i++) { const x = rnd(i, 11) * 256; g.lineWidth = 1 + rnd(i, 12) * 2; g.beginPath(); g.moveTo(x, 20 + rnd(i, 13) * 30); g.lineTo(x + 1, 64); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  return t;
}

/** The banks' rock look from the Rock035 scan (the 2D rocks lay it in "overlay" over #aaa294): the scan's own detail
 *  (luminance, contrast stretched round its mean) on a weathered grey-brown, so the fountain is the same stone. */
function bankStone(scan: THREE.Texture): THREE.CanvasTexture {
  const im = scan.image as HTMLImageElement, c = document.createElement("canvas");
  c.width = im.width; c.height = im.height;
  const g = c.getContext("2d")!; g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), p = d.data;
  let mean = 0;
  for (let i = 0; i < p.length; i += 4) mean += 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2];
  mean /= p.length / 4;
  for (let i = 0; i < p.length; i += 4) {
    const l = 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2], v = Math.min(1, Math.max(0, 0.5 + (l - mean) / 70)), f = 0.5 + 0.72 * v;
    p[i] = Math.min(255, 122 * f); p[i + 1] = Math.min(255, 112 * f); p[i + 2] = Math.min(255, 96 * f);
  }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

/** The basin's water: the river's violet-blue, the sky's light on its far half, shaded dark under the near and far walls. */
function basinWater(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const lin = g.createLinearGradient(0, 0, 0, 128); // (circle uv: v up = -z, the far side, at the top of the canvas)
  lin.addColorStop(0, "#141a30"); lin.addColorStop(0.35, "#232b50"); lin.addColorStop(0.7, "#191f3c"); lin.addColorStop(1, "#0d1122");
  g.fillStyle = lin; g.fillRect(0, 0, 128, 128);
  const rim = g.createRadialGradient(64, 64, 40, 64, 64, 64);
  rim.addColorStop(0, "rgba(8,10,24,0)"); rim.addColorStop(1, "rgba(8,10,24,.7)");
  g.fillStyle = rim; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

async function fountain(): Promise<THREE.Group> {
  const [scan, nrm] = await Promise.all([tex("rock_color.jpg", true), tex("rock_normal.jpg", false)]);
  const col = bankStone(scan);
  const grp = new THREE.Group();
  /** Wet and slimy toward the waterline per pixel (by world height, broken up by the scan's own light/dark): darker
   *  and glossier below the band, green-black slime in the low crevices (brief A). */
  const wetStone = (m: THREE.MeshStandardMaterial) => {
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vWY;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvWY = (modelMatrix * vec4(transformed, 1.0)).y;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vWY;\nfloat gWet = 0.0;")
        .replace("#include <map_fragment>", `#include <map_fragment>
          float lum = dot(diffuseColor.rgb, vec3(.3, .59, .11));
          float yy = vWY + (lum - 0.12) * 60.0;
          gWet = 1.0 - smoothstep(4.0, 20.0, yy);
          float moss = (1.0 - smoothstep(-2.0, 11.0, yy)) * (1.0 - smoothstep(0.05, 0.16, lum));
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.5, 0.52, 0.55), gWet);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.035, 0.012), clamp(moss * 1.6, 0.0, 0.9));`)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.22, gWet);");
    };
    return m;
  };
  const stone = (rough: number) => wetStone (new THREE.MeshStandardMaterial({ map: col, normalMap: nrm, normalScale: new THREE.Vector2(1.4, 1.4), vertexColors: true, roughness: rough, metalness: 0 }));
  const mats = [stone(0.42), stone(0.6), stone(0.85)]; // wet and glossy low, matte rim
  const { rOut, rTop, wall, courses } = BASIN;
  // the mortar core behind the joints: dark, wet
  const core = new THREE.Mesh(new THREE.CylinderGeometry(rTop - 1.8, rOut - 1.8, RIM_H - 1.5, 40, 1, true), new THREE.MeshStandardMaterial({ color: "#1d1d18", roughness: 0.6, side: THREE.DoubleSide }));
  core.position.y = (RIM_H - 1.5) / 2 - 1; grp.add(core);
  let y = -3; // the first course starts under the water (the shadow plane hides it): a clean waterline
  courses.forEach((h0, c) => {
    const h = c === 0 ? h0 + 3 : h0, n = c === 1 ? 12 : 13, off = (c % 2) * 0.5;
    const yMid = Math.max(0, y + h / 2), rO = rOut + (rTop - rOut) * (yMid / RIM_H);
    for (let i = 0; i < n; i++) {
      const seed = c * 100 + i, jit = (rnd(seed, 6) - 0.5) * 0.12;
      const a0 = ((i + off + jit) / n) * Math.PI * 2, a1 = ((i + 1 + off + jit * 0.5) / n) * Math.PI * 2 - 0.035;
      const mid = -(a0 + a1) / 2, lip = Math.abs(Math.atan2(Math.sin(mid - BASIN.lip), Math.cos(mid - BASIN.lip))) < Math.PI / n;
      const hh = h + (c === 2 ? (rnd(seed, 7) - 0.5) * 2.4 - (lip ? 3.5 : 0) : 0); // the rim's uneven top; the overflow notch
      const out = c === 0 ? rOut : rO + (rnd(seed, 8) - 0.5) * 1.2; // the bottom course exactly on the collision circle
      grp.add(block(a0, a1, out - wall - (rnd(seed, 9) - 0.5) * 1.5, out, y, hh, seed, mats[c]));
    }
    y += h;
  });
  // the water in the basin: dark, glossy, a hand below the rim
  const water = new THREE.Mesh(new THREE.CircleGeometry(rTop - wall + 1, 40), new THREE.MeshStandardMaterial({ map: basinWater(), roughness: 0.25, metalness: 0.3 }));
  water.rotation.x = -Math.PI / 2; water.position.y = BASIN.water; grp.add(water);
  // the rusted iron band round the middle course, with rivets
  const rB = rOut + (rTop - rOut) * (BASIN.band.y / RIM_H) + 1.4;
  const rust = rustTexture(); rust.repeat.set(4, 1);
  const iron = new THREE.MeshStandardMaterial({ map: rust, roughness: 0.62, metalness: 0.55 });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(rB, rB + 0.1, BASIN.band.h, 64, 1, true), iron);
  band.position.y = BASIN.band.y; band.castShadow = true; grp.add(band);
  const rivetG = new THREE.SphereGeometry(0.75, 8, 6);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + 0.1, rv = new THREE.Mesh(rivetG, iron);
    rv.position.set(Math.cos(a) * (rB + 0.3), BASIN.band.y, Math.sin(a) * (rB + 0.3)); grp.add(rv);
  }
  grp.add(head(col, nrm));
  grp.add(hookOnChain());
  grp.add(bones());
  grp.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return grp;
}

/** The spout: a crude carved boar skull on a plinth block, upstream (-z), facing the basin (+z). */
function head(col: THREE.Texture, nrm: THREE.Texture): THREE.Group {
  const g = new THREE.Group(), { z, base } = BASIN.head;
  const carved = new THREE.MeshStandardMaterial({ map: col, normalMap: nrm, normalScale: new THREE.Vector2(1.8, 1.8), color: "#c4bba8", roughness: 0.8 });
  const dark = new THREE.MeshStandardMaterial({ color: "#2a2118", roughness: 0.95 }); // recesses: deep brown, not black
  const pale = new THREE.MeshStandardMaterial({ map: col, color: "#f2e6c8", roughness: 0.7 }); // tusks: worn smooth, paler
  const lump = (geo: THREE.BufferGeometry, amt: number, seed: number) => { // hacked out with a chisel: lumpy, chipped
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), zz = p.getZ(i), k = 1 + amt * (noise3(x * 2.1 + seed, y * 2.3, zz * 1.9) - 0.5) + amt * 0.5 * (rnd(Math.round(x * 3 + y * 7 + zz * 11), seed) - 0.5);
      p.setXYZ(i, x * k, y * k, zz * k);
    }
    geo.computeVertexNormals();
    return geo;
  };
  const plinth = new THREE.Mesh(lump(new THREE.BoxGeometry(22, 9, 15, 4, 2, 3), 0.08, 3), carved);
  plinth.position.set(0, base + 4, z - 1); g.add(plinth);
  // a boar's skull hacked out of one block: a low cranium, a long tapering snout, deep sockets on its sides under a
  // heavy brow, a broken nasal hole the water spits from, two chipped tusks curling up (no ears: it's a skull)
  const skull = new THREE.Mesh(lump(new THREE.SphereGeometry(8.5, 14, 10), 0.18, 5), carved);
  skull.scale.set(1, 0.72, 1.15); skull.position.set(0, base + 14.5, z - 2); g.add(skull);
  const crest = new THREE.Mesh(lump(new THREE.BoxGeometry(4, 4, 12, 1, 1, 3), 0.2, 6), carved); // the ridge along the top
  crest.position.set(0, base + 19.5, z - 4); crest.rotation.x = 0.15; g.add(crest);
  const brow = new THREE.Mesh(lump(new THREE.BoxGeometry(16, 3, 5, 4, 1, 1), 0.15, 7), carved);
  brow.position.set(0, base + 17.2, z + 4.2); brow.rotation.x = 0.3; g.add(brow);
  const snout = new THREE.Mesh(lump(new THREE.CylinderGeometry(2.8, 6, 17, 6, 4), 0.16, 9), carved);
  snout.rotation.x = Math.PI / 2 + 0.16; snout.position.set(0, base + 10.8, z + 9.5); g.add(snout);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(2.2, 8, 6), dark); // set deep into the stone
    eye.scale.set(0.75, 0.9, 1); eye.position.set(s * 5.6, base + 15, z + 3.5); g.add(eye);
    const tusk = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3( // chipped stone tusks curling up
      new THREE.Vector3(s * 3.4, base + 8.4, z + 13), new THREE.Vector3(s * 7.4, base + 7.6, z + 15.5), new THREE.Vector3(s * 7, base + 12.6, z + 14.2)), 6, 0.95, 5), pale);
    g.add(tusk);
  }
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(1.4, 7, 5), dark); // the broken nasal hole the water spits from
  jaw.scale.set(1.2, 0.8, 0.6); jaw.position.set(0, base + 9.4, z + 17.6); g.add(jaw);
  const k = BASIN.head.scale; // a touch larger than carved: it has to read at the game camera (scaled round its base)
  const outer = new THREE.Group(); // tipped back so the face looks up at the camera; scaled and turned round its base
  outer.position.set(0, base, z); outer.scale.setScalar(k); outer.rotation.x = BASIN.head.tilt;
  g.position.set(0, -base, -z); outer.add(g);
  return outer as THREE.Group;
}

/** An old meat hook on a short chain hanging over the rim, right-front. */
function hookOnChain(): THREE.Group {
  const g = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: "#3b302a", roughness: 0.55, metalness: 0.65 });
  const a = 0.35, r = BASIN.rTop + 1.2; // angle from +x toward +z (downstream right)
  const link = new THREE.TorusGeometry(1.4, 0.42, 6, 10);
  for (let i = 0; i < 6; i++) { // over the rim top, then down the face
    const m = new THREE.Mesh(link, iron), onTop = i < 2;
    const rr = onTop ? r - 4 + i * 2.6 : r + 0.4, yy = onTop ? RIM_H + 0.8 : RIM_H - 1.5 - (i - 2) * 2.6;
    m.position.set(Math.cos(a) * rr, yy, Math.sin(a) * rr);
    m.rotation.set(onTop ? Math.PI / 2 : 0, -a + (i % 2) * Math.PI / 2, 0);
    g.add(m);
  }
  const hook = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.7, 6, 14, Math.PI * 1.35), iron);
  hook.position.set(Math.cos(a) * (r + 1.2), RIM_H - 17.5, Math.sin(a) * (r + 1.2)); hook.rotation.set(0, -a + Math.PI / 2, Math.PI * 0.85);
  g.add(hook);
  return g;
}

/** Two old bones wedged in the rim's joints (pale ochre, half hidden). */
function bones(): THREE.Group {
  const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: "#c2ae84", roughness: 0.75 });
  for (const [a, rot] of [[2.55, 0.5], [3.6, -0.4]]) {
    const b = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 8, 7), mat); shaft.rotation.z = Math.PI / 2; b.add(shaft);
    const k1 = new THREE.Mesh(new THREE.SphereGeometry(1.5, 8, 6), mat); k1.position.set(4.3, 0.2, 0); k1.scale.set(1, 0.8, 1.2); b.add(k1);
    const k2 = new THREE.Mesh(new THREE.SphereGeometry(1.1, 8, 6), mat); k2.position.set(-4.1, 0, 0.6); b.add(k2);
    const k3 = new THREE.Mesh(new THREE.SphereGeometry(1.0, 8, 6), mat); k3.position.set(-4.0, 0, -0.8); b.add(k3);
    const r = BASIN.rTop - BASIN.wall / 2;
    b.position.set(Math.cos(a) * r, RIM_H + 0.3, Math.sin(a) * r); b.rotation.set(0.15, -a + rot, 0.2);
    g.add(b);
  }
  return g;
}

async function frame(debug: boolean): Promise<HTMLCanvasElement> {
  const { x0, y0, w, h } = FOUNTAIN_FRAME;
  const W = Math.round(w * FOUNTAIN_SCALE), H = Math.round(h * FOUNTAIN_SCALE);
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setPixelRatio(1); r.setSize(W, H); r.setClearColor(0x000000, 0);
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  scene.add(await fountain());
  scene.add(new THREE.HemisphereLight("#dfe8ff", "#4a5a70", 2.2)); // the river under it: a cool bounce
  const fill = new THREE.DirectionalLight("#cdd8ff", 1.1); fill.position.set(40, 80, 160); scene.add(fill);
  const sun = new THREE.DirectionalLight("#fff1dc", 2.8); // the stall's sun: top left of the screen, high
  sun.position.set(-50, 230, -62); sun.target.position.set(0, 0, 0);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -120, right: 120, top: 120, bottom: -120, near: 1, far: 600 });
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.5; sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  // the water surface: only the cast shadow (a soft darker patch on the water), and it hides the stone below y 0
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), new THREE.ShadowMaterial({ opacity: 0.34, color: "#0a1030" }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  if (debug) {
    const pts = new THREE.EllipseCurve(0, 0, FOUNTAIN_R, FOUNTAIN_R).getPoints(180).map((p) => new THREE.Vector3(p.x, 0.2, p.y));
    const ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: "#ff00ff", depthTest: false }));
    ring.renderOrder = 10; scene.add(ring);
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
  const frames: Record<string, string> = {};
  for (const debug of [false, true]) {
    const c = await frame(debug);
    document.body.appendChild(c);
    frames[debug ? "fountain-debug" : "fountain"] = c.toDataURL("image/png");
  }
  (window as any).__bake = { frames };
}
bake().catch((e) => { (window as any).__bake = { error: String(e) }; });
