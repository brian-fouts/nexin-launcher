// A shorter triangle list for the same points (docs/tech CR): edges collapse onto one of their own ends, cheapest first by
// the squared distance to the planes they give up (Garland and Heckbert). No point moves and none is made, so the skin, the
// normals and the texture stay as they are, and both lists stand in the same pose. No WebGL here (fangShrink.test.ts).

type Nums = ArrayLike<number>;
/** The points: x, y, z each; where known, four bones and weights, the texture's u, v and the normal of each;
 *  `care`: how much more than 1 the shape round it counts (a head's hat and beard are small, but tell who it is). */
export interface Points { position: Nums; skinIndex?: Nums; skinWeight?: Nums; uv?: Nums; normal?: Nums; care?: Nums }

/** what a point costs that hangs on other bones than its neighbour, times their squared distance: elbows and knees keep theirs */
const SKIN_COST = 0.012;
/** planes along open sides and texture seams weigh this much more than the surface */
const EDGE_COST = 4;
/** no triangle that stays turns by more than about 75 degrees */
const TURN = 0.25;
/** a corner of the texture may slip this far (of the whole texture) where a seam's points don't pair up */
const UV_SLIP = 0.06;
/** a changed triangle keeps its corners' normals on its own side (the cosine), or it would be lit from behind: a black patch */
const LIT = 0.2;

