// Art brief 15 (art-director 2026-12-20, ac89d931): the storehouse drew as a black box until its textures arrived,
// its roof read as a hole in the lit ground at dusk, and buildings were the only thing a torch pool left unlit.
// Fix 1: every texture stands in as its file's mean colour (normals flat) from the first frame; fix 2: the roof's mean
// albedo 0.09-0.12 linear, still darker than the planks; fix 3: the torch pools on the building materials, fading to
// half above the flame's height. No new draw calls or lights (the rig and batches are unchanged).
import * as THREE from "three";
import { beforeAll, describe, expect, it } from "vitest";
import { BUILDING_POOL_FADE, ROOF_LIFT, buildingMaterials, buildingPools } from "./fangBuildings";
import { FLAT_NORMAL, TEX_MEAN, TexCache, addPools, makePools, poolBrightness, poolFadeAt, poolLight, texPlaceholder } from "./fangMaterials";

let fs: any;
beforeAll(async () => {
  // @ts-ignore: @types/node isn't in every frontend; vitest runs in node
  fs = await import("node:fs");
});
const TEX_DIR = new URL("../../public/art-textures/fang/", import.meta.url);
const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const rgbLin = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)]; };
const lum = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** The roof shader's maths on one colour: the fleck squeeze, then ROOF_LIFT, then the material tint. */
const roofOf = (c: number[], tint = rgbLin("#c9c0b4")) => c.map((v, i) => ROOF_LIFT * Math.min(v, 0.07 + 0.25 * Math.max(v - 0.07, 0)) * tint[i]);

/** A loader that holds every request until the test lets it land. */
function heldLoader() {
  const waiting: { url: string; land: (img: any) => void; fail: () => void }[] = [];
  return { waiting, load: (url: string, land: (img: any) => void, fail: () => void) => { waiting.push({ url, land, fail }); } };
}

