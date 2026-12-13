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

const PX = 1024; // the bake frame (2 VIEW kit tiles = 312 game units) in px: 3.28 px a game unit (big pieces: shrunk m x)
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
    if ((n as THREE.Mesh).isMesh) {
      const mesh = n as THREE.Mesh;
      mesh.geometry.computeBoundingBox(); t.copy(mesh.geometry.boundingBox!).applyMatrix4(n.matrixWorld);
      // a clipped (broken) piece: no higher than its planes allow over its footprint (y <= (n.x x + n.z z + c) / -n.y)
      const planes = (mesh.material as THREE.Material).clippingPlanes;
      if (planes?.length) {
        let top = -Infinity;
        for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) // the break's highest point over the footprint
          for (const [x, z] of [[t.min.x + ((t.max.x - t.min.x) * i) / 6, t.min.z + ((t.max.z - t.min.z) * j) / 6]]) top = Math.max(top, Math.min(...planes.map((p) => (p.normal.y < -1e-6 ? (p.normal.x * x + p.normal.z * z + p.constant) / -p.normal.y : Infinity))));
        if (top <= t.min.y) { for (const c of n.children) walk(c); return; } // wholly cut away
        t.max.y = Math.min(t.max.y, top);
      }
      b.union(t);
    }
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
  "stone-a": 1.6, "stone-b": 1.1, "stone-c": 1.08, "moss-cluster": 0.77,
  "moss-outcrop": 0.72, "moss-flat": 0.83, "slab-a": 1.75, "slab-b": 1.18, "slab-c": 1.75, "slab-fallen": 1.3, fort: 1.25,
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

  "fort-tower": async () => {
    // the fort's broken keep: a square tower of the fort's thick wall (stone courses), two courses of wall high, its
    // top broken off jagged (highest at the back left, falling away right), rubble packed in the break, one dark
    // arched window on the face toward the camera
    const g = new THREE.Group(), s = S["fort-tower"], L = s.w - 10, T = 22, LAYER = 82;
    const P: [number, number, number][] = [[-0.35, -25, 152], [1.1, -25, 152], [-1.3, 30, 122]]; // slope, x0, y0
    const cut = (x: number) => Math.min(...P.map(([sl, x0, y0]) => y0 + sl * (x - x0)));
    const clip = P.map(([sl, x0, y0]) => planeThrough(sl, -1, 0, x0, y0, 0));
    for (const [side, ry, ox, oz] of [[0, Math.PI / 2, 0, L / 2 - T / 2], [1, Math.PI / 2, 0, -L / 2 + T / 2], [2, 0, L / 2 - T / 2, 0], [3, 0, -L / 2 + T / 2, 0]] as const)
      for (const layer of [0, 1]) {
        const w = await piece("modular_fort_01", "modular_fort_01_wall_thick_straight_01");
        w.scale.set((T * U) / 4.17, (LAYER * U) / 7.78, ((side < 2 ? L : L - 2 * T + 2) * U) / 14.56);
        w.rotation.y = ry;
        const o = new THREE.Group(); o.add(w); ground(o);
        o.position.y += layer * (LAYER - 12) * U; at(o, ox, oz);
        dress(o, "stone", GAIN.fort ?? 1, clip); g.add(o);
        void side;
      }
    const r = L / 2 - T;
    await core(g, () => true, -r, r, -r, r, (x) => cut(x) - 3, 9, 10);
    // a ragged break: loose dressed stones along the top of the walls, some gone
    const rnd = rngOf(29);
    for (const [zx, alongX] of [[L / 2 - T / 2, true], [-L / 2 + T / 2, true], [L / 2 - T / 2, false], [-L / 2 + T / 2, false]] as const)
      for (let u = -L / 2 + 6; u < L / 2 - 4; u += 11) {
        if (rnd() < 0.35) continue;
        const x = alongX ? u : zx, z = alongX ? zx : u, k = 8 + rnd() * 8;
        const b = dress(await piece("modular_fort_01", "modular_fort_01_wall_thick_end_01"), "stone", (GAIN.fort ?? 1) * 0.9);
        fit(b, k * 1.2, T * 0.8, k, false); b.rotation.set((rnd() - 0.5) * 0.4, (alongX ? 0 : Math.PI / 2) + (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.5);
        at(b, x, z); ground(b, -(cut(x) - k * 0.35)); g.add(b);
      }
    await arch(g, -12, 88, 15, 24, 0);
    g.add(await rubbleRing(12, L / 2 + 12, 61, 7));
    return g;
  },
  "fort-wall": async () => {
    // a long run of the fort's thick wall: two stretches with a breach between, each broken to its own jagged line
    const g = new THREE.Group(), s = S["fort-wall"];
    await wallSegment(g, "modular_fort_01_wall_thick_straight_01", -76, [[-0.08, -145, 80], [-0.55, -60, 74], [-1.4, -20, 56]]);
    await wallSegment(g, "modular_fort_01_wall_thick_straight_01", 76, [[0.9, 10, 30], [0.15, 60, 72], [-0.6, 110, 66]]);
    for (const [x, z, k2, ry] of [[0, 8, 22, 0.4], [-8, 30, 16, 1.7], [12, 34, 12, 2.6], [-30, 36, 10, 0.2], [40, 30, 9, 1.1]] as const) g.add(await block(x, z, k2, ry));
    g.add(await rubbleRing(14, 120, 67, 6, true));
    return g;
  },
  "fort-wall-low": async () => {
    // the fort's wall broken down low: a stretch and a stub, the top falling from ~55 u to a knee-high line
    const g = new THREE.Group();
    await wallSegment(g, "modular_fort_01_wall_thick_straight_01", -28, [[0.4, -60, 44], [-0.22, -97, 55]]);
    await wallSegment(g, "modular_fort_01_wall_thick_end_01", 72, [[-0.2, 50, 26]]);
    for (const [x, z, k2, ry] of [[50, 30, 12, 0.7], [28, 36, 9, 2.1]] as const) g.add(await block(x, z, k2, ry));
    g.add(await rubbleRing(9, 90, 71, 5, true));
    return g;
  },
  rubble: async () => {
    // the rubble field before the fort: fallen dressed blocks half sunk in the grass, broken stone and grit
    const g = new THREE.Group(), s = S.rubble;
    let seed = 91;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const [x, z, k2, ry] of [[-80, -10, 20, 0.3], [-20, 18, 16, 1.2], [60, -6, 18, 2.2], [100, 20, 12, 0.8]] as const) g.add(await block(x, z, k2, ry));
    for (let i = 0; i < 46; i++) {
      const x = (rnd() - 0.5) * s.w * 0.95, z = (rnd() - 0.5) * s.d * 0.85, k2 = 4 + rnd() * rnd() * 12;
      const b = dress(await piece(rnd() < 0.5 ? "stone_01" : "rock_09"), "stone", GAIN.fort ?? 1);
      fit(b, k2 * 1.5, k2 * 1.2, k2); b.rotation.set(rnd(), rnd() * 6.28, rnd()); at(b, x, z); ground(b, k2 * 0.35); g.add(b);
    }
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
    const parts = [["rock_moss_set_01_rock02", -95, 0, 1, 0.2], ["rock_moss_set_01_rock05", -40, 10, 0.85, 1.4], ["rock_moss_set_01_rock01", 15, -4, 1, 2.9], ["rock_moss_set_01_rock04", 62, 8, 0.7, 0.6], ["rock_moss_set_02_rock07", 105, 14, 0.5, 0.9], ["rock_moss_set_02_rock10", -10, 34, 0.4, 2.2]] as const;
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
  "slab-c": async () => slab("slab-c", "rock_07", S["slab-c"], -0.04, 2.9, 43),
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

  "tree-a": async () => deadTree(S["tree-a"], 101, 5),
  "tree-b": async () => deadTree(S["tree-b"], 202, 4),
  "tree-c": async () => deadTree(S["tree-c"], 303, 4),
};


