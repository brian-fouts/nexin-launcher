// Een card art (docs/art/een.md, plan step 2; tech F3): the atlas has every face code, every frame sits in the 2048 x
// 1024 image on its grid cell, the table tile is <= 1024 x 1024, and all Een art downloads in <= 2 MB.
// @ts-ignore: @types/node isn't in every frontend; vitest runs in node
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ALL_KEYS, ATLAS_H, ATLAS_W, CARD_H, CARD_W, FRAME_H, FRAME_W, INDEX_STRIP, PAD, cardUv, fanLayout, frameCells, type Atlas } from "./eenAtlas";
import { SHADERS, galleryScene, handHeight } from "./eenCardsPage";

const PUB = new URL("../../public/", import.meta.url).pathname;
const atlas: Atlas = JSON.parse(readFileSync(`${PUB}sprites/een/cards.json`, "utf8"));

/** WebP canvas size from its VP8X / VP8 / VP8L chunk (no dependency). */
function webpSize(b: any): [number, number] {
  expect(b.toString("ascii", 0, 4) + b.toString("ascii", 8, 12)).toBe("RIFFWEBP");
  const id = b.toString("ascii", 12, 16), d = 20;
  if (id === "VP8X") return [b.readUIntLE(d + 4, 3) + 1, b.readUIntLE(d + 7, 3) + 1];
  if (id === "VP8 ") return [b.readUInt16LE(d + 6) & 0x3fff, b.readUInt16LE(d + 8) & 0x3fff];
  const bits = b.readUInt32LE(d + 1);
  return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
}

