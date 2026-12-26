// Of Fire and Fang step 36b: torch light with buildings in the way on the page (cto LS-R1 to R4, R10 to R12): the twin of the
// server's fang_light.py over fangLight.fixture.json (squares of towns, written by test_fang_lightrule.py), the texture, and
// the pool shader that reads it. What the GPU makes of it: scripts/fang-light-bench.mjs --check.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync, readdirSync } from "node:fs";
import { LIGHT, POOL_GLSL, POOL_SLOTS, addPools, groundMaterial, makePools, torchShadows } from "../art/fangMaterials";
import { LIGHT_BLOCKERS, LightShadows, PER_FRAME, clearOf, discMeets, inReach, lightAt, lightBoxes, lightEntries, lightTable, type Box, type LightRow } from "./fangLight";
import fixture from "./fangLight.fixture.json";
import { buildingRows, type BuildingRow, type Kind } from "./fangVillage";

const squares = fixture.squares as unknown as { l: number[][]; b: Box[]; g: number[]; e: number[] }[], T = fixture.const.tile, H = T / 2;
const row = (kind: Kind, x: number, y: number, o: Partial<BuildingRow> = {}): BuildingRow => {
  const [w, d] = ({ storehouse: [6, 4], tower: [4, 4], forge: [4, 4], wall: [4, 2], gate: [4, 2] } as Record<string, number[]>)[kind] ?? [2, 2];
  return { bid: 1, kind, x0: x - w / 2, y0: y - d / 2, x1: x + w / 2, y1: y + d / 2, stone: false, stage: 3, hp: 100, solid: true, ...o };
};
const at = (lights: LightRow[], rows: BuildingRow[], x: number, y: number) => lightAt(lightEntries(lights, lightBoxes(rows)), x, y);

describe("the server's light rule on the page (LS-R4)", () => {
  it("the same constants and the same three kinds of building", () => {
    const { torch: _t, brazier: _b, blockers, tile: _q, ...c } = fixture.const, { soft: _s, cells: _c, cell: _w, ...mine } = LIGHT;
    expect(mine).toEqual(c); expect([...LIGHT_BLOCKERS].sort()).toEqual(blockers); expect(LIGHT.soft).toBeLessThanOrEqual(0.25);
  });
  it("lit and unlit equal at every spot of every town, light within 0.02", () => {
    let n = 0, dark = 0, edge = 0, wrong = 0, off = 0;
    for (const q of squares) {
      const e = lightEntries(q.l, q.b);
      const look = (x: number, y: number, want: number) => { const v = lightAt(e, x, y); n++; if (!want) dark++; if (v > 0 !== want > 0) wrong++; else off = Math.max(off, Math.abs(v - want)); };
      q.g.forEach((v, k) => look((k % T) + 0.5 - H, Math.floor(k / T) + 0.5 - H, v));
      for (let k = 0; k < q.e.length; k += 3) { look(q.e[k], q.e[k + 1], q.e[k + 2]); edge++; }
    }
    expect([n - edge, edge]).toEqual([squares.length * T * T, 6000]); expect(dark).toBeGreaterThan(2000);
    expect(wrong).toBe(0); expect(off).toBeLessThanOrEqual(0.02);
  });
  it("a torch within 7 m closes a shadow, a brazier within 12.7; a wall or a gate throws none", () => {
    const tower = [row("tower", 53, 50)], big = [50, 50, 18, 1];
    expect(at([big], tower, 56, 50)).toBe(0);
    for (const [r, near, far] of [[10, 6.9, 7.2], [18, 12.6, 12.9]]) { expect(at([big, [56, 50 + near, r, 1]], tower, 56, 50)).toBeGreaterThanOrEqual(0.7); expect(at([big, [56, 50 + far, r, 1]], tower, 56, 50)).toBe(0); }
    expect(at([big], [row("wall", 53, 50), row("gate", 53, 50)], 56, 50)).toBeGreaterThan(0.9);
    expect(lightBoxes([row("tower", 0, 0, { solid: false }), row("tower", 0, 0, { hp: 0 })])).toEqual([]);
    expect(lightBoxes(buildingRows([[1, 6, 0, 0, 4, 6, 0, 1, 5, 1, 0, 1, 0]]))).toEqual([[0, 0, 4, 6]]);
  });
});

