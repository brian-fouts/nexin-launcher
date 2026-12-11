// Capture the Flag's prop loaders: textures from public/art-textures and Castle Kit pieces as plain geometry. Every
// /art and /art-textures URL carries the art version (artVersion.ts), so a regraded file is never served stale.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { artUrl } from "../artVersion";

export const base = () => (import.meta.env.BASE_URL ?? "/").replace(/\/?$/, "/");

const texCache = new Map<string, Promise<THREE.Texture>>();
/** A repeating sRGB texture under the site root (e.g. "art-textures/flintlock/decals.png"), loaded once. */
export function loadTex(path: string): Promise<THREE.Texture> {
  let p = texCache.get(path);
  if (!p) {
    p = new THREE.TextureLoader().loadAsync(artUrl(base() + path)).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    });
    p.catch(() => texCache.delete(path)); // a failed load is retried next time
    texCache.set(path, p);
  }
  return p;
}

const kitCache = new Map<string, Promise<THREE.BufferGeometry>>();
/** A Castle Kit piece's meshes merged into one plain non-indexed geometry (position, normal, uv). */
export function kitPiece(name: string): Promise<THREE.BufferGeometry> {
  let p = kitCache.get(name);
  if (!p) {
    p = new GLTFLoader().loadAsync(`${base()}models/castle/${name}.glb`).then((g) => {
      const parts: THREE.BufferGeometry[] = [];
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) parts.push(plain(m.geometry.clone().applyMatrix4(m.matrixWorld)));
      });
      return parts.length > 1 ? mergeGeometries(parts)! : parts[0];
    });
    p.catch(() => kitCache.delete(name));
    kitCache.set(name, p);
  }
  return p;
}

/** Non-indexed, with only position, normal and uv (zero uvs when the piece has none), so pieces merge. */
export function plain(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!["position", "normal", "uv"].includes(k)) n.deleteAttribute(k);
  if (!n.getAttribute("uv")) n.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(n.getAttribute("position").count * 2), 2));
  return n;
}