describe("fix 1: never black before load", () => {
  it("every Fang texture has a baked mean colour (scripts/fang-tex-means.py), the brief's three as given", () => {
    const files = (fs.readdirSync(TEX_DIR) as string[]).filter((f) => /\.(jpg|png)$/.test(f) && !f.includes("_nor"));
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) expect(TEX_MEAN[f], f).toMatch(/^#[0-9a-f]{6}$/);
    const near = (a: string, b: string) => rgbLin(a).every((v, i) => Math.abs(Math.cbrt(v) - Math.cbrt(rgbLin(b)[i])) < 0.02);
    expect(near(TEX_MEAN["oak_bark_diff.jpg"], "#433c35")).toBe(true);
    expect(near(TEX_MEAN["pine_bark_diff.jpg"], "#4b4036")).toBe(true);
    expect(near(TEX_MEAN["planks_diff.jpg"], "#5c5248")).toBe(true);
  });
  it("the stand-in texel: mean colour, a flat normal, a cut-out card transparent; none of them black", () => {
    expect(texPlaceholder("oak_bark_diff.jpg")).toEqual([0x43, 0x3c, 0x36, 255]);
    expect(texPlaceholder("oak_bark_nor.jpg", false)).toEqual([0x80, 0x80, 0xff, 255]);
    expect(FLAT_NORMAL).toBe("#8080ff");
    expect(texPlaceholder("oak_leaves.png")[3]).toBe(0);
    for (const f of Object.keys(TEX_MEAN)) if (f.endsWith(".jpg")) expect(lum(rgbLin(TEX_MEAN[f])), f).toBeGreaterThan(0.02);
  });
  it("a texture is ready to sample at once and keeps its object (no recompile) when the file lands", () => {
    const L = heldLoader(), tex = new TexCache(L.load as any);
    const t = tex.get("planks_diff.jpg") as THREE.Texture<any>, n = tex.get("planks_nor.jpg", false) as THREE.Texture<any>;
    expect(t.image.width).toBe(1);
    expect(Array.from(t.image.data as Uint8ClampedArray)).toEqual(texPlaceholder("planks_diff.jpg"));
    expect(t.version).toBeGreaterThan(0); // uploaded on the first frame: three never samples an image-less texture
    expect(t.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(Array.from(n.image.data as Uint8ClampedArray)).toEqual([128, 128, 255, 255]);
    expect(tex.get("planks_diff.jpg")).toBe(t); // cached
    const v0 = t.version, src0 = t.source;
    const img = { width: 1024, height: 1024 };
    let freed = 0;
    t.addEventListener("dispose", () => freed++);
    expect(tex.pending).toBe(2);
    L.waiting.find((w) => w.url.endsWith("planks_diff.jpg"))!.land(img);
    // art 20 item 1: three keeps the stand-in's 1x1 GPU texture while the settings are unchanged, so a new source
    // alone never showed (an A/B bench build: flat without this, textured with it); dispose() makes it anew
    expect(freed).toBe(1);
    expect(tex.pending).toBe(1);
    expect(t.image).toBe(img);
    expect(t.source).not.toBe(src0); // a new source: three makes the GPU texture anew at full size
    expect(t.version).toBeGreaterThan(v0);
  });
  it("a missing file keeps the stand-in and never hangs ready()", async () => {
    const L = heldLoader(), tex = new TexCache(L.load as any);
    const t = tex.get("crypt_diff.jpg") as THREE.Texture<any>;
    L.waiting[0].fail();
    await tex.ready();
    expect(t.image.width).toBe(1);
  });
  it("the building materials carry their map and normal map from the first frame", () => {
    const mats = buildingMaterials(new TexCache(heldLoader().load as any));
    for (const k of ["bark", "plank", "roof", "iron", "bronze"] as const) {
      const m = mats[k] as THREE.MeshStandardMaterial;
      expect(m.map, k).not.toBeNull();
      expect((m.map!.image as { width: number }).width, k).toBe(1);
      expect(m.normalMap, k).not.toBeNull();
    }
  });
});

describe("fix 2: the roof near the meadow, darker than the planks", () => {
  it("the stand-in roof sits within 0.05 of the loaded roof's ~0.078 mean (art 20), darker than the planks", () => {
    const placeholder = lum(roofOf(rgbLin(TEX_MEAN["oak_bark_diff.jpg"])));
    // the loaded roof's mean albedo, from the bark's texels through the same maths (scripts/fang-tex-means.py
    // sampling; 0.0270 per unit of lift with the #c9c0b4 tint): 0.078 (art 20: "about 0.078", the brief's 0.09-0.12
    // band dropped once the textured roof read paler than the walls)
    const loaded = 0.02696 * ROOF_LIFT;
    expect(loaded).toBeGreaterThanOrEqual(0.075);
    expect(loaded).toBeLessThanOrEqual(0.081);
    expect(Math.abs(placeholder - loaded)).toBeLessThan(0.05);
    expect(loaded).toBeLessThan(0.0913); // the planks' mean albedo (their texels, untinted): the roof stays darker
  });
});

describe("fix 3: torchlight reaches the buildings", () => {
  it("every lit building material gets the pools with the height fade; the flame is left alone", () => {
    const shaderOf = (m: THREE.Material) => {
      const lib = THREE.ShaderLib.physical;
      const sh = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as any;
      m.onBeforeCompile(sh, undefined as any);
      return sh.fragmentShader as string;
    };
    const plain = buildingMaterials(new TexCache(heldLoader().load as any)) as Record<string, THREE.Material>;
    const mats = buildingMaterials(new TexCache(heldLoader().load as any)), pools = makePools();
    buildingPools(mats, pools);
    for (const [k, m] of Object.entries(mats)) {
      if (k === "flame") { expect(m.userData.fangPools).toBeUndefined(); continue; }
      expect(m.userData.fangPools, k).toBe(true);
      expect(m.customProgramCacheKey(), k).toContain("|pools2.6,3.78,0.5");
      const lib = THREE.ShaderLib.physical;
      const sh = { uniforms: THREE.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as any;
      m.onBeforeCompile(sh, undefined as any);
      expect(sh.vertexShader, k).toContain("fangPw = batchingMatrix * fangPw;"); // the village draws them batched
      expect(sh.vertexShader, k).toContain("vFangPh = transformed.y;");
      expect(sh.fragmentShader, k).toContain("fangPoolLight(vFangPw) * (mix(1.0, 0.500, smoothstep(2.600, 3.780, vFangPh)))");
      // count code, not comments, with every #include expanded as three compiles it, so both sides are compared alike
      const expand = (src: string): string =>
        src.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_, n) => expand((THREE.ShaderChunk as Record<string, string>)[n] ?? ""));
      const extra = (src: string) => (expand(src).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "").match(/totalEmissiveRadiance \+=|fresnel|outline|\brim\b/gi) ?? []).length;
      expect(extra(sh.fragmentShader), k).toBe(extra(shaderOf(plain[k]))); // no glow, rim or outline added by the pools
      expect(sh.uniforms.gPoolPos).toBe(pools.gPoolPos); // the ground's own pools: no new light
    }
    expect(mats.roof.customProgramCacheKey()).toContain("fang-roof"); // the roof's own patch is kept under the pools
  });
  it("full on walls and doors, half at the ridge and above", () => {
    expect(BUILDING_POOL_FADE).toEqual([2.6, 3.78, 0.5]);
    expect(poolFadeAt(0, BUILDING_POOL_FADE)).toBe(1);
    expect(poolFadeAt(2.6, BUILDING_POOL_FADE)).toBe(1);
    expect(poolFadeAt(3.2, BUILDING_POOL_FADE)).toBeGreaterThan(0.5);
    expect(poolFadeAt(3.78, BUILDING_POOL_FADE)).toBeCloseTo(0.5, 9);
    expect(poolFadeAt(8.2, BUILDING_POOL_FADE)).toBeCloseTo(0.5, 9);
    expect(poolFadeAt(5)).toBe(1); // actors: no fade
  });
  it("actors keep their unfaded pools", () => {
    const m = addPools(new THREE.MeshStandardMaterial(), makePools());
    const lib = THREE.ShaderLib.physical;
    const sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as any;
    m.onBeforeCompile(sh, undefined as any);
    expect(sh.fragmentShader).toContain("vec3 fangPl = fangPoolLight(vFangPw);"); // unchanged for actors
  });
});

