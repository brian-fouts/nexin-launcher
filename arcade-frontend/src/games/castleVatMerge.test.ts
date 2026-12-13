import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { MAP_KINDS, mapSlots, matDesc, mergeGroups, pickGlsl, slotUniform, texId } from "./castleVatMerge";
import { OCT_GLSL, octDecode, octEncode, shareColumns, vatPacked, vatPackedTexel } from "./castleVatLogic";

const std = (p: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial(p);

describe("PERF-1 packed VAT layout", () => {
  it("every (vertex, frame) gets its own texel, inside a power-of-two wide texture no bigger than needed", () => {
    for (const [verts, frames] of [[1, 1], [37, 9], [1200, 150], [5000, 200]]) {
      const [w, h] = vatPacked(verts, frames);
      expect(Math.log2(w) % 1).toBe(0);
      expect(w * h).toBeGreaterThanOrEqual(verts * frames);
      expect(w * (h - 1)).toBeLessThan(verts * frames); // no spare row
      const seen = new Set<number>();
      for (let f = 0; f < frames; f += Math.max(1, frames >> 3)) for (let v = 0; v < verts; v += Math.max(1, verts >> 4)) {
        const [x, y] = vatPackedTexel(v, f, verts, w);
        expect(x).toBeLessThan(w); expect(y).toBeLessThan(h);
        seen.add(y * w + x);
      }
      expect(seen.size).toBe([...Array(frames).keys()].filter((f) => f % Math.max(1, frames >> 3) === 0).length
        * [...Array(verts).keys()].filter((v) => v % Math.max(1, verts >> 4) === 0).length);
    }
  });
  it("refuses data that does not fit the GPU's texture size", () => {
    expect(() => vatPacked(5000, 200, 512)).toThrow(/do not fit/);
  });
  it("octahedral normals round-trip within 1° (the old 8-bit xyz was ~0.5°; both under what lighting shows)", () => {
    let worst = 0;
    for (let i = 0; i < 4000; i++) {
      const t = Math.acos(1 - 2 * ((i + 0.5) / 4000)), p = i * 2.399963;
      const n = [Math.sin(t) * Math.cos(p), Math.sin(t) * Math.sin(p), Math.cos(t)];
      const e = octEncode(n[0], n[1], n[2]);
      expect(e).toBeGreaterThanOrEqual(0); expect(e).toBeLessThan(65536);
      const d = octDecode(e);
      worst = Math.max(worst, Math.acos(Math.min(1, n[0] * d[0] + n[1] * d[1] + n[2] * d[2])) * 180 / Math.PI);
    }
    expect(worst).toBeLessThan(1);
    for (const ax of [[0, 0, 1], [0, 0, -1], [1, 0, 0], [0, -1, 0]]) expect(octDecode(octEncode(ax[0], ax[1], ax[2]))[ax.findIndex((c) => c)]).toBeCloseTo(ax.find((c) => c)!, 2);
  });
  it("the shader's decoder is the same math", () => {
    expect(OCT_GLSL).toMatch(/vec3 vatOct\(uint e\)/);
    expect(OCT_GLSL).toMatch(/1\.0 - abs\(o\.x\) - abs\(o\.y\)/);
  });
  it("shareColumns gives equal keys one column, in first-seen order", () => {
    const keys = ["a", "b", "a", "c", "b"];
    const { col, n } = shareColumns(keys.length, (i) => keys[i]);
    expect(n).toBe(3);
    expect([...col]).toEqual([0, 1, 0, 2, 1]);
  });
});

describe("PERF-1 material merging: one draw per kind where the look is the same", () => {
  it("texture identity is the object, not its uuid (a seeded Math.random can repeat uuids)", () => {
    const a = new THREE.Texture(), b = new THREE.Texture();
    b.uuid = a.uuid;
    expect(texId(a)).not.toBe(texId(b));
    expect(texId(a)).toBe(texId(a));
  });
  it("plain standard materials differing only in colour, roughness, metalness and emissive share a draw", () => {
    const d = [std({ color: 0x5a3a22, roughness: 0.7 }), std({ color: 0x4a4d52, metalness: 0.6 }), std({ emissive: 0xff0000 })].map((m) => matDesc(m));
    expect(mergeGroups(d)).toEqual([[0, 1, 2]]);
  });
  it("side, transparency, blending, alpha test and non-standard materials keep their own draw", () => {
    const ms = [std(), std({ side: THREE.DoubleSide }), std({ transparent: true, opacity: 0.5 }), std({ alphaTest: 0.5 }),
      new THREE.MeshBasicMaterial(), std({ blending: THREE.AdditiveBlending }), std({ flatShading: true })];
    expect(mergeGroups(ms.map((m) => matDesc(m)))).toEqual(ms.map((_, i) => [i]));
  });
  it("aoMap / bumpMap / object-space normal maps are not merged", () => {
    const t = new THREE.Texture();
    const ms = [std(), std({ aoMap: t }), std({ bumpMap: t }), std({ normalMap: t, normalMapType: THREE.ObjectSpaceNormalMap })];
    expect(mergeGroups(ms.map((m) => matDesc(m)))).toEqual([[0], [1], [2], [3]]);
  });
  it("textured materials merge even with other normal / roughness maps; untextured ones stay apart from textured ones and by normal map", () => {
    const t1 = new THREE.Texture(), t2 = new THREE.Texture(), n1 = new THREE.Texture();
    const ms = [std({ map: t1, normalMap: n1 }), std({ color: 0x5a3a22 }), std({ map: t2 }), std({ color: 0x4a4d52 }), std({ normalMap: n1 }), std({ map: t2, roughnessMap: t1 })];
    expect(mergeGroups(ms.map((m) => matDesc(m)))).toEqual([[0, 2, 5], [1, 3], [4]]);
  });
  it("vertex colours: on and off do not merge; all-white colours (a mesh baked without any) go with either", () => {
    const vc = std({ vertexColors: true }), plain = std(), plain2 = std();
    expect(mergeGroups([matDesc(vc), matDesc(plain)])).toEqual([[0], [1]]);
    expect(mergeGroups([matDesc(vc), matDesc(plain, true), matDesc(plain2)])).toEqual([[0, 1], [2]]);
  });
  it("a different uv transform for the same map kind splits the group", () => {
    const a = new THREE.Texture(), b = new THREE.Texture();
    b.repeat.set(2, 2);
    expect(mergeGroups([matDesc(std({ map: a })), matDesc(std({ map: b }))])).toEqual([[0], [1]]);
  });
  it("a group holds at most maxTextures distinct textures", () => {
    const ms = Array.from({ length: 5 }, () => std({ map: new THREE.Texture() }));
    expect(mergeGroups(ms.map((m) => matDesc(m)), 2)).toEqual([[0, 1], [2, 3], [4]]);
  });
  it("mapSlots: shared textures share a slot, members without the map read -1", () => {
    const t1 = new THREE.Texture(), t2 = new THREE.Texture();
    const d = [std({ map: t1 }), std({ map: t2 }), std({ map: t1 }), std()].map((m) => matDesc(m));
    const s = mapSlots(d, [0, 1, 2, 3]);
    expect(s.map.textures).toEqual([texId(t1), texId(t2)]);
    expect(s.map.slot).toEqual([0, 1, 0, -1]);
    expect(s.normalMap).toEqual({ textures: [], slot: [-1, -1, -1, -1] });
  });
  it("the pick samples every slot (uniform control flow) and falls back to the neutral value", () => {
    const g = pickGlsl("normalMap", 2);
    expect(slotUniform("normalMap", 0)).toBe("normalMap");
    expect(g).toContain("texture2D(normalMap, uv)");
    expect(g).toContain(`texture2D(${slotUniform("normalMap", 1)}, uv)`);
    expect(g).toContain("vatMSlot_normalMap[vMat]");
    expect(g).toContain("vec4(0.5, 0.5, 1.0, 1.0)");
    expect(MAP_KINDS).toContain("emissiveMap");
  });
});
