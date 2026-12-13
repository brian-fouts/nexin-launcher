// Castle Squabble landmark bake (art step 6, docs/art/castle-squabble.md "Step 6 brief"): builds each landmark sprite
// of castleLandmarksLogic.ts SPRITES from its CC0 Poly Haven models (and an ambientCG linen for the banners), regrades
// stone to the castle buildings' grey, wood to weathered grey-brown, moss to a muted olive, and renders it with the
// buildings' own bake rig (castleKitGeometry.ts BakeRig.bakeObject: the same camera, sun, sky and contact shadow).
// Writes {id: {png, ax, ay, ppu}} to <pre id="out"> for save.py; pack.py makes the atlas the game loads. Also bakes an
// Arrow Tower and a 1-cell building with the same rig, for the grey and scale comparison (meta/ref-*). Never part of
// the game build: run tools/landmark-bake/bake.sh. Sources (gitignored): tools/landmark-bake/.out/src/<asset>/.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { flatten } from "../../src/td/render/art";
import { loadRock } from "../../src/games/stoneShader";
import { BakeRig, loadKit, recipeGeometry } from "../../src/games/castleKitGeometry";
import { RECIPES, TILE_UNITS, VIEW } from "../../src/games/castleBuildingsLogic";
import { SPRITES, type SpriteId } from "../../src/games/castleLandmarksLogic";

const PX = 768; // the bake frame (2 VIEW kit tiles = 312 game units) in px: 2.46 px a game unit
const PPU = PX / (2 * VIEW * TILE_UNITS);
const U = 1 / TILE_UNITS; // a game unit in kit tiles
const log: string[] = [];
const say = (s: string) => { log.push(s); console.log(s); };

// ------------------------------------------------------------------ colour grades (offline, on the albedo maps)
/** The castle's stone (stoneShader: a neutral grey, 3% of the kit's hue): stone albedo regraded to this mean. */
const GREY = { mean: 0.40, chroma: 0.05 };
const MOSS: [number, number, number] = [0x5b / 255, 0x6b / 255, 0x35 / 255];
const WOOD: [number, number, number] = [0.40, 0.38, 0.35]; // the Catapult Wagon's weathered grey wood

type Grade = "stone" | "wood" | "moss-stone";
const graded = new Map<string, THREE.Texture>();
function regrade(tex: THREE.Texture, how: Grade, gain = 1): THREE.Texture {
  const key = `${tex.uuid}:${how}:${gain}`;
  const have = graded.get(key);
  if (have) return have;
  const img = tex.image as CanvasImageSource & { width: number; height: number };
  const cv = document.createElement("canvas");
  cv.width = img.width; cv.height = img.height;
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, cv.width, cv.height), d = id.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
  const mean = sum / (d.length / 4), k = (GREY.mean / Math.max(0.05, mean)) * gain;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255, l = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
    let o: [number, number, number];
    const mossy = how === "moss-stone" && gg > r * 1.02 && gg > b * 1.05;
    if (mossy) {
      const t = Math.min(1, (gg - Math.max(r, b)) * 10);
      const ls = Math.min(1.4, l * k * 1.6);
      const grey = l * k;
      o = [0, 1, 2].map((c) => grey * (1 - t) + MOSS[c] * ls * t) as [number, number, number];
    } else if (how === "wood") {
      const ls = l / Math.max(0.05, mean);
      o = [WOOD[0] * ls * gain, WOOD[1] * ls * gain, WOOD[2] * ls * gain];
    } else {
      const lk = l * k;
      o = [lk + (r - l) * GREY.chroma, lk + (gg - l) * GREY.chroma, lk + (b - l) * GREY.chroma];
    }
    d[i] = Math.max(0, Math.min(255, o[0] * 255)); d[i + 1] = Math.max(0, Math.min(255, o[1] * 255)); d[i + 2] = Math.max(0, Math.min(255, o[2] * 255));
  }
  g.putImageData(id, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = tex.flipY; t.wrapS = tex.wrapS; t.wrapT = tex.wrapT;
  t.anisotropy = 8;
  graded.set(key, t);
  return t;
}

