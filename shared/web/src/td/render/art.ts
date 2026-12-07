// Open-source 3D art (owner: polished trees and castle). Kenney's Nature Kit and Castle Kit, CC0 (public/models/
// LICENSE.md). Loaded after the world is up; until then (or if loading fails) the hand-built shapes stay.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

export const TREE_MODELS = {
  pine: ["pineRoundA", "pineRoundC", "pineRoundE", "pineDefaultA", "pineTallA_detailed", "pineTallC_detailed"],
  round: ["detailed", "oak", "default", "fat"],
};
export const CASTLE_PIECES = ["wall", "wall-narrow-gate", "wall-doorway", "gate", "tower-hexagon-base", "tower-hexagon-mid",
  "tower-hexagon-top", "tower-hexagon-roof", "tower-square-base", "tower-square-mid-windows", "tower-square-top-roof-high",
  "flag", "flag-banner-long", "rocks-small"] as const;
export type CastlePiece = (typeof CASTLE_PIECES)[number];

/** A model flattened to its meshes in model space (node transforms baked in), ready for instancing or cloning. */
export type Model = { parts: { geometry: THREE.BufferGeometry; material: THREE.Material; name: string }[]; size: THREE.Vector3 };
export type Art = { trees: { pine: Model[]; round: Model[] }; castle: Record<CastlePiece, Model> };

export function flatten(root: THREE.Object3D): Model {
  root.updateMatrixWorld(true);
  const parts: Model["parts"] = [];
  const box = new THREE.Box3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const geo = m.geometry.clone().applyMatrix4(m.matrixWorld);
    if (mats.length === 1 || !geo.groups.length) {
      parts.push({ geometry: geo, material: mats[0], name: mats[0].name });
    } else {
      for (const g of geo.groups) { // one part per material group
        const sub = geo.clone();
        sub.clearGroups();
        sub.setDrawRange(g.start, g.count);
        const idx = geo.index ? Array.from(geo.index.array).slice(g.start, g.start + g.count) : null;
        if (idx) sub.setIndex(idx);
        parts.push({ geometry: sub, material: mats[g.materialIndex ?? 0], name: mats[g.materialIndex ?? 0].name });
      }
    }
    geo.computeBoundingBox();
    box.union(geo.boundingBox!);
  });
  return { parts, size: box.getSize(new THREE.Vector3()) };
}

/** A tree's look: which model and how big, stable per position (so it never changes between visits). */
export function treePick(x: number, z: number, count: number): number {
  const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return Math.floor((h - Math.floor(h)) * count) % count;
}

/** Uniform scale so a model is about `height` tall but never wider than `maxWidth`. */
export function fitScale(size: THREE.Vector3, height: number, maxWidth: number): number {
  const w = Math.max(size.x, size.z, 1e-6);
  return Math.min(height / Math.max(size.y, 1e-6), maxWidth / w);
}

let loading: Promise<Art> | null = null;

export function loadArt(): Promise<Art> {
  if (loading) return loading;
  const base = (import.meta.env.BASE_URL ?? "/").replace(/\/?$/, "/");
  const loader = new GLTFLoader();
  const get = async (path: string) => flatten((await loader.loadAsync(`${base}models/${path}`)).scene);
  loading = (async () => {
    const [pine, round, castleList] = await Promise.all([
      Promise.all(TREE_MODELS.pine.map((n) => get(`trees/tree_${n}.glb`))),
      Promise.all(TREE_MODELS.round.map((n) => get(`trees/tree_${n}.glb`))),
      Promise.all(CASTLE_PIECES.map((n) => get(`castle/${n}.glb`))),
    ]);
    const castle = Object.fromEntries(CASTLE_PIECES.map((n, i) => [n, castleList[i]])) as Record<CastlePiece, Model>;
    return { trees: { pine, round }, castle };
  })();
  return loading;
}

/** A model as a normal (non-instanced) group, sharing geometry; `mat` may swap materials (e.g. for the hit flash). */
export function place(model: Model, mat?: (m: THREE.Material) => THREE.Material): THREE.Group {
  const g = new THREE.Group();
  for (const p of model.parts) {
    const mesh = new THREE.Mesh(p.geometry, mat ? mat(p.material) : p.material);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
  return g;
}