// ------------------------------------------------------------------ the fort and the trees
/** The fort's scale: game units a metre of modular_fort_01 (its 13.3 m round tower stage is ~126 u). */
const FORT_UPM = 9.5;
const rngOf = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** A rubble core: broken stone packed inside a cut ruin's shell, its top just under the break (so the break reads as
 *  a rubble-filled wall top, not a hollow): `inside(x, z)` over the box x0..x1, z0..z1 (game units) every `step`. */
async function core(g: THREE.Group, inside: (x: number, z: number) => boolean, x0: number, x1: number, z0: number, z1: number,
  cut: (x: number, z: number) => number, step: number, size: number) {
  const rnd = rngOf(17 + Math.round(x0 * 7 + z1));
  for (let x = x0 + step / 2; x < x1; x += step) for (let z = z0 + step / 2; z < z1; z += step) {
    if (!inside(x, z)) continue;
    const k = size * (0.8 + 0.5 * rnd()), jx = x + (rnd() - 0.5) * step * 0.6, jz = z + (rnd() - 0.5) * step * 0.6;
    const b = dress(await piece(rnd() < 0.5 ? "stone_01" : "rock_09"), "stone", (GAIN.fort ?? 1) * 0.8);
    fit(b, k * 1.4, k * 1.2, k); b.rotation.set(rnd(), rnd() * 6.28, rnd());
    at(b, jx, jz); ground(b, -(cut(jx, jz) - k * (0.75 + 0.35 * rnd()))); g.add(b);
  }
}
/** One stretch of the fort's wall along x centred on cx, broken below every line [slope, x, y] (game units), its
 *  rubble core showing in the break. */