/** Every mesh under `root`: matte (roughness ~0.9, no metal, no sheen), its albedo regraded, casting and catching
 *  the bake's shadow; `clip` cuts it (a ruin's broken top). */
function dress(root: THREE.Object3D, how: Grade, gain = 1, clip?: THREE.Plane[]) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const src = m.material as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshStandardMaterial({
      map: src.map ? regrade(src.map, how, gain) : null, normalMap: src.normalMap ?? null, roughness: 0.92, metalness: 0,
      color: src.map ? 0xffffff : new THREE.Color(GREY.mean, GREY.mean, GREY.mean), side: clip ? THREE.DoubleSide : THREE.FrontSide,
      clippingPlanes: clip ?? null, clipShadows: !!clip,
    });
    if (src.normalMap) mat.normalScale.set(0.8, 0.8);
    m.material = mat;
    m.castShadow = m.receiveShadow = true;
  });
  return root;
}

// ------------------------------------------------------------------ sources
const loader = new GLTFLoader();
const src = new Map<string, Promise<THREE.Group>>();
function asset(id: string): Promise<THREE.Group> {
  let p = src.get(id);
  if (!p) src.set(id, (p = loader.loadAsync(`./.out/src/${id}/main.gltf`).then((g) => g.scene)));
  return p;
}
/** A copy of the node `name` of asset `id` (its meshes, centred on x/z, standing on y = 0). */
async function piece(id: string, name?: string): Promise<THREE.Group> {
  const scene = await asset(id);
  const node = name ? scene.getObjectByName(name) : scene;
  if (!node) throw new Error(`${id}: no ${name}`);
  const c = node.clone(true);
  c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.scale.set(1, 1, 1);
  const out = new THREE.Group(); out.add(c);
  out.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(out);
  c.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  const wrap = new THREE.Group(); wrap.add(out);
  return wrap;
}
/** The box of `o`'s body: its meshes, not the pebbles scattered round its foot (userData.scatter). */
function box(o: THREE.Object3D): THREE.Box3 {
  o.updateMatrixWorld(true);
  const b = new THREE.Box3(), t = new THREE.Box3();
  const walk = (n: THREE.Object3D) => {
    if (n.userData.scatter) return;
    if ((n as THREE.Mesh).isMesh) { (n as THREE.Mesh).geometry.computeBoundingBox(); b.union(t.copy((n as THREE.Mesh).geometry.boundingBox!).applyMatrix4(n.matrixWorld)); }
    for (const c of n.children) walk(c);
  };
  walk(o);
  return b;
}
/** Scales `o` (uniformly) so its box fits w x d x h game units; returns it. */
function fit(o: THREE.Object3D, w: number, d: number, h: number, uniform = true): THREE.Object3D {
  const s = box(o).getSize(new THREE.Vector3());
  if (uniform) o.scale.multiplyScalar(Math.min((w * U) / s.x, (h * U) / s.y, (d * U) / s.z));
  else o.scale.multiply(new THREE.Vector3((w * U) / s.x, (h * U) / s.y, (d * U) / s.z));
  return o;
}
/** Sets `o` down so its lowest point is `sink` game units under the ground. */
function ground(o: THREE.Object3D, sink = 0) { o.position.y -= box(o).min.y + sink * U; return o; }
function at(o: THREE.Object3D, x: number, z: number, ry = 0) { o.position.x += x * U; o.position.z += z * U; o.rotation.y += ry; return o; }

/** A few pebbles round a foot (game units: radius r), from rock_09, seeded. */
async function pebbles(n: number, r: number, seed: number, size = 4): Promise<THREE.Group> {
  const g = new THREE.Group();
  g.userData.scatter = true;
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const p = dress(await piece("rock_09"), "stone", 0.9);
    const k = size * (0.6 + 0.8 * rnd());
    fit(p, k * 1.6, k * 1.6, k);
    p.rotation.set(rnd() * 0.6, rnd() * 6.28, rnd() * 0.6);
    const a = rnd() * 6.28, d = r * (0.85 + 0.4 * rnd());
    at(p, Math.cos(a) * d, Math.sin(a) * d * 0.8 + r * 0.15);
    ground(p, k * 0.3);
    g.add(p);
  }
  return g;
}

