// Of Fire and Fang step 36b: torch light with buildings in the way on the page (cto LS-R1 to R4, R10 to R12): the twin of the
// server's fang_light.py over fangLight.fixture.json (squares of towns, written by test_fang_lightrule.py), the texture, and
// the pool shader that reads it. What the GPU makes of it: scripts/fang-light-bench.mjs --check.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync, readdirSync } from "node:fs";
import { CUT_FILL, LIGHT, LIGHT_EVEN, OWN, OWN_KIND, POOL_CAP, POOL_GLSL, POOL_SLOTS, addPools, groundMaterial, makePools, poolFlicker, torchShadows } from "../art/fangMaterials";
import { CULL_PER_FRAME, LIGHT_BLOCKERS, LightShadows, PER_FRAME, clearOf, discMeets, inReach, lightAt, lightBoxes, lightEntries, lightTable, lightsKey, type Box, type LightRow } from "./fangLight";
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

/** The GLSL a compiler sees with these switches. */
const seen = (glsl: string, ...defs: string[]) => {
  const on = [true], out: string[] = [];
  for (const l of glsl.split("\n")) { const m = /^\s*#ifdef (\w+)/.exec(l);
    if (m) on.push(on[on.length - 1] && defs.includes(m[1])); else if (/^\s*#else/.test(l)) on[on.length - 1] = on[on.length - 2] && !on[on.length - 1]; else if (/^\s*#endif/.test(l)) on.pop(); else if (on[on.length - 1]) out.push(l); }
  expect(on).toEqual([true]); return out.join("\n");
};

describe("lights left out of a square (the cto's stress case)", () => {
  /** The tables' maker over made-up lights and boxes, its gains told as the scene tells them. */
  const made = (l: LightRow[], b: Box[], gain: (i: number) => number) => { const s = new LightShadows() as any; s.lights = l; s.from = l.map((_, i) => i); s.boxes = b; s.todo = l.map((_, i) => i); s.whole = true; s.step(POOL_SLOTS); s.place(makePools(), null, (i: number, p: THREE.Vector4, k: THREE.Vector2) => { p.set(l[i][0], 0, -l[i][1], l[i][2]); k.set(gain(i), 0); }); return s as LightShadows; };
  const bits = (s: LightShadows, x: number, y: number) => s.cells[4 * ((Math.floor(y / LIGHT.cell) & (LIGHT.cells - 1)) * LIGHT.cells + (Math.floor(x / LIGHT.cell) & (LIGHT.cells - 1)))];
  const packed = Array.from({ length: 27 }, (_, i) => [-14 + (i % 9) * 3.5, [-6.5, 2, 6.5][Math.floor(i / 9)], 18, 1]), town: Box[] = [[-3, -4.5, 3, -0.5], [5.5, -4, 8.5, -1], [-8.75, -4.25, -5.25, -0.75], [-13.5, -4, -10.5, -1]];
  it("the light by the rule is the same with them and without them, in every town and in one packed with braziers", () => {
    let spots = 0, off = 0, left = 0, all = 0;
    for (const q of [...squares.map((s) => ({ l: s.l, b: s.b, w: H })), { l: packed, b: town, w: 24 }]) {
      const e = lightEntries(q.l, q.b), s = made(q.l, q.b, () => 1);
      for (let x = 0.13 - q.w; x < q.w; x += 0.37) for (let y = 0.11 - q.w; y < q.w; y += 0.41) { const m = bits(s, x, y); spots++; if (lightAt(e, x, y) !== lightAt(e.filter((_, i) => (m >>> i) & 1), x, y)) off++;
        q.l.forEach((l, i) => { if (Math.hypot(x - l[0], y - l[1]) < l[2]) { all++; if (!((m >>> i) & 1)) left++; } }); }
    }
    console.log(`LS squares: ${(100 * left / all).toFixed(0)} % of the lights left out over ${spots} spots`); expect(off).toBe(0); expect(left).toBeGreaterThan(0.2 * all);
  });
  it("a dimmer light or one not known yet leaves no other out, and one that comes, goes or dims is counted again", () => {
    const two = [[0, 0, 18, 1], [9, 0, 18, 1]], both = (s: LightShadows) => bits(s, 1, 1);
    expect(both(made(two, [], () => 1))).toBe(1); expect(both(made(two, [], (i) => [0.5, 1][i]))).toBe(3); expect(both(made(two, [], () => 0))).toBe(3);
    expect(both(made(two, [[-1.5, 1, 1.5, 4]], () => 1))).toBe(3); // the near one may be cut there
    const s = made(two, [], () => 1), put = (g: number) => (_: number, p: THREE.Vector4, k: THREE.Vector2) => { p.set(0, 0, 0, 1); k.set(g, 0); }, v = s.cellTexture.version, u = makePools();
    s.place(u, null, put(1)); expect(s.cellTexture.version).toBe(v); s.set(two, []); const frames = () => { for (let k = 0; k < 40; k++) { s.step(); s.place(u, null, put(1)); } }; s.place(u, null, put(1)); expect(both(s)).toBe(3); frames(); expect(both(s)).toBe(1); s.set([[0, 0, 18, 0], two[1]], []); expect(both(s)).toBe(2);
  });
  /** The stress case: 32 lights 5 to 6 m apart, most of them braziers, and 15 buildings. */
  const LIT: LightRow[] = Array.from({ length: 32 }, (_, i) => [483 + (i % 8) * 5, 491.5 + Math.floor(i / 8) * 6, i % 5 < 3 ? 18 : 10, 1]), KIN = ["tower", "forge", "storehouse"] as const;
  const TOWN = Array.from({ length: 15 }, (_, i) => row(KIN[i % 3], 484 + (i % 5) * 8, 494 + Math.floor(i / 5) * 6)), putLit = (i: number, p: THREE.Vector4, k: THREE.Vector2) => { p.set(LIT[i][0], 1, -LIT[i][1], LIT[i][2]); k.set(1, i); };
  it("a frame looks at 96 squares at most, and half-way the light by the rule is the same", () => {
    const s = new LightShadows(), u = makePools(), p = s as any; s.set(LIT.map((l) => [...l.slice(0, 3), 0]), TOWN, true); s.place(u, null, putLit); s.set(LIT, TOWN); let last = 0, frames = 0, off = 0, spots = 0, left = 0;
    for (let k = 0; k < 17; k++) s.step(); p.tabled = false; const e = lightEntries(LIT, lightBoxes(TOWN)); // every table made: what the shader reads is all there
    for (; frames < 60 && (!frames || p.waits); frames++) {
      const was = s.cells.slice(); s.place(u, null, putLit); if (frames) expect(last - p.waits).toBe(Math.min(CULL_PER_FRAME, last)); last = p.waits;
      if (frames) { let n = 0; for (let q = 0; q < was.length; q += 4) if (was[q] !== s.cells[q] || was[q + 1] !== s.cells[q + 1] || was[q + 3] !== s.cells[q + 3]) n++; expect(n).toBeLessThanOrEqual(CULL_PER_FRAME); }
      if (frames % 4 === 1) for (let x = 470.1; x < 532; x += 1.37) for (let y = 478.2; y < 522; y += 1.41) { const m = bits(s, x, y); spots++; if (m !== (p.near[2 * ((Math.floor(y) & 127) * 128 + (Math.floor(x) & 127))] | 0) >>> 0) left++; if (lightAt(e, x, y) !== lightAt(e.filter((_, i) => (m >>> p.lights.indexOf(LIT[i])) & 1), x, y)) off++; }
    }
    expect(CULL_PER_FRAME).toBe(96); expect(p.waits).toBe(0); expect(frames).toBeGreaterThan(10); expect(off).toBe(0); expect(left).toBeGreaterThan(0.2 * spots);
  });
  it("a square's 'may be cut' is never one too few, wherever light and boxes stand; a light that comes doesn't send done squares back", () => {
    let seed = 7, cut = 0, missed = 0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let t = 0; t < 40; t++) {
      const l: LightRow = [t % 4 ? rnd() * 300 : Math.floor(rnd() * 300), t % 3 ? rnd() * 300 : Math.floor(rnd() * 300), t % 2 ? 18 : 10, 1], b: Box[] = Array.from({ length: 6 }, () => { const x = l[0] + (rnd() - 0.5) * 30, y = l[1] + (rnd() - 0.5) * 30; return [x, y, x + 3 + rnd() * 3, y + 3]; });
      const s = made([l], b, () => 1), [e] = lightEntries([l], b);
      for (let n = 0; n < 4000; n++) { const dx = (rnd() - 0.5) * 2 * l[2], dy = (rnd() - 0.5) * 2 * l[2], d = Math.hypot(dx, dy); if (d >= l[2] || !e.tab || clearOf(e.tab, dx, dy, d)) continue;
        cut++; const q = 4 * ((Math.floor(l[1] + dy) & 127) * 128 + (Math.floor(l[0] + dx) & 127)); if (!(s.cells[q] & 1) || !(s.cells[q + 1] & 1)) missed++; }
    }
    expect(cut).toBeGreaterThan(5000); expect(missed).toBe(0);
    const two = [[0, 0, 18, 1], [9, 0, 18, 1]], all = [...two, [23, 0, 10, 1]], s = made(two, [], () => 1) as any, u = makePools(), put = (i: number, p: THREE.Vector4, k: THREE.Vector2) => { p.set(all[i][0], 0, 0, all[i][2]); k.set(1, 0); };
    s.rows[0].spot = "0,0,18"; s.rows[1].spot = "9,0,18"; expect(s.waits).toBe(0); s.set(all, []); const w = s.waits; expect(w).toBeGreaterThan(20); s.tabled = true; s.place(u, null, put); expect(s.waits).toBe(w); // its gain is news to no square: all of its own wait already
  });
  it("a frame costs <= 0.5 ms at dusk and when a building comes (the fastest of 40, or of up to 400 on a busy machine)", () => {
    const u = makePools(), best: number[][] = [[], []], more = [...TOWN, row("tower", 500, 512)], took = (k: number, f: number, go: () => void) => { const t = performance.now(); go(); best[k][f] = Math.min(best[k][f] ?? Infinity, performance.now() - t); };
    for (let run = 0; run < 40 || (run < 400 && Math.max(...best.flat()) > 0.5); run++) {
      const s = new LightShadows(), frame = () => { s.step(); s.place(u, null, putLit); }; s.set(LIT.map((l) => [...l.slice(0, 3), 0]), TOWN, true); frame();
      [TOWN, more].forEach((town, k) => { took(k, 0, () => { s.set(LIT, town); frame(); }); for (let f = 1; f < 50; f++) took(k, f, frame); });
    }
    console.log(`LS a frame: ${best.map((b, k) => `${["at dusk", "a building comes"][k]} ${b[0].toFixed(2)} ms, then at most ${Math.max(...b.slice(1)).toFixed(2)}`).join("; ")}`); expect(Math.max(...best.flat())).toBeLessThanOrEqual(0.5);
  });
});

describe("a building in its own shadow, and the ground under a watchtower (drawing only)", () => {
  const rows = [row("storehouse", 11, 11), row("forge", 31, 30), { ...row("storehouse", 40, -51), x0: 38, x1: 42, y0: -54, y1: -48 }, row("tower", 21, 11), row("tower", 60, 60, { hp: 0 }), row("wall", 70, 70)];
  const name = (s: LightShadows, x: number, y: number) => { const v = s.cells[4 * ((Math.floor(y) & 127) * 128 + (Math.floor(x) & 127)) + 2]; return [v & 3, ((v >> 2) & 255) / 10, ((v >> 10) & 255) / 10]; };
  it("a building finds its own box by its middle, wherever in the square that is; walls, rubble and what is gone have none", () => {
    const s = new LightShadows(); s.set([], rows);
    for (const d of [-0.4, 0.4]) { expect(name(s, 11 + d, 11 - d)).toEqual([OWN_KIND.storehouse, 6, 4]); expect(name(s, 31 + d, 30 + d)).toEqual([OWN_KIND.forge, 3.5, 3.5]); expect(name(s, 40 + d, -51 + d)).toEqual([OWN_KIND.storehouse, 4, 6]); expect(name(s, 21, 11 + d)).toEqual([OWN_KIND.tower, 3, 3]); }
    expect([name(s, 60, 60)[0], name(s, 70, 70)[0]]).toEqual([0, 0]); s.set([], rows.slice(1)); expect(name(s, 11, 11)[0]).toBe(0);
  });
  it("only a watchtower's ray is marked, and nothing outside a box changes: the drawn ground is the rule's", () => {
    const s = new LightShadows(), lights = [[11, 18, 18, 1], [21, 16, 18, 1]], b = lightBoxes(rows); s.set(lights, rows, true); let marked = 0, under = 0;
    lights.forEach(([x, y, r], i) => { const tab = lightTable(x, y, inReach(x, y, r, b)); for (let k = 0; k < LIGHT.bins; k++) {
      const near = tab[2 * k], exit = tab[2 * k + 1], v = THREE.DataUtils.fromHalfFloat(s.data[4 * (512 * i + k) + 1]), a = (k * 2 * Math.PI) / 512, m = (near + exit) / 2, tower = near < 50 && b.some((q) => q[2] - q[0] === 3 && Math.abs(x + m * Math.cos(a) - q[0] - 1.5) < 1.5 && Math.abs(y + m * Math.sin(a) - q[1] - 1.5) < 1.5);
      expect(v < 0).toBe(tower); expect(Math.abs(Math.abs(v) - exit)).toBeLessThan(0.05); if (!tower) continue; marked++;
      const lit = Math.max(near + LIGHT.face, Math.min(near + OWN.under, exit - LIGHT.skin)), rule = Math.max(near + LIGHT.face, exit - LIGHT.skin);
      for (let d = 0.02; d < r; d += 0.05) if (d < near || d > exit) expect(d <= lit).toBe(d <= rule); else if (d > lit && d < rule) under++; } });
    expect(marked).toBeGreaterThan(20); expect(under).toBeGreaterThan(100);
  });
  it("the ground alone has the shorter line, a building its own drawing and fill, its roof no cut of its own; people have the rule", () => {
    const sh = (m: THREE.Material) => { const lib = THREE.ShaderLib.physical, q = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as any; m.onBeforeCompile(q, undefined as any); return q; }, cast = () => { const u = makePools(); torchShadows(u, true); return u; };
    const gm = groundMaterial({ get: () => new THREE.Texture() } as any); torchShadows(gm.userData.pools, true); const g = sh(gm), who = sh(addPools(new THREE.MeshStandardMaterial(), cast())), b = sh(addPools(new THREE.MeshStandardMaterial(), cast(), [2.6, 3.78, 0.5]));
    expect(g.fragmentShader).toMatch(/^#define FANG_GROUND\n#define FANG_LS\n/); expect(b.fragmentShader).toMatch(/^#define FANG_BUILDING\n#define FANG_LS\n/); expect(who.fragmentShader).not.toMatch(/#define FANG_[^L]/); for (const q of [g, who, b]) expect(q.fragmentShader).toContain("#define FANG_LS\n"); expect(b.vertexShader).toMatch(/^#define FANG_LS\n/); for (const q of [g, who, b]) expect(q.vertexShader + q.fragmentShader).not.toMatch(/false\s*\n|undefined/);
    expect(b.vertexShader).toContain("vFangLocal = transformed"); for (const q of [g, who]) { expect(q.vertexShader).not.toContain("vFangLocal"); expect(q.fragmentShader).not.toContain("directDiffuse += fangCut"); }
    const plain = seen(POOL_GLSL, "FANG_LS"), ground = seen(POOL_GLSL, "FANG_LS", "FANG_GROUND"), house = seen(POOL_GLSL, "FANG_LS", "FANG_BUILDING"), roof = seen(POOL_GLSL, "FANG_LS", "FANG_BUILDING", "FANG_ROOF");
    expect(ground).toContain("min(cell.x + 1.000, inside)"); for (const q of [plain, house]) expect(q).not.toContain("min(cell.x + 1.000"); expect(plain).not.toMatch(/fangOwn|fangCut/); expect(house).toContain("fangCut = smoothstep("); expect(roof).toMatch(/float fangOwn\([^)]*\) \{\n  return 1\.0;\n\}/);
    expect(house).toContain("at.x > 1.800 ? vec2(1.600, 99.0)"); expect(OWN.lean).toBeLessThan(1.85); // the logs of its end wall lie at 1.85 to 2.15: one rule for all of them, or they come out striped
    expect(CUT_FILL[1]).toBeLessThanOrEqual(0.05);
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
    s.set(lights, rows.map((r) => ({ ...r, hp: 40, stone: true }))); s.set(lights, [...rows, row("wall", 40, 40), row("gate", 44, 40)]); s.step(); s.step(); expect([s.built, s.texture.version]).toEqual([n, v]);
    s.set(lights, rows.slice(1)); s.step(); expect(s.built).toBe(n); s.step(); expect(s.built - n).toBeLessThanOrEqual(PER_FRAME); expect(s.texture.version).toBe(v + 1);
    for (let i = 0; i < 16; i++) s.step(); const f = new LightShadows(); f.set(lights, rows.slice(1), true); expect(s.data).toEqual(f.data); expect(s.cells).toEqual(f.cells);
  });
  it("a light out frees its slot, and only lights whose disc the picture meets are read", () => {
    const s = new LightShadows(), u = makePools(), put = (i: number, p: THREE.Vector4) => p.set(lights[i][0], 1, -lights[i][1], lights[i][2]);
    s.set(lights, rows, true); s.bind(u); expect([u.gPoolCut.value, u.gPoolCell.value]).toEqual([s.texture, s.cellTexture]);
    expect(s.place(u, null, put)).toBe(32);
    const w = makePools(), o = new LightShadows(); o.set(lights, rows, true); w.gPoolTime.value = 3.21; o.place(w, null, (i, p, k) => { put(i, p); k.set(0.8, i); }); expect([w.gPoolPos.value[5].y, 1 + 0.03 * Math.sin(2 * Math.PI * 0.7 * 3.21) + w.gPoolK.value[5].y]).toEqual([0.8, poolFlicker(3.21, 5)]); // the live pools' own flicker
    const view: Box = [20, 20, 30, 25], n = s.place(u, view, put); expect(n).toBe(lights.filter((l) => discMeets(l, view)).length); expect(n).toBeLessThan(12); expect(u.gPoolPos.value.filter((p) => p.w > 0)).toHaveLength(n);
    const built = s.built, plain = () => s.cells.map((v, q) => (q % 4 === 3 ? 0 : v)), rest = plain().map((v, q) => (q % 4 < 2 ? v & ~1 : v) >>> 0), out = lights.map((l, i) => (i ? l : [...l.slice(0, 3), 0]));
    s.set(out, rows); expect(s.place(u, null, put)).toBe(31); expect(u.gPoolPos.value[0].w).toBe(0); expect(s.built).toBe(built); expect(plain()).toEqual(rest); // the others keep slot, row and shadow
    s.set(out.slice(1), rows); expect(s.built).toBe(built); s.place(u, null, (i, p) => p.set(i, 0, 0, 1)); expect(u.gPoolPos.value[5].x).toBe(4); // gone from the list: slot 5's light is number 4 now
    s.set(lights, rows); s.step(); s.step(); expect(s.built).toBe(built + 1); expect(s.place(u, null, put)).toBe(32); s.set(out, rows);
    expect(s.cells.some((v, q) => (v & 1) === 1 && q % 4 < 2)).toBe(false);
  });
  it("the squares name every light that reaches a spot and every one that may be cut there, and most ground needs no look", () => {
    const s = new LightShadows(), far = lights.map(([x, y, r, on]) => [x + 90, y - 40, r, on]), there = rows.map((r) => ({ ...r, x0: r.x0 + 90, x1: r.x1 + 90, y0: r.y0 - 40, y1: r.y1 - 40 })); s.set(far, there, true); // over the wrap, y below 0
    const boxes = lightBoxes(there), S = LIGHT.cell, C = LIGHT.cells; let missed = 0, uncut = 0, reach = 0, look = 0, extra = 0;
    far.forEach(([x, y, r], i) => { const near = inReach(x, y, r, boxes), tab = near.length ? lightTable(x, y, near) : null;
      for (let n = 0; n < 900; n++) { const a = n * 2.399963, d = 1.3 * r * Math.sqrt((n + 0.5) / 900), dx = d * Math.cos(a), dy = d * Math.sin(a), k = 4 * ((Math.floor((y + dy) / S) & (C - 1)) * C + (Math.floor((x + dx) / S) & (C - 1))), on = (s.cells[k] >>> i) & 1, cut = (s.cells[k + 1] >>> i) & 1;
        if (d > r) { extra += on; continue; } reach++; look += cut; if (!on) missed++; if (tab && !clearOf(tab, dx, dy, d + LIGHT.soft / 2) && !cut) uncut++; } });
    expect([missed, uncut]).toEqual([0, 0]); console.log(`LS squares: a look for ${(100 * look / reach).toFixed(0)} % of the lights' ground`); expect(look / reach).toBeLessThan(0.75); expect(extra).toBeLessThan(0.3 * reach);
  });
  it("told of a change every frame it still makes every table: 32 lights within 40 frames (cto, LS-R10)", () => {
    const s = new LightShadows(), u = makePools(), f = new LightShadows(); f.set(lights, rows, true); s.set([], rows, true);
    for (let k = 0; k < 40; k++) { s.set(lights, rows); s.step(); s.place(u, null, (i, p, q) => { p.set(lights[i][0], 1, -lights[i][1], lights[i][2]); q.set(1, i); }); }
    expect(s.data).toEqual(f.data); expect(s.built).toBe(f.built);
    const one = new LightShadows(); one.set(lights, rows); one.step(); expect(one.built).toBe(0); one.step(); expect(one.built).toBeGreaterThan(0); // alone, a change has its frame to itself
  });
  it("only a light that comes, goes or moves, and a building that stops light, is a change; both textures are there from the start", () => {
    const key = lightsKey(lights, rows), hurt = rows.map((r) => ({ ...r, hp: 40, stone: true }));
    expect(lightsKey(lights, hurt)).toBe(key); expect(lightsKey(lights, [...rows, row("wall", 40, 40), row("gate", 44, 40), row("tower", 90, 90, { hp: 0 }), row("forge", 80, 90, { solid: false })])).toBe(key); expect(lightsKey(lights, [...rows].reverse())).toBe(key);
    for (const [l, r] of [[lights.slice(1), rows], [lights, rows.slice(1)], [lights, rows.map((q, i) => (i ? q : { ...q, hp: 0 }))], [lights, [...rows, row("forge", 80, 90)]]] as const) expect(lightsKey(l, r)).not.toBe(key);
    const s = new LightShadows(); expect(s.texture.version).toBeGreaterThan(0); expect(s.cellTexture.version).toBeGreaterThan(0); // a whole-number texture that is missing stops the whole draw
  });
  it("`hides` is the drawn rule: in reach of a light, and lit by none; before a table is made it cuts nothing", () => {
    const s = new LightShadows(), all = lightEntries(lights, lightBoxes(rows)); s.set(lights, rows, true); let dark = 0;
    for (let x = -10; x < 40; x += 0.35) for (let y = -10; y < 40; y += 0.35) {
      const near = lights.some((l) => l[3] !== 0 && Math.hypot(x - l[0], y - l[1]) <= l[2]), want = near && lightAt(all, x, y) === 0;
      expect(s.hides(x, y)).toBe(want); if (want) dark++;
    }
    expect(dark).toBeGreaterThan(10);
    const late = new LightShadows(), open = new LightShadows(); late.set(lights, rows); open.set(lights, [], true);
    for (let x = -10; x < 40; x += 2.1) for (let y = -10; y < 40; y += 2.1) { expect(late.hides(x, y)).toBe(false); expect(open.hides(x, y)).toBe(false); }
  });
  it("`cuts` is the light's own table: a building between it and the spot; a light it doesn't know cuts nothing", () => {
    const s = new LightShadows(); s.set(lights, rows, true); let cut = 0;
    for (const e of lightEntries(lights, lightBoxes(rows))) for (let x = -10; x < 40; x += 1.3) for (let y = -10; y < 40; y += 1.3) {
      const want = !!e.tab && !clearOf(e.tab, x - e.x, y - e.y, Math.hypot(x - e.x, y - e.y)); expect(s.cuts(e.x, e.y, x, y)).toBe(want); if (want) cut++;
    }
    expect(cut).toBeGreaterThan(10); expect(s.cuts(500, 500, 501, 500)).toBe(false);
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
    for (const s of ["max(cell.x + 0.050, inside)", "abs(cell.y) - 0.300", "c.x - 0.700", `gPoolPos[${POOL_SLOTS}]`, "if (here.x == 0u) break;", "1.0 - 0.600 * d2 / r2", "& 511"]) expect(POOL_GLSL).toContain(s);
    expect(seen(POOL_GLSL, "FANG_LS").match(/texelFetch\(/g)).toHaveLength(2); expect(POOL_GLSL).toContain((512 / (2 * Math.PI)).toFixed(5));
  });
  it("no light drops out where a stronger one is cut, and each fades on its own shadow's edge (the arc beside a tower; the picture: scripts/fang-light-bench.mjs --steps)", () => {
    const f = seen(POOL_GLSL, "FANG_LS"), loop = f.slice(f.indexOf("for (int n = 0;"), f.indexOf("if (cut.x > 0.0) {"));
    expect(loop.match(/continue;/g)).toHaveLength(3); expect(loop).not.toMatch(/p < min\(cut\.x/); // out of reach, or no brighter than a clear one that is stronger
    expect(loop).toContain("best = max(best, pass * v);"); expect(loop).toContain(`fangPool(i, x, p, slow), ${POOL_CAP.toFixed(3)})`); // a brazier's foot is over the cap: capped before its edge
    // `less`: a cut light this much under a clear one is still in the border's soft line, whatever the two are
    let most = 0; for (const [a, b] of [[10, 10], [10, 18], [18, 18]]) { const slope = (r: number, p: number) => (2 * LIGHT.fall * Math.sqrt((1 - p) / LIGHT.fall)) / r; most = Math.max(most, ((slope(a, 0.4) + slope(b, 0.4)) * LIGHT.soft) / 2); }
    expect(LIGHT_EVEN).toBeGreaterThanOrEqual(most); expect(LIGHT_EVEN).toBeLessThan(0.05);
  });
  it("a match has it from its first shader on, clones too; pools without it compile none of it", () => {
    const live = seen(POOL_GLSL, "FANG_BUILDING", "FANG_GROUND");
    expect(live).not.toMatch(/gPoolCell|gPoolCut|fangPass|fangRule|fangOwn|fangCut|vFangBox/); expect(live).toContain("uniform vec4 gPoolPos[24]"); expect(live).toContain("i < 24;"); expect(live.match(/vec3 fangPoolLight/g)).toHaveLength(1);
    const ground = () => groundMaterial({ get: () => new THREE.Texture() } as any), g = ground(), off = compiled(g).fragmentShader as string, key = g.customProgramCacheKey();
    expect(off).not.toContain("#define FANG_LS"); expect(torchShadows(g.userData.pools, true)).toBe(true); expect(torchShadows(g.userData.pools, true)).toBe(false); expect(compiled(g).fragmentShader).toContain("#define FANG_LS\n"); expect(g.customProgramCacheKey()).not.toBe(key);
    const m = addPools(new THREE.MeshStandardMaterial(), g.userData.pools), c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; // as the scene copies them
    expect(compiled(c).fragmentShader).toContain("#define FANG_LS\n"); expect(c.customProgramCacheKey()).toMatch(/\|ls$/); expect(compiled(ground()).fragmentShader).toBe(off); // another page's ground
    torchShadows(g.userData.pools, false); expect(compiled(g).fragmentShader).toBe(off); expect(g.customProgramCacheKey()).toBe(key);
    const src = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8") as string, made = src.indexOf("torchShadows(mat.userData.pools, true)"); expect(made).toBeGreaterThan(0);
    expect(src.indexOf("this.buildGround();")).toBeLessThan(src.indexOf("this.buildNests();")); expect(src.indexOf("this.buildGround();")).toBeLessThan(src.indexOf("buildingPools(this.kit.mats"));
    expect(readFileSync(new URL("./fang.ts", import.meta.url), "utf8")).toContain("!!stat.torch_shadows"); // an older server: no building in the way (LS-R19)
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
