// Lake shorelines for drawing. The rules treat a lake as a circle [x, z, r]; the drawn shore wobbles inside that
// circle (never outside), so what looks like grass is always buildable.
import type { GameMap } from "./protocol";

type Lake = [number, number, number];

/** Shore radius of lake i at angle a: between 0.55 r and r, a seeded wobble (bays, points and coves). */
export function shoreRadius(lake: Lake, i: number, a: number): number {
  const s = i * 12.9898 + lake[0] * 0.37 + lake[2];
  const w =
    0.45 * Math.sin(2 * a + s) +
    0.35 * Math.sin(3 * a + s * 1.7) +
    0.25 * Math.sin(5 * a + s * 2.3) +
    0.15 * Math.sin(8 * a + s * 3.1) +
    0.08 * Math.sin(13 * a + s * 4.7);
  const top = 1.28; // |w| <= sum of the amplitudes
  const t = Math.max(0, Math.min(1, (w + top) / (2 * top)));
  return lake[2] * (0.55 + 0.45 * t ** 0.8);
}

/** Points around lake i's shore (closed loop, not repeated). */
export function shorePolygon(lake: Lake, i: number, offset = 0, steps = 120): [number, number][] {
  const out: [number, number][] = [];
  for (let k = 0; k < steps; k++) {
    const a = (k / steps) * Math.PI * 2;
    const r = Math.max(0.5, shoreRadius(lake, i, a) + offset);
    out.push([lake[0] + Math.cos(a) * r, lake[1] + Math.sin(a) * r]);
  }
  return out;
}

/** How far inside the water (x, z) is (negative outside), over all lakes together. Approximate near the shore. */
export function lakeDepth(map: GameMap, x: number, z: number): number {
  let best = -Infinity;
  map.lakes.forEach((lake, i) => {
    const dx = x - lake[0];
    const dz = z - lake[1];
    const d = shoreRadius(lake as Lake, i, Math.atan2(dz, dx)) - Math.hypot(dx, dz);
    if (d > best) best = d;
  });
  return best;
}

/**
 * One triangle mesh for all lakes together (overlapping lakes merge, no doubled water), by clipping a fine grid
 * against lakeDepth > -edge. Returns flat x/z triangles and each vertex's depth (for colouring).
 */
export function lakeMesh(map: GameMap, edge = 0.6, cell = 1.25): { xz: number[]; depth: number[] } {
  const xz: number[] = [];
  const depth: number[] = [];
  if (!map.lakes.length) return { xz, depth };
  let [minX, maxX, minZ, maxZ] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, z, r] of map.lakes) {
    minX = Math.min(minX, x - r - 2);
    maxX = Math.max(maxX, x + r + 2);
    minZ = Math.min(minZ, z - r - 2);
    maxZ = Math.max(maxZ, z + r + 2);
  }
  const nx = Math.ceil((maxX - minX) / cell);
  const nz = Math.ceil((maxZ - minZ) / cell);
  const v = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) v[j * (nx + 1) + i] = lakeDepth(map, minX + i * cell, minZ + j * cell) + edge;
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const corners: [number, number, number][] = [
        [minX + i * cell, minZ + j * cell, v[j * (nx + 1) + i]],
        [minX + (i + 1) * cell, minZ + j * cell, v[j * (nx + 1) + i + 1]],
        [minX + (i + 1) * cell, minZ + (j + 1) * cell, v[(j + 1) * (nx + 1) + i + 1]],
        [minX + i * cell, minZ + (j + 1) * cell, v[(j + 1) * (nx + 1) + i]],
      ];
      if (corners.every((c) => c[2] <= 0)) continue;
      // Clip the cell square to the inside (value > 0), interpolating where an edge crosses the shore.
      const poly: [number, number, number][] = [];
      for (let k = 0; k < 4; k++) {
        const a = corners[k];
        const b = corners[(k + 1) % 4];
        if (a[2] > 0) poly.push(a);
        if (a[2] > 0 !== b[2] > 0) {
          const t = a[2] / (a[2] - b[2]);
          poly.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0]);
        }
      }
      for (let k = 1; k + 1 < poly.length; k++) {
        for (const p of [poly[0], poly[k + 1], poly[k]]) {  // counter-clockwise seen from above: faces up
          xz.push(p[0], p[1]);
          depth.push(p[2] - edge);
        }
      }
    }
  }
  return { xz, depth };
}