/** At most `target` of the triangles `idx`; more when nothing else can go. */
export function shrink(idx: Nums, pts: Points, target: number): Uint32Array {
  const { position: pos, skinIndex: si, skinWeight: sw, uv, normal: nor, care } = pts;
  const nv = pos.length / 3, tri = Uint32Array.from(idx), nt = tri.length / 3;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const v of tri) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], pos[v * 3 + a]); hi[a] = Math.max(hi[a], pos[v * 3 + a]); }
  const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  // points at one place (a seam's two sides) are one corner
  const corner = new Int32Array(nv), at = new Map<string, number>(), P: number[] = [], own: number[][] = [];
  for (let v = 0; v < nv; v++) {
    const x = pos[v * 3] / size, y = pos[v * 3 + 1] / size, z = pos[v * 3 + 2] / size;
    const k = `${Math.round(x * 1e6)},${Math.round(y * 1e6)},${Math.round(z * 1e6)}`;
    let c = at.get(k);
    if (c === undefined) { c = at.size; at.set(k, c); P.push(x, y, z); own.push([]); }
    corner[v] = c; own[c].push(v);
  }
  const nc = own.length, Q = new Float64Array(nc * 10), n = [0, 0, 0], m1 = [0, 0, 0], m2 = [0, 0, 0];
  const face = (a: number, b: number, c: number, out: number[]) => { // unit normal into `out`; returns the area
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    out[0] = uy * vz - uz * vy; out[1] = uz * vx - ux * vz; out[2] = ux * vy - uy * vx;
    const l = Math.sqrt(out[0] * out[0] + out[1] * out[1] + out[2] * out[2]);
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
  const slip = (a: number, b: number) => (uv ? (uv[a * 2] - uv[b * 2]) ** 2 + (uv[a * 2 + 1] - uv[b * 2 + 1]) ** 2 : 0);

  // the triangles round each corner
  const round: number[][] = own.map(() => []), gone = new Uint8Array(nt), dead = new Uint8Array(nc);
  let left = 0;
  for (let t = 0; t < nt; t++) {
    const a = corner[tri[t * 3]], b = corner[tri[t * 3 + 1]], c = corner[tri[t * 3 + 2]];
    if (a === b || b === c || a === c) { gone[t] = 1; continue; }
    round[a].push(t); round[b].push(t); round[c].push(t); left++;
  }
  /** The side a-b: 0 inside, 1 on a seam of the texture, 2 open (not between exactly two triangles). */
  const kind = (a: number, b: number) => {
    let k = 0, a0 = -1, b0 = -1, seam = false;
    for (const t of round[a]) {
      let va = -1, vb = -1;
      for (let i = t * 3; i < t * 3 + 3; i++) { const c = corner[tri[i]]; if (c === a) va = tri[i]; else if (c === b) vb = tri[i]; }
      if (vb < 0) continue;
      if (k++) seam ||= slip(va, a0) > 1e-8 || slip(vb, b0) > 1e-8; else { a0 = va; b0 = vb; }
    }
    return k !== 2 ? 2 : seam ? 1 : 0;
  };
  for (let t = 0; t < nt; t++) {
    if (gone[t]) continue;
    const c = [corner[tri[t * 3]], corner[tri[t * 3 + 1]], corner[tri[t * 3 + 2]]], area = face(c[0], c[1], c[2], n);
    if (area <= 0) continue;
    const much = care ? (care[tri[t * 3]] + care[tri[t * 3 + 1]] + care[tri[t * 3 + 2]]) / 3 : 1;
    const [nx, ny, nz] = n, d = -(nx * P[c[0] * 3] + ny * P[c[0] * 3 + 1] + nz * P[c[0] * 3 + 2]);
    for (const k of c) plane(k, nx, ny, nz, d, area * much);
    for (let k = 0; k < 3; k++) { // on a seam or an open side also the plane that stands on it
      const a = c[k], b = c[(k + 1) % 3];
      if (!kind(a, b)) continue;
      const ex = P[b * 3] - P[a * 3], ey = P[b * 3 + 1] - P[a * 3 + 1], ez = P[b * 3 + 2] - P[a * 3 + 2];
      let x = ey * nz - ez * ny, y = ez * nx - ex * nz, z = ex * ny - ey * nx;
      const l = Math.sqrt(x * x + y * y + z * z) || 1; x /= l; y /= l; z /= l;
      const e = -(x * P[a * 3] + y * P[a * 3 + 1] + z * P[a * 3 + 2]), w = EDGE_COST * l * l * much;
      plane(a, x, y, z, e, w); plane(b, x, y, z, e, w);
    }
  }
  const apart = (a: number, b: number) => { // 0: on the same bones .. 1: none in common
    if (!si || !sw) return 0;
    let s = 0;
    for (let i = a * 4; i < a * 4 + 4; i++) {
      let w = 0;
      for (let j = b * 4; j < b * 4 + 4; j++) if (si[j] === si[i]) w += sw[j];
      s += Math.max(0, sw[i] - w);
    }
    return s;
  };

  // the ways to collapse, cheapest on top: a heap of [cost, from, to] with both ends' change counts
  const heap: number[] = [], cost: number[] = [], from: number[] = [], to: number[] = [], stamp: number[] = [], turn = new Int32Array(nc);
  const before = (x: number, y: number) => cost[x] < cost[y] || (cost[x] === cost[y] && x < y);
  const offer = (a: number, b: number) => {
    const far = (P[a * 3] - P[b * 3]) ** 2 + (P[a * 3 + 1] - P[b * 3 + 1]) ** 2 + (P[a * 3 + 2] - P[b * 3 + 2]) ** 2;
    const e = cost.length;
    cost.push(off(a, b) + SKIN_COST * apart(own[a][0], own[b][0]) * far); from.push(a); to.push(b); stamp.push(turn[a] + turn[b]);
    let i = heap.push(e) - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (!before(e, heap[p])) break; heap[i] = heap[p]; i = p; }
    heap[i] = e;
  };
  const best = () => {
    const top = heap[0], e = heap.pop()!, l = heap.length;
    if (l) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= l) break; if (c + 1 < l && before(heap[c + 1], heap[c])) c++; if (!before(heap[c], e)) break; heap[i] = heap[c]; i = c; }
      heap[i] = e;
    }
    return top;
  };
  const lit = (v: number, m: number[]) => (nor ? nor[v * 3] * m[0] + nor[v * 3 + 1] * m[1] + nor[v * 3 + 2] * m[2] : 1);
  const mark = new Int32Array(nc).fill(-1);
  let marks = 0;
  const ring = (a: number, out: number[]) => { // the corners round a
    out.length = 0; marks++;
    for (const t of round[a]) for (let i = t * 3; i < t * 3 + 3; i++) { const c = corner[tri[i]]; if (c !== a && mark[c] !== marks) { mark[c] = marks; out.push(c); } }
    return out;
  };
  const ra: number[] = [], rb: number[] = [], olds: number[] = [], news: number[] = [];
  /** Moves corner a onto b if that is allowed. */
  const collapse = (a: number, b: number): boolean => {
    const k = kind(a, b);
    ring(a, ra);
    if (k < 2) for (const c of ra) if (kind(a, c) > k) return false; // what lies on a seam or an open side moves along it only
    olds.length = news.length = 0;
    let shared = 0;
    for (const t of round[a]) {
      let va = -1, vb = -1;
      for (let i = t * 3; i < t * 3 + 3; i++) { const c = corner[tri[i]]; if (c === a) va = tri[i]; else if (c === b) vb = tri[i]; }
      if (vb < 0) continue;
      shared++;
      if (!olds.includes(va)) { olds.push(va); news.push(vb); } // a seam's side goes to the other end's point on that side
    }
    let common = 0;
    for (const c of ring(b, rb)) if (ra.includes(c)) common++;
    if (common !== shared) return false; // it would pinch the shape together
    for (const t of round[a]) {
      const i = t * 3, c0 = corner[tri[i]], c1 = corner[tri[i + 1]], c2 = corner[tri[i + 2]];
      if (c0 === b || c1 === b || c2 === b) continue;
      const va = c0 === a ? tri[i] : c1 === a ? tri[i + 1] : tri[i + 2];
      if (!olds.includes(va)) { // a point without a partner: the other end's point nearest to it in the texture, then by its normal
        let v = -1, least = Infinity;
        for (const q of own[b]) {
          const s = slip(va, q) + (nor ? 1e-5 * (1 - nor[va * 3] * nor[q * 3] - nor[va * 3 + 1] * nor[q * 3 + 1] - nor[va * 3 + 2] * nor[q * 3 + 2]) : 0);
          if (s < least) { least = s; v = q; }
        }
        if (v < 0 || slip(va, v) > UV_SLIP * UV_SLIP) return false;
        olds.push(va); news.push(v);
      }
      face(c0, c1, c2, m1);
      const to = news[olds.indexOf(va)];
      if (face(c0 === a ? b : c0, c1 === a ? b : c1, c2 === a ? b : c2, m2) <= 1e-12 || m1[0] * m2[0] + m1[1] * m2[1] + m1[2] * m2[2] < TURN) return false;
      for (let j = i; j < i + 3; j++) { const v = tri[j] === va ? to : tri[j]; if (lit(v, m2) < Math.min(LIT, lit(tri[j], m1))) return false; }
    }
    for (const t of round[a]) {
      const i = t * 3;
      if (corner[tri[i]] === b || corner[tri[i + 1]] === b || corner[tri[i + 2]] === b) { gone[t] = 1; left--; continue; }
      for (let j = i; j < i + 3; j++) if (corner[tri[j]] === a) tri[j] = news[olds.indexOf(tri[j])];
      round[b].push(t);
    }
    for (const c of ra) if (c !== b) round[c] = round[c].filter((t) => !gone[t]);
    round[b] = round[b].filter((t) => !gone[t]);
    round[a] = []; dead[a] = 1;
    for (let j = 0; j < 10; j++) Q[b * 10 + j] += Q[a * 10 + j];
    turn[a]++; turn[b]++;
    return true;
  };
  for (let again = 0; again < 3 && left > target; again++) { // what wasn't allowed at first may be once its neighbours have gone
    const had = left;
    heap.length = 0;
    for (let a = 0; a < nc; a++) if (!dead[a]) for (const b of ring(a, rb)) offer(a, b);
    while (heap.length && left > target) {
      const e = best(), a = from[e], b = to[e];
      if (dead[a] || dead[b] || stamp[e] !== turn[a] + turn[b] || !collapse(a, b)) continue;
      for (const c of [...ring(b, rb)]) { offer(b, c); offer(c, b); }
    }
    if (left === had) break;
  }
  const out = new Uint32Array(left * 3);
  let o = 0;
  for (let t = 0; t < nt; t++) if (!gone[t]) { out[o++] = tri[t * 3]; out[o++] = tri[t * 3 + 1]; out[o++] = tri[t * 3 + 2]; }
  return out;
}
