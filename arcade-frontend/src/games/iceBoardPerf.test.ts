// The ice board's frame budget and build time (Polar Pickup step 11 verifier: ~1700-2300 draw calls and up to 4.3M
// triangles a frame on the big Polar maps; building the next board blocked the page 3.4 s). Bounds have slack: they
// catch a return to one mesh per boulder, not small drifts.
import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { BOULDER_DETAIL, BOULDER_VARIANTS, boulderPieces, boulderShapes, maskAny } from "../art/iceLand";
import { batchPieces, chunkOf, gridChunks, materialKey, planBatches, type Piece } from "../art/sceneryBatch";
import { ICE_SHAPE, heightAt, heightSampler, noise2, surfaceMask, surfaceOf } from "../art/terrainLogic";
import { SCENERY_CHUNK, boardMap, inView } from "./iceBoardLogic";
import { shadowBox } from "./iceBoardShadow";

const T = ICE_SHAPE.tile;

/** A big Polar-like map (The Big Thaw is ~11 screens): snow roads, ice runs, rock mazes, wide drifts between. */
function bigMap(cols = 150, rows = 80): string[] {
  const out: string[] = [];
  for (let r = 0; r < rows; r++) {
    let row = "";
    for (let c = 0; c < cols; c++) {
      const band = r % 10;
      if (r === 0 || c === 0 || r === rows - 1 || c === cols - 1) row += "#";
      else if (band >= 2 && band <= 4) row += c % 40 < 18 ? "." : "_"; // a 3-wide road: ice runs then snow
      else if (band >= 5 && band <= 7 && c % 40 >= 18 && noise2(c * 0.7, r * 0.7, 5) > 0.45) row += "r"; // rock garden
      else if (band >= 5 && band <= 7 && c % 40 >= 18) row += "_";
      else row += "#";
    }
    out.push(row);
  }
  return out;
}

const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute("position").count) / 3;

describe("ice board scenery batches", () => {
  const map = boardMap(bigMap());
  const rocks = map.join("").split("").filter((ch) => surfaceOf(ch) === "rock").length;
  const rockMat = new THREE.MeshStandardMaterial({ color: "#888888" });
  const capMat = new THREE.MeshStandardMaterial({ color: "#ffffff" });
  const chunk = SCENERY_CHUNK * T;
  const cols = map[0].length, rows = map.length;
  // chunks the map (and its edge: small boulders and pines stand a little past a tile) can fill
  const chunks = (Math.ceil(cols / SCENERY_CHUNK) + 1) * (Math.ceil(rows / SCENERY_CHUNK) + 1);

  it("is a big map with as many boulders as The Big Thaw (1713)", () => {
    expect(rocks * 3).toBeGreaterThan(1700);
  });

  it("boulders: a few shapes, low-poly, one mesh per chunk and piece type (rock, snow cap)", () => {
    // best of 3 builds: deploy tests run on a busy Mac (1.3-4.7 s seen for one build at load 30-100)
    let pieces = boulderPieces(map, rockMat, capMat), meshes = batchPieces(pieces, chunk), ms = Infinity;
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      pieces = boulderPieces(map, rockMat, capMat);
      meshes = batchPieces(pieces, chunk);
      ms = Math.min(ms, performance.now() - t0);
    }
    expect(pieces.length).toBe(rocks * 3 * 2);
    expect(boulderShapes().length).toBe(BOULDER_VARIANTS);
    expect(BOULDER_DETAIL).toBeLessThanOrEqual(3);
    // per chunk: at most one rock mesh and one cap mesh (old: two meshes per boulder, 3426 on The Big Thaw)
    const perChunkType = new Map<string, number>();
    for (const m of meshes) {
      const c = m.geometry.boundingBox!.getCenter(new THREE.Vector3());
      const k = `${chunkOf(c.x, c.z, chunk)}|${m.material === rockMat ? "rock" : "cap"}`;
      perChunkType.set(k, (perChunkType.get(k) ?? 0) + 1);
    }
    expect(Math.max(...perChunkType.values())).toBeLessThanOrEqual(2); // a batch's centre can sit in the next chunk
    expect(meshes.length).toBeLessThanOrEqual(2 * chunks);
    const all = meshes.reduce((s, m) => s + tris(m.geometry), 0);
    expect(all / (rocks * 3)).toBeLessThanOrEqual(2 * 20 * (BOULDER_DETAIL + 1) ** 2); // rock + cap
    expect(meshes.filter((m) => m.castShadow).every((m) => m.material === rockMat)).toBe(true); // caps cast none
    expect(ms).toBeLessThan(1500); // ~0.2-0.4 s; best of 3 + slack for a loaded Mac; old: ~2.5 s in the browser for The Big Thaw's boulders
  });

  it("a merged batch is the pieces moved into place", () => {
    const g = new THREE.BoxGeometry(1, 1, 1);
    const at = (x: number, z: number) => new THREE.Matrix4().makeTranslation(x, 0, z);
    const pieces: Piece[] = [0, 1, 2].map((i) => ({ geo: g, mat: rockMat, matrix: at(i * 3, 0), cast: true, receive: true }));
    const [m] = batchPieces(pieces, Infinity);
    expect(tris(m.geometry)).toBe(3 * tris(g));
    const box = m.geometry.boundingBox!;
    expect(box.min.x).toBeCloseTo(-0.5);
    expect(box.max.x).toBeCloseTo(6.5);
  });

  it("props: per-prop copies of the same material share a batch; different materials don't", () => {
    const a = new THREE.MeshStandardMaterial({ color: "#141414", roughness: 0.7 });
    const b = new THREE.MeshStandardMaterial({ color: "#141414", roughness: 0.7 });
    const c = new THREE.MeshStandardMaterial({ color: "#e8711c", roughness: 0.6 });
    expect(materialKey(a)).toBe(materialKey(b));
    expect(materialKey(a)).not.toBe(materialKey(c));
    const g = new THREE.SphereGeometry(0.1, 6, 4), m = new THREE.Matrix4();
    const plan = planBatches([a, b, c, a].map((mat) => ({ geo: g, mat, matrix: m, cast: true, receive: true })), chunk);
    expect(plan.length).toBe(2);
  });

  it("pines: 3 shapes x 3 parts batch to at most 3 meshes per chunk", () => {
    const mats = [0, 1, 2].map((i) => new THREE.MeshStandardMaterial({ color: new THREE.Color(i / 3, 0.5, 0.5) }));
    const shapes = [0, 1, 2].map((i) => new THREE.ConeGeometry(1, 3 + i, 8));
    const pieces: Piece[] = [];
    for (let i = 0; i < 3000; i++) {
      const matrix = new THREE.Matrix4().makeTranslation(noise2(i, 1, 3) * cols * T, 0, noise2(i, 2, 3) * rows * T);
      for (let p = 0; p < 3; p++) pieces.push({ geo: shapes[i % 3], mat: mats[p], matrix, cast: true, receive: true });
    }
    const meshes = batchPieces(pieces, chunk);
    expect(meshes.length).toBeLessThanOrEqual(3 * chunks);
  });
});

