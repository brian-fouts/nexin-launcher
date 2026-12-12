// Skimmer Skirmish's client logic (docs/arcade/skimmer-skirmish.md step 3; tech doc T7, N4, C1, C2, C4).
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import fixture from "./skimmerPhys.fixture.json";
import {
  CAMERA_KEY, CHUNK, DYES, InputSeq, PHYS, SkiffBlender, VIEW_TILES_H, boltAt, chunkRects, chunkScale, clampCamera,
  clockText, deathText, fallLook, flagLine, gameZoom, manaFrac, scoreText, shotsLeft, tileHash, viewRect,
} from "./skimmerLogic";

const sk = (id: string, x: number, y: number, o: Record<string, number> = {}) =>
  ({ id, tm: 0, x, y, vx: 0, vy: 0, hd: 0, a: 0, hp: 100, ...o });

describe("physics constants (T7)", () => {
  it("equal the server's SKIMMER_PHYS fixture exactly", () => {
    expect({ ...PHYS }).toEqual(fixture);
  });
});

describe("game zoom and camera", () => {
  it("shows 24 tiles top to bottom at every canvas height", () => {
    for (const h of [600, 800, 1080, 1440]) expect(h / gameZoom(h) / PHYS.tile).toBeCloseTo(VIEW_TILES_H, 6);
  });
  it("the arena (48 x 30 tiles) covers the whole canvas at 16:9 and wider: no unused screen space", () => {
    const W = 48 * PHYS.tile, H = 30 * PHYS.tile;
    for (const [cw, ch] of [[1280, 720], [1920, 1080], [2560, 1080], [1280, 560], [1920, 900], [2560, 900], [3440, 1300]]) {
      const z = gameZoom(ch, cw, W, H);
      const v = viewRect(...clampCamera(W / 2, H / 2, W, H, cw / z, ch / z), cw, ch, z);
      expect(v.x, `${cw}x${ch}`).toBeGreaterThanOrEqual(-1e-6);
      expect(v.y).toBeGreaterThanOrEqual(-1e-6);
      expect(v.x + v.w).toBeLessThanOrEqual(W + 1e-6);
      expect(v.y + v.h).toBeLessThanOrEqual(H + 1e-6);
      expect(W * z).toBeGreaterThanOrEqual(cw - 1e-6);
    }
  });
  it("a 1920x1080 window (canvas about 1920x900 under the HUD): tile 40 px, hull 37.5 px (plan's Built notes)", () => {
    const z = gameZoom(900, 1920, 48 * PHYS.tile, 30 * PHYS.tile);
    expect(PHYS.tile * z).toBeCloseTo(40, 1);
    expect(30 * z).toBeCloseTo(37.5, 1);
  });
  it("1920x1080: a tile is 45 px and the 30 px hull is about 42 px (recorded in the plan's Built notes)", () => {
    const z = gameZoom(1080);
    expect(PHYS.tile * z).toBeCloseTo(45, 0);
    expect(30 * z).toBeCloseTo(42.2, 0);
  });
  it("the view covers the whole canvas (no letterbox) and the camera stays in the arena", () => {
    const z = gameZoom(1080), v = viewRect(500, 400, 1920, 1080, z);
    expect(v.w * z).toBeCloseTo(1920); expect(v.h * z).toBeCloseTo(1080);
    expect(clampCamera(0, 0, 1536, 960, 900, 500)).toEqual([450, 250]);
    expect(clampCamera(5000, 5000, 1536, 960, 900, 500)).toEqual([1536 - 450, 960 - 250]);
    expect(clampCamera(10, 10, 800, 400, 900, 500)).toEqual([400, 200]); // a small arena is centred
  });
  it("the camera key is V (C is the Loadout), never a WASD key", () => {
    expect(CAMERA_KEY).toBe("v");
    expect(["w", "a", "s", "d", "c"]).not.toContain(CAMERA_KEY);
  });
});

describe("input (N4)", () => {
  it("normalises diagonal thrust, rounds the aim and counts seq up", () => {
    const inp = new InputSeq();
    const a = inp.command(new Set(["w", "d"]), 100.4, 50.6, true);
    expect(a.mx).toBeCloseTo(0.71, 2); expect(a.my).toBeCloseTo(-0.71, 2);
    expect([a.ax, a.ay, a.fire, a.seq]).toEqual([100, 51, 1, 1]);
    const b = inp.command(new Set(), 0, 0, false);
    expect([b.mx, b.my, b.fire, b.seq]).toEqual([0, 0, 0, 2]);
  });
  it("seq wraps below 2^31 (the server clamps to 0..2^31-1)", () => {
    const inp = new InputSeq();
    inp.seq = 2 ** 31 - 1;
    expect(inp.command(new Set(), 0, 0, false).seq).toBe(1);
  });
});

