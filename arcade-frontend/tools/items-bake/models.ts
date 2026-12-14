// The 3D builds behind Chonk Sticks' item sprites and icons (inventory plan step 7, docs/art/chonk-sticks.md): the
// totem (a carved, weathered post), the mine (a tarred clay powder pot), the blast, smoke and water column, made in
// code (three.js) with the CC0 ambientCG Wood049 / Bark007 scans the Wall uses (tools/wall-bake/tex). Matte, worn orc
// war-camp materials; no glow, no team colour. Shared by items.ts (the game's sprites) and icons.ts (the item icons).
import * as THREE from "three";
import { noise3, paleWood, rough, tex } from "../wall-bake/wall";
import {
  POT_DEPTH, POT_SHOULDER, STUMP_H, TOTEM_BASE, TOTEM_H, TOTEM_TOP, dirVec, type Dir,
} from "../../src/games/chonkItemsLogic";

const rnd = (i: number, s: number) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
const smooth = THREE.MathUtils.smoothstep;

export type ItemMats = {
  wood: THREE.MeshStandardMaterial; carve: THREE.MeshStandardMaterial; rope: THREE.MeshStandardMaterial; leather: THREE.MeshStandardMaterial;
  bone: THREE.MeshStandardMaterial; herb: THREE.MeshStandardMaterial; herbDry: THREE.MeshStandardMaterial; iron: THREE.MeshStandardMaterial;
  clay: THREE.MeshStandardMaterial; tar: THREE.MeshStandardMaterial; dirt: THREE.MeshStandardMaterial; hemp: THREE.MeshStandardMaterial;
};

/** Weathered grey-brown post wood: Wood049's grain (contrast lifted so it reads at sprite size), long dark weather
 *  cracks running with the grain, and patches of Bark007's bark left on the hewn post (darker, rougher). */
