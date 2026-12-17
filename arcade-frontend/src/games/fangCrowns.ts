// Of Fire and Fang tree crown proxies (cto SH2 + d1670d5f, art brief 1.4c): the mirror of
// arcade-backend/arcade/games/fang_crowns.py. Trees cast shade only from these proxies (instanced, castShadow on,
// colorWrite and depthWrite off: in the main pass they write nothing, one draw call per shape); the visible foliage casts
// nothing, so what looks shaded is what the server will call shaded. fangCrowns.test.ts checks `rayHits` against the
// server's samples (fangCrownSamples.json) and the proxies against the tree kits (crown within ± 0.5 m).
import * as THREE from "three";

export const SPHERE = 0, ELLIPSOID = 1, CONE = 2;
/** fang_crowns.BOULDER: a rock occluder's fitted ellipsoid (rockProxy), smooth, three radii. */
export const BOULDER = 3;
export const KINDS = ["spruce", "oak", "birch"] as const;
/** [kind, shape, ox, oy, z, r_h, r_v] per tree (fang_crowns.crown): see the Python for the fields. */
export type Crown = [number, number, number, number, number, number, number];
/** Segments of the instanced cone (cto: 12-segment cone, 24 triangles). */
export const CONE_SEGMENTS = 12;

function ellipsoid3Hits(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, px: number, py: number, pz: number, dx: number, dy: number, dz: number): boolean {
  const ox = (px - cx) / rx, oy = (py - cy) / ry, oz = (pz - cz) / rz, ux = dx / rx, uy = dy / ry, uz = dz / rz;
  const a = ux * ux + uy * uy + uz * uz, b = ox * ux + oy * uy + oz * uz, c = ox * ox + oy * oy + oz * oz - 1.0;
  const disc = b * b - a * c;
  if (disc < 0 || a === 0) return false;
  return (-b + Math.sqrt(disc)) / a >= 0;
}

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

/** fang_crowns.smooth_hits: the table's smooth shapes (the proxies' design; what is drawn and tested is below). */
export function smoothHits(shape: number, cx: number, cy: number, cz: number, rh: number, rv: number, px: number, py: number, pz: number, dx: number, dy: number, dz: number): boolean {
  if (shape === CONE) return coneHits(cx, cy, cz, rh, rv, px, py, pz, dx, dy, dz);
  return ellipsoidHits(cx, cy, cz, rh, shape === SPHERE ? rh : rv, px, py, pz, dx, dy, dz);
}

/** Face planes [nx, ny, nz, d] (map axes, unit proxy; inside iff n . p <= d) of the polyhedra proxyGeometries draws:
 *  both sides test these exactly (verifier 6a: smooth vs faceted left sub-cell hiding spots nobody could see). */
function facePlanes(g: THREE.BufferGeometry, inside: [number, number, number]): number[][] {
  const p = g.attributes.position, idx = g.index;
  const n = idx ? idx.count : p.count, at = (k: number) => (idx ? idx.getX(k) : k);
  const v = (k: number) => { const i = at(k); return [p.getX(i), -p.getZ(i), p.getY(i)]; }; // scene (x, y up, z south) -> map
  const out: number[][] = [];
  for (let f = 0; f < n; f += 3) {
    const a = v(f), b = v(f + 1), c = v(f + 2);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(nn[0], nn[1], nn[2]);
    if (l < 1e-12) continue; // the cone's degenerate apex triangles
    nn = nn.map((x) => x / l);
    let d = nn[0] * a[0] + nn[1] * a[1] + nn[2] * a[2];
    if (nn[0] * inside[0] + nn[1] * inside[1] + nn[2] * inside[2] > d) { nn = nn.map((x) => -x); d = -d; }
    if (!out.some((q) => Math.abs(q[0] - nn[0]) + Math.abs(q[1] - nn[1]) + Math.abs(q[2] - nn[2]) + Math.abs(q[3] - d) < 1e-9)) out.push([nn[0], nn[1], nn[2], d]);
  }
  return out;
}
let PLANES: Record<number, number[][]> | null = null;
export function proxyPlanes(): Record<number, number[][]> {
  if (!PLANES) {
    const g = proxyGeometries();
    const ball = facePlanes(g[ELLIPSOID], [0, 0, 0]);
    PLANES = { [SPHERE]: ball, [ELLIPSOID]: ball, [CONE]: facePlanes(g[CONE], [0, 0, 0.5]) };
    Object.values(g).forEach((x) => x.dispose());
  }
  return PLANES;
}

/** fang_crowns.SHADE_MARGIN: a ray hits a proxy only if it passes this many metres inside every face (half a shadow
 *  texel: a centimetre graze is a coin toss in the drawn shadow, so it never counts as shade). */
export const SHADE_MARGIN = 0.02;