// ------------------------------------------------------------------ the sprites
type Build = () => Promise<THREE.Object3D>;
const S = SPRITES;

/** Per-sprite albedo gain: the lit stone's mean (the bake log's "stone rgb") brought to the Arrow Tower's and
 *  Barracks' (about rgb 99-115 in the same rig), measured on a first bake at gain 1. */
const GAIN: Record<string, number> = {
  "stone-a": 1.6, "stone-b": 1.1, "stone-c": 1.08, "ruin-tower": 1.35, "ruin-wall": 1.15, "moss-cluster": 0.77,
  "moss-outcrop": 0.72, "moss-flat": 0.83, "slab-a": 1.75, "slab-b": 1.18, "slab-fallen": 1.3, cairn: 1.1,
};
const roadside = (key: string, id: string, node: string | undefined, spec: { w: number; d: number; h: number }, tilt: number, sink: number, ry: number, seed: number): Build => async () => {
  const g = new THREE.Group();
  const rock = dress(await piece(id, node), "moss-stone", GAIN[key] ?? 1);
  fit(rock, spec.w, spec.d, spec.h + sink, false);
  rock.rotation.set(0, ry, tilt);
  ground(rock, sink);
  g.add(rock, await pebbles(4, spec.w * 0.42, seed));
  return g;
};