function postWood(scan: THREE.Texture, bark: THREE.Texture): THREE.CanvasTexture {
  const t = paleWood(scan), c = t.image as HTMLCanvasElement, g = c.getContext("2d")!, W = c.width, H = c.height;
  const bi = bark.image as HTMLImageElement, bc = document.createElement("canvas"); bc.width = W; bc.height = H;
  const bg = bc.getContext("2d")!; bg.drawImage(bi, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H), p = d.data, b = bg.getImageData(0, 0, W, H).data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, u = x / W, v = y / H;
    const l = (p[i] + p[i + 1] + p[i + 2]) / 765, k = 1 + 2.3 * (l - 0.5); // grain contrast
    let r = p[i] * 0.86 * k, gg = p[i + 1] * 0.78 * k, bb = p[i + 2] * 0.68 * k;
    // bark left on: blotches along the post (low-frequency noise), the scan's bark darkened brown
    const patch = smooth(noise3(u * 9, v * 3.5, 1.7) + 0.18 * noise3(u * 40, v * 25, 4), 0.66, 0.72);
    const bl = (b[i] + b[i + 1] + b[i + 2]) / 765;
    r = r * (1 - patch) + (60 + 70 * bl) * patch; gg = gg * (1 - patch) + (46 + 56 * bl) * patch; bb = bb * (1 - patch) + (34 + 40 * bl) * patch;
    // weather cracks: thin dark lines along the grain (v), wandering a little
    for (let k2 = 0; k2 < 11; k2++) {
      const cx = (k2 + 0.37 * Math.sin(k2 * 5.1)) / 11 + 0.012 * Math.sin(v * 13 + k2 * 2) + 0.006 * Math.sin(v * 41 + k2);
      const len = smooth(noise3(k2 * 3.3, v * 4, 2.2), 0.45, 0.55), dd = Math.abs(u - cx) * W;
      if (dd < 3 && len > 0) { const a = len * (1 - dd / 3) * 0.9; r *= 1 - a; gg *= 1 - a; bb *= 1 - a; }
    }
    p[i] = Math.min(255, r); p[i + 1] = Math.min(255, gg); p[i + 2] = Math.min(255, bb);
  }
  g.putImageData(d, 0, 0); t.needsUpdate = true;
  t.repeat.set(2, 1.4);
  return t;
}
/** Clay under old tar: a dark brown body with blacker runs of tar from the shoulder down and a few chips of red clay. */
function clayTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 256; c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#2c2119"; g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 90; i++) { // mottling
    const x = rnd(i, 1) * 256, y = rnd(i, 2) * 128, r = 3 + rnd(i, 3) * 10, l = rnd(i, 4) < 0.5 ? "58,42,30" : "22,16,12";
    const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(${l},.7)`); gr.addColorStop(1, `rgba(${l},0)`);
    g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  for (let i = 0; i < 26; i++) { // tar runs from the top (v = 1 at the rim: lathe v runs bottom -> top)
    const x = rnd(i, 5) * 256, len = 30 + rnd(i, 6) * 80, w = 3 + rnd(i, 7) * 9;
    g.fillStyle = "rgba(24,17,12,.85)"; g.beginPath(); g.ellipse(x, len / 2, w / 2, len / 2, 0, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = "rgba(24,17,12,.9)"; g.fillRect(0, 0, 256, 18);
  for (let i = 0; i < 10; i++) { // chipped tar: the clay shows through
    const x = rnd(i, 8) * 256, y = 30 + rnd(i, 9) * 90;
    g.fillStyle = "rgba(92,56,36,.55)"; g.beginPath(); g.ellipse(x, y, 1.5 + rnd(i, 10) * 2.5, 1.5 + rnd(i, 11) * 2, rnd(i, 12) * 3, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  return t;
}

export async function itemMats(): Promise<ItemMats> {
  const [wc, bn, bk] = await Promise.all([tex("wood049_color_512.jpg", true), tex("bark007_normal_512.jpg", false, 2, 1.4), tex("bark007_color_512.jpg", true)]);
  const vc = { vertexColors: true };
  return {
    wood: new THREE.MeshStandardMaterial({ map: postWood(wc, bk), normalMap: bn, normalScale: new THREE.Vector2(1.3, 1.3), roughness: 0.95, ...vc }),
    carve: new THREE.MeshStandardMaterial({ color: "#140e0a", roughness: 1 }), // the cut-in eye sockets and mouth (in shadow)
    rope: new THREE.MeshStandardMaterial({ color: "#6e5f48", roughness: 1 }),
    leather: new THREE.MeshStandardMaterial({ color: "#4a2e1c", roughness: 0.8 }),
    bone: new THREE.MeshStandardMaterial({ color: "#cdbf9f", roughness: 0.75 }),
    herb: new THREE.MeshStandardMaterial({ color: "#6b6d38", roughness: 1 }),
    herbDry: new THREE.MeshStandardMaterial({ color: "#8a7646", roughness: 1 }),
    iron: new THREE.MeshStandardMaterial({ color: "#56514c", roughness: 0.6, metalness: 0.7 }), // dark worn iron (a little rust is in the vertex colours)
    clay: new THREE.MeshStandardMaterial({ map: clayTexture(), roughness: 0.85, ...vc }),
    tar: new THREE.MeshStandardMaterial({ color: "#120d0a", roughness: 0.92, ...vc }),
    dirt: new THREE.MeshStandardMaterial({ color: "#3f3125", roughness: 1, flatShading: true, ...vc }),
    hemp: new THREE.MeshStandardMaterial({ color: "#c2ad84", roughness: 1 }), // pale twisted hemp (the grapple's rope)
  };
}

/** Per-vertex shade (world space): ochre / dried-blood smears on the front of the post; on a bank dirt up the foot; in
 *  the river a dark wet band at the waterline and darker wet wood below ~0.3 m. `paint`: smear the ochre. */
function shade(mesh: THREE.Mesh, water: boolean, paint: boolean, root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const g = mesh.geometry, p = g.attributes.position, cols = new Float32Array(p.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv); // in the totem's own frame
    const nz = noise3(v.x * 1.9, v.y * 0.8, v.z * 1.7);
    let r = 1, gg = 1, b = 1;
    if (paint && v.z > 3) { // two ochre streaks dragged down from the eyes, a dried-blood hand smear across the chest
      const streak = Math.max(0, 1 - Math.abs(Math.abs(v.x) - 4.2) / 1.6) * smooth(v.y, 38, 42) * (1 - smooth(v.y, 49, 51));
      const smear = (1 - smooth(Math.abs(v.y - 31 - v.x * 0.35), 1.5, 3.5)) * (1 - smooth(Math.abs(v.x), 6, 9)) * smooth(nz, 0.3, 0.5);
      const o = Math.min(1, streak * 0.95), bl = Math.min(1, smear * 0.85);
      r = r * (1 - o) + 1.25 * o; gg = gg * (1 - o) + 0.62 * o; b = b * (1 - o) + 0.35 * o; // ochre
      r = r * (1 - bl) + 0.62 * bl; gg = gg * (1 - bl) + 0.2 * bl; b = b * (1 - bl) + 0.16 * bl; // dried blood
    }
    if (water) {
      const wet = 1 - smooth(v.y + (nz - 0.5) * 3, 8, 14), band = 1 - smooth(v.y, 1, 3.5);
      r *= (1 - 0.55 * wet) * (1 - 0.6 * band); gg *= (1 - 0.5 * wet) * (1 - 0.55 * band); b *= (1 - 0.45 * wet) * (1 - 0.5 * band);
    } else {
      const foot = 1 - smooth(v.y + (nz - 0.5) * 4, 1, 8);
      r *= 1 - 0.28 * foot; gg *= 1 - 0.24 * foot; b *= 1 - 0.32 * foot;
    }
    cols[i * 3] = r; cols[i * 3 + 1] = gg; cols[i * 3 + 2] = b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
}

/** The post's radius at height y (wider at the foot). */
const postR = (y: number) => TOTEM_BASE + (TOTEM_TOP - TOTEM_BASE) * Math.min(1, Math.max(0, y / TOTEM_H)) ** 0.8;

/** One length of post from y0 to y1 (hewn: lumpy, slightly out of round); `jag` breaks the ends (a snap). */
function postPiece(m: ItemMats, y0: number, y1: number, seed: number, jagBottom = false, jagTop = false) {
  const geo = new THREE.CylinderGeometry(postR(y1), postR(y0), y1 - y0, 16, Math.max(2, Math.round((y1 - y0) / 4)), false);
  geo.translate(0, (y0 + y1) / 2, 0);
  rough(geo, seed, 0.16);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x);
    if (jagTop && Math.abs(y - y1) < 0.01) p.setY(i, y + 2.4 * Math.sin(a * 3 + seed) + 1.6 * Math.sin(a * 7 + 1)); // torn fibres
    if (jagBottom && Math.abs(y - y0) < 0.01) p.setY(i, y + 2.4 * Math.sin(a * 3 + seed) + 1.6 * Math.sin(a * 7 + 1));
    if (!jagTop && y1 >= TOTEM_H - 0.1 && y > TOTEM_H - 9) { // the top hewn to a blunt point (no flat cap)
      const k = (y - (TOTEM_H - 9)) / 9, sh = 1 - 0.72 * k * k;
      p.setXYZ(i, x * sh, y + 1.2 * Math.sin(a * 2 + 0.7) * k, z * sh);
    }
  }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, m.wood);
}

/** The face, herbs, bones and wraps (on the upper piece). Face toward +z (the game camera). */
function dressing(m: ItemMats): THREE.Group {
  const g = new THREE.Group();
  const at = (y: number) => postR(y) - 0.3;
  // the crude face: a heavy brow, two deep sockets, a wedge nose, a wide mouth with a few pegs for teeth
  const brow = new THREE.Mesh(rough(new THREE.BoxGeometry(17, 3.6, 4, 6, 2, 2), 3, 0.25), m.wood);
  { const c = new Float32Array(brow.geometry.attributes.position.count * 3).fill(0.9); brow.geometry.setAttribute("color", new THREE.BufferAttribute(c, 3)); }
  brow.position.set(0, 51.8, at(51.8) + 0.3); brow.rotation.x = -0.05; g.add(brow);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(2, 12, 8), m.carve);
    eye.scale.set(0.9, 0.85, 0.55); eye.position.set(s * 5.4, 47.4, at(47.4) + 0.1); g.add(eye);
  }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(2.4, 7, 4), m.wood);
  { const c = new Float32Array(nose.geometry.attributes.position.count * 3).fill(0.9); nose.geometry.setAttribute("color", new THREE.BufferAttribute(c, 3)); }
  nose.rotation.x = Math.PI / 2 + 0.35; nose.position.set(0, 44.2, at(44.2) + 2.2); g.add(nose);
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(11, 3.2, 2.4), m.carve);
  mouth.position.set(0, 38.6, at(38.6) + 0.1); g.add(mouth);
  for (let i = 0; i < 4; i++) {
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.7, 0.9), m.wood); // pegs left standing in the cut (dark: no white blocks, AD round 2)
    { const c = new Float32Array(tooth.geometry.attributes.position.count * 3).fill(0.42); tooth.geometry.setAttribute("color", new THREE.BufferAttribute(c, 3)); }
    tooth.position.set(-3.6 + i * 2.4 + (i > 1 ? 0.5 : 0), i % 2 ? 39.4 : 37.9, at(38.6) + 0.7); g.add(tooth);
  }
  // rope wraps and a leather band
  for (const [y, tube] of [[57.5, 1.0], [55.8, 0.9], [27, 1.0]] as const) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(postR(y) + 0.3, tube, 6, 28), m.rope);
    t.rotation.x = Math.PI / 2 + (y - 40) * 0.003; t.position.y = y; g.add(t);
  }
  const band = new THREE.Mesh(new THREE.CylinderGeometry(postR(22) + 0.7, postR(20) + 0.7, 5, 20, 1, true), m.leather);
  band.position.y = 21; g.add(band);
  // the herb bundle, bound at the top, hanging on the right side
  const herbs = new THREE.Group();
  for (let i = 0; i < 22; i++) {
    const len = 14 + rnd(i, 1) * 9, a = rnd(i, 2) * Math.PI * 2, rr = rnd(i, 3) * 2.2;
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.7, len, 4), i % 3 ? m.herb : m.herbDry);
    st.position.set(Math.cos(a) * rr, -len / 2 + 1.5, Math.sin(a) * rr); st.rotation.set((rnd(i, 4) - 0.5) * 0.7, 0, (rnd(i, 5) - 0.5) * 0.7); herbs.add(st);
    if (i % 2) { // a few leafy heads
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(1.8, 5, 4), m.herbDry);
      leaf.scale.set(1, 1.8, 0.6); leaf.position.set(st.position.x * 1.4, -len + 1.5, st.position.z * 1.4); herbs.add(leaf);
    }
  }
  const tie = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.6, 5, 12), m.rope); tie.rotation.x = Math.PI / 2; herbs.add(tie);
  herbs.position.set(postR(57) * 0.45, 57.5, postR(57) * 0.6); herbs.rotation.set(-0.5, 0, -2.75); g.add(herbs); // tucked under the wrap, fanning up and out
  // two bones lashed side by side down the post's left front, below the wraps (not crossed)
  for (const k of [0, 1]) {
    const b = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.75, 11, 6), m.bone); b.add(shaft);
    for (const e of [-1, 1]) for (const s2 of [-1, 1]) {
      const knob = new THREE.Mesh(new THREE.SphereGeometry(1.25, 6, 5), m.bone); knob.position.set(s2 * 0.8, e * 5.5, 0); b.add(knob);
    }
    const a = -0.85 + k * 0.28, y = 50 - k * 2.5, rr = postR(y) + 1.2;
    b.position.set(Math.sin(a) * rr, y, Math.cos(a) * rr); b.rotation.set(0, a, 0.3 + k * 0.1); g.add(b);
  }
  return g;
}

/** The totem's state for one frame: `raise` lifts the post (x TOTEM_H, the plant); `topple` tips the whole post over
 *  its foot toward `d` by `deg`; `snap` breaks it at STUMP_H and tips the upper piece toward `d` by `deg`. */
export type TotemPose = { raise?: number; topple?: { d: Dir; deg: number }; snap?: { d: Dir; deg: number } };

/** The totem standing at the origin (its foot buried 20 units: the renderer clips at the ground). */
export function totem(m: ItemMats, water: boolean, pose: TotemPose = {}): THREE.Group {
  const root = new THREE.Group();
  const snapped = !!pose.snap;
  const stump = postPiece(m, -20, STUMP_H, 1, false, snapped);
  const upper = new THREE.Group();
  const top = postPiece(m, STUMP_H, TOTEM_H, 2, snapped, false);
  upper.add(top, dressing(m));
  root.add(stump, upper);
  shade(stump, water && !pose.raise, false, root);
  shade(top, water && !pose.raise, true, root);
  const tip = (obj: THREE.Object3D, d: Dir, deg: number, py: number, r: number) => { // rotate obj about the foot edge toward d
    const [dx, dz] = dirVec(d), dir = new THREE.Vector3(dx, 0, dz), axis = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
    const pivot = new THREE.Group(); pivot.position.set(dx * r, py, dz * r); root.add(pivot);
    obj.position.sub(pivot.position); pivot.add(obj);
    pivot.quaternion.setFromAxisAngle(axis, THREE.MathUtils.degToRad(deg));
    return pivot;
  };
  if (pose.topple) {
    const whole = new THREE.Group(); root.remove(stump, upper); whole.add(stump, upper); root.add(whole);
    tip(whole, pose.topple.d, pose.topple.deg, 0, postR(0));
  } else if (pose.snap) {
    const pv = tip(upper, pose.snap.d, pose.snap.deg, STUMP_H, postR(STUMP_H));
    if (pose.snap.deg > 90) { // lying: down onto the ground beside its stump
      root.updateMatrixWorld(true);
      const lo = new THREE.Box3().setFromObject(top).min.y;
      pv.position.y -= Math.max(0, lo - 0.5);
    }
  }
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  if (pose.raise) root.position.y = pose.raise * TOTEM_H;
  return root;
}

// ------------------------------------------------------------------------------------------------ the mine
/** The pot's profile (radius, height) from the foot up: a squat belly, the shoulder at y 0, a short neck and lip. */
export const POT_PROFILE: [number, number][] = [
  [0, -POT_DEPTH], [6.5, -POT_DEPTH], [10, -POT_DEPTH + 3.5], [13.2, -8.5], [13.6, -4], [POT_SHOULDER, 0.4], [9.6, 3.2], [8.2, 4.6],
  [8.4, 5.6], [9.3, 6.1], [9.2, 7], [8.4, 7.1], [7.9, 6.2],
];

/** The powder pot with its spikes, tarred lid, fuse and striker plate. Shoulder at y 0; `dirty`: earth smeared up the
 *  lower half (pulled out of the ground); `collar`: the dirt pressed round it (0..1 as it settles in; a bank only). */
export function pot(m: ItemMats, opts: { wet?: boolean; dirty?: boolean; collar?: number; collarY?: number } = {}): THREE.Group {
  const g = new THREE.Group();
  const lathe = new THREE.LatheGeometry(POT_PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), 28);
  rough(lathe, 4, 0.06);
  const body = new THREE.Mesh(lathe, m.clay);
  { // per-vertex: dirt up the lower half once pulled out; wet and dark in the river
    const p = lathe.attributes.position, cols = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), nz = noise3(p.getX(i) * 2, y, p.getZ(i) * 2);
      let k = 1, r = 1, gg = 1, b = 1;
      if (opts.dirty) { const d = (1 - smooth(y + (nz - 0.5) * 6, -4, 1)) * 0.75; r = 1 - d * 0.15; gg = 1 - d * 0.22; b = 1 - d * 0.35; k = 1 + d * 0.25; }
      if (opts.wet) k *= 0.6;
      cols[i * 3] = r * k; cols[i * 3 + 1] = gg * k; cols[i * 3 + 2] = b * k;
    }
    lathe.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  }
  g.add(body);
  // the tarred wooden lid inside the lip, a striker plate, the short tarred fuse with a frayed end
  const lid = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 1.2, 20), m.tar); lid.position.y = 6.1; g.add(lid);
  { const c = new Float32Array(lid.geometry.attributes.position.count * 3).fill(opts.wet ? 0.7 : 1); lid.geometry.setAttribute("color", new THREE.BufferAttribute(c, 3)); }
  const fuse = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0.5, 6.6, -0.5), new THREE.Vector3(1.2, 9.5, -0.8),
    new THREE.Vector3(3, 11.2, 0.4), new THREE.Vector3(4.8, 11.4, 1.6)]), 10, 0.65, 6), m.tar);
  { const c = new Float32Array(fuse.geometry.attributes.position.count * 3).fill(opts.wet ? 0.7 : 1); fuse.geometry.setAttribute("color", new THREE.BufferAttribute(c, 3)); }
  g.add(fuse);
  const fray = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.6, 5), m.rope); fray.position.set(5.4, 11.3, 2); fray.rotation.z = -1.3; g.add(fray);
  // rusty spikes round the shoulder, raking up and out; two short ones on the lid
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3, len = 6.5 + rnd(i, 1) * 2.5;
    const sp = new THREE.Mesh(new THREE.ConeGeometry(1.2, len, 6), m.iron);
    sp.position.set(Math.cos(a) * 10.4, 2.6 + len * 0.3, Math.sin(a) * 10.4);
    sp.lookAt(Math.cos(a) * 40, 2.6 + 34, Math.sin(a) * 40); sp.rotateX(Math.PI / 2); g.add(sp);
  }
  if (opts.collar && opts.collar > 0) { // earth pressed round the shoulder: a few flattened dark clods, uneven, gaps between
    for (let i = 0; i < 11; i++) {
      if (rnd(i, 51) < 0.2) continue;
      const a = (i / 11) * Math.PI * 2 + rnd(i, 52) * 0.4, d = POT_SHOULDER + 0.2 + rnd(i, 53) * 1.2, s = 1.2 + rnd(i, 54) * 0.9;
      const geo = new THREE.DodecahedronGeometry(s, 1); rough(geo, i + 9, 0.5);
      const k = 0.5 + 0.2 * rnd(i, 55), c = new Float32Array(geo.attributes.position.count * 3);
      for (let j = 0; j < c.length; j += 3) { c[j] = k; c[j + 1] = k * 0.96; c[j + 2] = k * 0.9; }
      geo.setAttribute("color", new THREE.BufferAttribute(c, 3));
      const clod = new THREE.Mesh(geo, m.dirt);
      clod.scale.set(1.6, 0.22 * opts.collar, 1.1); clod.rotation.y = -a;
      clod.position.set(Math.cos(a) * d * (opts.collarY ? 1.12 : 1), opts.collarY ?? 0, Math.sin(a) * d * (opts.collarY ? 1.12 : 1)); g.add(clod);
    }
  }
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

// ------------------------------------------------------------------------------------------------ the blast
/** A lumpy ball (fire, smoke or water) of radius 1, every vertex pushed by noise; vertex colour from `col(n, y)`. */
export function blob(seed: number, col: (n: number, y: number) => [number, number, number]): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 3), p = geo.attributes.position, cols = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = noise3(x * 3.1 + seed * 7, y * 3.3 - seed, z * 2.9 + seed * 3);
    const k = 0.78 + 0.42 * n;
    p.setXYZ(i, x * k, y * k, z * k);
    const c = col(n, y); cols[i * 3] = c[0]; cols[i * 3 + 1] = c[1]; cols[i * 3 + 2] = c[2];
  }
  geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  return geo;
}
const lerp3 = (a: number[], b: number[], t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = (h: string) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const FIRE = [hex("#fff1b8"), hex("#ffc45a"), hex("#f0782a"), hex("#a8341a"), hex("#3a2a22")];
export function fireCol(heat: number): [number, number, number] { // 1 = white-hot core, 0 = soot
  const t = (1 - Math.max(0, Math.min(1, heat))) * (FIRE.length - 1), i = Math.min(FIRE.length - 2, Math.floor(t));
  return lerp3(FIRE[i], FIRE[i + 1], t - i);
}

/** The fireball-and-dirt burst `u` (0..1) of the way through: billowing fire balls cooling to soot at the edges as they
 *  swell and rise, clods and a fan of dirt thrown up and out (falling back by the end). */
export function boom(m: ItemMats, u: number): THREE.Group {
  const g = new THREE.Group();
  const grow = 1 - (1 - u) ** 2.2;
  for (let i = 0; i < 30; i++) {
    const a = rnd(i, 1) * Math.PI * 2, up = 0.25 + rnd(i, 2) * 0.75, sp = 0.6 + rnd(i, 3) * 0.6;
    const dist = 30 * grow * sp, r = (5 + 7 * rnd(i, 4)) * (0.5 + 0.8 * grow);
    const heat = Math.max(0, 1.15 - u * 1.25 - rnd(i, 5) * 0.35 - (1 - up) * 0.15);
    const geo = blob(i + 1, (n, y) => fireCol(heat + 0.7 * (n - 0.5) + 0.15 * y));
    const lit = heat < 0.25; // cooled to soot: lit by the sun like smoke
    const mat = lit ? new THREE.MeshStandardMaterial({ color: "#5a5048", vertexColors: true, roughness: 1 }) : new THREE.MeshBasicMaterial({ vertexColors: true });
    const b = new THREE.Mesh(geo, mat);
    b.scale.setScalar(r);
    b.position.set(Math.cos(a) * dist * Math.sqrt(1 - up * up) * 1.3, 6 + dist * up * 1.6 + 26 * grow * (0.4 + 0.6 * u), Math.sin(a) * dist * 0.8 * Math.sqrt(1 - up * up));
    g.add(b);
  }
  // dirt: clods on ballistic arcs and a spray of crumbs (gravity pulls them back down toward the end)
  const T = 0.4 * u, G = 9.8 * 45 * 1.5;
  for (let i = 0; i < 34; i++) {
    const a = rnd(i, 11) * Math.PI * 2, el = 0.7 + rnd(i, 12) * 0.75, v = 150 + rnd(i, 13) * 170;
    const y = v * Math.sin(el) * T - 0.5 * G * T * T;
    if (y < -2) continue;
    const s = i < 12 ? 1.4 + rnd(i, 14) * 1.6 : 0.6 + rnd(i, 14) * 0.6;
    const c = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), m.dirt);
    c.position.set(Math.cos(a) * v * Math.cos(el) * T, Math.max(0.5, y), Math.sin(a) * v * Math.cos(el) * T * 0.8);
    c.rotation.set(rnd(i, 15) * 6, rnd(i, 16) * 6, 0);
    const cc = new Float32Array(c.geometry.attributes.position.count * 3).fill(0.55); c.geometry.setAttribute("color", new THREE.BufferAttribute(cc, 3));
    g.add(c);
  }
  return g;
}

/** The dark smoke puff after the burst, `u` (0..1) through its life: rising, spreading, breaking up. */
export function smoke(u: number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 14; i++) {
    const a = rnd(i, 21) * Math.PI * 2, d = (8 + 14 * rnd(i, 22)) * (0.7 + 0.6 * u), r = (5 + 5 * rnd(i, 23)) * (0.9 + 0.6 * u);
    const shade = 0.22 + 0.1 * rnd(i, 24) + 0.12 * u;
    const b = new THREE.Mesh(blob(i + 40, (n) => [shade + 0.08 * n, shade * 0.95 + 0.07 * n, shade * 0.9 + 0.06 * n]),
      new THREE.MeshStandardMaterial({ color: "#4a4440", vertexColors: true, roughness: 1 }));
    b.scale.set(r, r * 0.85, r);
    b.position.set(Math.cos(a) * d, 34 + 36 * u + rnd(i, 25) * 18 * (1 - u * 0.3), Math.sin(a) * d * 0.7);
    g.add(b);
  }
  return g;
}

/** The white water column, `u` (0..1) through: it shoots up, hangs, then collapses and spreads as falling spray. */
export function splash(u: number): THREE.Group {
  const g = new THREE.Group();
  const H = 105 * Math.sin(Math.min(1, u * 1.6) * Math.PI / 2) * (u > 0.62 ? 1 - (u - 0.62) * 1.5 : 1);
  const spread = 1 + 1.6 * Math.max(0, u - 0.35);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  for (let i = 0; i < 24; i++) { // the column: lumps stacked up its height, the top ones bulging out
    const f = i / 23, a = rnd(i, 31) * Math.PI * 2, rr = (3 + 7 * f * f) * spread * rnd(i, 32);
    const r = (6 + 5 * (1 - f) + 6 * f * f) * (0.8 + 0.4 * rnd(i, 33)) * (0.6 + 0.4 * Math.min(1, u * 3)) * (u > 0.6 ? 0.85 + 0.4 * (u - 0.6) : 1);
    const b = new THREE.Mesh(blob(i + 70, (n, y) => { const k = 0.86 + 0.14 * n + 0.04 * y; return [k * 0.94, k * 0.97, k]; }), mat);
    b.scale.setScalar(r);
    b.position.set(Math.cos(a) * rr, Math.max(r * 0.3, H * f), Math.sin(a) * rr * 0.8);
    g.add(b);
  }
  const T = 0.8 * u, G = 9.8 * 45;
  for (let i = 0; i < 46; i++) { // drops thrown out of the column, falling back
    const a = rnd(i, 41) * Math.PI * 2, el = 1.0 + rnd(i, 42) * 0.45, v = 140 + rnd(i, 43) * 140, t = Math.max(0, T - 0.05);
    const y = 10 + v * Math.sin(el) * t - 0.5 * G * t * t;
    if (y < 0 || t <= 0) continue;
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.9 + rnd(i, 44) * 1.1, 6, 4), mat);
    const c = new Float32Array(d.geometry.attributes.position.count * 3).fill(0.95); d.geometry.setAttribute("color", new THREE.BufferAttribute(c, 3));
    d.position.set(Math.cos(a) * v * Math.cos(el) * t, y, Math.sin(a) * v * Math.cos(el) * t * 0.8);
    g.add(d);
  }
  return g;
}

// ------------------------------------------------------------------------------------------------ the grapple
/** Pale twisted hemp: light straw with darker strand grooves running diagonally (the twist). */
export function hempTex(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 64; c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#cdb98f"; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = "rgba(92,72,44,.75)"; g.lineWidth = 5;
  for (let k = -64; k < 128; k += 16) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 64, 64); g.stroke(); }
  g.strokeStyle = "rgba(240,226,190,.5)"; g.lineWidth = 2;
  for (let k = -60; k < 128; k += 16) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 64, 64); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
/** A hemp rope along `curve` (radius `r`): the twist texture repeats along it. */
export function ropeAlong(curve: THREE.Curve<THREE.Vector3>, r: number, segs = 120): THREE.Mesh {
  const t = hempTex(); t.repeat.set(curve.getLength() / (r * 3), 1);
  return new THREE.Mesh(new THREE.TubeGeometry(curve, segs, r, 8), new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 0.6, roughness: 1 }));
}
/** A small iron grapnel ~0.35 m across: a shank with an eye on top and four curved prongs with points (shank along +y,
 *  the eye at y 16, the crown at y 0). */
export function grapnel(m: ItemMats): THREE.Group {
  const g = new THREE.Group(), iron = new THREE.MeshStandardMaterial({ color: "#4a4540", roughness: 0.68, metalness: 0.45 }); // dark worn matte iron (AD round 1)
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.3, 16, 8), iron); shank.position.y = 8; g.add(shank);
  const eye = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.7, 8, 16), iron); eye.position.y = 18; g.add(eye);
  const crown = new THREE.Mesh(new THREE.SphereGeometry(1.9, 10, 8), iron); crown.position.y = 0.4; g.add(crown);
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + 0.25, c = Math.cos(a), s = Math.sin(a);
    const pts = [[0, 0.5], [3.5, -0.6], [6.4, 1.6], [7.4, 5.4]].map(([r, y]) => new THREE.Vector3(c * r, y, s * r));
    const prong = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.85, 6), iron); g.add(prong);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(1.0, 3, 6), iron);
    tip.position.set(c * 7.5, 6.6, s * 7.5); tip.rotation.set(s * 0.25, 0, -c * 0.25); g.add(tip);
  }
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}
