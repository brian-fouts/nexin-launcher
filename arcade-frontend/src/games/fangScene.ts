// Of Fire and Fang's 3D view (plan v1 step 4b): Fang Vale from the server's map (fangMap.json, hash-checked, N2),
// built from the Terrain page's pieces (art/fang*.ts: CC0 photo textures, instanced spruce/oak/birch with far LODs,
// palisade logs, torches) and the private-art characters (fang-vampire, red deer; heroes wait for fang-hero).
// One rig (cto L1): 1 directional light that IS the server's sun (fangSun: it moves dawn -> noon -> dusk, and its
// shadow camera follows the player), 1 hemisphere, exactly POOLED_LIGHTS point lights given to the torches nearest the
// player. Trees, palisades, buildings, rocks and the storehouse cast real shadows (owner 2026-12-17: shadows the player
// can hide in; the server's shade query asks with the same sun).
import * as THREE from "three";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import mapData from "./fangMap.json";
import { TexCache, flameMaterial, groundMaterial, photoMaterial, triplanarMaterial, waterMaterial } from "../art/fangMaterials";
import { Forest, limb, treeKits, type TreeSpot } from "../art/fangTrees";
import { palisadeSegment, rand, rockGeometry, roughBox, torchParts } from "../art/fangLand";
import { HEMI_UNITS, POOLED_LIGHTS, SUN_UNITS, TORCH, poolLights } from "../art/fangLogic";
import { loadCharacter } from "../td/render/horde";
import {
  CHUNKS, HEIGHT, MODEL, SHADOW_HALF, SHADOW_MAP, chunkRanges, clipFor, groundAt, modelUrl, snapTexel, toScene, treeKind, yawOf,
  type HeightField, type Look, type UnitRow,
} from "./fangLogic";

export const MAP = mapData as any;
const WORLD = MAP.world[0] as number;
const HF = MAP.height as HeightField;
export const ground = (x: number, y: number) => groundAt(HF, WORLD, x, y);
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** A map point (x east, y north) at ground height + `up`, in scene axes. */
const at = (x: number, y: number, up = 0) => { const [sx, sz] = toScene(x, y); return v3(sx, ground(x, y) + up, sz); };

/** Follow camera: metres up and back (south) of the player, field of view. */
export const CAM = { up: 17, back: 15, fov: 42 };

/** The light rig, cto L1: one directional (the sun / moon), one hemisphere, exactly POOLED_LIGHTS point lights. */
export function makeRig() {
  const sun = new THREE.DirectionalLight("#ffffff", SUN_UNITS);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  Object.assign(sun.shadow.camera, { left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF, near: 1, far: 400 });
  sun.shadow.camera.updateProjectionMatrix();
  const hemi = new THREE.HemisphereLight("#b8c4cf", "#4a4234", HEMI_UNITS * 0.45);
  const pool = Array.from({ length: POOLED_LIGHTS }, () => {
    const l = new THREE.PointLight(TORCH.color, 0, TORCH.range * 1.6, 2);
    l.castShadow = false; // shadows come from the sun only (one shadow map, L1)
    return l;
  });
  const group = new THREE.Group();
  group.add(sun, sun.target, hemi, ...pool);
  return { sun, hemi, pool, group };
}

/** Light count by type in a scene graph (the L1 test). */
export function lightCounts(root: THREE.Object3D) {
  const n = { directional: 0, hemisphere: 0, point: 0, other: 0 };
  root.traverse((o) => {
    const l = o as THREE.Light & { isDirectionalLight?: boolean; isHemisphereLight?: boolean; isPointLight?: boolean };
    if (!l.isLight) return;
    if (l.isDirectionalLight) n.directional++;
    else if (l.isHemisphereLight) n.hemisphere++;
    else if (l.isPointLight) n.point++;
    else n.other++;
  });
  return n;
}

/** Points the pooled lights at the lit torches nearest `focus` (scene coords); unused ones go dark, never removed. */
export function aimPool(pool: THREE.PointLight[], torches: THREE.Vector3[], on: boolean, focus: THREE.Vector3, now: number) {
  const pick = on ? poolLights(torches.map((t) => [t.x, t.y, t.z] as [number, number, number]), [focus.x, focus.y, focus.z]) : pool.map(() => -1);
  pool.forEach((l, i) => {
    const k = pick[i];
    if (k < 0) { l.intensity = 0; return; }
    l.position.copy(torches[k]);
    const f = Math.sin(now * 0.011 + k) * 0.5 + Math.sin(now * 0.023 + k * 2) * 0.3 + Math.sin(now * 0.0047) * 0.2;
    l.intensity = TORCH.intensity * (1 + TORCH.flicker * f);
  });
}