const BUILDS: Record<SpriteId, Build> = {
  "stone-a": roadside("stone-a", "rock_07", undefined, S["stone-a"], 0.18, 2, 0.6, 3), // leaning
  "stone-b": roadside("stone-b", "stone_01", undefined, S["stone-b"], 0, 9, 2.2, 5), // half-sunk
  "stone-c": roadside("stone-c", "rock_09", undefined, S["stone-c"], -0.06, 3, -0.9, 7),

  "ruin-tower": async () => {
    // a round tower stump: its top broken off on a jagged slant (three planes), rubble heaped in the hollow and
    // spilling over the low side, fallen blocks at its foot
    const g = new THREE.Group(), s = S["ruin-tower"];
    const tower = await piece("modular_fort_01", "modular_fort_01_tower_round");
    fit(tower, s.w - 12, s.d - 12, s.h * 0.95, false);
    const top = s.h * 0.95;
    const clip = [planeThrough(0.7, -1, 0.25, 0, top * 0.6, 0), planeThrough(-0.45, -1, 0.1, 0, top * 0.72, 0), planeThrough(0.1, -1, -0.6, 0, top * 0.8, 0)];
    dress(tower, "stone", GAIN["ruin-tower"] ?? 1, clip);
    g.add(tower);
    const r = (s.w - 12) / 2;
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 14; i++) { // rubble inside the rim, up to about the break
      const a = rnd() * 6.28, d = r * 0.75 * Math.sqrt(rnd()), k = 7 + rnd() * 7;
      const b = dress(await piece(i % 2 ? "stone_01" : "rock_09"), "stone", (GAIN["ruin-tower"] ?? 1) * 0.85);
      fit(b, k * 1.4, k, k); b.rotation.set(rnd() * 1.2, rnd() * 6.28, rnd() * 1.2);
      at(b, Math.cos(a) * d, Math.sin(a) * d);
      const x = Math.cos(a) * d;
      ground(b, -(top * (0.6 - 0.25 * x / r) - k * 0.6 - rnd() * 4)); // sits on the heap, higher on the low (east) side's far wall
      g.add(b);
    }
    for (const [x, z, k, rr] of [[-32, 28, 10, 0.4], [28, 30, 8, 1.3], [8, 38, 6, 2.1], [-14, 36, 5, 0.9], [36, 12, 7, 2.8]] as const) {
      const b = dress(await piece(k > 7 ? "stone_01" : "rock_09"), "stone", GAIN["ruin-tower"] ?? 1);
      fit(b, k * 1.5, k * 1.2, k); b.rotation.set(0.3, rr, 0.2); at(b, x, z); ground(b, k * 0.3); g.add(b);
    }
    g.add(await pebbles(6, 30, 11));
    return g;
  },
  "ruin-wall": async () => {
    // a run of the fort's thin wall at its own proportions, broken down on a jagged slant from ~30 u to a stub,
    // its fallen stones in front
    const g = new THREE.Group(), s = S["ruin-wall"];
    const wall = await piece("modular_fort_01", "modular_fort_01_wall_thick_straight_01");
    wall.rotation.y = Math.PI / 2 + 0.1; // its length (z) across the screen
    const w2 = new THREE.Group(); w2.add(wall);
    fit(w2, s.w - 8, 999, 999); ground(w2, 2); at(w2, -4, -8);
    const L = (s.w - 8) / 2;
    // keeps y <= cut(x): ~30 at the west end, ~26 mid, down to ~12 at the east end
    const clip = [planeThrough(-0.15, -1, 0, -L, 31, 0), planeThrough(-0.6, -1, 0, L, 12, 0)];
    const cut = (x: number) => Math.min(31 - 0.15 * (x + L), 12 - 0.6 * (x - L));
    dress(w2, "stone", GAIN["ruin-wall"] ?? 1, clip);
    g.add(w2);
    // the wall's rubble core, packed to just under the break (the cut shows a rubble-filled top, not a hollow)
    let seed = 5;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let x = -L + 5; x <= L - 4; x += 6) for (const z of [-3.5, 3.5]) {
      const k = 9 + rnd() * 4;
      const b = dress(await piece(rnd() < 0.5 ? "stone_01" : "rock_09"), "stone", (GAIN["ruin-wall"] ?? 1) * 0.85);
      fit(b, k * 1.3, k, k); b.rotation.set(rnd() * 0.8, rnd() * 6.28, rnd() * 0.8);
      const wx = x - 4 + z * 0.1, wz = z - 8 + x * 0.1; // in the rotated, shifted wall
      at(b, wx, wz); ground(b, -(cut(x) - k * 0.85 + rnd() * 2)); g.add(b);
    }
    const blocks = [[14, 12, 14, 9, 8, 0.25, 0.35, 0.2], [30, 16, 11, 8, 7, -0.4, -0.3, 0.5], [-4, 18, 9, 8, 6, 1.1, 0.5, -0.4], [24, 4, 9, 7, 6, 2.2, 0.2, 0.6], [38, 6, 8, 7, 5, 0.9, -0.5, 0.3]] as const;
    for (const [x, z, w, d, h, ry, rz, rx] of blocks) {
      const b = dress(await piece(x > 20 ? "stone_01" : "rock_09"), "stone", GAIN["ruin-wall"] ?? 1);
      fit(b, w, d, h, false); b.rotation.set(rx, ry, rz); at(b, x, z); ground(b, h * 0.35); g.add(b);
    }
    g.add(await pebbles(5, 34, 13));
    return g;
  },

  "moss-cluster": async () => {
    const g = new THREE.Group(), s = S["moss-cluster"];
    for (const [node, x, z, k, r] of [["rock_moss_set_01_rock04", -10, -4, 1, 0.3], ["rock_moss_set_01_rock03", 20, 8, 0.65, 1.7], ["rock_moss_set_02_rock10", -28, 12, 0.5, 2.6]] as const) {
      const set = node.startsWith("rock_moss_set_01") ? "rock_moss_set_01" : "rock_moss_set_02";
      const r1 = dress(await piece(set, node), "moss-stone", GAIN["moss-cluster"] ?? 1);
      fit(r1, 40 * k, 34 * k, s.h * k); r1.rotation.y = r; at(r1, x, z); ground(r1, 2); g.add(r1);
    }
    g.add(await pebbles(5, 36, 17));
    return fit(g, s.w, s.d, s.h);
  },
  "moss-outcrop": async () => {
    const g = new THREE.Group(), s = S["moss-outcrop"];
    const parts = [["rock_moss_set_01_rock02", -52, 0, 1, 0.2], ["rock_moss_set_01_rock05", -10, 6, 0.85, 1.4], ["rock_moss_set_01_rock01", 34, -2, 0.9, 2.9], ["rock_moss_set_02_rock07", 62, 10, 0.55, 0.9]] as const;
    for (const [node, x, z, k, r] of parts) {
      const set = node.startsWith("rock_moss_set_01") ? "rock_moss_set_01" : "rock_moss_set_02";
      const r1 = dress(await piece(set, node), "moss-stone", GAIN["moss-outcrop"] ?? 1);
      fit(r1, 52 * k, 50 * k, s.h * k, false); r1.rotation.y = r; at(r1, x, z); ground(r1, 3); g.add(r1);
    }
    g.add(await pebbles(6, 60, 19));
    return fit(g, s.w, s.d, s.h);
  },
  "moss-flat": async () => {
    const g = new THREE.Group(), s = S["moss-flat"];
    for (const [node, x, z, k, r] of [["rock_moss_set_02_rock12", -18, 0, 1, 0.5], ["rock_moss_set_02_rock09", 22, 8, 0.8, 2]] as const) {
      const r1 = dress(await piece("rock_moss_set_02", node), "moss-stone", GAIN["moss-flat"] ?? 1);
      fit(r1, 44 * k, 40 * k, s.h * k, false); r1.rotation.y = r; at(r1, x, z); ground(r1, 1); g.add(r1);
    }
    g.add(await pebbles(4, 34, 23, 3));
    return fit(g, s.w, s.d, s.h);
  },

  banner: async () => {
    // a dark iron pole with a crossbar, an undyed linen cloth hanging still (stitched darker border, dirt at the hem)
    const g = new THREE.Group(), s = S.banner, h = s.h * U;
    const iron = new THREE.MeshStandardMaterial({ color: "#2e2c29", roughness: 0.7, metalness: 0.35 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.6 * U, 2.1 * U, h, 12), iron);
    pole.position.y = h / 2;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(1.1 * U, 1.1 * U, s.w * U, 10), iron);
    bar.rotation.z = Math.PI / 2; bar.position.y = h - 8 * U;
    const finial = new THREE.Mesh(new THREE.ConeGeometry(2.6 * U, 6 * U, 10), iron);
    finial.position.y = h + 2 * U;
    for (const sx of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(1.8 * U, 10, 8), iron);
      cap.position.set((sx * s.w * U) / 2, h - 8 * U, 0); g.add(cap);
    }
    // the cloth: linen (ambientCG Fabric001) tinted to bone, a darker stitched border, a little dirt at the hem
    const fab = await new THREE.TextureLoader().loadAsync("./.out/src/Fabric001/Fabric001_1K-JPG_Color.jpg");
    const cv = document.createElement("canvas"); cv.width = 256; cv.height = 512;
    const c2 = cv.getContext("2d")!;
    c2.drawImage(fab.image as CanvasImageSource, 0, 0, 512, 512, 0, 0, 256, 512);
    const id = c2.getImageData(0, 0, 256, 512), d = id.data;
    let mean = 0; for (let i = 0; i < d.length; i += 4) mean += (d[i] + d[i + 1] + d[i + 2]) / 765; mean /= d.length / 4;
    const bone = [0xcf, 0xc4, 0xa8];
    for (let y = 0; y < 512; y++) for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4, l = (d[i] + d[i + 1] + d[i + 2]) / 765 / mean;
      const edge = Math.min(x, 255 - x, y, 511 - y), border = edge < 14 ? 0.72 : 1;
      const stitch = edge >= 16 && edge < 19 && ((x + y) >> 3) % 2 === 0 ? 0.8 : 1;
      const dirt = y > 400 ? 1 - ((y - 400) / 111) * 0.22 : 1;
      for (let c = 0; c < 3; c++) d[i + c] = Math.min(255, bone[c] * (0.85 + 0.15 * l) * border * stitch * dirt * (c === 2 ? 0.98 : 1));
    }
    c2.putImageData(id, 0, 0);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const cw = (s.w - 8) * U, ch = s.h * 0.5 * U;
    const geo = new THREE.PlaneGeometry(cw, ch, 12, 16);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) { // hangs still: a soft bow forward, the hem a little curled, symmetric
      const x = pos.getX(i) / (cw / 2), y = (ch / 2 - pos.getY(i)) / ch;
      pos.setZ(i, (1.2 * Math.cos(x * Math.PI * 0.5) * y + 0.6 * Math.cos(x * Math.PI * 2.5) * y * y) * U);
    }
    geo.computeVertexNormals();
    const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }));
    cloth.position.set(0, h - 8 * U - ch / 2 - 1 * U, 1.6 * U);
    for (const m of [pole, bar, finial, cloth]) { m.castShadow = m.receiveShadow = true; g.add(m); }
    g.traverse((o) => { (o as THREE.Mesh).castShadow = true; });
    g.add(await pebbles(4, 9, 29, 3));
    return g;
  },

  "slab-a": async () => slab("slab-a", "rock_07", S["slab-a"], 0.05, 0.12, 31),
  "slab-b": async () => slab("slab-b", "rock_09", S["slab-b"], -0.07, -0.15, 37),
  "slab-fallen": async () => {
    // a standing stone fallen flat: long across the screen, low, sunk a little
    const g = new THREE.Group(), s = S["slab-fallen"];
    const r1 = dress(await piece("rock_07"), "moss-stone", GAIN["slab-fallen"] ?? 1);
    r1.rotation.z = Math.PI / 2; // its long (up) axis across
    const w = new THREE.Group(); w.add(r1);
    fit(w, s.w, s.d, s.h + 3, false); w.rotation.y = 0.15; ground(w, 3);
    g.add(w, await pebbles(4, 26, 41));
    return g;
  },

  tree: async () => {
    // a bare dead tree (the quiver trunk with two dead branches up top), grey-brown, a cairn of stones at its foot
    const g = new THREE.Group(), s = S.tree;
    const trunk = dress(await piece("dead_quiver_trunk"), "wood", 1);
    fit(trunk, 30, 30, s.h * 0.72, false);
    const tb = box(trunk);
    g.add(trunk);
    for (const [id, y, ry, rz, k] of [["dead_quiver_branch_01", 0.92, 0.4, 0.5, 0.85], ["dead_quiver_branch_02", 0.8, 2.6, -0.6, 0.75], ["dead_quiver_branch_01", 0.64, 4.3, 0.7, 0.55]] as const) {
      const b = dress(await piece(id), "wood", 0.95);
      fit(b, s.w * k, s.w * k, s.h * k);
      b.rotation.set(0, ry, rz);
      b.position.y = tb.max.y * y; g.add(b);
    }
    for (const [x, z, k, r] of [[22, 18, 12, 0.3], [30, 12, 10, 1.5], [26, 15, 8, 2.6], [27, 16, 6, 0.9]] as const) {
      const c = dress(await piece("stone_01"), "stone", GAIN.cairn ?? 1);
      fit(c, k * 1.5, k * 1.2, k);
      c.rotation.y = r; at(c, x, z); ground(c, -((k === 8 ? 9 : k === 6 ? 15 : 0))); g.add(c);
    }
    g.add(await pebbles(6, 28, 43));
    return fit(g, s.w, s.d, s.h);
  },
};

