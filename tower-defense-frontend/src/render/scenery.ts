// The static scene: ground, water, bridges, trees, rocks, grass, flowers, reeds, the monster gate, the outer forest.
import { reedSpot, shoreRadius, waterMesh } from "../game/lakes";
import * as THREE from "three";
import { fitScale, treePick, type Model } from "./art";
import { distToPolyline, rng } from "../game/geometry";
import type { GameMap } from "../game/protocol";
import { paintMask, waterNormals } from "./textures";
import { buildCave, rockMaterial, roughen } from "./cave";

/** Bushes around the trees (fewer once realistic: each is a few thousand triangles). */
export const BUSHES = 400;
import { groundMaterial } from "./ground";
import { LEAF_PALETTE } from "./realTrees";

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const tmpE = new THREE.Euler();
const tmpC = new THREE.Color();
const frac = (v: number) => v - Math.floor(v);

/** A tree's leaf colour: mostly `green`, some `lime`, each a little lighter or darker (never black). */
export function treeTint(x: number, z: number, green: string, lime: string, out = new THREE.Color()): THREE.Color {
  out.set(frac((x + z) * 0.37) < 0.2 ? lime : green);
  return out.multiplyScalar(0.9 + 0.2 * frac(x * 3.7 + z * 1.3));
}

function place(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number,
  ry = 0, rx = 0, rz = 0) {
  tmpE.set(rx, ry, rz);
  tmpQ.setFromEuler(tmpE);
  tmpM.compose(tmpP.set(x, y, z), tmpQ, tmpS.set(sx, sy, sz));
  mesh.setMatrixAt(i, tmpM);
}

/** Coarse occupancy grid (2 units per cell) of everything decoration must avoid. */
class Mask {
  private cells: Uint8Array;
  private readonly n: number;

  constructor(private readonly map: GameMap, private readonly cell = 2, private readonly pad = 120) {
    this.n = Math.ceil((map.bounds.maxX - map.bounds.minX + pad * 2) / cell);
    this.cells = new Uint8Array(this.n * this.n);
  }

  private idx(x: number, z: number) {
    const i = Math.floor((x - this.map.bounds.minX + this.pad) / this.cell);
    const j = Math.floor((z - this.map.bounds.minZ + this.pad) / this.cell);
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i;
  }

  stamp(x: number, z: number, r: number) {
    for (let dz = -r; dz <= r; dz += this.cell * 0.7) {
      for (let dx = -r; dx <= r; dx += this.cell * 0.7) {
        if (dx * dx + dz * dz > r * r) continue;
        const k = this.idx(x + dx, z + dz);
        if (k >= 0) this.cells[k] = 1;
      }
    }
  }

  free(x: number, z: number) {
    const k = this.idx(x, z);
    return k >= 0 && this.cells[k] === 0;
  }
}

export type Scenery = {
  group: THREE.Group;
  update(t: number): void;
  /** Ground height for walkers (bridges arch over the river). */
  heightAt(x: number, z: number): number;
  /** Swap the hand-built trees for the open-source tree models (owner: more polished trees). */
  useTreeModels(models: { pine: Model[]; round: Model[]; bush?: Model }, real?: boolean): void;
};