describe("the texture (LS-R5, R10, R11)", () => {
  const lights = Array.from({ length: 32 }, (_, i) => [20 + (i % 8) * 8, 20 + Math.floor(i / 8) * 9, i % 8 ? 10 : 18, 1]);
  const rows = Array.from({ length: 15 }, (_, i) => row((["tower", "forge", "storehouse"] as Kind[])[i % 3], 25 + (i % 5) * 11, 24 + Math.floor(i / 5) * 12));
  it("a row a light, a ray and the next in a texel (128 KB), two rows a frame after the first static; what didn't change is not made again", () => {
    const s = new LightShadows(); expect(s.data.byteLength).toBe(131072); expect([s.texture.format, s.texture.type, s.texture.magFilter]).toEqual([THREE.RGBAFormat, THREE.HalfFloatType, THREE.NearestFilter]);
    s.set(lights, rows, true); const n = s.built, v = s.texture.version; expect(n).toBeGreaterThan(20);
    lights.forEach(([x, y, r], i) => { const near = inReach(x, y, r, lightBoxes(rows)), t = near.length ? lightTable(x, y, near) : null;
      if (t) for (const k of [0, 77, 300, 511]) { for (const c of [4 * (512 * i + k), 4 * (512 * i + ((k + 511) & 511)) + 2]) { const d = THREE.DataUtils.fromHalfFloat(s.data[c]); expect(Math.abs(d - t[2 * k])).toBeLessThanOrEqual(t[2 * k] > 50 ? 0.04 : 0.01); } } });
    s.set(lights, rows.map((r) => ({ ...r, hp: 40, stone: true }))); s.set(lights, [...rows, row("wall", 40, 40), row("gate", 44, 40)]); s.step(); expect([s.built, s.texture.version]).toEqual([n, v]);
    s.set(lights, rows.slice(1)); expect(s.built - n).toBeLessThanOrEqual(PER_FRAME); expect(s.texture.version).toBe(v + 1);
    for (let i = 0; i < 16; i++) s.step(); const f = new LightShadows(); f.set(lights, rows.slice(1), true); expect(s.data).toEqual(f.data); expect(s.cells).toEqual(f.cells);
  });
  it("a light out frees its slot, and only lights whose disc the picture meets are read", () => {
    const s = new LightShadows(), u = makePools(), put = (i: number, p: THREE.Vector4) => p.set(lights[i][0], 1, -lights[i][1], lights[i][2]);
    s.set(lights, rows, true); s.bind(u); expect([u.gPoolCut.value, u.gPoolCell.value]).toEqual([s.texture, s.cellTexture]);
    expect(s.place(u, null, put)).toBe(32);
    const view: Box = [20, 20, 30, 25], n = s.place(u, view, put); expect(n).toBe(lights.filter((l) => discMeets(l, view)).length); expect(n).toBeLessThan(12); expect(u.gPoolPos.value.filter((p) => p.w > 0)).toHaveLength(n);
    const built = s.built, rest = s.cells.map((v) => (v & ~1) >>> 0), out = lights.map((l, i) => (i ? l : [...l.slice(0, 3), 0]));
    s.set(out, rows); expect(s.place(u, null, put)).toBe(31); expect(u.gPoolPos.value[0].w).toBe(0); expect(s.built).toBe(built); expect(s.cells).toEqual(rest); // the others keep slot, row and shadow
    s.set(out.slice(1), rows); expect(s.built).toBe(built); s.place(u, null, (i, p) => p.set(i, 0, 0, 1)); expect(u.gPoolPos.value[5].x).toBe(4); // gone from the list: slot 5's light is number 4 now
    s.set(lights, rows); expect(s.built).toBe(built + 1); expect(s.place(u, null, put)).toBe(32); s.set(out, rows);
    expect(s.cells.some((v) => (v & 1) === 1)).toBe(false);
  });
  it("the squares name every light that reaches a spot and every one that may be cut there, and most ground needs no look", () => {
    const s = new LightShadows(), far = lights.map(([x, y, r, on]) => [x + 90, y - 40, r, on]), there = rows.map((r) => ({ ...r, x0: r.x0 + 90, x1: r.x1 + 90, y0: r.y0 - 40, y1: r.y1 - 40 })); s.set(far, there, true); // over the wrap, y below 0
    const boxes = lightBoxes(there), S = LIGHT.cell, C = LIGHT.cells; let missed = 0, uncut = 0, reach = 0, look = 0, extra = 0;
    far.forEach(([x, y, r], i) => { const near = inReach(x, y, r, boxes), tab = near.length ? lightTable(x, y, near) : null;
      for (let n = 0; n < 900; n++) { const a = n * 2.399963, d = 1.3 * r * Math.sqrt((n + 0.5) / 900), dx = d * Math.cos(a), dy = d * Math.sin(a), k = 2 * ((Math.floor((y + dy) / S) & (C - 1)) * C + (Math.floor((x + dx) / S) & (C - 1))), on = (s.cells[k] >>> i) & 1, cut = (s.cells[k + 1] >>> i) & 1;
        if (d > r) { extra += on; continue; } reach++; look += cut; if (!on) missed++; if (tab && !clearOf(tab, dx, dy, d + LIGHT.soft / 2) && !cut) uncut++; } });
    expect([missed, uncut]).toEqual([0, 0]); console.log(`LS squares: a look for ${(100 * look / reach).toFixed(0)} % of the lights' ground`); expect(look / reach).toBeLessThan(0.75); expect(extra).toBeLessThan(0.3 * reach);
  });
  it("a table costs <= 0.1 ms (the fastest of 40), and a frame makes two", () => {
    const boxes = lightBoxes(rows), out = new Float32Array(1024); let best = Infinity, worst = 0;
    for (const [x, y, r] of lights) { const near = inReach(x, y, r, boxes); let b = Infinity; for (let k = 0; k < 40; k++) { const t = performance.now(); lightTable(x, y, near, out); b = Math.min(b, performance.now() - t); } best = Math.min(best, b); worst = Math.max(worst, b); }
    const all = new LightShadows(); let row = Infinity; for (let k = 0; k < 40; k++) { const moved = lights.map((l) => [l[0] + k / 100, ...l.slice(1)]); const t = performance.now(); all.set(moved, rows, true); row = Math.min(row, (performance.now() - t) / 32); }
    console.log(`LS a light's table, squares and row of the texture: ${row.toFixed(3)} ms`); expect(row).toBeLessThanOrEqual(0.25);
    console.log(`LS table: ${best.toFixed(3)} to ${worst.toFixed(3)} ms`); expect(worst).toBeLessThanOrEqual(0.1); expect(PER_FRAME).toBe(2);
  });
});

