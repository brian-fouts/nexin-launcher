// Snapshot interpolation: render slightly in the past, between the two snapshots around that moment.
import type { Snapshot } from "./protocol";

export const INTERP_DELAY = 0.12; // seconds behind the newest snapshot

type Entry = { snap: Snapshot; at: number }; // at = local receive time (s)

export class SnapshotBuffer {
  private entries: Entry[] = [];

  push(snap: Snapshot, at: number) {
    this.entries.push({ snap, at });
    if (this.entries.length > 8) this.entries.shift();
  }

  latest(): Snapshot | null {
    return this.entries.length ? this.entries[this.entries.length - 1].snap : null;
  }

  /** The pair to blend at local time `now`, and the blend factor. */
  sample(now: number): { a: Snapshot; b: Snapshot; alpha: number } | null {
    const n = this.entries.length;
    if (!n) return null;
    const target = now - INTERP_DELAY;
    for (let i = n - 1; i > 0; i--) {
      const prev = this.entries[i - 1];
      const next = this.entries[i];
      if (prev.at <= target) {
        const span = next.at - prev.at;
        const alpha = span <= 0 ? 1 : Math.max(0, Math.min(1, (target - prev.at) / span));
        return { a: prev.snap, b: next.snap, alpha };
      }
    }
    const first = this.entries[0].snap;
    return { a: first, b: this.entries.length > 1 ? this.entries[1].snap : first, alpha: 0 };
  }
}

/** Position of entity `id` blended between two snapshots' rows ([id, x, z, ...]). New ids appear at b's position. */
export function blendRows<R extends (number | string | null)[]>(a: R[], b: R[], alpha: number, xi = 1, zi = 2): Map<number, { row: R; x: number; z: number }> {
  const prev = new Map<number, R>();
  for (const r of a) prev.set(r[0] as number, r);
  const out = new Map<number, { row: R; x: number; z: number }>();
  for (const r of b) {
    const p = prev.get(r[0] as number);
    const bx = r[xi] as number;
    const bz = r[zi] as number;
    if (!p) {
      out.set(r[0] as number, { row: r, x: bx, z: bz });
      continue;
    }
    const ax = p[xi] as number;
    const az = p[zi] as number;
    out.set(r[0] as number, { row: r, x: ax + (bx - ax) * alpha, z: az + (bz - az) * alpha });
  }
  return out;
}

/** Angle blend on the short way round. */
export function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
