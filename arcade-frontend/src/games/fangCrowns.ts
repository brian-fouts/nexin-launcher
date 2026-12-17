// Of Fire and Fang tree crown proxies (cto SH2 + d1670d5f, art brief 1.4c): the mirror of
// arcade-backend/arcade/games/fang_crowns.py. Trees cast shade only from these proxies (instanced, castShadow on,
// colorWrite and depthWrite off: in the main pass they write nothing, one draw call per shape); the visible foliage casts
// nothing, so what looks shaded is what the server will call shaded. fangCrowns.test.ts checks `rayHits` against the
// server's samples (fangCrownSamples.json) and the proxies against the tree kits (crown within ± 0.5 m).
import * as THREE from "three";

export const SPHERE = 0, ELLIPSOID = 1, CONE = 2;
export const KINDS = ["spruce", "oak", "birch"] as const;
/** [kind, shape, ox, oy, z, r_h, r_v] per tree (fang_crowns.crown): see the Python for the fields. */
export type Crown = [number, number, number, number, number, number, number];
/** Segments of the instanced cone (cto: 12-segment cone, 24 triangles). */
export const CONE_SEGMENTS = 12;

function ellipsoidHits(cx: number, cy: number, cz: number, rh: number, rv: number, px: number, py: number, pz: number, dx: number, dy: number, dz: number): boolean {
  const ox = (px - cx) / rh, oy = (py - cy) / rh, oz = (pz - cz) / rv;
  const ux = dx / rh, uy = dy / rh, uz = dz / rv;
  const a = ux * ux + uy * uy + uz * uz;
  const b = ox * ux + oy * uy + oz * uz;
  const c = ox * ox + oy * oy + oz * oz - 1.0;
  const disc = b * b - a * c;
  if (disc < 0 || a === 0) return false;
  return (-b + Math.sqrt(disc)) / a >= 0;
}

/** fang_crowns._cone_hits: inside iff f(t) = k^2 (apex_z - z)^2 - r^2 >= 0 between the base and apex heights (a
 *  quadratic in t); the ray meets the cone iff f's maximum on that stretch is >= 0. */
function coneHits(cx: number, cy: number, z0: number, rb: number, hh: number, px: number, py: number, pz: number, dx: number, dy: number, dz: number): boolean {
  if (dz <= 0) return false;
  const lo = Math.max(0.0, (z0 - pz) / dz), hi = (z0 + hh - pz) / dz;
  if (hi < lo) return false;
  const k2 = (rb / hh) ** 2;
  const ex = px - cx, ey = py - cy, ez = z0 + hh - pz;
  const a = k2 * dz * dz - dx * dx - dy * dy;
  const b = -2.0 * (k2 * ez * dz + ex * dx + ey * dy);
  const c = k2 * ez * ez - ex * ex - ey * ey;
  const f = (t: number) => (a * t + b) * t + c;
  if (f(lo) >= 0 || f(hi) >= 0) return true;
  if (a < 0) { const t = -b / (2.0 * a); return lo < t && t < hi && f(t) >= 0; }
  return false;
}

/** fang_crowns.ray_hits: does the ray from p along d (toward the sun) meet the proxy? Map axes (x east, y north,
 *  z up); c = the ellipsoid's centre / the cone's base centre. */
export function rayHits(shape: number, cx: number, cy: number, cz: number, rh: number, rv: number, px: number, py: number, pz: number, dx: number, dy: number, dz: number): boolean {
  if (shape === CONE) return coneHits(cx, cy, cz, rh, rv, px, py, pz, dx, dy, dz);
  return ellipsoidHits(cx, cy, cz, rh, shape === SPHERE ? rh : rv, px, py, pz, dx, dy, dz);
}

/** Unit proxy shapes. The 20-face icosahedron is scaled out so its faces and corners straddle the true sphere
 *  (inradius 0.795, corners 1); x 1.18 is the scale the SH7 shadow mask fits best (1.06/1.12/1.18/1.24 measured:
 *  fewest cells off the server's shadow edge); the cone's base polygon likewise (cos 15° = 0.966). */