/**
 * A dressed quarry block: a rough box with a broken top edge, chisel striations across its faces (rows of shallow
 * grooves, cut by hand) and a few chipped corners, so it reads as quarried stone, not a boulder (art director 4b).
 */
export function chiselBlock(w: number, h: number, d: number, seed: number): THREE.BufferGeometry {
  const g = roughBox(w, h, d, seed, 0.06, 0.22 * h);
  const p = g.attributes.position as THREE.BufferAttribute;
  const r = rand(seed);
  const chips = Array.from({ length: 3 }, () => v3((r() - 0.5) * w, h * (0.2 + r() * 0.3), (r() - 0.5) * d));
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const side = Math.max(Math.abs(x) / (w / 2), Math.abs(z) / (d / 2));
    if (side > 0.92) { // a vertical face: grooves every ~11 cm, 1.5 cm deep, slightly slanted like a pitching chisel
      const g1 = Math.abs(Math.sin((y + 0.15 * (x + z)) * 28)) ** 6 * 0.015;
      const k = 1 - g1 / Math.max(0.2, Math.hypot(x, z));
      p.setXYZ(i, x * k, y, z * k);
    }
    for (const c of chips) { // a knocked-off corner: pushed in toward the centre near the chip
      const dd = Math.hypot(x - c.x * 1.6, y - c.y, z - c.z * 1.6);
      if (dd < 0.35) p.setXYZ(i, p.getX(i) * (0.9 + dd * 0.28), p.getY(i) - (0.35 - dd) * 0.2, p.getZ(i) * (0.9 + dd * 0.28));
    }
  }
  g.computeVertexNormals();
  return g;
}

/** A felling axe, bigger than life (x1.7) so it reads from the game camera: ash handle, dark forged head, bright edge. */
export function axeParts(): { handle: THREE.BufferGeometry; head: THREE.BufferGeometry; edge: THREE.BufferGeometry } {
  const S = 1.7;
  const handle = limb(v3(0, 0, 0), v3(0, 0.9 * S, 0), 0.03 * S, 0.026 * S, 6, 1.0);
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.05); shape.lineTo(0.12, -0.07); shape.quadraticCurveTo(0.25, -0.13, 0.27, -0.16);
  shape.lineTo(0.27, 0.12); shape.quadraticCurveTo(0.22, 0.08, 0.12, 0.06); shape.lineTo(0, 0.05); shape.lineTo(0, -0.05);
  const head = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false }).translate(0, 0, -0.025).scale(S, S, S).translate(0, 0.82 * S, 0);
  const edge = new THREE.BoxGeometry(0.03, 0.29, 0.056).translate(0.27, -0.02, 0).scale(S, S, S).translate(0, 0.82 * S, 0);
  return { handle, head, edge };
}

interface Actor { root: THREE.Object3D; mixer: THREE.AnimationMixer; clips: Map<string, THREE.AnimationClip>; clip: string; kind: number; seen: number }
type Model = { model: THREE.Object3D; clips: Map<string, THREE.AnimationClip>; unit: number };

