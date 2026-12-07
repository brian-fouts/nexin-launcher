// Ground-plane geometry (x, z), mirroring tower-defense-backend/tower/geometry.py.
import type { Point } from "./protocol";

export function dist(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

export function distToSegment(px: number, pz: number, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const l2 = dx * dx + dz * dz;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2));
  return Math.hypot(px - (a[0] + t * dx), pz - (a[1] + t * dz));
}

export function distToPolyline(px: number, pz: number, pts: Point[]): number {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) best = Math.min(best, distToSegment(px, pz, pts[i], pts[i + 1]));
  return best;
}

/** Walk a polyline by distance: point / tangent at s. */
export class Polyline {
  readonly cum: number[] = [0];
  readonly length: number;

  constructor(readonly pts: Point[]) {
    for (let i = 1; i < pts.length; i++) {
      this.cum.push(this.cum[i - 1] + dist(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]));
    }
    this.length = this.cum[this.cum.length - 1];
  }

  private seg(s: number): [number, number] {
    const c = Math.max(0, Math.min(this.length, s));
    let lo = 0;
    let hi = this.cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid] <= c) lo = mid;
      else hi = mid;
    }
    const len = this.cum[lo + 1] - this.cum[lo];
    return [lo, len === 0 ? 0 : (c - this.cum[lo]) / len];
  }

  point(s: number): Point {
    const [i, t] = this.seg(s);
    const a = this.pts[i];
    const b = this.pts[i + 1];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  tangent(s: number): Point {
    const [i] = this.seg(s);
    const a = this.pts[i];
    const b = this.pts[i + 1];
    const d = dist(a[0], a[1], b[0], b[1]) || 1;
    return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  }
}

/** Deterministic PRNG (mulberry32) so decoration is the same in every browser. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
