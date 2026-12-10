// P3 (docs/arcade/castle-squabble.md "Performance"): the main castle's static pieces merged into a few meshes, one
// per look (material, colour, map, shading, shadows), rebuilt when its damage stage changes. The castle itself
// (td/render/castle.ts, shared with Tower Defense) is unchanged: its static meshes move to HIDDEN_LAYER (the camera and
// the shadow camera see layer 0 only) and the merged copies draw in their place; fire, smoke and the fire light stay.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** The layer the castle's own static meshes move to (nothing renders it). */
export const HIDDEN_LAYER = 1;

/** Static = a plain Mesh (not the fire's InstancedMesh, not Points/Lines). */
const isStatic = (o: THREE.Object3D): o is THREE.Mesh => (o as THREE.Mesh).isMesh && !(o as THREE.InstancedMesh).isInstancedMesh;

/** Shown = it and every parent up to `root` visible. */
function shown(o: THREE.Object3D, root: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) { if (!p.visible) return false; if (p === root) break; }
  return true;
}

/** The triangles a geometry draws (its drawRange: td/render/art.ts flatten splits multi-material pieces that way), as
 *  a new non-indexed geometry. */
export function drawn(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const { start, count } = src.drawRange;
  const n = src.index ? src.index.count : src.attributes.position.count;
  const end = Math.min(n, start + count);
  if (start === 0 && end === n) return src.index ? src.toNonIndexed() : src.clone();
  if (src.index) {
    const g = src.clone();
    g.setIndex(Array.from(src.index.array.slice(start, end)));
    g.setDrawRange(0, Infinity);
    return g.toNonIndexed();
  }
  const g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(src.attributes)) {
    const out = new Float32Array((end - start) * a.itemSize);
    for (let i = start; i < end; i++) for (let c = 0; c < a.itemSize; c++) out[(i - start) * a.itemSize + c] = a.getComponent(i, c);
    g.setAttribute(k, new THREE.BufferAttribute(out, a.itemSize, a.normalized));
  }
  return g;
}

/** A texture by its image: each kit .glb loads its own copy of the one Textures/colormap.png (a texture object each),
 *  so a named texture is keyed by name and size, an unnamed one by identity. */
const mapKey = (t: THREE.Texture | null | undefined) =>
  !t ? "-" : t.name ? `${t.name}:${(t.image as any)?.width}x${(t.image as any)?.height}` : t.uuid;

/** What makes two meshes draw alike (same program, colour, textures, state, shadows): they merge into one. */
export function lookKey(m: THREE.Mesh): string {
  const mat = m.material as THREE.MeshStandardMaterial;
  return [mat.type, mat.color?.getHexString() ?? "-", mat.emissive?.getHexString() ?? "-", mapKey(mat.map), mat.side,
    mat.transparent, mat.opacity, mat.flatShading, mat.roughness, mat.metalness, mat.vertexColors,
    mat.customProgramCacheKey?.() ?? "", m.castShadow, m.receiveShadow].join("|");
}

/** The shown static meshes under `root` merged per look (world space; one draw each, with the group's first
 *  material), and every static mesh found (for moving to HIDDEN_LAYER). */
export function mergeStatic(root: THREE.Object3D): { meshes: THREE.Mesh[]; sources: THREE.Mesh[] } {
  root.updateMatrixWorld(true);
  const groups = new Map<string, { src: THREE.Mesh; geos: THREE.BufferGeometry[] }>();
  const sources: THREE.Mesh[] = [];
  const attrs = (g: THREE.BufferGeometry) => Object.keys(g.attributes).sort().join(",");
  root.traverse((o) => {
    if (!isStatic(o) || Array.isArray(o.material)) return;
    sources.push(o);
    if (!shown(o, root)) return;
    const g = drawn(o.geometry).applyMatrix4(o.matrixWorld);
    const n = g.attributes.position.count;
    const keep = ["position", "normal", "uv", "aPaint", ...((o.material as THREE.Material).vertexColors ? ["color"] : [])];
    for (const k of Object.keys(g.attributes)) if (!keep.includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    if (!g.attributes.aPaint) g.setAttribute("aPaint", new THREE.Float32BufferAttribute(new Float32Array(n), 1));
    g.morphAttributes = {};
    g.clearGroups();
    const key = lookKey(o) + "|" + attrs(g);
    let grp = groups.get(key);
    if (!grp) groups.set(key, (grp = { src: o, geos: [] }));
    grp.geos.push(g);
  });
  const meshes: THREE.Mesh[] = [];
  for (const { src, geos } of groups.values()) {
    const geo = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, src.material);
    mesh.castShadow = src.castShadow; mesh.receiveShadow = src.receiveShadow;
    mesh.renderOrder = src.renderOrder;
    meshes.push(mesh);
  }
  return { meshes, sources };
}