export class FangScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(CAM.fov, 1, 0.5, 700);
  readonly rig = makeRig();
  /** "loading" until the textures are in and the far trees are baked (the HUD status line says so; held messages). */
  status: "loading" | "ready" = "loading";
  private tex = new TexCache();
  private owned: { dispose(): void }[] = [];
  private forest: Forest | null = null;
  private trees: ReturnType<typeof treeKits>;
  private fog = new THREE.Fog("#9aa3a3", 90, 300);
  private bg = new THREE.Color();
  private look = v3(320, 0, -205);
  private flame = flameMaterial();
  private water = waterMaterial();
  private torchGroup = new THREE.Group();
  private buildGroup = new THREE.Group();
  torches: THREE.Vector3[] = [];
  private models = new Map<string, Model | "loading" | "missing">();
  private actors = new Map<number, Actor>();
  private frameNo = 0;
  private disposed = false;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.fog = this.fog;
    this.scene.add(this.rig.group, this.torchGroup, this.buildGroup);
    this.buildGround();
    this.buildRiver();
    this.buildRocks();
    this.buildResources();
    this.buildVillage();
    this.trees = treeKits(this.renderer, this.tex);
    this.trees.baked.then(() => {
      if (this.disposed) return;
      const spots: TreeSpot[] = (MAP.trees as [number, number, number][]).map(([x, y, s]) => {
        const [sx, sz] = toScene(x, y);
        return { kind: treeKind(x, y), x: sx, y: ground(x, y) - 0.2, z: sz, scale: s, rot: (x * 7.3 + y * 3.1) % 6.28 };
      });
      this.forest = new Forest(this.trees.kits, spots); // castShadow on trunk, crown and far quads (Forest)
      this.scene.add(this.forest.group);
      this.status = "ready";
    });
    for (const name of new Set(Object.values(MODEL))) this.loadModel(name);
  }

  private keep<T extends THREE.Object3D>(o: T, cast = true, parent: THREE.Object3D = this.scene): T {
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = cast; m.receiveShadow = true;
      this.owned.push(m.geometry);
      (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => this.owned.push(x));
    });
    parent.add(o);
    return o;
  }

  // ------------------------------------------------------------------------------------------------ the land
  /** The heightfield in CHUNKS x CHUNKS meshes; meadow / forest floor / mud weights from the map's zones and water. */
  private buildGround() {
    const mat = groundMaterial(this.tex);
    const n = HF.n, sp = WORLD / (n - 1);
    const river = (MAP.water as any[])[0];
    const nearRiver = (x: number, y: number) => {
      let best = 1e9;
      const pts = river.pts as [number, number][];
      for (let i = 1; i < pts.length; i++) best = Math.min(best, segDist(x, y, pts[i - 1], pts[i]));
      return best;
    };
    const clearing = (MAP.zones as any[]).filter((z) => z.kind === "clearing" || z.kind === "quarry");
    for (const [i0, j0, i1, j1] of chunkRanges(n)) {
      const w = i1 - i0, h = j1 - j0;
      const pos = new Float32Array((w + 1) * (h + 1) * 3), mix = new Float32Array((w + 1) * (h + 1) * 3);
      let k = 0;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++, k++) {
        const x = i * sp, y = j * sp, [sx, sz] = toScene(x, y);
        pos.set([sx, HF.data[j * n + i] * HF.step, sz], k * 3);
        const dr = nearRiver(x, y) - river.width / 2;
        const mud = Math.max(0, Math.min(1, 1 - dr / 6));
        const open = Math.max(0, ...clearing.map((z) => Math.min(1, (z.r - Math.hypot(x - z.x, y - z.y)) / 8 + 0.5)));
        mix.set([open * (1 - mud), (1 - open) * (1 - mud), mud], k * 3);
      }
      const idx: number[] = [];
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const a = j * (w + 1) + i, b = a + 1, c = a + w + 1, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("aMix", new THREE.BufferAttribute(mix, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      this.keep(new THREE.Mesh(g, mat), false);
    }
    void CHUNKS;
  }

  /** The river: a ribbon along the map's line at its width, dark water with flowing ripples (no shadow cast). */
  private buildRiver() {
    const r = (MAP.water as any[])[0];
    const pts = r.pts as [number, number][], half = r.width / 2 + 1.5;
    const pos: number[] = [], col: number[] = [], uv: number[] = [], flow: number[] = [], idx: number[] = [];
    const deep = new THREE.Color("#1e2a2c"), shallow = new THREE.Color("#3f4a44");
    let along = 0;
    const level = Math.min(...pts.map(([x, y]) => ground(x, y))) + 0.9;
    pts.forEach(([x, y], i) => {
      const [nx, ny] = pts[Math.min(i + 1, pts.length - 1)], [px, py] = pts[Math.max(i - 1, 0)];
      const dx = nx - px, dy = ny - py, L = Math.hypot(dx, dy) || 1;
      if (i > 0) along += Math.hypot(x - pts[i - 1][0], y - pts[i - 1][1]);
      for (const s of [-1, 0, 1]) {
        const mx = x - (dy / L) * half * s, my = y + (dx / L) * half * s;
        const [sx, sz] = toScene(mx, my);
        pos.push(sx, level, sz);
        const c = s === 0 ? deep : shallow;
        col.push(c.r, c.g, c.b);
        uv.push(s * half, along);
        const [fx, fz] = toScene(dx / L, dy / L);
        flow.push(fx, fz);
      }
      if (i > 0) { const b = (i - 1) * 3; for (const [p, q] of [[0, 1], [1, 2]]) idx.push(b + p, b + q, b + 3 + p, b + q, b + 3 + q, b + 3 + p); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("aFlow", new THREE.Float32BufferAttribute(flow, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.keep(new THREE.Mesh(g, this.water), false);
  }

  /** The map's occluders: rocks as lumpy mossy boulders, ruins as broken crypt masonry (both cast shadows). */
  private buildRocks() {
    const rock = triplanarMaterial(this.tex, "rock_diff.jpg", "rock_nor.jpg", 3.0, { topMoss: 0.6, key: "rock" });
    const crypt = triplanarMaterial(this.tex, "crypt_diff.jpg", "crypt_nor.jpg", 2.0, { key: "crypt" });
    const rocks: THREE.BufferGeometry[] = [], ruins: THREE.BufferGeometry[] = [];
    (MAP.occluders as any[]).forEach((o, i) => {
      const cx = (o.x0 + o.x1) / 2, cy = (o.y0 + o.y1) / 2, w = o.x1 - o.x0, d = o.y1 - o.y0;
      const p = at(cx, cy);
      if (o.kind === "rock") {
        const g = rockGeometry(31 + i, 3).scale(w / 2, o.h / 1.1, d / 2).translate(p.x, p.y + o.h * 0.12, p.z);
        rocks.push(g);
      } else {
        ruins.push(roughBox(w, o.h, d, 61 + i, 0.12, o.h * 0.35).translate(p.x, p.y + o.h / 2 - 0.2, p.z));
      }
    });
    if (rocks.length) this.keep(new THREE.Mesh(mergeGeometries(rocks)!, rock));
    if (ruins.length) this.keep(new THREE.Mesh(mergeGeometries(ruins)!, crypt));
    rocks.concat(ruins).forEach((g) => g.dispose());
  }

  /** Wood nodes (log pile, chopping block, a big readable axe), the quarry (chiselled blocks, broken edges, loose
   *  stone), berry bushes: the village's resource spots. */
  private buildResources() {
    const bark = photoMaterial(this.tex, "pine_bark_diff.jpg", "pine_bark_nor.jpg");
    const cut = photoMaterial(this.tex, "planks_diff.jpg", null, { tint: "#d9b98c" });
    const ash = photoMaterial(this.tex, "planks_diff.jpg", null, { tint: "#e0c49a" });
    const iron = new THREE.MeshStandardMaterial({ color: "#4a4c51", metalness: 0.75, roughness: 0.4 });
    const steel = new THREE.MeshStandardMaterial({ color: "#d4d7dc", metalness: 0.9, roughness: 0.2, emissive: "#3a3c40" });
    const quarry = triplanarMaterial(this.tex, "quarry_diff.jpg", "quarry_nor.jpg", 1.8, { key: "quarry" });
    const leaf = photoMaterial(this.tex, "oak_leaves.png", null, { tint: "#6f7d4a" });
    leaf.alphaTest = 0.5; leaf.side = THREE.DoubleSide;
    const axe = axeParts();
    const logs: THREE.BufferGeometry[] = [], ends: THREE.BufferGeometry[] = [], hs: THREE.BufferGeometry[] = [], heads: THREE.BufferGeometry[] = [], edges: THREE.BufferGeometry[] = [];
    const blocks: THREE.BufferGeometry[] = [], bushes: THREE.BufferGeometry[] = [];
    const rot = new THREE.Matrix4();
    for (const res of MAP.resources as any[]) {
      const c = at(res.x, res.y);
      if (res.kind === "wood") {
        for (const [row, n] of [[0, 3], [1, 2], [2, 1]] as const) for (let i = 0; i < n; i++) {
          const rr = 0.22, x = c.x - 2 + (i - (n - 1) / 2) * 0.46, y = c.y + rr + row * 0.4;
          logs.push(limb(v3(x, y, c.z - 1.8), v3(x, y, c.z + 1.8), rr, rr * 0.95, 8, 2.0));
          for (const s of [-1, 1]) ends.push(new THREE.CircleGeometry(rr, 8).rotateY(s < 0 ? Math.PI : 0).translate(x, y, c.z + s * 1.8));
        }
        const bx = c.x + 1.6, bz = c.z + 0.6, top = c.y + 0.7;
        logs.push(limb(v3(bx, c.y - 0.3, bz), v3(bx, top, bz), 0.45, 0.4, 10, 2.0));
        ends.push(new THREE.CircleGeometry(0.4, 10).rotateX(-Math.PI / 2).translate(bx, top, bz));
        rot.makeRotationZ(-0.55).premultiply(new THREE.Matrix4().makeTranslation(bx + 0.1, top - 0.05, bz));
        hs.push(axe.handle.clone().applyMatrix4(rot)); heads.push(axe.head.clone().applyMatrix4(rot)); edges.push(axe.edge.clone().applyMatrix4(rot));
      } else if (res.kind === "stone") {
        const r = rand(17);
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + r(), d = 2 + r() * (res.r - 1);
          const w = 1.2 + r() * 1.4, h = 0.8 + r() * 1.6, dd = 1 + r() * 1.2;
          const p = at(res.x + Math.cos(a) * d, res.y + Math.sin(a) * d);
          blocks.push(chiselBlock(w, h, dd, 100 + i).rotateY(r() * 0.6).translate(p.x, p.y + h / 2 - 0.15, p.z));
        }
        for (let i = 0; i < 14; i++) {
          const a = r() * 6.28, d = r() * res.r, s = 0.15 + r() * 0.3;
          const p = at(res.x + Math.cos(a) * d, res.y + Math.sin(a) * d);
          blocks.push(rockGeometry(200 + i, 1, 0.35).scale(s * 1.3, s, s).translate(p.x, p.y + s * 0.3, p.z));
        }
      } else if (res.kind === "berries") {
        for (const [x, y] of res.bushes as [number, number][]) {
          const p = at(x, y);
          for (let k = 0; k < 3; k++) bushes.push(new THREE.PlaneGeometry(1.6, 1.4).rotateY(k * Math.PI / 3 + x).translate(p.x, p.y + 0.65, p.z));
        }
      }
    }
    const merged = (list: THREE.BufferGeometry[], m: THREE.Material, cast = true) => {
      if (!list.length) return;
      this.keep(new THREE.Mesh(mergeGeometries(list)!, m), cast);
      list.forEach((g) => g.dispose());
    };
    merged(logs, bark); merged(ends, cut); merged(hs, ash); merged(heads, iron); merged(edges, steel); merged(blocks, quarry); merged(bushes, leaf);
    axe.handle.dispose(); axe.head.dispose(); axe.edge.dispose();
  }

  /** The storehouse at the village centre: a log cabin (stacked logs, plank roof) that casts a real shadow. */
  private buildVillage() {
    const [x, y] = MAP.village.storehouse as [number, number];
    const c = at(x, y);
    const bark = photoMaterial(this.tex, "pine_bark_diff.jpg", "pine_bark_nor.jpg");
    const planks = photoMaterial(this.tex, "planks_diff.jpg", "planks_nor.jpg");
    const W = 6, D = 4.5, logs: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 9; k++) {
      const yy = c.y + 0.15 + k * 0.32;
      logs.push(limb(v3(c.x - W / 2 - 0.3, yy, c.z - D / 2), v3(c.x + W / 2 + 0.3, yy, c.z - D / 2), 0.17, 0.16, 7, 2.0));
      logs.push(limb(v3(c.x - W / 2 - 0.3, yy, c.z + D / 2), v3(c.x + W / 2 + 0.3, yy, c.z + D / 2), 0.17, 0.16, 7, 2.0));
      logs.push(limb(v3(c.x - W / 2, yy + 0.16, c.z - D / 2 - 0.3), v3(c.x - W / 2, yy + 0.16, c.z + D / 2 + 0.3), 0.17, 0.16, 7, 2.0));
      logs.push(limb(v3(c.x + W / 2, yy + 0.16, c.z - D / 2 - 0.3), v3(c.x + W / 2, yy + 0.16, c.z + D / 2 + 0.3), 0.17, 0.16, 7, 2.0));
    }
    this.keep(new THREE.Mesh(mergeGeometries(logs)!, bark));
    logs.forEach((g) => g.dispose());
    const top = c.y + 3.1;
    const roof = [-1, 1].map((s) => new THREE.BoxGeometry(W + 1.2, 0.1, D / 2 + 0.9).rotateX(s * 0.5).translate(c.x, top + 0.75, c.z + s * (D / 4 + 0.15)));
    this.keep(new THREE.Mesh(mergeGeometries(roof)!, planks));
    roof.forEach((g) => g.dispose());
  }

  // --------------------------------------------------------------------------------------- static (lights, buildings)
  /** Torches at the static's light spots (instanced: post, iron basket, rag, flame); the pool lights the nearest. */
  setLights(list: [number, number][]) {
    this.disposeGroup(this.torchGroup);
    this.torches = list.map(([x, y]) => at(x, y, TORCH.flame));
    if (!list.length) return;
    const parts = torchParts();
    const mats: [THREE.BufferGeometry, THREE.Material, boolean][] = [
      [parts.post, photoMaterial(this.tex, "pine_bark_diff.jpg", "pine_bark_nor.jpg"), true],
      [parts.iron, new THREE.MeshStandardMaterial({ color: "#2b2b2e", metalness: 0.7, roughness: 0.5 }), true],
      [parts.rag, new THREE.MeshStandardMaterial({ color: "#3a2a1c", roughness: 1 }), true],
      [parts.flame, this.flame, false],
    ];
    for (const [geo, mat, cast] of mats) { // merged per part (the flame's own shader has no instancing)
      const list2 = list.map(([x, y]) => { const p = at(x, y); return geo.clone().translate(p.x, p.y, p.z); });
      const mesh = new THREE.Mesh(mergeGeometries(list2)!, mat);
      list2.forEach((g) => g.dispose());
      mesh.castShadow = cast; mesh.receiveShadow = cast;
      this.torchGroup.add(mesh);
    }
    Object.values(parts).forEach((g) => g.dispose());
  }

  /** Buildings from the static ([x0, y0, x1, y1, h]): thin ones are palisade runs (4 m log segments), the rest log
   *  walls; every one casts a shadow, and the server's shade bitmap has them too. */
  setBuildings(list: [number, number, number, number, number][]) {
    this.disposeGroup(this.buildGroup);
    if (!list.length) return;
    const seg = palisadeSegment();
    const bark = photoMaterial(this.tex, "pine_bark_diff.jpg", "pine_bark_nor.jpg", { vertexColors: true });
    const spots: THREE.Matrix4[] = [];
    for (const [x0, y0, x1, y1] of list) {
      const w = x1 - x0, d = y1 - y0, alongX = w >= d, len = Math.max(w, d), n = Math.max(1, Math.round(len / 4));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        const x = alongX ? x0 + w * t : (x0 + x1) / 2, y = alongX ? (y0 + y1) / 2 : y0 + d * t;
        spots.push(new THREE.Matrix4().compose(at(x, y), new THREE.Quaternion().setFromAxisAngle(v3(0, 1, 0), alongX ? 0 : Math.PI / 2), v3(len / n / 4, 1, 1)));
      }
    }
    const inst = new THREE.InstancedMesh(seg, bark, spots.length);
    spots.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.castShadow = inst.receiveShadow = true;
    this.buildGroup.add(inst);
  }

  private disposeGroup(g: THREE.Group) {
    for (const o of [...g.children]) {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      if (m.material !== this.flame) (m.material as THREE.Material)?.dispose?.();
      if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose();
      g.remove(o);
    }
  }

  // -------------------------------------------------------------------------------------------------- characters
  private loadModel(name: string) {
    if (this.models.has(name)) return;
    this.models.set(name, "loading");
    loadCharacter(modelUrl(name)).then((c) => {
      if (this.disposed) return;
      c.model.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.models.set(name, { model: c.model, clips: c.clips, unit: c.unit });
    }, () => this.models.set(name, "missing"));
  }

  /** The hero model's state (the hook for `fang-hero`): the HUD status line shows it until it is in. */
  heroModel(): "loading" | "ready" | "missing" {
    const m = this.models.get(MODEL[0]);
    return m === "loading" || m === undefined ? "loading" : m === "missing" ? "missing" : "ready";
  }

  private actor(u: UnitRow): Actor | null {
    let a = this.actors.get(u.uid);
    if (a) return a;
    const m = this.models.get(MODEL[u.kind]);
    if (!m || typeof m === "string") return null; // not in yet: nothing drawn (never a grey box)
    const root = SkeletonUtils.clone(m.model);
    root.scale.setScalar((HEIGHT[u.kind] ?? 1.8) / (m.unit || 1));
    this.scene.add(root);
    a = { root, mixer: new THREE.AnimationMixer(root), clips: m.clips, clip: "", kind: u.kind, seen: 0 };
    this.actors.set(u.uid, a);
    return a;
  }

  private play(a: Actor, name: string) {
    if (a.clip === name) return;
    const clip = a.clips.get(name) ?? a.clips.get(name === "graze" ? "idle" : name === "run" ? "walk" : "idle");
    if (!clip) return;
    const prev = a.clip ? a.mixer.existingAction(a.clips.get(a.clip) ?? clip) : null;
    const act = a.mixer.clipAction(clip);
    act.reset();
    if (name === "die") { act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; }
    act.play();
    if (prev && prev !== act) prev.crossFadeTo(act, 0.25, false);
    a.clip = name;
  }

  // ---------------------------------------------------------------------------------------------------- frame
  resize(w: number, h: number, dpr: number) {
    const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
    const c = this.renderer.domElement;
    if (c.width !== W || c.height !== H) {
      this.renderer.setSize(W, H, false);
      this.camera.aspect = W / H;
      this.camera.updateProjectionMatrix();
    }
  }

  /** The camera looks at a map point from the south, high (the player stays centred: no clamping at edges). */
  follow(x: number, y: number, snap = false) {
    const t = at(x, y);
    this.look.lerp(t, snap ? 1 : 0.2);
    this.camera.position.set(this.look.x, this.look.y + CAM.up, this.look.z + CAM.back);
    this.camera.lookAt(this.look);
  }

  /** The light for this frame (fangLogic.lookAt): the sun along the server's sun, its shadow box on the player. */
  private applyLook(look: Look) {
    const k = look.key, { sun, hemi } = this.rig;
    sun.color.set(k.sun.color);
    sun.intensity = k.sun.intensity * SUN_UNITS;
    const fx = snapTexel(this.look.x), fz = snapTexel(this.look.z);
    sun.target.position.set(fx, this.look.y, fz);
    sun.position.set(fx + look.dir[0] * 150, this.look.y + look.dir[1] * 150, fz + look.dir[2] * 150);
    sun.target.updateMatrixWorld();
    hemi.color.set(k.hemi.sky); hemi.groundColor.set(k.hemi.ground);
    hemi.intensity = k.hemi.intensity * HEMI_UNITS * k.ambient;
    this.fog.color.set(k.fog.color); this.fog.near = k.fog.near; this.fog.far = k.fog.far;
    this.scene.background = this.bg.set(k.fog.color);
    this.renderer.toneMappingExposure = k.exposure;
    this.flame.uniforms.fOn.value = look.torches ? 1 : 0;
    this.water.userData.glint.value = 1 - look.night * 0.7;
  }

  draw(now: number, dt: number, units: UnitRow[], look: Look) {
    this.frameNo++;
    this.applyLook(look);
    aimPool(this.rig.pool, this.torches, look.torches, this.look, now);
    this.flame.uniforms.fTime.value = now / 1000;
    this.water.userData.time.value = now / 1000;
    for (const u of units) {
      const a = this.actor(u);
      if (!a) continue;
      a.seen = this.frameNo;
      const [sx, sz] = toScene(u.x, u.y);
      a.root.position.set(sx, ground(u.x, u.y), sz);
      a.root.rotation.y = yawOf(u.a);
      this.play(a, clipFor(u.kind, u.state));
      a.mixer.update(dt);
    }
    for (const [uid, a] of this.actors) if (a.seen !== this.frameNo) { this.scene.remove(a.root); a.mixer.stopAllAction(); this.actors.delete(uid); } // out of sight: gone (K2)
    this.forest?.update(this.camera);
    this.renderer.render(this.scene, this.camera);
  }

  /** renderer.info of the last frame (B1: draw calls and triangles in the real frame). */
  info() { const r = this.renderer.info.render; return { calls: r.calls, triangles: r.triangles, programs: this.renderer.info.programs?.length ?? 0 }; }

  destroy() {
    this.disposed = true;
    this.disposeGroup(this.torchGroup); this.disposeGroup(this.buildGroup);
    this.forest?.dispose();
    this.trees.dispose();
    this.owned.forEach((o) => o.dispose());
    this.flame.dispose(); this.water.dispose();
    this.tex.dispose();
    this.renderer.dispose();
  }
}

function segDist(x: number, y: number, a: [number, number], b: [number, number]) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
}