/** A clipping plane through (x, y, z) game units with normal n: keeps the side n points away from (n with -y keeps
 *  what is below). */
function planeThrough(nx: number, ny: number, nz: number, x: number, y: number, z: number): THREE.Plane {
  return new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(nx, ny, nz).normalize(), new THREE.Vector3(x * U, y * U, z * U));
}

async function slab(key: string, id: string, s: { w: number; d: number; h: number }, tilt: number, ry: number, seed: number) {
  const g = new THREE.Group();
  const r1 = dress(await piece(id), "moss-stone", GAIN[key] ?? 1);
  fit(r1, s.w, s.d, s.h + 4, false);
  r1.rotation.set(0, ry, tilt);
  ground(r1, 4);
  g.add(r1, await pebbles(4, s.w * 0.7, seed));
  return g;
}

// ------------------------------------------------------------------ run
function crop(cv: HTMLCanvasElement) {
  const d = cv.getContext("2d")!.getImageData(0, 0, cv.width, cv.height).data;
  let x0 = cv.width, y0 = cv.height, x1 = -1, y1 = -1;
  for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3] > 3) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2); x1 = Math.min(cv.width - 1, x1 + 2); y1 = Math.min(cv.height - 1, y1 + 2);
  const out = document.createElement("canvas"); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext("2d")!.drawImage(cv, -x0, -y0);
  return { cv: out, ax: cv.width / 2 - x0, ay: cv.height / 2 - y0 };
}
/** Mean colour of the opaque, low-chroma (stone) pixels of a bake. */
function stoneMean(cv: HTMLCanvasElement): string {
  const d = cv.getContext("2d")!.getImageData(0, 0, cv.width, cv.height).data;
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 250) continue;
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    if (mx - mn > 22 || mx < 40) continue;
    r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
  }
  return n ? `rgb(${(r / n).toFixed(0)},${(g / n).toFixed(0)},${(b / n).toFixed(0)}) of ${n} px` : "none";
}