async function wallSegment(g: THREE.Group, node: string, cx: number, lines: number[][]) {
  const cut = (x: number) => Math.min(...lines.map(([sl, x0, y0]) => y0 + sl * (x - x0)));
  const w = await piece("modular_fort_01", node);
  w.rotation.y = Math.PI / 2; // its length (z) across the screen
  w.scale.setScalar(FORT_UPM * U);
  const o = new THREE.Group(); o.add(w); ground(o); at(o, cx, 0);
  const clip = lines.map(([sl, x, y]) => planeThrough(sl, -1, 0, x, y, 0));
  dress(o, "stone", GAIN.fort ?? 1, clip);
  g.add(o);
  const bb = box(o), x0 = bb.min.x / U, x1 = bb.max.x / U, z0 = bb.min.z / U, z1 = bb.max.z / U;
  await core(g, (x, z) => x > x0 + 6 && x < x1 - 6 && z > z0 + 6 && z < z1 - 6, x0, x1, z0, z1, (x) => cut(x), 9, 10);
}
/** A fallen dressed block (the fort's wall-end piece, k game units, tilted and half sunk). */
async function block(x: number, z: number, k: number, ry: number) {
  const b = dress(await piece("modular_fort_01", "modular_fort_01_wall_thick_end_01"), "stone", (GAIN.fort ?? 1) * 0.72);
  fit(b, k * 1.3, k, k * 0.8, false); b.rotation.set(0.35 * Math.sin(ry * 3), ry, 0.4 * Math.cos(ry * 2)); at(b, x, z); ground(b, k * 0.4);
  return b;
}
/** Broken stone scattered round a ruin's foot (radius r game units; `front`: only on the camera's side). */
async function rubbleRing(n: number, r: number, seed: number, size: number, front = false) {
  const g = new THREE.Group(), rnd = rngOf(seed);
  g.userData.scatter = true;
  for (let i = 0; i < n; i++) {
    const a = front ? Math.PI * (0.05 + 0.9 * rnd()) : rnd() * 6.28, d = r * (0.85 + 0.4 * rnd()), k = size * (0.6 + 0.9 * rnd());
    const b = dress(await piece(rnd() < 0.5 ? "stone_01" : "rock_09"), "stone", GAIN.fort ?? 1);
    fit(b, k * 1.4, k * 1.2, k); b.rotation.set(rnd(), rnd() * 6.28, rnd());
    at(b, Math.cos(a) * d, front ? Math.sin(a) * 34 + 22 : Math.sin(a) * d); ground(b, k * 0.3); g.add(b);
  }
  return g;
}
/** A dark arched window on the face of the ruin in `g` toward the camera (+z), centred at x, y (game units), w x h,
 *  with a thin stone surround: found by a ray onto the face. */