describe("ice board terrain chunks", () => {
  it("cuts a grid into chunks with every triangle once and the whole grid's normals (no seams)", () => {
    const gx = 40, gz = 24;
    const geo = new THREE.PlaneGeometry(80, 48, gx, gz).rotateX(-Math.PI / 2);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(p.getX(i) * 0.3) * Math.cos(p.getZ(i) * 0.2));
    geo.computeVertexNormals();
    const parts = gridChunks(geo, gx, gz, 16);
    expect(parts.length).toBe(Math.ceil(gx / 16) * Math.ceil(gz / 16));
    expect(parts.reduce((s, c) => s + tris(c.geo), 0)).toBe(gx * gz * 2);
    // the vertex on the corner between chunks has the same place and normal in each
    const find = (g: THREE.BufferGeometry, x: number, z: number) => {
      const pp = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pp.count; i++) if (Math.abs(pp.getX(i) - x) < 1e-6 && Math.abs(pp.getZ(i) - z) < 1e-6) return i;
      return -1;
    };
    const x = -40 + 16 * 2, z = -24 + 16 * 2; // grid cell (16, 16) corner, in metres
    const a = parts[0].geo, b = parts[1 * Math.ceil(gx / 16) + 1].geo; // the chunks either side of that corner
    const ia = find(a, x, z), ib = find(b, x, z), io = find(geo, x, z);
    expect(ia).toBeGreaterThanOrEqual(0);
    expect(ib).toBeGreaterThanOrEqual(0);
    for (const k of [0, 1, 2]) {
      expect(a.attributes.normal.getComponent(ia, k)).toBeCloseTo(geo.attributes.normal.getComponent(io, k));
      expect(b.attributes.normal.getComponent(ib, k)).toBeCloseTo(geo.attributes.normal.getComponent(io, k));
    }
  });

  it("a layer is drawn only on chunks its mask shows", () => {
    const map = ["#####", "#._.#", "#####"];
    const m = surfaceMask(map, ["mirror"], 8);
    expect(maskAny(m, 5, 3, 8, 0, 0, 5, 3)).toBe(false);
    const ice = surfaceMask(map, ["ice"], 8);
    expect(maskAny(ice, 5, 3, 8, 0, 0, 2, 3)).toBe(true);
    expect(maskAny(ice, 5, 3, 8, 4.6, 0, 5, 3)).toBe(false);
  });
});