/** fang_crowns.ray_hits: does the ray from p along d (toward the sun) meet the drawn proxy? Map axes (x east, y north,
 *  z up); c = the ellipsoid's centre / the cone's base centre. */
export function rayHits(shape: number, cx: number, cy: number, cz: number, rh: number, rv: number, px: number, py: number, pz: number, dx: number, dy: number, dz: number, ry = rh): boolean {
  if (shape === BOULDER) return ellipsoid3Hits(cx, cy, cz, rh - SHADE_MARGIN, ry - SHADE_MARGIN, rv - SHADE_MARGIN, px, py, pz, dx, dy, dz);
  const sv = shape === SPHERE ? rh : rv;
  const ox = (px - cx) / rh, oy = (py - cy) / ry, oz = (pz - cz) / sv, ux = dx / rh, uy = dy / ry, uz = dz / sv;
  let lo = 0, hi = Infinity;
  for (const [nx, ny, nz, d0] of proxyPlanes()[shape]) {
    const d = d0 - SHADE_MARGIN * Math.hypot(nx / rh, ny / ry, nz / sv);
    const den = nx * ux + ny * uy + nz * uz, num = d - (nx * ox + ny * oy + nz * oz);
    if (Math.abs(den) < 1e-15) { if (num < 0) return false; continue; }
    const t = num / den;
    if (den > 0) hi = Math.min(hi, t); else lo = Math.max(lo, t);
    if (lo > hi) return false;
  }
  return true;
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

/** fang_crowns.rock_proxy: the ellipsoid fitted to a drawn boulder (fangScene buildRocks: rockGeometry(ROCK_SEED + i)
 *  scaled (w/2, h/1.1, d/2), origin ROCK_LIFT x h above the ground at the footprint's centre). ROCK_FIT[i] = that unit
 *  rock's bounding box in map axes (centre x, y, z, half extents); the proxy is a smooth ellipsoid (BOULDER) centred on
 *  it with the box's half extents as radii, drawn as boulderGeometry (1280 faces within +-0.23%, 1.7 cm on the
 *  biggest rock: under SHADE_MARGIN). Boulders cast from it on both sides (art 1.4c; live 6a: the 20-face crown
 *  polyhedron cast parallelograms with sharp corners and cut straight terminators on the rock tops); ruins keep
 *  their box. vitest checks the table against both the
 *  server's (fangShadeSamples.json) and rockGeometry. */
export const ROCK_LIFT = 0.12, ROCK_RV = 1 / 1.1, ROCK_SEED = 31;
const PHI = (1 + Math.sqrt(5)) / 2;
export const ICO_AXIS = (ICO_SCALE * PHI) / Math.sqrt(1 + PHI * PHI);
/** fang_crowns.BOULDER_DETAIL / BOULDER_SCALE: the drawn boulder ellipsoid, vertices out and faces in by the same
 *  0.23% (2 / (1 + its smallest face distance)). */
export const BOULDER_DETAIL = 7, BOULDER_SCALE = 1.00227;
export function boulderGeometry(): THREE.BufferGeometry {
  return new THREE.IcosahedronGeometry(BOULDER_SCALE, BOULDER_DETAIL);
}
export const ROCK_FIT: [number, number, number, number, number, number][] = [
  [0.028, 0.068, 0.206, 1.019, 1.031, 0.761],
  [0.054, -0.004, 0.22, 1.086, 1.057, 0.773],
  [0.11, -0.007, 0.208, 1.054, 0.983, 0.745],
  [-0.01, -0.058, 0.252, 1.004, 1.051, 0.763],
  [-0.075, 0.084, 0.237, 1.072, 0.999, 0.816],
  [0.009, 0.048, 0.253, 1.094, 1.012, 0.724],
  [0.107, -0.086, 0.194, 0.967, 0.977, 0.666],
  [0.008, 0.009, 0.206, 1.012, 1.105, 0.768],
  [-0.045, -0.017, 0.256, 1.038, 1.024, 0.765],
  [-0.013, 0.025, 0.257, 1.136, 1.059, 0.804],
  [-0.085, 0.079, 0.282, 1.006, 1.051, 0.778],
  [0.052, -0.089, 0.298, 0.926, 0.957, 0.821],
];
export type Occluder = { x0: number; y0: number; x1: number; y1: number; h: number; kind?: string };
export function rockProxy(i: number, o: Occluder, ground: number): [number, number, number, number, number, number] {
  const [fx, fy, fz, hx, hy, hz] = ROCK_FIT[i];
  const sx = (o.x1 - o.x0) / 2, sy = (o.y1 - o.y0) / 2, sz = o.h * ROCK_RV;
  return [(o.x0 + o.x1) / 2 + fx * sx, (o.y0 + o.y1) / 2 + fy * sy, ground + ROCK_LIFT * o.h + fz * sz, hx * sx, hy * sy, hz * sz];
}