async function arch(g: THREE.Group, x: number, y: number, w: number, h: number, _ry: number) {
  g.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(x * U, y * U, 10), new THREE.Vector3(0, 0, -1));
  const hit = ray.intersectObjects(g.children, true).find((i) => !(i.object as THREE.Mesh).userData.core);
  const z = hit ? hit.point.z + 0.4 * U : 60 * U;
  const shape = (ww: number, hh: number) => {
    const sh = new THREE.Shape(), r = ww / 2;
    sh.moveTo(-r, 0); sh.lineTo(r, 0); sh.lineTo(r, hh - r); sh.absarc(0, hh - r, r, 0, Math.PI, false); sh.lineTo(-r, 0);
    return new THREE.ShapeGeometry(sh, 12);
  };
  const surround = new THREE.Mesh(shape((w + 6) * U, (h + 4) * U), new THREE.MeshStandardMaterial({ color: "#6d6b67", roughness: 0.95 }));
  const hole = new THREE.Mesh(shape(w * U, h * U), new THREE.MeshBasicMaterial({ color: "#121110" }));
  surround.position.set(x * U, (y - h / 2 - 2) * U, z); hole.position.set(x * U, (y - h / 2) * U, z + 0.15 * U);
  const sill = new THREE.Mesh(new THREE.BoxGeometry((w + 8) * U, 3 * U, 4 * U), new THREE.MeshStandardMaterial({ color: "#7a7874", roughness: 0.95 }));
  sill.position.set(x * U, (y - h / 2 - 2) * U, z + 1.5 * U);
  for (const m of [surround, hole, sill]) { m.castShadow = m.receiveShadow = true; g.add(m); }
}

/** A dead tree made in code: a tapered trunk with a root flare that forks into bare, upward-reaching limbs, three
 *  orders deep, in Poly Haven's dead tree bark (regraded weathered grey-brown). Spreads wide so its crown reads from
 *  the high camera as a trunk with bare branches. */