describe("ice board build time", () => {
  const map = boardMap(bigMap());

  it("surface masks: same as before (box blur), fast on a big map", () => {
    // the old blur, tap by tap
    const old = (m: string[], surfaces: string[], res: number) => {
      const W = m[0].length * res, H = m.length * res, r = Math.max(1, Math.round(res * 0.35));
      let a = new Float32Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a[y * W + x] = surfaces.includes(surfaceOf(m[Math.floor(y / res)][Math.floor(x / res)])) ? 1 : 0;
      const blur = (src: Float32Array, dx: number, dy: number) => {
        const out = new Float32Array(W * H);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          let s = 0, n = 0;
          for (let k = -r; k <= r; k++) { s += src[Math.min(H - 1, Math.max(0, y + k * dy)) * W + Math.min(W - 1, Math.max(0, x + k * dx))]; n++; }
          out[y * W + x] = s / n;
        }
        return out;
      };
      return blur(blur(blur(blur(a, 1, 0), 0, 1), 1, 0), 0, 1);
    };
    const small = map.slice(0, 20).map((r) => r.slice(0, 30));
    const mine = surfaceMask(small, ["ice", "packed"], 8), ref = old(small, ["ice", "packed"], 8);
    // (the masks are sharpened after the blur; compare where the old blur is clearly in or out)
    let worst = 0;
    for (let i = 0; i < ref.length; i++) if (ref[i] < 0.25 || ref[i] > 0.75) worst = Math.max(worst, Math.abs(mine[i] - (ref[i] > 0.5 ? 1 : 0)));
    expect(worst).toBeLessThan(0.05);
    const t0 = performance.now();
    surfaceMask(map, ["ice", "mirror", "fast", "black"], 8);
    expect(performance.now() - t0).toBeLessThan(1500); // 150 x 80 tiles, 768k texels
  });

  it("the heightfield sampler gives heightAt's heights, several times faster", () => {
    const h = heightSampler(map);
    for (let i = 0; i < 2000; i++) {
      const x = noise2(i, 1, 9) * map[0].length, z = noise2(i, 2, 9) * map.length;
      expect(h(x, z)).toBeCloseTo(heightAt(map, x, z), 9);
    }
    // a Polar-sized heightfield (4 vertices a tile, margin 1)
    const n = (map[0].length + 2) * 4 * (map.length + 2) * 4;
    const t0 = performance.now();
    for (let i = 0; i < n; i++) h((i % ((map[0].length + 2) * 4)) / 4 - 1, Math.floor(i / ((map[0].length + 2) * 4)) / 4 - 1);
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});

describe("ice board view culling", () => {
  it("monsters out of view (plus a margin for their shadows) aren't drawn", () => {
    expect(inView(10, 10, null)).toBe(true);
    expect(inView(10, 10, [0, 0, 20, 12])).toBe(true);
    expect(inView(30, 10, [0, 0, 20, 12])).toBe(false);
    expect(inView(24, 10, [0, 0, 20, 12])).toBe(true); // within the 6 m margin
  });

  it("the sun's shadow box covers the ground in view and is smaller than the old square", () => {
    const rect: [number, number, number, number] = [100, 40, 160, 74];
    const cx = 130, cz = 57, hw = 30, hd = 17;
    const sun = new THREE.Vector3(cx - 30, 45, cz + 24), target = new THREE.Vector3(cx, 0, cz);
    const b = shadowBox(sun, target, rect);
    const cam = new THREE.OrthographicCamera(b.left, b.right, b.top, b.bottom, 1, 160);
    cam.position.copy(sun);
    cam.lookAt(target);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    for (const x of [rect[0], rect[2]]) for (const z of [rect[1], rect[3]]) {
      const ndc = new THREE.Vector3(x, 0, z).project(cam);
      expect(Math.abs(ndc.x)).toBeLessThan(1);
      expect(Math.abs(ndc.y)).toBeLessThan(1);
    }
    const r = Math.max(hw, hd) * 1.3;
    expect((b.right - b.left) * (b.top - b.bottom)).toBeLessThan((2 * r) ** 2);
  });
});