async function main() {
  const out: Record<string, unknown> = {};
  try {
    const [kit, rock] = await Promise.all([loadKit(flatten), loadRock().catch(() => null)]);
    const rig = new BakeRig(kit, rock);
    rig.renderer.localClippingEnabled = true;
    const only = new URLSearchParams(location.search).get("only")?.split(",");
    for (const id of Object.keys(BUILDS) as SpriteId[]) {
      if (only && !only.includes(id)) continue;
      const made = await BUILDS[id](), obj = new THREE.Group();
      obj.add(made);
      const sp = SPRITES[id], sz0 = box(obj).getSize(new THREE.Vector3());
      // inside the declared box (castleLandmarksLogic SPRITES: the tests' scale caps), never bigger
      const k = Math.min(1, (sp.w * U) / sz0.x, (sp.d * U) / sz0.z, (sp.h * U) / sz0.y);
      obj.scale.setScalar(k);
      // clipping planes are in world space: scaled about the origin with the object (each plane once)
      const planes = new Set<THREE.Plane>();
      obj.traverse((o) => { for (const p of ((o as THREE.Mesh).material as THREE.Material | undefined)?.clippingPlanes ?? []) planes.add(p); });
      for (const p of planes) p.constant *= k;
      const b = box(obj), size = b.getSize(new THREE.Vector3());
      if (k < 0.97) say(`${id}: shrunk x${k.toFixed(2)} to fit its box`);
      say(`${id}: ${(size.x / U).toFixed(0)} x ${(size.z / U).toFixed(0)} x ${(size.y / U).toFixed(0)} u (w d h; brief ${SPRITES[id].w} x ${SPRITES[id].d} x ${SPRITES[id].h})`);
      const c = crop(rig.bakeObject(obj, PX));
      say(`${id}: stone ${stoneMean(c.cv)}`);
      out[id] = { png: c.cv.toDataURL("image/png"), ax: c.ax, ay: c.ay, ppu: PPU };
    }
    // references: the Arrow Tower and a 1-cell building (the Barracks) with the same rig, white roofs
    for (const ref of ["tower", "barracks"]) {
      const geo = recipeGeometry(kit, RECIPES[ref]);
      if (!geo) continue;
      const s = (RECIPES[ref].draw ?? 1);
      const cv = rig.bake(geo, "#ffffff", Math.round(PX / s), RECIPES[ref].draw);
      // drawn at the building's own draw scale: a frame of 2 VIEW tiles x draw
      const c = crop(cv);
      say(`ref ${ref}: stone ${stoneMean(c.cv)}, draw ${s}`);
      out[`ref-${ref}`] = { png: c.cv.toDataURL("image/png"), ax: c.ax, ay: c.ay, ppu: Math.round(PX / s) / (2 * VIEW * TILE_UNITS * s) };
    }
  } catch (e) {
    say(`ERROR ${(e as Error).stack ?? e}`);
  }
  out["meta/log"] = log.join("\n");
  const pre = document.createElement("pre"); pre.id = "out"; pre.textContent = JSON.stringify(out);
  document.body.appendChild(pre); // last: the page is done when it appears
}
main();