export const ICO_SCALE = 1.18;
export function proxyGeometries(): Record<number, THREE.BufferGeometry> {
  const ball = new THREE.IcosahedronGeometry(ICO_SCALE, 0);
  const cone = new THREE.ConeGeometry(1 / Math.cos(Math.PI / CONE_SEGMENTS) ** 0.5, 1, CONE_SEGMENTS, 1, false).translate(0, 0.5, 0);
  return { [SPHERE]: ball, [ELLIPSOID]: ball.clone(), [CONE]: cone };
}

/** One instance matrix per tree: scene position of the proxy (ground = the trunk's ground height) and its scale. */
export function proxyMatrix(c: Crown, sceneX: number, groundY: number, sceneZ: number, out = new THREE.Matrix4()): THREE.Matrix4 {
  const [, shape, ox, oy, z, rh, rv] = c;
  const x = sceneX + ox, zz = sceneZ - oy; // scene z is -map y
  if (shape === CONE) return out.compose(new THREE.Vector3(x, groundY + z, zz), new THREE.Quaternion(), new THREE.Vector3(rh, rv, rh));
  return out.compose(new THREE.Vector3(x, groundY + z, zz), new THREE.Quaternion(), new THREE.Vector3(rh, shape === SPHERE ? rh : rv, rh));
}

/** The caster material: it writes nothing in the main pass (colorWrite and depthWrite off); the shadow pass draws it
 *  with its own depth material, so it casts. */
export function proxyMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
}

/** The instanced proxies: one InstancedMesh per shape in use (<= 3 draw calls in each pass). `place(i)` gives tree i's scene x, ground y, scene z. */
export function buildProxies(crowns: Crown[], place: (i: number) => [number, number, number]): { group: THREE.Group; meshes: THREE.InstancedMesh[]; dispose(): void } {
  const geos = proxyGeometries(), mat = proxyMaterial();
  const group = new THREE.Group();
  const meshes: THREE.InstancedMesh[] = [];
  const m = new THREE.Matrix4();
  for (const shape of [SPHERE, ELLIPSOID, CONE]) {
    const mine = crowns.map((c, i) => [c, i] as const).filter(([c]) => c[1] === shape);
    if (!mine.length) { geos[shape].dispose(); continue; }
    const im = new THREE.InstancedMesh(geos[shape], mat, mine.length);
    mine.forEach(([c, i], k) => { const [x, y, z] = place(i); im.setMatrixAt(k, proxyMatrix(c, x, y, z, m)); });
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = true; im.receiveShadow = false; im.frustumCulled = false;
    im.name = `crown-proxy-${["sphere", "ellipsoid", "cone"][shape]}`;
    group.add(im); meshes.push(im);
  }
  return { group, meshes, dispose() { group.removeFromParent(); meshes.forEach((x) => { x.geometry.dispose(); x.dispose(); }); mat.dispose(); } };
}

/** How far a point (kit space: x, y up, z; the tree's trunk at the origin, scale 1) lies outside the proxy, in metres
 *  (0 inside). Radial distance along the ray from the proxy's centre axis: the measure the art check uses. */
export function outside(c: Crown, x: number, y: number, z: number): number {
  const [, shape, ox, oy, zc, rh, rv] = c;
  const dx = x - ox, dz = z + oy, dy = y - zc; // kit z is -map y
  if (shape === CONE) {
    const r = Math.sqrt(dx * dx + dz * dz);
    const t = (y - zc) / rv;
    if (t < 0) return Math.max(-dy, r - rh > 0 ? Math.hypot(-dy, r - rh) : 0);
    if (t > 1) return Math.hypot(y - zc - rv, r);
    return Math.max(0, (r - rh * (1 - t)) * (rv / Math.hypot(rv, rh)));
  }
  const vr = shape === SPHERE ? rh : rv;
  const k = Math.sqrt((dx / rh) ** 2 + (dz / rh) ** 2 + (dy / vr) ** 2);
  if (k <= 1) return 0;
  const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  return len * (1 - 1 / k);
}