async function deadTree(s: { w: number; d: number; h: number }, seed: number, limbs: number): Promise<THREE.Object3D> {
  const rnd = rngOf(seed);
  const src = (await piece("dead_tree_trunk_02")).getObjectByProperty("isMesh", true) as THREE.Mesh;
  const sm = src.material as THREE.MeshStandardMaterial;
  const map = sm.map ? regrade(sm.map, "wood", 1.05) : null;
  if (map) { map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(2, 1); }
  const mat = new THREE.MeshStandardMaterial({ map, normalMap: sm.normalMap ?? null, roughness: 0.95, metalness: 0 });
  const g = new THREE.Group();
  const H = s.h * U;
  const limb = (p0: THREE.Vector3, dir: THREE.Vector3, len: number, r0: number, depth: number) => {
    const pts = [p0.clone()];
    const d = dir.clone().normalize();
    for (let i = 1; i <= 4; i++) { // a gnarled path: each step bends a little
      d.add(new THREE.Vector3((rnd() - 0.5) * 0.35, (rnd() - 0.3) * 0.2, (rnd() - 0.5) * 0.35)).normalize();
      pts.push(pts[i - 1].clone().addScaledVector(d, len / 4));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const segs = 10, geo = new THREE.TubeGeometry(curve, segs, r0, depth === 0 ? 10 : 6, false);
    const pos = geo.attributes.position, uv = geo.attributes.uv, c = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) { // taper to a point; the trunk flares at the roots
      const t = uv.getX(i);
      curve.getPointAt(t, c);
      const f = (1 - 0.82 * t) * (depth === 0 ? 1 + 0.9 * (1 - t) ** 8 : 1);
      v.fromBufferAttribute(pos, i).sub(c).multiplyScalar(f).add(c);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    if (map) { const u2 = geo.attributes.uv; for (let i = 0; i < u2.count; i++) u2.setXY(i, u2.getY(i), u2.getX(i) * len / (r0 * 12)); }
    const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; g.add(m);
    if (depth >= 3) return;
    const n = depth === 0 ? limbs : depth === 1 ? 3 : 2;
    for (let j = 0; j < n; j++) {
      const t = depth === 0 ? 0.45 + 0.5 * (j / Math.max(1, n - 1)) + (rnd() - 0.5) * 0.08 : 0.4 + 0.55 * rnd();
      const at = curve.getPointAt(Math.min(0.98, t));
      const tang = curve.getTangentAt(Math.min(0.98, t));
      const az = (j / n) * Math.PI * 2 + rnd() * 0.9 + depth;
      const out = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
      const tilt = depth === 0 ? 0.75 + rnd() * 0.35 : 0.55 + rnd() * 0.4; // radians off the parent, up and out
      const cd = tang.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(out, Math.sin(tilt)).add(new THREE.Vector3(0, 0.25, 0)).normalize();
      limb(at, cd, len * (depth === 0 ? 0.55 : 0.6) * (1.05 - 0.45 * t) * (0.85 + 0.3 * rnd()), r0 * (1 - 0.82 * t) * 0.7, depth + 1);
    }
  };
  limb(new THREE.Vector3(0, -0.02 * H, 0), new THREE.Vector3((rnd() - 0.5) * 0.15, 1, (rnd() - 0.5) * 0.15), H * 0.92, H * 0.055, 0);
  // a few stones at the foot
  for (const [x, z, k] of [[14, 12, 10], [-12, 16, 7], [4, 22, 6]] as const) {
    const c = dress(await piece("stone_01"), "moss-stone", 1.1);
    fit(c, k * 1.5, k * 1.2, k); c.rotation.y = x; at(c, x, z); ground(c, k * 0.2); g.add(c);
  }
  return g;
}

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
      // big pieces don't fit the rig's 312 u frame (with their shadow): baked m x smaller, at 1/m the px a unit
      const sz = sz0.clone().multiplyScalar(k / U), half = Math.max(sz.x / 2 + 0.6 * sz.y, 1.25 * sz.y + 0.45 * sz.z, 30);
      const m = Math.max(1, half / (156 * 0.9));
      obj.scale.setScalar(k / m);
      // clipping planes are in world space: scaled about the origin with the object (each plane once)
      const planes = new Set<THREE.Plane>();
      obj.traverse((o) => { for (const p of ((o as THREE.Mesh).material as THREE.Material | undefined)?.clippingPlanes ?? []) planes.add(p); });
      for (const p of planes) p.constant *= k / m;
      const b = box(obj), size = b.getSize(new THREE.Vector3()).multiplyScalar(m);
      if (k < 0.97) say(`${id}: shrunk x${k.toFixed(2)} to fit its box (made ${(sz0.x / U).toFixed(0)} x ${(sz0.z / U).toFixed(0)} x ${(sz0.y / U).toFixed(0)})`);
      say(`${id}: ${(size.x / U).toFixed(0)} x ${(size.z / U).toFixed(0)} x ${(size.y / U).toFixed(0)} u (w d h; brief ${SPRITES[id].w} x ${SPRITES[id].d} x ${SPRITES[id].h})`);
      const c = crop(rig.bakeObject(obj, PX));
      say(`${id}: stone ${stoneMean(c.cv)}`);
      out[id] = { png: c.cv.toDataURL("image/png"), ax: c.ax, ay: c.ay, ppu: PPU / m };
      if (m > 1) say(`${id}: baked at 1/${m.toFixed(2)}: ${(PPU / m).toFixed(2)} px a unit`);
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
