// The Diggings' landmarks and their relatives (docs/art/nexin-siege.md "Bug Hunt", "Landmarks"): each place has its own, nobody is
// hidden or stopped by one where the map doesn't say so, and no spot of a place is without two things that tell which it is.
import { describe, expect, it } from "vitest";
import { KERB_H, newKit, type Kit } from "./siegeKitGeometry";
import { STREW, landmark, relatives, type LandKind } from "./siegeLand";

const S = 5, W = 40, M = 6; // heights every 0.2 m over 40 x 40 m, the place's corner at 6, 6
function heights(kit: Kit): Float32Array {
  const H = new Float32Array(W * S * W * S), n = W * S;
  for (const g of Object.values(kit)) for (let i = 0; i < g.pos.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = g.pos.slice(i, i + 9), d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
    for (let z = Math.max(0, Math.ceil(Math.min(az, bz, cz) * S - 0.5)); z < n && z + 0.5 <= Math.max(az, bz, cz) * S; z++) for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx) * S - 0.5)); x < n && x + 0.5 <= Math.max(ax, bx, cx) * S; x++) {
      const px = (x + 0.5) / S, pz = (z + 0.5) / S, u = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / d, v = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / d;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) H[z * n + x] = Math.max(H[z * n + x], u * ay + v * by + (1 - u - v) * cy);
    }
  }
  return H;
}
const at = (H: Float32Array, x: number, z: number) => H[Math.floor(z * S) * W * S + Math.floor(x * S)];
/** the solid cells of each landmark, from the map's plan (arcade-backend/arcade/tools/siege_map_diggings.py) */
const BLOCKS: Record<LandKind, [number, number, number, number][]> = { crane: [[14, 10, 6, 2]], silo: [[8, 15, 4, 4], [16, 15, 4, 4]], drill: [[17, 16, 4, 4]], wheel: [[9, 5, 4, 1], [8, 6, 6, 4], [9, 10, 4, 1]], stack: [[9, 11, 4, 3]] };
/** what it is given to stand on: the whole mark */
const MARK: Partial<Record<LandKind, [number, number, number, number]>> = { wheel: [8, 5, 6, 6] };
const KINDS = Object.keys(BLOCKS) as LandKind[];
/** the place's walls: cells no relative's height counts in */
const PLACE: Record<LandKind, { w: number; d: number; wall: (x: number, z: number) => boolean }> = {
  crane: { w: 25, d: 24, wall: (x, z) => z === 0 || z === 23 || x === 0 || x === 24 || x === 10 || (x < 4 && (z === 12 || z === 13)) },
  silo: { w: 25, d: 24, wall: (x, z) => z === 0 || z === 23 || x === 0 || x === 24 || z === 10 },
  drill: { w: 27, d: 24, wall: (x, z) => z === 0 || z === 12 || z === 23 || x === 0 || x === 26 || (z < 12 && (x === 7 || x === 19)) },
  wheel: { w: 22, d: 16, wall: (x, z) => z === 0 || z === 15 || x === 0 || x === 21 },
  stack: { w: 34, d: 18, wall: (x, z) => z === 0 || z === 17 || x === 0 || x === 21 || x === 33 || (x > 20 && z === 13) || (z > 3 && z < 6 && (x === 4 || x === 5)) || (z > 11 && z < 14 && (x === 16 || x === 17)) },
};
const mid = (o: (typeof STREW)[LandKind][number]): (readonly [number, number])[] => "p" in o ? [...o.p] : "b" in o ? [o.a, o.b] : [o.a];

describe.each(KINDS)("the %s", (kind) => {
  const big = newKit(); (MARK[kind] ? [MARK[kind]!] : BLOCKS[kind]).forEach(([x, z, w, d], i) => landmark(big, kind, [x + M, z + M, w, d], i === 0)); const H = heights(big);
  it("stands tall in every cell that stops a shot, and only ankle high outside them", () => {
    for (const [x, z, w, d] of BLOCKS[kind]) for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) { let t = 0; for (let b = 0.1; b < 1; b += 0.2) for (let a = 0.1; a < 1; a += 0.2) t = Math.max(t, at(H, x + M + i + a, z + M + j + b)); expect(t, `${i},${j}`).toBeGreaterThan(1.8); }
    for (let z = 0.1; z < W; z += 0.2) for (let x = 0.1; x < W; x += 0.2) if (!BLOCKS[kind].some(([a, b, w, d]) => x > a + M - 0.25 && x < a + M + w + 0.25 && z > b + M - 0.25 && z < b + M + d + 0.25)) expect(at(H, x, z), `${x - M},${z - M}`).toBeLessThan(0.22);
  });
  it("hides no one behind it above the middle of his thighs, and keeps the kerb's height along its north side", () => {
    for (const [x, z, w, d] of BLOCKS[kind]) for (let a = 0.1; a < w; a += 0.2) for (let j = 0.1; j < d; j += 0.2) { const q = z + j - Math.min(...BLOCKS[kind].filter((b) => x + a > b[0] && x + a < b[0] + b[2]).map((b) => b[1])); expect(at(H, x + M + a, z + M + j), `${(x + a).toFixed(1)}, ${(z + j).toFixed(1)}`).toBeLessThan(q < 0.4 ? KERB_H + 0.12 : 0.88 + Math.sqrt(3) * (q + 0.35)); }
  });
  it("has relatives that stop and hide nobody: flat where you walk, tall only on the walls or a hand's breadth off them", () => {
    const k = newKit(); relatives(k, kind, M, M); const R = heights(k), p = PLACE[kind], near = (x: number, z: number) => [-0.35, 0, 0.35].some((a) => [-0.35, 0, 0.35].some((b) => p.wall(Math.floor(x + a), Math.floor(z + b))));
    for (let z = 0.1; z < W; z += 0.2) for (let x = 0.1; x < W; x += 0.2) { const h = at(R, x, z); expect(h, `${(x - M).toFixed(1)},${(z - M).toFixed(1)}`).toBeLessThan(near(x - M, z - M) ? 2.75 : 0.25); }
  });
  it("is told by two or more relatives within 9 m of every spot of its place, and by one just outside its gate", () => {
    const all = STREW[kind].map(mid), p = PLACE[kind]; let least = 99;
    for (let z = 1; z < p.d - 1; z++) for (let x = 1; x < p.w - 1; x++) least = Math.min(least, all.filter((q) => q.some(([a, b]) => Math.hypot(a - x, b - z) < 9)).length);
    expect(least).toBeGreaterThanOrEqual(2); expect(all.some((q) => q.some(([a, b]) => a < 0 || b < 0 || a > p.w || b > p.d))).toBe(true);
  });
  it("costs little", () => {
    const k = newKit(); relatives(k, kind, M, M); const n = (q: Kit) => Object.values(q).reduce((s, g) => s + g.tris, 0);
    expect(n(big)).toBeLessThan(9000); expect(n(k)).toBeLessThan(16000); console.info(kind, n(big), n(k));
  });
});
