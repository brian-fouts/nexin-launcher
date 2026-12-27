// A shorter triangle list for the same points (docs/tech R7): edges collapse onto one of their own ends, cheapest first by
// the squared distance to the planes they give up (Garland and Heckbert). No point moves and none is made, so the skin, the
// normals and the texture stay as they are, and both lists stand in the same pose. No WebGL here (fangShrink.test.ts).

export interface Skin { index: ArrayLike<number>; weight: ArrayLike<number> } // four a point
/** what a point costs that hangs on other bones than its neighbour, times their squared distance: elbows and knees keep theirs */
const SKIN_COST = 0.012;
/** planes along open edges and texture seams weigh this much more than the surface */
const EDGE_COST = 4;
/** no triangle that stays turns by more than about 75 degrees */
const TURN = 0.25;

/** At most `target` of the triangles `idx` over the points `pos` (x, y, z each); more when nothing else can go. */
export function shrink(idx: ArrayLike<number>, pos: ArrayLike<number>, skin: Skin | null, target: number): Uint32Array {
  const nv = pos.length / 3, tri = Uint32Array.from(idx);
  // points at one place (a seam's two sides) are one corner
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const v of tri) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], pos[v * 3 + a]); hi[a] = Math.max(hi[a], pos[v * 3 + a]); }
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  const corner = new Int32Array(nv), at = new Map<string, number>(), P: number[] = [];
  for (let v = 0; v < nv; v++) {
    const p = [pos[v * 3] / size, pos[v * 3 + 1] / size, pos[v * 3 + 2] / size], k = p.map((x) => Math.round(x * 1e6)).join();
    let c = at.get(k);
    if (c === undefined) { c = at.size; at.set(k, c); P.push(...p); }
    corner[v] = c;
  }
  const nc = at.size, Q = new Float64Array(nc * 10), n = [0, 0, 0];
  const normal = (a: number, b: number, c: number, out: number[]) => { // unit length, into `out`; returns the area
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    out[0] = uy * vz - uz * vy; out[1] = uz * vx - ux * vz; out[2] = ux * vy - uy * vx;
    const l = Math.hypot(out[0], out[1], out[2]);
    if (l > 0) { out[0] /= l; out[1] /= l; out[2] /= l; }
    return l / 2;
  };
  const plane = (c: number, x: number, y: number, z: number, d: number, w: number) => {
    const o = c * 10;
    Q[o] += w * x * x; Q[o + 1] += w * x * y; Q[o + 2] += w * x * z; Q[o + 3] += w * x * d; Q[o + 4] += w * y * y;
    Q[o + 5] += w * y * z; Q[o + 6] += w * y * d; Q[o + 7] += w * z * z; Q[o + 8] += w * z * d; Q[o + 9] += w * d * d;
  };
  const off = (c: number, p: number) => { // corner p's squared distances from the planes corner c stands for
    const o = c * 10, x = P[p * 3], y = P[p * 3 + 1], z = P[p * 3 + 2];
    return Math.max(0, Q[o] * x * x + 2 * Q[o + 1] * x * y + 2 * Q[o + 2] * x * z + 2 * Q[o + 3] * x + Q[o + 4] * y * y
      + 2 * Q[o + 5] * y * z + 2 * Q[o + 6] * y + Q[o + 7] * z * z + 2 * Q[o + 8] * z + Q[o + 9]);
  };
  /** Per side: how many triangles share it, and one of its point pairs; `kind` 0 inside, 1 a seam (two pairs), 2 open. */
  const sides = (len: number) => {
    const m = new Map<number, { n: number; pair: number; seam: boolean; kind: number }>();
    for (let t = 0; t < len; t += 3) for (let k = 0; k < 3; k++) {
      const a = tri[t + k], b = tri[t + (k + 1) % 3], ca = corner[a], cb = corner[b];
      const key = Math.min(ca, cb) * nc + Math.max(ca, cb), pair = Math.min(a, b) * nv + Math.max(a, b), s = m.get(key);
      if (!s) m.set(key, { n: 1, pair, seam: false, kind: 2 }); else { s.n++; s.seam ||= s.pair !== pair; s.kind = s.n !== 2 ? 2 : s.seam ? 1 : 0; }
    }
    return m;
  };
  let len = 0;
  const keep = (a: number, b: number, c: number) => { // a triangle needs three corners
    if (corner[a] === corner[b] || corner[b] === corner[c] || corner[a] === corner[c]) return;
    tri[len] = a; tri[len + 1] = b; tri[len + 2] = c; len += 3;
  };
  for (let t = 0; t < tri.length; t += 3) keep(tri[t], tri[t + 1], tri[t + 2]);
  const first = sides(len);
  for (let t = 0; t < len; t += 3) {
    const c = [corner[tri[t]], corner[tri[t + 1]], corner[tri[t + 2]]], area = normal(c[0], c[1], c[2], n);
    if (area <= 0) continue;
    const [nx, ny, nz] = n, d = -(nx * P[c[0] * 3] + ny * P[c[0] * 3 + 1] + nz * P[c[0] * 3 + 2]);
    for (const k of c) plane(k, nx, ny, nz, d, area);
    for (let k = 0; k < 3; k++) { // on a seam or an open side also the plane that stands on it
      const a = c[k], b = c[(k + 1) % 3];
      if (!first.get(Math.min(a, b) * nc + Math.max(a, b))!.kind) continue;
      const ex = P[b * 3] - P[a * 3], ey = P[b * 3 + 1] - P[a * 3 + 1], ez = P[b * 3 + 2] - P[a * 3 + 2];
      let x = ey * nz - ez * ny, y = ez * nx - ex * nz, z = ex * ny - ey * nx;
      const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      const e = -(x * P[a * 3] + y * P[a * 3 + 1] + z * P[a * 3 + 2]), w = EDGE_COST * l * l;
      plane(a, x, y, z, e, w); plane(b, x, y, z, e, w);
    }
  }
  const apart = (a: number, b: number) => { // 0: the same bones .. 1: none in common
    if (!skin) return 0;
    let s = 0;
    for (let i = 0; i < 4; i++) {
      let w = 0;
      for (let j = 0; j < 4; j++) if (skin.index[b * 4 + j] === skin.index[a * 4 + i]) w += skin.weight[b * 4 + j];
      s += Math.max(0, skin.weight[a * 4 + i] - w);
    }
    return s;
  };
  const goal = target * 3, m1 = [0, 0, 0], m2 = [0, 0, 0];
  for (let pass = 0; pass < 80 && len > goal; pass++) {
    const used: number[][] = Array.from({ length: nc }, () => []);
    for (let t = 0; t < len; t += 3) for (let k = 0; k < 3; k++) used[corner[tri[t + k]]].push(t);
    const now = sides(len), rim = new Uint8Array(nc);
    for (const [key, s] of now) for (const c of [Math.floor(key / nc), key % nc]) rim[c] = Math.max(rim[c], s.kind);
    const ways: [number, number, number][] = []; // cost, from, to
    for (const [key, s] of now) {
      const a = Math.floor(key / nc), b = key % nc, u = Math.floor(s.pair / nv), v = s.pair % nv, [pa, pb] = corner[u] === a ? [u, v] : [v, u];
      const far = (P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2;
      // what lies on a seam or an open side moves along it only
      if (rim[a] <= s.kind) ways.push([off(a, b) + SKIN_COST * apart(pa, pb) * far, a, b]);
      if (rim[b] <= s.kind) ways.push([off(b, a) + SKIN_COST * apart(pb, pa) * far, b, a]);
    }
    ways.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
    const held = new Uint8Array(nc), to = new Int32Array(nv).fill(-1), most = Math.max(8, ways.length >> 4); // the cheapest part, then the costs anew
    let gone = 0, moved = 0;
    for (let w = 0; w < ways.length && moved < most && len - 3 * gone > goal; w++) {
      if (w > 4 * most && moved) break;
      const [, a, b] = ways[w];
      if (held[a] || held[b]) continue;
      const side = new Map<number, number>(); // each side of a seam goes to the other end's point it shares a triangle with
      let lost = 0;
      for (const t of used[a]) {
        let i = -1, j = -1;
        for (let k = 0; k < 3; k++) { if (corner[tri[t + k]] === a) i = tri[t + k]; if (corner[tri[t + k]] === b) j = tri[t + k]; }
        if (j >= 0) { lost++; if (!side.has(i)) side.set(i, j); }
      }
      const ok = used[a].every((t) => {
        const p = [tri[t], tri[t + 1], tri[t + 2]], c = p.map((x) => corner[x]), i = c.indexOf(a);
        if (!side.has(p[i])) return false;
        if (c.includes(b)) return true;
        normal(c[0], c[1], c[2], m1);
        c[i] = b;
        return normal(c[0], c[1], c[2], m2) > 1e-12 && m1[0] * m2[0] + m1[1] * m2[1] + m1[2] * m2[2] >= TURN;
      });
      if (!ok || !lost) continue;
      for (const [x, y] of side) to[x] = y;
      for (let k = 0; k < 10; k++) Q[b * 10 + k] += Q[a * 10 + k];
      for (const c of [a, b]) for (const t of used[c]) for (let k = 0; k < 3; k++) held[corner[tri[t + k]]] = 1; // the neighbours wait for the next pass
      gone += lost; moved++;
    }
    if (!moved) break;
    const end = len, go = (x: number) => (to[x] >= 0 ? to[x] : x);
    len = 0;
    for (let t = 0; t < end; t += 3) keep(go(tri[t]), go(tri[t + 1]), go(tri[t + 2]));
  }
  return tri.slice(0, len);
}
