// Nexin Siege: Cinder Basin as drawn is Cinder Basin as played (docs/art/nexin-siege.md checks 6 and 13).
import { beforeAll, describe, expect, it } from "vitest";
import { KERB, LOW, OPEN, SILL, SiegeMap, WALL } from "../games/siegeMapLogic";
import { heights, type Kit } from "./siegeKitGeometry";
import { buildMap, land, landmarks, mastsOf, planOf, PLAIN_STONES, rockCells, type MapPicture } from "./siegeMapArt";

const S = 5; // heights are read every 0.2 m
let f: MapPicture, m: SiegeMap, kit: Kit, H: Float32Array, n = 0;
/** the highest thing drawn at (x, z) */
const high = (x: number, z: number) => H[Math.floor(z * S) * n * S + Math.floor(x * S)];
beforeAll(async () => {
  // @ts-ignore: a Node builtin (vitest runs in Node)
  const fs = await import("node:fs");
  f = JSON.parse(fs.readFileSync(new URL("../../public/siege/cinder-basin.json", import.meta.url), "utf8")); m = new SiegeMap(f); kit = buildMap(f); n = m.size;
  const W = n * S; H = new Float32Array(W * W);
  for (const g of Object.values(kit)) for (let i = 0; i < g.pos.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = g.pos.slice(i, i + 9), d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-9) continue;
    for (let z = Math.max(0, Math.ceil(Math.min(az, bz, cz) * S - 0.5)); z < W && z + 0.5 <= Math.max(az, bz, cz) * S; z++) for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx) * S - 0.5)); x < W && x + 0.5 <= Math.max(ax, bx, cx) * S; x++) {
      const px = (x + 0.5) / S, pz = (z + 0.5) / S, u = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / d, v = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / d;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) { const y = u * ay + v * by + (1 - u - v) * cy, k = z * W + x; if (y > H[k]) H[k] = y; }
    }
  }
});
const over = (x: number, z: number, edge: number) => { let t = 0; for (let b = edge; b < 1 - edge + 0.01; b += 0.2) for (let a = edge; a < 1 - edge + 0.01; a += 0.2) t = Math.max(t, high(x + a, z + b)); return t; };
const each = (do_: (x: number, z: number, c: number) => void) => { for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) do_(x, z, m.at(x, z)); };