describe("art 20: the pool on a roof is as soft as on the ground (no straight-edged block)", () => {
  it("across the storehouse roof, through a torch pool, the light changes by under 2% a 2 cm step (no seam where the walls end)", () => {
    // the storehouse roof (fangBuildings storehouse): one slab a slope over x -3.25..3.25, the walls end at x 2.0 (the
    // lean-to). The pool is the ground's maths at the fragment's world xz, scaled by the height fade, so along a roof
    // line at fixed height nothing but distance changes it
    const R = 9, torch = [4.5, 4], y = 3.5, fade = poolFadeAt(y, BUILDING_POOL_FADE);
    let prev = -1, worst = 0;
    for (let x = -3.25; x <= 3.25; x += 0.02) {
      const v = poolLight(poolBrightness(Math.hypot(x - torch[0], 1.0 - torch[1]) / R)) * fade;
      if (prev > 0) worst = Math.max(worst, Math.abs(v - prev) / prev);
      prev = v;
    }
    expect(worst).toBeLessThan(0.02);
    for (let h = 0; h < 4; h += 0.01) expect(Math.abs(poolFadeAt(h + 0.01, BUILDING_POOL_FADE) - poolFadeAt(h, BUILDING_POOL_FADE))).toBeLessThan(0.02);
  });
  it("the fade reads the model's height and the pool the world position, the same for every batched piece", () => {
    const m = new THREE.MeshStandardMaterial(); addPools(m, makePools(), BUILDING_POOL_FADE);
    const lib = THREE.ShaderLib.physical, sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as any;
    m.onBeforeCompile(sh, undefined as any);
    expect(sh.vertexShader).toContain("fangPw = batchingMatrix * fangPw;");
    expect(sh.vertexShader).toContain("vFangPh = transformed.y;");
    expect(sh.fragmentShader).toContain("fangPoolLight(vFangPw)");
  });
});