describe("Een card atlas", () => {
  it("has exactly the 58 face codes: <c><n>, <c>S, <c>R, <c>D2, w, w_<c>, back", () => {
    expect(ALL_KEYS).toHaveLength(58);
    expect(new Set(ALL_KEYS).size).toBe(58);
    expect(Object.keys(atlas.frames).sort()).toEqual([...ALL_KEYS].sort());
    for (const c of ["g", "a", "j", "m"]) {
      for (const v of ["0", "5", "9", "S", "R", "D2"]) expect(ALL_KEYS).toContain(c + v);
      expect(ALL_KEYS).toContain(`w_${c}`);
    }
    expect(ALL_KEYS).toContain("w");
    expect(ALL_KEYS).toContain("back");
  });

  it("puts every frame on its 136 x 204 grid cell inside the 2048 x 1024 image (rows = colours, row 4 = Wild, back)", () => {
    expect([atlas.width, atlas.height]).toEqual([ATLAS_W, ATLAS_H]);
    expect(atlas.card).toMatchObject({ w: CARD_W, h: CARD_H, pad: PAD });
    for (const [key, col, row] of frameCells()) {
      const f = atlas.frames[key];
      expect(f, key).toEqual({ x: col * FRAME_W, y: row * FRAME_H, w: FRAME_W, h: FRAME_H });
      expect(f.x + f.w <= ATLAS_W && f.y + f.h <= ATLAS_H, key).toBe(true);
    }
    expect(frameCells().find(([k]) => k === "jD2")!.slice(1)).toEqual([12, 2]);
    expect(frameCells().find(([k]) => k === "w_m")!.slice(1)).toEqual([13, 3]);
  });

  it("gives each colour a numeral-free emblem square >= 24 px inside the Wild frame (HUD colour tiles)", () => {
    const w = atlas.frames.w;
    for (const c of ["g", "a", "j", "m"] as const) {
      const e = atlas.emblems[c];
      expect(e.w >= 24 && e.h >= 24, c).toBe(true);
      expect(e.x >= w.x + PAD && e.y >= w.y + PAD && e.x + e.w <= w.x + w.w - PAD && e.y + e.h <= w.y + w.h - PAD, c).toBe(true);
    }
  });

  it("the atlas image is a 2048 x 1024 WebP and the table tile at most 1024 x 1024; both hashed names exist", () => {
    const img = readFileSync(`${PUB}sprites/een/${atlas.image}`);
    expect(atlas.image).toMatch(/^cards-[0-9a-f]{8}\.webp$/);
    expect(webpSize(img)).toEqual([2048, 1024]);
    const t = webpSize(readFileSync(`${PUB}sprites/een/${atlas.table.image}`));
    expect(t[0] <= 1024 && t[1] <= 1024).toBe(true);
    expect(t[0]).toBe(t[1]); // square: it tiles the same both ways
  });

  it("all Een art (atlas, table, json, een_ sounds) downloads in <= 2 MB; no stale atlas files are left", () => {
    const dir = `${PUB}sprites/een/`;
    expect(readdirSync(dir).sort()).toEqual(["cards.json", atlas.image, atlas.table.image].sort());
    // the CC0 clips are committed; the Epidemic voice clip een_catch (<= 40 KB) comes from private-sfx at deploy
    const sfx = readdirSync(`${PUB}sfx/`).filter((f: string) => f.startsWith("een_")).map((f: string) => `${PUB}sfx/${f}`);
    expect(sfx.length).toBeGreaterThanOrEqual(6);
    const total = [...readdirSync(dir).map((f: string) => dir + f), ...sfx].reduce((n: number, f: string) => n + statSync(f).size, 0);
    expect(total).toBeLessThanOrEqual(2 * 1024 * 1024);
  });

  it("every een_ sound has its own line in the per-file credits of CREDITS.txt (CC0 or exactly Epidemic Sound (subscription))", () => {
    const CC0 = ["een_shuffle", "een_deal1", "een_deal2", "een_play", "een_turn", "een_call"]; // committed; een_catch (Epidemic) is private-sfx
    const credits = readFileSync(`${PUB}sfx/CREDITS.txt`, "utf8").split("Per-file credits")[1]; // the one-line-per-file list
    for (const f of ["een_shuffle", "een_deal1", "een_deal2", "een_play", "een_turn", "een_call", "een_catch"]) {
      if (CC0.includes(f)) expect(existsSync(`${PUB}sfx/${f}.mp3`), f).toBe(true);
      const line = credits.split("\n").filter((l: string) => l.startsWith(`  ${f}.mp3: `));
      expect(line, f).toHaveLength(1);
      expect(CC0.includes(f) ? /\bCC0\b/.test(line[0]) : line[0].endsWith(": Epidemic Sound (subscription)"), f).toBe(true);
    }
  });

  it("cardUv maps a frame's card (gutter excluded) to flipY texture coordinates", () => {
    const [u0, v0, u1, v1] = cardUv(atlas, "g0");
    expect(u0).toBeCloseTo(2 / 2048); expect(u1).toBeCloseTo(134 / 2048);
    expect(v1).toBeCloseTo(1 - 2 / 1024); expect(v0).toBeCloseTo(1 - 202 / 1024);
    expect(cardUv(atlas, "nope")).toEqual(cardUv(atlas, "back")); // an unknown code shows a back, never garbage
  });
});