describe("Cinder Basin as drawn", () => {
  it("shows a wall, a tall boulder or a landmark at least 1.8 m high wherever shots stop, and low things where it's cover", () => {
    const bad: string[] = [], stone = rockCells(f);
    each((x, z, c) => { const h = over(x, z, c === LOW ? 0.3 : 0.1); if (c === WALL && h < (stone.has(z * n + x) ? 1.65 : 1.8)) bad.push(`wall ${x},${z}: ${h.toFixed(2)}`); if (c === LOW && (h < 0.5 || h > 1.3)) bad.push(`low ${x},${z}: ${h.toFixed(2)}`); });
    expect(bad).toEqual([]);
    for (const [x, z, r, tall] of f.rocks!) { let t = 0; for (let b = -r; b < r; b += 0.2) for (let a = -r; a < r; a += 0.2) t = Math.max(t, high(Math.max(0, x + a), Math.max(0, z + b))); if (tall) expect(t, `boulder ${x},${z}`).toBeGreaterThan(2); }
  });
  it("draws nothing to stop you where nothing does, and only a foot on a kerb", () => {
    const bad: string[] = [];
    each((x, z, c) => { const h = over(x, z, 0.3); if ((c === OPEN || c === SILL) && h > 0.3) bad.push(`open ${x},${z}: ${h.toFixed(2)}`); if (c === KERB && (high(x + 0.5, z + 0.3) > 0.36 || high(x + 0.5, z + 0.5) < 0.25)) bad.push(`kerb ${x},${z}`); });
    expect(bad).toEqual([]);
  });
  it("keeps exactly the map's own kerbs low", () => {
    const plan = planOf(f), { w, h } = heights(plan), low: string[] = [];
    each((x, z) => { if (plan[z][x] !== "#" && plan[z][x] !== "k") return; let t = 0; for (let b = 0; b < 5; b++) for (let a = 0; a < 5; a++) t = Math.max(t, h[(z * 5 + b) * w + x * 5 + a]); if (t < 1) low.push(`${x},${z}`); });
    expect(low.sort()).toEqual(f.kerbs!.map((k) => k.join(",")).sort());
  });
  it("breaks every low boulder off level at 1.1 m, and no tall one: you see which ones stop a shot", () => {
    for (const [x, z, r, tall] of f.rocks!) { if (tall) continue; let at = 0, all = 0; for (let a = 0; a < 12; a++) { all++; if (Math.abs(high(x + Math.cos(a) * r * 0.45, z + Math.sin(a) * r * 0.45) - 1.1) < 0.02) at++; } expect(at, `${x},${z}`).toBe(all); }
  });
  it("closes the edge: no gap between its boulders is wider than 0.7 m", () => {
    const g = kit.ground.pos, P = 400, seen = Array.from({ length: 4 }, () => new Uint8Array(P * 10)); // every 0.025 m along each side
    for (let i = 0; i < g.length; i += 9) {
      const ys = [g[i + 1], g[i + 4], g[i + 7]]; if (Math.max(...ys) < 0.5) continue;
      for (let s = 0; s < 4; s++) {
        const along = s % 2 ? 2 : 0, out = [0, 3, 6].map((k) => { const x = g[i + k], z = g[i + k + 2]; return [-z, x - n, z - n, -x][s]; });
        if (Math.min(...out) < -0.5 || Math.max(...out) > 3.2 || Math.max(...out) - Math.min(...out) > 2.3) continue; // the boulders of the row, not the slope
        const a = [0, 3, 6].filter((k) => g[i + k + 1] > 0.3).map((k) => g[i + k + along]);
        for (let q = Math.max(0, Math.ceil(Math.min(...a) * 40)); q <= Math.min(n * 40 - 1, Math.max(...a) * 40); q++) seen[s][q] = 1;
      }
    }
    for (const row of seen) { let run = 0, worst = 0; for (let q = 0; q < n * 40; q++) { run = row[q] ? 0 : run + 1; worst = Math.max(worst, run); } expect(worst / 40).toBeLessThanOrEqual(0.7); }
  });
  it("hides no one above mid-thigh who stands against anything to his south", () => {
    const bad: string[] = [], up = Math.tan(Math.PI / 3);
    each((x, z, c) => {
      if (c !== OPEN && c !== SILL) return;
      const next = m.at(x, z + 1); if (next === OPEN || next === SILL) return;
      for (const a of [0.3, 0.5, 0.7]) { const at = z + 1 - 0.35; for (let q = at + 0.1; q < at + 3 && q < n; q += 0.2) if (high(x + a, q) > 0.88 + up * (q - at)) { bad.push(`${x},${z}: ${high(x + a, q).toFixed(2)} at ${(q - at).toFixed(1)}`); return; } }
    });
    expect(bad).toEqual([]);
    for (let d = 0.1; d < 30; d += 0.3) for (let x = 0; x < n; x += 3) expect(land(x, n + d, n)).toBeLessThan(0.85 + up * (d + 0.35)); // nor the rim
  });
  it("gives each of the five bases its own landmark", () => {
    const l = landmarks(f), of = (k: string) => l.filter((q) => q.kind === k).length;
    expect([of("vault"), of("cistern"), of("dynamo"), of("stacks"), of("masts")]).toEqual([2, 1, 1, 3, 1]);
    for (const [x, z] of mastsOf(l.find((q) => q.kind === "masts")!.at)) { expect(m.at(x, z)).toBe(WALL); expect(high(x + 0.5, z + 0.5)).toBeGreaterThan(2.9); }
  });
  it("leaves no solid cell outside the bases without its boulder", () => {
    const plan = planOf(f), rocks = rockCells(f);
    each((x, z, c) => { if (c === WALL && !f.bases!.some((b: any) => x >= b.x && z >= b.y && x < b.x + b.w && z < b.y + b.h)) expect(rocks.has(z * n + x), `${x},${z} ${plan[z][x]}`).toBe(true); });
  });
  it("covers the land past the edge and stays inside the triangle budget", () => {
    for (const a of [-1, 1]) { const p = kit.ground.pos; let far = 0; for (let i = 0; i < p.length; i += 3) far = Math.max(far, a * p[i]); expect(far).toBeGreaterThanOrEqual(a > 0 ? n + f.landscape : f.landscape); }
    expect(Object.values(kit).reduce((s, g) => s + g.tris, 0)).toBeLessThan(190_000);
  });
});

describe("a map past the plain-stones size", () => {
  it("the large Cinder Basin: at most 205,000 triangles", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node)
    const fs = await import("node:fs");
    const big = JSON.parse(fs.readFileSync(new URL("../../public/siege/cinder-basin-200.json", import.meta.url), "utf8")) as MapPicture;
    expect(Object.values(buildMap(big)).reduce((t, g) => t + g.tris, 0)).toBeLessThan(205_000);
  }, 120_000);
  const field = (size: number): MapPicture => {
    const cells = new Uint8Array(size * size), rocks: [number, number, number, number][] = [];
    for (let z = 10; z < size - 10; z += 10) for (let x = 10; x < size - 10; x += 10) { const tall = (x / 10 + z / 10) % 2; rocks.push([x, z, tall ? 2.5 : 1.1, tall]); for (const [i, j] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) cells[(z + j) * size + x + i] = tall ? WALL : LOW; }
    const pack = (a: Uint8Array) => { let t = ""; for (let i = 0; i < a.length; i += 4) t += String.fromCharCode(a[i] | (a[i + 1] << 2) | (a[i + 2] << 4) | (a[i + 3] << 6)); return btoa(t); };
    return { ...f, size, cells: pack(cells), kerbs: [], floors: btoa("\0".repeat((size * size) / 4)), props: [], rocks, bases: [], safe: [], places: [] };
  };
  const tris = (size: number) => Object.values(buildMap(field(size))).reduce((t, g) => t + g.tris, 0);
  it("is cut from plainer stones on a coarser ground, so five times the land costs less than twice the triangles", () => {
    expect(tris(200)).toBeLessThan(2 * tris(PLAIN_STONES - 20));
  }, 120_000);
});