describe("the one pool shader (LS-R10, R12)", () => {
  const compiled = (m: THREE.Material) => { const lib = THREE.ShaderLib.physical, sh = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as any; m.onBeforeCompile(sh, undefined as any); return sh; };
  it("reads the server's constants, one look a square and one a pool that something may cut, and no light that isn't near", () => {
    for (const s of ["max(cell.x + 0.050, cell.y - 0.300)", "c.x - 0.700", `gPoolPos[${POOL_SLOTS}]`, "if (here.x == 0u) break;", "1.0 - 0.600 * d2 / r2", "& 511"]) expect(POOL_GLSL).toContain(s);
    expect(POOL_GLSL.match(/texelFetch\(/g)).toHaveLength(2); expect(POOL_GLSL).toContain((512 / (2 * Math.PI)).toFixed(5));
  });
  it("a match's shader has none of it: only a material switched on compiles it, and off again it is as before", () => {
    const parts = POOL_GLSL.split(/^#(?:ifdef FANG_LS|else|endif)$/m), live = parts[0] + parts[2] + parts[3] + parts[5] + parts[7] + parts[8]; expect(parts).toHaveLength(9);
    expect(live).not.toMatch(/gPoolCell|gPoolCut|fangPass|fangRule|fangMost/); expect(live).toContain("uniform vec4 gPoolPos[24]"); expect(live).toContain("i < 24;"); expect(live.match(/vec3 fangPoolLight/g)).toHaveLength(1);
    const g = groundMaterial({ get: () => new THREE.Texture() } as any), b = addPools(new THREE.MeshStandardMaterial(), makePools()) as THREE.MeshStandardMaterial, none = new THREE.MeshStandardMaterial();
    for (const m of [g, b, none] as THREE.MeshStandardMaterial[]) { const was = { ...m.defines }, v = m.version; expect(was).not.toHaveProperty("FANG_LS"); torchShadows(m, true); torchShadows(m, true); expect("FANG_LS" in m.defines!).toBe(m !== none); expect(m.version - v).toBe(m === none ? 0 : 1); torchShadows(m, false); expect(m.defines).toEqual(was); }
    const src = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8") + readFileSync(new URL("./fang.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/gPoolCell|gPoolCut|torchShadows|fangLight"/); // step 39 turns it on
  });
  it("only the pools' own light is cut: night vision's floor and the ground's come after it", () => {
    const f = compiled(groundMaterial({ get: () => new THREE.Texture() } as any)).fragmentShader as string;
    expect(f.indexOf("gShadeFloor - fangHave")).toBeGreaterThan(f.indexOf("fangPoolLight(vFangWp)")); expect(POOL_GLSL).not.toMatch(/gShadeFloor|NvFloor/);
  });
  it("the tables' towns stay with the tests: only they and the light bench name the fixture, and nothing imports the bench", () => {
    const root = new URL("../../", import.meta.url), names = (readdirSync(new URL("src/", root), { recursive: true }) as string[]).map((f) => `src/${f}`).concat((readdirSync(new URL("scripts/", root), { recursive: true }) as string[]).map((f) => `scripts/${f}`)).filter((f) => /\.(ts|tsx|js|mjs|cjs|html)$/.test(f));
    const says = (what: string) => names.filter((f) => (readFileSync(new URL(f, root), "utf8") as string).split("\n").some((l) => l.includes(what) && !/^\s*(\/\/|\/?\*)/.test(l))).sort();
    expect(names.length).toBeGreaterThan(100); expect(says("fangLight.fixture")).toEqual(["scripts/fang-light-bench.mjs", "src/games/fangLight.test.ts"]); expect(says("fangLightBench")).toEqual(["scripts/fang-light-bench.mjs", "src/games/fangLight.test.ts"]);
  });
  it("the ground's samplers fit: 16 with the shadow map", () => {
    const of = (f: string) => [...f.matchAll(/uniform (?:\w+ )?u?sampler2D ([^;]+);/g)].flatMap((m) => m[1].split(",").map((n) => n.trim()));
    const lib = new Set(of(THREE.ShaderLib.physical.fragmentShader)), own = of(compiled(groundMaterial({ get: () => new THREE.Texture() } as any)).fragmentShader).filter((n) => !lib.has(n)); // three's are behind defines the ground doesn't set
    const m = new THREE.MeshStandardMaterial(); addPools(m, makePools()); expect(compiled(m).fragmentShader).toContain("sampler2D gPoolCut");
    console.log(`LS samplers on the ground: ${own.length} (${own.join(" ")}) + the shadow map`); expect(own).toContain("gPoolCut"); expect(own).toContain("gPoolCell"); expect(own.length + 1).toBeLessThanOrEqual(16);
  });
});