describe("Een hand fan and gallery", () => {
  it("a fan of 1-25 cards never covers a card's corner index strip and fits the width when it can", () => {
    for (let n = 1; n <= 25; n++) {
      const h = 140, w = (h * CARD_W) / CARD_H, f = fanLayout(Array(n).fill("g1"), 960, 1000, h, 1500);
      for (let i = 1; i < n; i++) expect(f[i].x - f[i - 1].x).toBeGreaterThanOrEqual(w * INDEX_STRIP - 1e-9);
      expect(f[n - 1].x - f[0].x + w).toBeLessThanOrEqual(1500 + 1e-9);
    }
  });

  it("raised cards lift 15% of the card height; the others are dimmed to 60%", () => {
    const f = fanLayout(["g1", "a2"], 500, 1000, 100, 800, (i) => i === 0);
    expect(f[0].dim).toBe(1); expect(f[1].dim).toBe(0.6);
    expect(f[1].y - f[0].y).toBeCloseTo(15, 0);
  });

  it("hand cards are >= 96 px tall at 1080 and opponent backs >= 56 px", () => {
    expect(handHeight(1080)).toBeGreaterThanOrEqual(96);
    const s = galleryScene("table", 1920, 1080);
    const backs = s.cards.filter((c) => c.key === "back");
    expect(Math.min(...backs.map((c) => c.h))).toBeGreaterThanOrEqual(56);
    expect(s.placards.map((p) => p.name)).toEqual(["Rusty", "Mira", "Bram"]);
  });

  it("the table view has the discard with a Wild as jade on top, a draw pile and three opponent fans", () => {
    const s = galleryScene("table", 1920, 1080);
    const keys = s.cards.map((c) => c.key);
    expect(keys.filter((k) => k !== "back").slice(-1)).toEqual(["w_j"]);
    expect(keys.filter((k) => k === "back").length).toBe(4 + 7 + 12 + 4);
    expect(galleryScene("hand25", 1920, 1080).cards.filter((c) => c.key !== "back").length).toBe(25 + 4);
  });

  it("the sheet shows all 58 frames at 1:1 and the colours view has a greyscale row", () => {
    const sheet = galleryScene("sheet", 2100, 1080).cards;
    expect(sheet.map((c) => c.key).sort()).toEqual([...ALL_KEYS].sort());
    expect(sheet.every((c) => c.h === CARD_H)).toBe(true);
    const col = galleryScene("colours", 2100, 740).cards;
    expect(col.filter((c) => c.grey).map((c) => c.key).sort()).toEqual(["a7", "aS", "g7", "gS", "j7", "jS", "m7", "mS"]);
  });

  it("every GLSL directive (#include, #define...) starts its own line, or the shader fails to compile (no WebGL here)", () => {
    for (const [name, src] of Object.entries(SHADERS)) {
      for (const line of src.split("\n")) if (line.includes("#")) expect(line.trimStart().startsWith("#"), `${name}: ${line}`).toBe(true);
    }
    expect(SHADERS.FRAG).toMatch(/^#include <colorspace_fragment>$/m);
  });

  /** A placed card's screen box (rotation included). */
  const box = (c: { x: number; y: number; h: number; rot: number }) => {
    const cw = (c.h * CARD_W) / CARD_H, co = Math.abs(Math.cos(c.rot)), si = Math.abs(Math.sin(c.rot));
    const hx = (co * cw + si * c.h) / 2, hy = (si * cw + co * c.h) / 2;
    return [c.x - hx, c.y - hy, c.x + hx, c.y + hy];
  };
  const hit = (a: number[], b: number[]) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const pbox = (p: { x: number; y: number; w: number; h: number }) => [p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2];

  it.each([[375, 812], [390, 844], [768, 1024], [1280, 720], [1366, 768], [1920, 1080], [2560, 1440]])(
    "table view at %ix%i: placards fully on screen; opponents never touch the piles, the hand or a placard", (w, h) => {
      const { cards, placards } = galleryScene("table", w, h);
      const hand = cards.slice(0, 7), piles = cards.slice(7, 15), opp = cards.slice(15);
      expect(opp).toHaveLength(7 + 12 + 4);
      for (const p of placards) {
        const b = pbox(p);
        expect(b[0] >= 0 && b[1] >= 0 && b[2] <= w && b[3] <= h, `${p.name} ${b.map(Math.round)}`).toBe(true);
        for (const c of [...hand, ...piles, ...opp]) expect(hit(b, box(c)), `${p.name} on a card`).toBe(false);
      }
      for (const o of opp) {
        const b = box(o);
        expect(b[0] >= -1 && b[2] <= w + 1 && b[1] >= -1, `opponent card off screen ${b.map(Math.round)}`).toBe(true);
        for (const c of [...hand, ...piles]) expect(hit(b, box(c)), `opponent card on ${c.key}`).toBe(false);
      }
      for (const p of piles) for (const c of hand) expect(hit(box(p), box(c)), `pile ${p.key} on the hand`).toBe(false);
    });
});