describe("interpolation (C4)", () => {
  it("blends positions and angles the short way round, reusing the same objects", () => {
    const bl = new SkiffBlender();
    const r1 = bl.blend([sk("a", 0, 0, { hd: 3.1 })], [sk("a", 10, 20, { hd: -3.1 })], 0.5);
    expect(r1[0].x).toBe(5); expect(r1[0].y).toBe(10);
    expect(Math.abs(Math.abs(r1[0].hd) - Math.PI)).toBeLessThan(0.05);
    const obj = r1[0];
    const r2 = bl.blend([sk("a", 0, 0)], [sk("a", 4, 0)], 0.25);
    expect(r2[0]).toBe(obj);
    expect(r2[0].x).toBe(1);
  });
  it("a skiff new in the newer snapshot appears there; one gone is dropped", () => {
    const bl = new SkiffBlender();
    const r = bl.blend([sk("gone", 0, 0)], [sk("new", 7, 8)], 0.3);
    expect(r.map((s) => [s.id, s.x, s.y])).toEqual([["new", 7, 8]]);
  });
  it("a bolt is extrapolated along its velocity", () => {
    expect(boltAt([1, 100, 200, 600, -300, 0], 0.1)).toEqual([160, 170]);
  });
});

describe("the chasm fall", () => {
  it("tips to 30 degrees, shrinks to 0.4x, darkens, and the shadow is gone first", () => {
    expect(fallLook(0)).toMatchObject({ scale: 1, tilt: 0, dark: 0, shadow: 1, alpha: 1 });
    const end = fallLook(1);
    expect(end.scale).toBeCloseTo(0.4); expect(end.tilt).toBeCloseTo(Math.PI / 6); expect(end.dark).toBe(1);
    expect(fallLook(0.5).shadow).toBe(0);
    expect(fallLook(0.5).scale).toBeGreaterThan(0.4);
  });
});

describe("death screen and HUD text", () => {
  const causes = { bolt: { name: "arcane bolt", counter: "Strafe across its line" }, chasm: { name: "chasm", counter: "Thrust away early" } };
  it("names the killer and the cause, with the counter line", () => {
    expect(deathText({ by: "Ann", bt: 1, w: "bolt" }, causes)).toEqual({ title: "Sunk by Ann's arcane bolt", counter: "Strafe across its line" });
    expect(deathText({ by: null, bt: -1, w: "chasm" }, causes).title).toBe("You fell into a chasm");
    expect(deathText({ by: "Me", bt: 0, w: "bolt", own: true }, causes).title).toBe("Sunk by your own arcane bolt");
    expect(deathText(null, causes).title).toBe("Your skiff went down");
  });
  it("mana bar, clock, score and banner news", () => {
    expect(manaFrac(50, 100)).toBe(0.5); expect(manaFrac(150, 100)).toBe(1); expect(shotsLeft(39, 10)).toBe(3);
    expect(clockText(61.2, false)).toBe("1:02"); expect(clockText(0, true)).toBe("Sudden death");
    expect(scoreText([2, 1])).toBe("Ember 2  ·  Verdigris 1");
    expect(flagLine({ e: "taken", tm: 1, who: "Ann" })).toBe("Ann took the Verdigris banner");
    expect(flagLine({ e: "returned", tm: 0, who: null })).toBe("The Ember banner went home");
  });
  it("team dyes are the art brief's Ember and Verdigris", () => {
    expect(DYES.slice(0, 2)).toEqual(["#a83a2a", "#93c07a"]);
  });
});

describe("arena chunks (C1, C2)", () => {
  it("cover the arena exactly, each <= 1024 canvas px at the top scale", () => {
    const rs = chunkRects(1536, 960);
    expect(rs.reduce((a, r) => a + r.w * r.h, 0)).toBe(1536 * 960);
    const s = chunkScale(1536, 960, 4);
    expect(s).toBe(2);
    for (const r of rs) { expect(Math.ceil(r.w * s)).toBeLessThanOrEqual(1024); expect(r.w).toBeLessThanOrEqual(CHUNK); }
  });
  it("stay under 48 MB in all, shrinking the scale on a big arena", () => {
    for (const [w, h] of [[1536, 960], [4096, 4096], [8192, 6000]]) {
      const s = chunkScale(w, h, 2);
      expect(w * h * s * s * 4).toBeLessThanOrEqual(48e6 + 1);
    }
  });
  it("tile variation is stable and in 0..1", () => {
    expect(tileHash(3, 4)).toBe(tileHash(3, 4));
    for (let i = 0; i < 50; i++) { const v = tileHash(i, i * 7, 2); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });
});

describe("no fog (owner 2026-12-12)", () => {
  it("the client has no fog layer", () => {
    const src = readFileSync(new URL("./skimmer.ts", import.meta.url), "utf8").replace(/\/\/.*$/gm, "");
    expect(src).not.toMatch(/fog/i);
  });
});
