// Of Fire and Fang step 4b, the client's pure logic: N2 map hash, N3 clock, WASD north, the per-side night look
// (owner 2026-12-17: vampires see at night about as well as by day, humans need light), the shadow box (L1).
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { createHash } from "node:crypto";
// @ts-ignore: a Node builtin
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LIGHT_KEYS } from "../art/fangLogic";
import mapData from "./fangMap.json";
import {
  CHUNKS, ClientClock, FANG_MAP_HASH, HUMANS, KIND, MODEL, ROW, SHADOW_HALF, SHADOW_MAP, VAMPIRES, blendUnits, brightness, chunkRanges, clipFor,
  groundAt, hudClock, lookAt, moveIntent, phaseLine, snapTexel, unitRows, yawOf,
} from "./fangLogic";
import { DAY_S, NIGHT_S, sunAt, sunScene } from "./fangSun";

const m = mapData as any;

describe("N2: the client's map is the server's", () => {
  it("sha256(fangMap.json)[:16] is FANG_MAP_HASH (the same literal test_fang.py pins)", () => {
    const bytes = readFileSync(new URL("./fangMap.json", import.meta.url));
    expect(createHash("sha256").update(bytes).digest("hex").slice(0, 16)).toBe(FANG_MAP_HASH);
  });
  it("ground heights follow fang_maps.ground (grid nodes exact, bilinear between)", () => {
    const h = m.height, sp = m.world[0] / (h.n - 1);
    expect(groundAt(h, m.world[0], 10 * sp, 20 * sp)).toBeCloseTo(h.data[20 * h.n + 10] * h.step, 6);
    const mid = groundAt(h, m.world[0], 10.5 * sp, 20 * sp);
    expect(mid).toBeCloseTo((h.data[20 * h.n + 10] + h.data[20 * h.n + 11]) * h.step / 2, 6);
  });
  it("the ground is CHUNKS x CHUNKS meshes (<= 16) covering every cell once", () => {
    const r = chunkRanges(m.height.n);
    expect(r.length).toBe(CHUNKS * CHUNKS);
    expect(r.length).toBeLessThanOrEqual(16);
    const cells = r.reduce((s, [a, b, c, d]) => s + (c - a) * (d - b), 0);
    expect(cells).toBe((m.height.n - 1) ** 2);
  });
});

describe("unit rows (N1 flat ints)", () => {
  it("decodes 7-int rows to metres and blends the same uid", () => {
    const a = unitRows([5, KIND.vampire, 3200, 2050, 350, 1, 100]);
    const b = unitRows([5, KIND.vampire, 3210, 2060, 10, 1, 90]);
    expect(ROW).toBe(7);
    expect(a[0]).toMatchObject({ uid: 5, x: 320, y: 205, a: 350 });
    const mid = blendUnits(a, b, 0.5)[0];
    expect(mid.x).toBeCloseTo(320.5); expect(mid.y).toBeCloseTo(205.5);
    expect(mid.a).toBeCloseTo(360); // the short way round
  });
  it("a unit facing map east / north faces scene +x / -z", () => {
    expect(Math.sin(yawOf(0))).toBeCloseTo(1); // rotation.y such that +z turns to +x
    expect(Math.cos(yawOf(90))).toBeCloseTo(-1); // north is -z
  });
});

describe("WASD is movement, map north up", () => {
  it("W walks north (+y), D east, diagonals are unit length", () => {
    expect(moveIntent(new Set(["w"]))).toEqual({ dx: 0, dy: 1 });
    expect(moveIntent(new Set(["s"]))).toEqual({ dx: 0, dy: -1 });
    expect(moveIntent(new Set(["d"]))).toEqual({ dx: 1, dy: 0 });
    const d = moveIntent(new Set(["w", "a"]));
    expect(Math.hypot(d.dx, d.dy)).toBeCloseTo(1);
    expect(moveIntent(new Set())).toEqual({ dx: 0, dy: 0 });
  });
});

describe("N3: the client clock follows the server", () => {
  it("runs at real time between views, never more than MAX_AHEAD past the last one", () => {
    const c = new ClientClock();
    c.sync(100, 0);
    expect(c.t(500)).toBeCloseTo(100.5);
    expect(c.t(5000)).toBeCloseTo(100 + ClientClock.MAX_AHEAD); // a stall: the clock waits
  });
  it("a small drift is pulled in gently, a jump snaps", () => {
    const c = new ClientClock();
    c.sync(100, 0);
    c.sync(100.3, 200); // local 100.2: pulled 20% toward the server
    expect(c.t(200)).toBeCloseTo(100.22);
    c.sync(160, 300);
    expect(c.t(300)).toBe(160);
  });
  it("the HUD clock reads phase and time left, day by day, at every speed", () => {
    expect(hudClock(0, "normal").value).toBe("Day 1 · Dawn 0:20");
    expect(hudClock(100, "normal").value).toBe("Day 1 · Day 3:00");
    expect(hudClock(DAY_S - 5, "normal").value).toBe("Day 1 · Dusk 0:05");
    expect(hudClock(DAY_S + 1, "normal").value).toBe("Day 1 · Night 3:59");
    expect(hudClock(DAY_S + NIGHT_S + 1, "normal").value).toBe("Day 2 · Dawn 0:19");
    expect(hudClock(DAY_S * 0.6 + 1, "fast").value).toMatch(/^Day 1 · Night/);
    expect(hudClock(DAY_S + 1, "slow").value).toMatch(/^Day 1 · Day/);
  });
  it("night and dawn each get one message line, worded for your side", () => {
    expect(phaseLine("night", HUMANS)?.kind).toBe("warn");
    expect(phaseLine("night", VAMPIRES)?.text).toMatch(/hunt/i);
    expect(phaseLine("dusk", HUMANS)).toBeNull();
  });
});