export function buildScenery(map: GameMap, maxAnisotropy: number): Scenery {
  const group = new THREE.Group();
  const rand = rng(map.seed * 7919 + 1);
  const { minX, maxX, minZ, maxZ } = map.bounds;
  const size = maxX - minX;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  // ---------------------------------------------------------------------------------- ground
  const outer = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 1600),
    groundMaterial(null, 1600, maxAnisotropy),
  );
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.05;
  outer.receiveShadow = true;
  group.add(outer);

  // Photo-scanned ground (render/ground.ts): grass, dirt road, banks and forest floor placed by a painted mask.
  const maskTex = new THREE.CanvasTexture(paintMask(map));
  maskTex.colorSpace = THREE.NoColorSpace;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(size, size), groundMaterial(maskTex, size, maxAnisotropy));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(cx, 0, cz);
  ground.receiveShadow = true;
  group.add(ground);

  // ----------------------------------------------------------------------------------- water
  const normals = waterNormals();
  normals.repeat.set(0.06, 0.06);
  const waterMat = new THREE.MeshStandardMaterial({
    vertexColors: true, transparent: true, opacity: 0.86, roughness: 0.06, metalness: 0.15,
    normalMap: normals, normalScale: new THREE.Vector2(0.45, 0.45), envMapIntensity: 1.2,
  });
  const hw = map.river.halfWidth + 0.6;
  {
    // All water is one surface: the river widens smoothly into the lakes, one colour rule (shallow at the edge,
    // deep from the river's centre depth on), so there's no seam or doubled see-through layer anywhere.
    const { xz, depth } = waterMesh(map);
    const pos: number[] = [];
    const col: number[] = [];
    const uv: number[] = [];
    const deep = new THREE.Color("#1f5f7a");
    const shallow = new THREE.Color("#4fa3a8");
    for (let i = 0; i < depth.length; i++) {
      const x = xz[i * 2];
      const z = xz[i * 2 + 1];
      pos.push(x, 0.12, z);
      const t = Math.max(0, Math.min(1, (depth[i] + 0.6) / hw));
      tmpC.copy(shallow).lerp(deep, 1 - (1 - t) ** 1.6);
      col.push(tmpC.r, tmpC.g, tmpC.b);
      uv.push(x, z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const water = new THREE.Mesh(geo, waterMat);
    water.receiveShadow = true;
    group.add(water);
  }

  // --------------------------------------------------------------------------------- bridges
  const ARCH = 1.7;
  const archY = (t: number) => 0.3 + ARCH * Math.sin(Math.PI * Math.max(0, Math.min(1, t)));
  {
    const planks: [number, number, number, number, number, number][] = []; // x, y, z, angle, width, tilt
    const posts: [number, number, number][] = [];
    const rails: [number, number, number, number, number, number][] = []; // x, y, z, angle, length, pitch
    for (const b of map.bridges) {
      const c = Math.cos(b.angle);
      const s = Math.sin(b.angle);
      const n = Math.ceil(b.length / 1.05);
      const toWorld = (lx: number, lz: number): [number, number] => [b.x + c * lx - s * lz, b.z + s * lx + c * lz];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const lx = (t - 0.5) * b.length;
        const slope = Math.atan(ARCH * Math.PI * Math.cos(Math.PI * t) / b.length);
        const [wx, wz] = toWorld(lx, 0);
        planks.push([wx, archY(t), wz, b.angle, b.width, slope]);
      }
      const postsN = 6;
      for (const side of [-1, 1]) {
        let prev: [number, number, number] | null = null;
        for (let i = 0; i <= postsN; i++) {
          const t = 0.06 + (i / postsN) * 0.88;
          const [wx, wz] = toWorld((t - 0.5) * b.length, side * (b.width / 2 - 0.4));
          const y = archY(t);
          posts.push([wx, y, wz]);
          const top: [number, number, number] = [wx, y + 1.5, wz];
          if (prev) {
            const mx = (prev[0] + top[0]) / 2;
            const my = (prev[1] + top[1]) / 2;
            const mz = (prev[2] + top[2]) / 2;
            const horiz = Math.hypot(top[0] - prev[0], top[2] - prev[2]);
            rails.push([mx, my, mz, b.angle, Math.hypot(horiz, top[1] - prev[1]), Math.atan2(top[1] - prev[1], horiz)]);
          }
          prev = top;
        }
      }
    }
    const woodMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.85 });
    const plankMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.95, 0.32, 1), woodMat, planks.length);
    planks.forEach(([x, y, z, a, w, tilt], i) => {
      tmpE.set(0, -a, tilt, "YXZ");
      tmpQ.setFromEuler(tmpE);
      tmpM.compose(tmpP.set(x, y, z), tmpQ, tmpS.set(1, 1, w));
      plankMesh.setMatrixAt(i, tmpM);
      plankMesh.setColorAt(i, tmpC.set("#8a5a32").offsetHSL(0, 0, (rand() - 0.5) * 0.1));
    });
    plankMesh.castShadow = plankMesh.receiveShadow = true;
    group.add(plankMesh);
    const postMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.32, 1.8, 8), woodMat, posts.length);
    posts.forEach(([x, y, z], i) => {
      place(postMesh, i, x, y + 0.75, z, 1, 1, 1);
      postMesh.setColorAt(i, tmpC.set("#5e3b20"));
    });
    postMesh.castShadow = true;
    group.add(postMesh);
    const railMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.22, 0.22), woodMat, rails.length);
    rails.forEach(([x, y, z, a, l, pitch], i) => {
      tmpE.set(0, -a, pitch, "YXZ");
      tmpQ.setFromEuler(tmpE);
      tmpM.compose(tmpP.set(x, y, z), tmpQ, tmpS.set(l, 1, 1));
      railMesh.setMatrixAt(i, tmpM);
      railMesh.setColorAt(i, tmpC.set("#6d4526"));
    });
    railMesh.castShadow = true;
    group.add(railMesh);
    // Stone abutments where the bridge meets the bank.
    const stoneMat = new THREE.MeshStandardMaterial({ color: "#8d8a83", roughness: 0.9, flatShading: true });
    for (const b of map.bridges) {
      for (const end of [-0.5, 0.5]) {
        const a = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, b.width + 1.2), stoneMat);
        a.position.set(b.x + Math.cos(b.angle) * end * b.length, 0.25, b.z + Math.sin(b.angle) * end * b.length);
        a.rotation.y = -b.angle;
        a.castShadow = a.receiveShadow = true;
        group.add(a);
      }
    }
  }
  const heightAt = (x: number, z: number) => {
    for (const b of map.bridges) {
      const dx = x - b.x;
      const dz = z - b.z;
      const c = Math.cos(b.angle);
      const s = Math.sin(b.angle);
      const lx = dx * c + dz * s;
      const lz = -dx * s + dz * c;
      if (Math.abs(lx) <= b.length / 2 && Math.abs(lz) <= b.width / 2 + 1) return archY(lx / b.length + 0.5) + 0.16;
    }
    return 0;
  };

  // ------------------------------------------------------------------------- occupancy mask
  const mask = new Mask(map);
  for (const p of map.path.points) mask.stamp(p[0], p[1], map.path.halfWidth + 1.2);
  for (const p of map.river.points) mask.stamp(p[0], p[1], map.river.halfWidth + 0.6);
  for (const [lx, lz, lr] of map.lakes) mask.stamp(lx, lz, lr + 0.6);
  mask.stamp(map.castle.x, map.castle.z, map.castle.r + 6);
  mask.stamp(map.spawn.x, map.spawn.z, 12);
  for (const [x, z, r] of map.rocks) mask.stamp(x, z, r);

  // ----------------------------------------------------------------------------------- trees
  type T = [number, number, number, number, number];
  const trees: T[] = map.trees.map((t) => [...t] as T);
  // Decorative forest outside the playable square (never interacts with the game).
  for (let i = 0; i < 6000 && trees.length < map.trees.length + 1500; i++) {
    const x = cx + (rand() - 0.5) * (size + 180);
    const z = cz + (rand() - 0.5) * (size + 180);
    if (x > minX - 3 && x < maxX + 3 && z > minZ - 3 && z < maxZ + 3) continue;
    const tr = 2.4 + rand() * 1.4;
    if (trees.some((t) => Math.abs(t[0] - x) < 5 && Math.abs(t[1] - z) < 5)) continue;
    trees.push([x, z, tr, rand() < 0.6 ? 0 : 1, 0.9 + rand() * 0.5]);
  }
  for (const [x, z, r] of trees) mask.stamp(x, z, r * 0.8);
  const pines = trees.filter((t) => t[3] === 0);
  const rounds = trees.filter((t) => t[3] === 1);
  const treeGroup = new THREE.Group();
  group.add(treeGroup);
  const barkMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.75, flatShading: true });
  {
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.55, 1, 7), barkMat, pines.length);
    const cone = new THREE.ConeGeometry(1, 1, 8);
    const layers = new THREE.InstancedMesh(cone, leafMat, pines.length * 3);
    pines.forEach(([x, z, r, , s], i) => {
      const h = r * 2.2 * s;
      place(trunks, i, x, h * 0.25, z, s, h * 0.5, s);
      trunks.setColorAt(i, tmpC.set("#5b3a22"));
      const hue = (rand() - 0.5) * 0.04;
      for (let k = 0; k < 3; k++) {
        const w = r * (1.25 - k * 0.3) * s;
        const ch = r * (1.35 - k * 0.15) * s;
        place(layers, i * 3 + k, x, h * 0.42 + k * r * 0.78 * s + ch / 2, z, w, ch, w, rand() * Math.PI);
        layers.setColorAt(i * 3 + k, tmpC.set("#2f6b3a").offsetHSL(hue, 0, 0.03 * k + (rand() - 0.5) * 0.06));
      }
    });
    trunks.castShadow = layers.castShadow = true;
    layers.receiveShadow = true;
    treeGroup.add(trunks, layers);
  }
  {
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.4, 0.6, 1, 7), barkMat, rounds.length);
    const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), leafMat, rounds.length * 3);
    rounds.forEach(([x, z, r, , s], i) => {
      const h = r * 1.4 * s;
      place(trunks, i, x, h / 2, z, s, h, s);
      trunks.setColorAt(i, tmpC.set("#6a4528"));
      const base = new THREE.Color(rand() < 0.2 ? "#7aa23a" : "#4f8f3c");
      for (let k = 0; k < 3; k++) {
        const a = rand() * Math.PI * 2;
        const off = k === 0 ? 0 : r * 0.55;
        const cr = r * (k === 0 ? 1.15 : 0.8) * s;
        place(crowns, i * 3 + k, x + Math.cos(a) * off, h + r * 0.7 * s + (k === 0 ? 0.4 : -0.1) * r, z + Math.sin(a) * off,
          cr, cr * 0.9, cr, rand() * 3);
        crowns.setColorAt(i * 3 + k, tmpC.copy(base).offsetHSL((rand() - 0.5) * 0.03, 0, (rand() - 0.5) * 0.08));
      }
    });
    trunks.castShadow = crowns.castShadow = true;
    crowns.receiveShadow = true;
    treeGroup.add(trunks, crowns);
  }

  // ----------------------------------------------------------------------------------- rocks
  {
    // Lumpy photo-textured rock (render/cave.ts), not faceted stones.
    const rockGeo = new THREE.IcosahedronGeometry(1, 3);
    roughen(rockGeo, 0.28, 1.4, 11);
    const rockMat = rockMaterial(maxAnisotropy, 0.6);
    const pebbles: [number, number, number][] = [];
    for (const [x, z, r] of map.rocks) {
      for (let k = 0; k < 3; k++) {
        const a = rand() * Math.PI * 2;
        const d = r + 0.6 + rand() * 1.5;
        pebbles.push([x + Math.cos(a) * d, z + Math.sin(a) * d, 0.3 + rand() * 0.45]);
      }
    }
    const all = [...map.rocks.map(([x, z, r]) => [x, z, r] as [number, number, number]), ...pebbles];
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, all.length);
    all.forEach(([x, z, r], i) => {
      place(rocks, i, x, r * 0.35, z, r * (0.9 + rand() * 0.3), r * (0.55 + rand() * 0.25), r * (0.9 + rand() * 0.3),
        rand() * 6, rand() * 0.4, rand() * 0.4);
      rocks.setColorAt(i, tmpC.setScalar(0.85 + rand() * 0.25));
    });
    rocks.castShadow = rocks.receiveShadow = true;
    group.add(rocks);
  }

  // ------------------------------------------------------------- grass tufts (wind sway shader)
  const windUniform = { value: 0 };
  {
    const blades: number[] = [];
    const bladeCol: number[] = [];
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI + 0.3;
      const c = Math.cos(a) * 0.22;
      const s = Math.sin(a) * 0.22;
      const lean = (k - 1) * 0.18;
      blades.push(-c, 0, -s, c, 0, s, lean, 1, lean * 0.6);
      bladeCol.push(0.55, 0.55, 0.55, 0.55, 0.55, 0.55, 1, 1, 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(blades, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(bladeCol, 3));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWind = windUniform;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uWind;")
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          vec4 wpos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float sway = sin(uWind * 1.7 + wpos.x * 0.08 + wpos.z * 0.05) * 0.18 + sin(uWind * 3.1 + wpos.z * 0.2) * 0.05;
          transformed.x += sway * position.y;
          transformed.z += sway * 0.5 * position.y;`);
    };
    const count = 11000;
    const tufts = new THREE.InstancedMesh(geo, mat, count);
    let n = 0;
    for (let tries = 0; tries < count * 4 && n < count; tries++) {
      const x = minX - 60 + rand() * (size + 120);
      const z = minZ - 60 + rand() * (size + 120);
      if (!mask.free(x, z)) continue;
      const h = 0.7 + rand() * 0.9;
      const w = 0.8 + rand() * 0.8;
      place(tufts, n, x, 0, z, w, h, w, rand() * Math.PI * 2);
      tufts.setColorAt(n, tmpC.set(rand() < 0.15 ? "#9cbd52" : "#5f9c3f").offsetHSL((rand() - 0.5) * 0.04, 0, (rand() - 0.5) * 0.1));
      n++;
    }
    tufts.count = n;
    tufts.receiveShadow = true;
    group.add(tufts);
  }

  // --------------------------------------------------------------------- flowers, bushes, reeds
  const bushSpots: [number, number, number][] = [];
  let bushGroup: THREE.Object3D | null = null;
  {
    const petals = ["#ffffff", "#ffe066", "#ff9ec7", "#c79bff", "#ffb35c"];
    const flowerMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.32, 0),
      new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.6, flatShading: true }), 1800);
    let n = 0;
    for (let c = 0; c < 110 && n < 1800; c++) {
      const fx = minX + rand() * size;
      const fz = minZ + rand() * size;
      const col = petals[Math.floor(rand() * petals.length)];
      for (let k = 0; k < 16 && n < 1800; k++) {
        const x = fx + (rand() - 0.5) * 10;
        const z = fz + (rand() - 0.5) * 10;
        if (!mask.free(x, z)) continue;
        place(flowerMesh, n, x, 0.45 + rand() * 0.3, z, 1, 0.7, 1);
        flowerMesh.setColorAt(n, tmpC.set(col));
        n++;
      }
    }
    flowerMesh.count = n;
    group.add(flowerMesh);

    const bushMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), leafMat, BUSHES);
    let b = 0;
    for (let tries = 0; tries < 6000 && b < BUSHES; tries++) {
      const t = trees[Math.floor(rand() * map.trees.length)];
      const a = rand() * Math.PI * 2;
      const x = t[0] + Math.cos(a) * (t[2] + 1.5 + rand() * 2);
      const z = t[1] + Math.sin(a) * (t[2] + 1.5 + rand() * 2);
      if (!mask.free(x, z)) continue;
      const s = 0.7 + rand() * 0.9;
      place(bushMesh, b, x, s * 0.45, z, s * 1.2, s * 0.8, s * 1.1, rand() * 3);
      bushSpots.push([x, z, s]);
      bushMesh.setColorAt(b, tmpC.set("#3f7a35").offsetHSL((rand() - 0.5) * 0.04, 0, (rand() - 0.5) * 0.08));
      b++;
    }
    bushMesh.count = b;
    bushMesh.castShadow = bushMesh.receiveShadow = true;
    group.add(bushMesh);
    bushGroup = bushMesh;

    const reedMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.1, 1, 4),
      new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.8 }), 1400);
    let r = 0;
    const edgeSpots: [number, number][] = [];
    for (const p of map.river.points) edgeSpots.push(p);
    for (let tries = 0; tries < 9000 && r < 1400; tries++) {
      let x: number;
      let z: number;
      if (rand() < 0.65) {
        const p = edgeSpots[Math.floor(rand() * edgeSpots.length)];
        const a = rand() * Math.PI * 2;
        const d = map.river.halfWidth - 0.5 + rand() * 3.2;
        x = p[0] + Math.cos(a) * d;
        z = p[1] + Math.sin(a) * d;
      } else {
        const li = Math.floor(rand() * map.lakes.length);
        const [lx, lz] = map.lakes[li];
        const a = rand() * Math.PI * 2;
        const d = shoreRadius(map.lakes[li], li, a) - 1 + rand() * 3.5;
        x = lx + Math.cos(a) * d;
        z = lz + Math.sin(a) * d;
      }
      if (!reedSpot(map, x, z)) continue; // shallow edge only, not out in the deep water
      if (distToPolyline(x, z, map.path.points) < map.path.halfWidth + 2) continue;
      const h = 1.4 + rand() * 1.8;
      place(reedMesh, r, x, h / 2, z, 1, h, 1, 0, (rand() - 0.5) * 0.25, (rand() - 0.5) * 0.25);
      reedMesh.setColorAt(r, tmpC.set(rand() < 0.3 ? "#9a8a4a" : "#5d8a3a"));
      r++;
    }
    reedMesh.count = r;
    group.add(reedMesh);
  }

  // ------------------------------------------------------------------------------ monster cave
  {
    const cave = buildCave(maxAnisotropy); // render/cave.ts: rock hill with a dark mouth facing the road
    cave.position.set(map.spawn.x, 0, map.spawn.z - 3);
    group.add(cave);
  }

  /** `real` = photo-textured trees (realTrees.ts): keep their own materials, no tint, leaf-shaped shadows. */
  function useTreeModels(models: { pine: Model[]; round: Model[]; bush?: Model }, real = false) {
    if (real && models.bush && bushGroup) useBushModel(models.bush);
    for (const o of [...treeGroup.children]) {
      treeGroup.remove(o);
      (o as THREE.InstancedMesh).dispose?.();
    }
    const leafMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.8, flatShading: true });
    const bark = new THREE.MeshStandardMaterial({ color: "#5b3a22", roughness: 0.9, flatShading: true });
    const kinds: [T[], Model[], number, string, string][] = [
      [pines, models.pine, 3.9, "#2f6b3a", "#3c7a44"], [rounds, models.round, 3.4, "#4f8f3c", "#7aa23a"],
    ];
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const [list, variants, tall, green, lime] of kinds) {
      const byVariant = variants.map(() => [] as T[]);
      for (const t of list) byVariant[treePick(t[0], t[1], variants.length)].push(t);
      variants.forEach((model, v) => {
        const mine = byVariant[v];
        if (!mine.length) return;
        for (const part of model.parts) {
          const leafy = /leaf/i.test(part.name);
          const inst = new THREE.InstancedMesh(part.geometry, real ? part.material : leafy ? leafMat : bark, mine.length);
          mine.forEach(([x, z, r, , sc], i) => {
            const k = fitScale(model.size, r * sc * tall, r * sc * 2.6);
            q.setFromAxisAngle(up, ((x * 7.3 + z * 3.1) % 6.283));
            m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(k, k * (0.9 + 0.2 * frac(x * 13.1 + z)), k));
            inst.setMatrixAt(i, m);
            if (leafy) {
              const [g2, l2] = real ? (list === pines ? LEAF_PALETTE.conifer : LEAF_PALETTE.broadleaf) : [green, lime];
              inst.setColorAt(i, treeTint(x, z, g2, l2, tmpC));
            }
          });
          // Realistic trees cast no dynamic shadow (owner: framerate); the forest-floor texture under them is their shade.
          inst.castShadow = !real;
          inst.receiveShadow = leafy && !real;
          treeGroup.add(inst);
        }
      });
    }
  }

  /** Realistic bushes (realTrees.ts): leaf cards only (branches can't be seen under them), same palette as the trees. */
  function useBushModel(bush: Model) {
    if (bushGroup) {
      group.remove(bushGroup);
      (bushGroup as THREE.InstancedMesh).dispose?.();
    }
    const g = new THREE.Group();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const part of bush.parts) {
      const inst = new THREE.InstancedMesh(part.geometry, part.material, bushSpots.length);
      bushSpots.forEach(([x, z, sc], i) => {
        const k = fitScale(bush.size, sc * 1.7, sc * 2.6);
        q.setFromAxisAngle(up, (x * 3.3 + z * 1.7) % 6.283);
        m.compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(k, k, k));
        inst.setMatrixAt(i, m);
        inst.setColorAt(i, treeTint(x, z, LEAF_PALETTE.broadleaf[0], LEAF_PALETTE.broadleaf[1], tmpC));
      });
      g.add(inst);
    }
    group.add(g);
    bushGroup = g;
  }

  return {
    group,
    heightAt,
    useTreeModels,
    update(t: number) {
      windUniform.value = t;
      normals.offset.set(t * 0.004, t * 0.0025);
    },
  };
}