describe("the look by side (owner 2026-12-17: night vision; humans make light)", () => {
  const night = DAY_S + 100;
  it("at night a vampire sees about as well as by day; a human sees far less", () => {
    const day = brightness(lookAt(150, "normal", HUMANS).key);
    const v = brightness(lookAt(night, "normal", VAMPIRES).key), h = brightness(lookAt(night, "normal", HUMANS).key);
    expect(v / day).toBeGreaterThan(0.85);
    expect(h / v).toBeLessThan(0.6);
    expect(lookAt(night, "normal", VAMPIRES).key.fog.far).toBeGreaterThan(2 * lookAt(night, "normal", HUMANS).key.fog.far);
  });
  it("night vision is a graded (stylised) picture for vampires only, and only at night", () => {
    expect(lookAt(night, "normal", VAMPIRES).grade).toBe(1);
    expect(lookAt(night, "normal", HUMANS).grade).toBe(0);
    expect(lookAt(150, "normal", VAMPIRES).grade).toBe(0);
  });
  it("by day the light is the day key along the moving sun; torches burn from dusk to dawn", () => {
    const am = lookAt(40, "normal", HUMANS), pm = lookAt(260, "normal", HUMANS);
    expect(am.key).toEqual(LIGHT_KEYS.day);
    expect(am.dir[0]).toBeGreaterThan(0); // morning sun in the east
    expect(pm.dir[0]).toBeLessThan(0); // afternoon sun in the west: shadows swing round
    expect(am.torches).toBe(false);
    expect(lookAt(DAY_S - 5, "normal", HUMANS).torches).toBe(true);
    expect(lookAt(night, "normal", HUMANS).torches).toBe(true);
  });
  it("by day the light points exactly along the server's sun at 5 shares of the day (SH1)", () => {
    for (const u of [0.15, 0.3, 0.5, 0.7, 0.85]) {
      const t = DAY_S * u, want = sunScene(...sunAt(t, "normal"));
      lookAt(t, "normal", HUMANS).dir.forEach((v, i) => expect(v).toBeCloseTo(want[i], 9));
    }
  });
  it("dusk fades day -> dusk -> night without a jump", () => {
    let prev = brightness(lookAt(DAY_S - 20.01, "normal", HUMANS).key);
    for (let t = DAY_S - 20; t <= DAY_S + 1; t += 0.5) {
      const b = brightness(lookAt(t, "normal", HUMANS).key);
      expect(Math.abs(b - prev)).toBeLessThan(0.15);
      prev = b;
    }
  });
});

describe("dawn light (brief 1.4 Dawn key, 1.4a shade)", () => {
  const cyc = DAY_S + 240;
  it("mid-dawn is the Dawn key, and dawn fades night -> dawn -> day without a jump", () => {
    expect(lookAt(cyc + 10, "normal", HUMANS).key).toEqual(LIGHT_KEYS.dawn);
    let prev = brightness(lookAt(cyc - 0.01, "normal", HUMANS).key);
    for (let t = cyc; t <= cyc + 21; t += 0.5) {
      const b = brightness(lookAt(t, "normal", HUMANS).key);
      expect(Math.abs(b - prev)).toBeLessThan(0.15);
      prev = b;
    }
  });
});

describe("shadows (L1, owner 2026-12-17)", () => {
  it("the sun's shadow box is <= 80 m across at 2048 texels and moves in whole texels", () => {
    expect(SHADOW_HALF * 2).toBeLessThanOrEqual(80);
    expect(SHADOW_MAP).toBe(2048);
    const s = (SHADOW_HALF * 2) / SHADOW_MAP;
    expect(Math.abs(snapTexel(123.4567) / s - Math.round(snapTexel(123.4567) / s))).toBeLessThan(1e-9);
  });
});

describe("models and clips", () => {
  it("vampires and deer wear their private-art models; heroes wait for fang-hero (no stand-in)", () => {
    expect(MODEL[KIND.vampire]).toBe("fang-vampire");
    expect(MODEL[KIND.stag]).toBe("red-deer");
    expect(MODEL[KIND.hind]).toBe("red-deer-hind");
    expect(MODEL[KIND.hero]).toBe("fang-hero");
  });
  it("state picks the clip", () => {
    expect(clipFor(KIND.stag, 3)).toBe("graze");
    expect(clipFor(KIND.vampire, 1)).toBe("run");
    expect(clipFor(KIND.hero, 1)).toBe("walk");
    expect(clipFor(KIND.hind, 4)).toBe("die");
    expect(clipFor(KIND.hind, 0)).toBe("idle");
  });
});
