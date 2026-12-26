// Of Fire and Fang step 4b, the client's pure logic: N2 map hash, N3 clock, WASD north, the per-side night look
// (owner 2026-12-17: vampires see at night about as well as by day, humans need light), the shadow box (L1).
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { createHash } from "node:crypto";
// @ts-ignore: a Node builtin
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LIGHT_KEYS, TORCH } from "../art/fangLogic";
import mapData from "./fangMap.json";
import {
  CHUNKS, ClientClock, FANG_MAP_HASH, HIDE, HUMANS, HUMAN_NIGHT, H_MAX, KIND, MODEL, NIGHT_LOOK, NV, POOL, ROW, SHADOW_HALF, SHADOW_MAP, ShadowGate, TEXEL,
  VAMPIRES, blendUnits, brightness, modelUrl, chunkRanges, clipFor, clipRate, groundAt, hiddenColor, hideStep, hudClock, hueOf, lightBasis, lookAt,
  moveIntent, nvGrade, phaseLine, poolFalloff, poolGround, shadowFrame, snapTexel, unitRows, warmth, yawOf,
  FALLBACK, LOADS, MODELS, ONE_SHOT, SCREEN, SHOOT_CLIP_S, SOLDIER_LOOSE, VAMP_FLOOR, VILLAGER_DYE, clipOrFallback, dyeFor, heightFor, modelName, hideDarken, lightAt, onScreen, vampSeparation,
} from "./fangLogic";
import { DAY_4B, KIND as KIND_6, STATE as STATE_6, bearing, burning, canClaw, vampireTiles } from "./fangLogic";
import { DAY_S, EL_MIN, NIGHT_S, SPEEDS, moonAt, sunAt, sunScene } from "./fangSun";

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
    // the server's phases run dawn -> day -> dusk -> night: dawn replaces the night line at once (verifier 6a)
    expect(phaseLine("dawn", HUMANS)?.text).toMatch(/^Dawn/);
    expect(phaseLine("dawn", VAMPIRES)?.text).toMatch(/^Dawn/);
    expect(phaseLine("day", HUMANS)).toBeNull();
  });
});

describe("the look by side (owner 2026-12-17: night vision; humans make light)", () => {
  const night = DAY_S + 100;
  it("at night a vampire sees about as well as by day; a human sees far less", () => {
    const day = brightness(DAY_4B); // the 4b fit's day (art 20 raised noon; the night targets are absolute)
    const v = brightness(lookAt(night, "normal", VAMPIRES).key), h = brightness(lookAt(night, "normal", HUMANS).key);
    const screen = (v / day) ** NV.screenGamma; // art review 4b r2: on screen 55-75% of day (meadow 0.19-0.22), not 86%
    expect(screen).toBeGreaterThan(NV.groundVsDay[0]);
    expect(screen).toBeLessThan(NV.groundVsDay[1]);
    expect(NV.groundVsDay).toEqual([0.55, 0.75]);
    expect(h / v).toBeLessThan(0.72);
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
  it("through dawn and dusk the light is the server's sun whenever it is up, the moon only at night (SH7)", () => {
    for (const speed of ["normal", "fast", "slow"]) {
      const f = SPEEDS[speed];
      const day = DAY_S * f, cyc = (DAY_S + NIGHT_S) * f;
      const ts: number[] = [];
      for (let t = 0; t <= 30 * f; t += 0.25) ts.push(t, cyc + t, day - t, cyc + day - t);
      for (const t of ts) for (const side of [HUMANS, VAMPIRES]) {
        const [az, el] = sunAt(t, speed), d = lookAt(t, speed, side).dir;
        if (el > 0) sunScene(az, el).forEach((v, i) => expect(d[i]).toBeCloseTo(v, 9));
        else sunScene(...moonAt(t, speed)).forEach((v, i) => expect(d[i]).toBeCloseTo(v, 9));
      }
    }
  });
  it("dusk fades day -> dusk -> night without a jump", () => {
    let prev = brightness(lookAt(DAY_S - 20.01, "normal", HUMANS).key);
    for (let t = DAY_S - 20; t <= DAY_S + 1; t += 0.5) {
      const b = brightness(lookAt(t, "normal", HUMANS).key);
      expect(Math.abs(b - prev)).toBeLessThan(0.2);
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
      expect(Math.abs(b - prev)).toBeLessThan(0.15 * brightness(LIGHT_KEYS.day) / brightness(DAY_4B)); // art 20: noon x1.3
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
    expect(clipFor(KIND.hero, 1)).toBe("run"); // 3.0 m/s is fang-hero's run (2.86 m/s), not its walk (1.68)
    expect(clipFor(KIND.villager, 1)).toBe("run");
    expect(clipFor(KIND.hind, 4)).toBe("die");
    expect(clipFor(KIND.hind, 0)).toBe("idle");
  });
});

describe("SH9: the fitted shadow camera", () => {
  const dirs: [number, number, number][] = [0.05, 0.25, 0.5, 0.75, 0.95].map((u) => sunScene(...sunAt(DAY_S * u, "normal")));
  it("its centre sits on whole texels in the light's own axes, within a texel of the player", () => {
    for (const d of dirs) for (const f of [[123.456, 7.89, -301.234], [5.01, 0.3, -7.77]] as [number, number, number][]) {
      const fr = shadowFrame(d, f), { right, up } = lightBasis(d);
      for (const ax of [right, up]) {
        const p = fr.target[0] * ax[0] + fr.target[1] * ax[1] + fr.target[2] * ax[2];
        expect(Math.abs(p / TEXEL - Math.round(p / TEXEL))).toBeLessThan(1e-6);
      }
      expect(Math.hypot(fr.target[0] - f[0], fr.target[1] - f[1], fr.target[2] - f[2])).toBeLessThanOrEqual(TEXEL);
    }
  });
  it("reaches up-sun by the longest shadow: a caster H_MAX tall whose shadow ends at the player is inside near..far", () => {
    for (const d of dirs) {
      const fr = shadowFrame(d, [0, 0, 0]);
      const el = Math.asin(d[1]), slant = H_MAX / Math.sin(Math.max(el, (EL_MIN * Math.PI) / 180));
      expect(fr.reach).toBeGreaterThanOrEqual(slant); // the caster top lies `slant` up the ray from the ground point
      expect(fr.near).toBeLessThan(fr.reach - slant);
      expect(fr.far).toBeGreaterThan(fr.reach + 2 * SHADOW_HALF); // the ground under the whole box
      const back = Math.hypot(fr.pos[0] - fr.target[0], fr.pos[1] - fr.target[1], fr.pos[2] - fr.target[2]);
      expect(back).toBeCloseTo(fr.reach, 6);
    }
    expect(shadowFrame(dirs[0], [0, 0, 0]).reach).toBeGreaterThan(shadowFrame(dirs[2], [0, 0, 0]).reach); // longer at dawn
  });
  it("re-renders only on a texel move, a 0.1 degree turn or a caster change", () => {
    const g = new ShadowGate(), d = dirs[2];
    expect(g.needs(shadowFrame(d, [10, 0, 10]), d, 0)).toBe(true);
    expect(g.needs(shadowFrame(d, [10 + TEXEL * 0.2, 0, 10]), d, 0)).toBe(false);
    expect(g.needs(shadowFrame(d, [10 + TEXEL * 3, 0, 10]), d, 0)).toBe(true);
    const f = shadowFrame(d, [10 + TEXEL * 3, 0, 10]);
    const a = (0.05 * Math.PI) / 180, turned: [number, number, number] = [d[0] * Math.cos(a) - d[2] * Math.sin(a), d[1], d[0] * Math.sin(a) + d[2] * Math.cos(a)];
    expect(g.needs(f, turned, 0)).toBe(false);
    const b = (0.3 * Math.PI) / 180, more: [number, number, number] = [d[0] * Math.cos(b) - d[2] * Math.sin(b), d[1], d[0] * Math.sin(b) + d[2] * Math.cos(b)];
    expect(g.needs(f, more, 0)).toBe(true);
    expect(g.needs(f, more, 0)).toBe(false);
    expect(g.needs(f, more, 1)).toBe(true);
  });
});

describe("the moon (SH1/SH6): the night light follows moonAt", () => {
  it("at night the light points at the moon, east early, south at midnight, west late", () => {
    for (const u of [0.1, 0.5, 0.9]) {
      const t = DAY_S + NIGHT_S * u, want = sunScene(...moonAt(t, "normal"));
      lookAt(t, "normal", VAMPIRES).dir.forEach((v, i) => expect(v).toBeCloseTo(want[i], 9));
    }
  });
  it("a low moon keeps the night's light (no dimming jump) and every night share stays in the 1.4b band", () => {
    const day = brightness(DAY_4B); // the 4b fit's day (art 20 raised noon; the night targets are absolute)
    for (const u of [0.02, 0.25, 0.5, 0.75, 0.98]) {
      const r = brightness(lookAt(DAY_S + NIGHT_S * u, "normal", VAMPIRES).key) / day;
      expect(r ** NV.screenGamma, `share ${u}`).toBeGreaterThan(0.5); // a low moon (moonKey's x 2.5 cap): a little below
      expect(r ** NV.screenGamma, `share ${u}`).toBeLessThan(NV.groundVsDay[1]);
    }
  });
});

describe("night vision (art 1.4b)", () => {
  const k = NIGHT_LOOK[VAMPIRES].key;
  const sat = (c: number[]) => { const mx = Math.max(...c); return mx > 0 ? (mx - Math.min(...c)) / mx : 0; };
  const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  it("the key is the brief's cold silver-blue: highlights, shade, sky, far fog", () => {
    expect(k.sun.color).toBe("#c9d6ff");
    expect(k.hemi.ground).toBe("#1e2740");
    expect(k.sky).toEqual({ zenith: "#28324c", horizon: "#4a5878" });
    expect([k.fog.near, k.fog.far]).toEqual([80, 280]);
  });
  it("the humans' night is the Terrain night key dimmed (art review 4b: open meadow 0.08-0.16, was ~0.21)", () => {
    const h = NIGHT_LOOK[HUMANS].key, n = LIGHT_KEYS.night;
    expect(h.sun.intensity).toBeCloseTo(n.sun.intensity * HUMAN_NIGHT.moon);
    expect(h.hemi.intensity).toBeCloseTo(n.hemi.intensity * HUMAN_NIGHT.fill);
    expect({ ...h, sun: { ...h.sun, intensity: 0 }, hemi: { ...h.hemi, intensity: 0 } }).toEqual({ ...n, sun: { ...n.sun, intensity: 0 }, hemi: { ...n.hemi, intensity: 0 } });
    // display ~ linear^(1/2.2): 0.21 -> 0.08..0.16 is x 0.12..0.55 of the light
    const r = brightness(h) / brightness(n);
    expect(r).toBeGreaterThan(0.12);
    expect(r).toBeLessThan(0.55);
    expect(brightness(h)).toBeLessThan(brightness(NIGHT_LOOK[VAMPIRES].key) / 1.5); // the vampire's advantage shows
  });
  it("albedos keep their hue at 35-45% of their saturation; brightness kept; a cold cast", () => {
    for (const c of [[0.35, 0.42, 0.2], [0.45, 0.2, 0.08], [0.3, 0.25, 0.2], [0.2, 0.3, 0.12]]) {
      const g = nvGrade(c, 1);
      expect(sat(g) / sat(c)).toBeGreaterThan(0.2);
      expect(sat(g) / sat(c)).toBeLessThan(0.6);
      expect(lum(g)).toBeCloseTo(lum(c), 6);
      expect(g[2] / lum(g)).toBeGreaterThan(c[2] / lum(c)); // bluer
    }
    expect(NV.saturation).toBeGreaterThanOrEqual(0.35);
    expect(NV.saturation).toBeLessThanOrEqual(0.45);
    expect(NV.vignette).toBeLessThanOrEqual(0.1);
  });
  it("torch light stays warm: a bright orange pool keeps its colour, dim autumn leaves do not", () => {
    const pool = [0.85, 0.6, 0.32], leaf = [0.3, 0.14, 0.05];
    expect(hueOf(pool)).toBeGreaterThan(25); expect(hueOf(pool)).toBeLessThan(40);
    expect(warmth(pool)).toBeGreaterThan(0.9);
    expect(sat(nvGrade(pool, 1))).toBeGreaterThan(0.9 * sat(pool));
    expect(warmth(leaf)).toBeLessThan(0.05);
    expect(sat(nvGrade(leaf, 1))).toBeLessThan(0.6 * sat(leaf));
  });
  it("vampire-view pools on the ground: flat, then 80% -> 20% over <= 0.28 of the radius, no ring; human pools stay soft", () => {
    const R = TORCH.range, fh = TORCH.flame, edge = Math.sqrt((POOL[VAMPIRES].reach * R) ** 2 - fh * fh);
    const v = (r: number) => poolGround(VAMPIRES, r, R, fh) / poolGround(VAMPIRES, 0, R, fh);
    const prof = Array.from({ length: 1001 }, (_, i) => v((i / 1000) * edge));
    expect(Math.max(...prof)).toBeLessThan(1.03); // no bright ring (art review 4b r2)
    const at = (f: number) => prof.findIndex((x) => x < f) / 1000;
    expect(at(0.2) - at(0.8)).toBeLessThanOrEqual(0.28); // round 1 (decay 0): 0.49 of the radius on the ground
    expect(at(0.8)).toBeGreaterThan(0.55); // a flat centre
    expect(v(edge)).toBe(0);
    expect(POOL[VAMPIRES]).toEqual({ reach: 1.0, decay: -1.1, gain: 0.155 }); // centre 0.71 on screen (bench, 4b r3)
    const h = (d: number) => poolFalloff(HUMANS, d, R) / poolFalloff(HUMANS, 1, R);
    expect(h(0.5 * R)).toBeLessThan(0.1); // inverse square: soft all the way
    expect(POOL[HUMANS]).toEqual({ reach: 1.0, decay: 2, gain: 1 }); // step 6a: the drawn edge is the detection edge (R)
    expect(poolFalloff(HUMANS, R + 0.01, R)).toBe(0); expect(poolFalloff(VAMPIRES, R + 0.01, R)).toBe(0);
  });
  it("the grade blends in over the second half of dusk, >= 4 s even at Fast, no pop", () => {
    const f = 0.6, day = DAY_S * f;
    let t0 = -1, t1 = -1, prev = 0;
    for (let t = day - 20 * f; t <= day + 1; t += 0.05) {
      const g = lookAt(t, "fast", VAMPIRES).grade;
      if (t0 < 0 && g > 0) t0 = t;
      if (t1 < 0 && g >= 1) t1 = t;
      expect(Math.abs(g - prev)).toBeLessThan(0.02);
      prev = g;
    }
    expect(t1 - t0).toBeGreaterThanOrEqual(4);
  });
});

describe("own hidden vampire (art 1.4b)", () => {
  const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  it("draws >= 30% darker and at half the saturation while hidden", () => {
    for (const c of [[0.5, 0.4, 0.3], [0.2, 0.2, 0.25], [0.6, 0.15, 0.15]]) {
      const h = hiddenColor(c, 1);
      expect(1 - lum(h) / lum(c)).toBeGreaterThanOrEqual(0.3);
    }
    expect(HIDE.lum).toBe(0.6); expect(HIDE.sat).toBe(0.5);
    expect(hiddenColor([0.5, 0.4, 0.3], 0)).toEqual([0.5, 0.4, 0.3]);
  });
  it("blends over 0.3 s each way", () => {
    let h = 0;
    for (let i = 0; i < 5; i++) h = hideStep(h, 1, 0.05);
    expect(h).toBeCloseTo(5 * 0.05 / HIDE.blendS, 9);
    h = hideStep(h, 1, 0.1);
    expect(h).toBe(1);
    expect(hideStep(1, 0, 0.15)).toBeCloseTo(0.5, 9);
  });
});

describe("clip rates (no foot slide at game speed)", () => {
  it("fang-hero runs x1.05 at 3.0 m/s, fang-vampire x0.91 at 4.5", () => {
    expect(clipRate("fang-hero", "run")).toBeCloseTo(1.05, 2);
    expect(clipRate("fang-vampire", "run")).toBeCloseTo(0.91, 2);
    expect(clipRate("red-deer", "walk")).toBe(1);
  });
});

describe("every drawn unit kind has its model in the art image (art review 4b: no unit without its model)", () => {
  const lock = readFileSync(new URL("../../art.lock", import.meta.url), "utf8") as string;
  it("every kind draws a model listed in arcade-frontend/art.lock: its own, or its FALLBACK until that lands", () => {
    const has = (name: string) => new RegExp(`\\s${modelUrl(name).slice(5).replace(/[.]/g, "\\.")}\\n`).test(lock);
    for (const kind of [KIND.hero, KIND.villager, KIND.soldier, KIND.vampire, KIND.stag, KIND.hind]) {
      const name = MODEL[kind], drawn = has(name) ? name : FALLBACK[name];
      expect(modelUrl(name).startsWith("/art/")).toBe(true);
      expect(drawn && has(drawn), `${name} (or its fallback) is not in the art image`).toBe(true);
    }
  });
  it("models by name (art 5.1): workers the peasants, soldiers the gambeson rig; both stand in as fang-hero meanwhile", () => {
    expect(MODEL[KIND.hero]).toBe("fang-hero");
    expect(MODEL[KIND.villager]).toBe("fang-worker");
    expect(MODEL[KIND.soldier]).toBe("fang-soldier");
    expect(MODEL[KIND.vampire]).toBe("fang-vampire");
    expect(FALLBACK).toEqual({ "fang-worker-girl": "fang-worker", "fang-worker": "fang-hero", "fang-soldier": "fang-hero",
      "fang-vampire-s3": "fang-vampire" }); // N15 W4: the S3 look wears S1 until its file is in
  });
  it("no player colour on villagers: the stand-in worker and the soldier wear the village cloth, the peasants their own", () => {
    expect(dyeFor(KIND.hero, "fang-hero", "#ff0000")).toBe("#ff0000");
    expect(dyeFor(KIND.villager, "fang-hero", "#ff0000")).toBe(VILLAGER_DYE);
    expect(dyeFor(KIND.villager, "fang-worker", undefined)).toBe("");
    expect(dyeFor(KIND.soldier, "fang-soldier", "#ff0000")).toBe(""); // the artist's soldier keeps its gambeson
    expect(dyeFor(KIND.soldier, "fang-hero", "#ff0000")).toBe(VILLAGER_DYE);
    expect(dyeFor(KIND.villager, "fang-worker-girl", "#ff0000")).toBe("");
    expect(dyeFor(KIND.vampire, "fang-vampire", "#ff0000")).toBe("");
  });
});

describe("step 5 clips: carry, the four gathers, build, shoot; a model without one falls back, never a T-pose", () => {
  it("states map to clips", () => {
    expect([10, 11, 12, 13].map((st) => clipFor(KIND.villager, st))).toEqual(["carry_wood", "carry_stone", "carry_water", "carry_berries"]);
    expect([20, 21, 22, 23, 24].map((st) => clipFor(KIND.villager, st))).toEqual(["chop", "mine", "fill", "pick", "butcher"]);
    expect(clipFor(KIND.villager, 14)).toBe("carry_meat"); // carrying meat home from a hunt
    expect(clipFor(KIND.soldier, 9)).toBe("attack"); // the spear thrust
    expect(clipOrFallback((n) => n === "strike", "butcher")).toBe("strike");
    expect(clipFor(KIND.villager, 7)).toBe("build");
    expect(clipFor(KIND.soldier, 8)).toBe("shoot");
    expect(clipFor(KIND.soldier, 1)).toBe("run");
  });
  it("fallbacks: carry walks, work strikes or stands", () => {
    const hero = new Set(["idle", "walk", "run", "die"]);
    expect(clipOrFallback((n) => hero.has(n), "carry_wood")).toBe("walk");
    expect(clipOrFallback((n) => hero.has(n), "chop")).toBe("idle");
    expect(clipOrFallback((n) => n === "strike" || hero.has(n), "mine")).toBe("strike");
    expect(clipOrFallback((n) => n === "carry", "carry_meat")).toBe("carry");
    expect(clipOrFallback(() => false, "shoot")).toBe(null);
  });
});

describe("art 5.7: the artist's villagers, their clips and the bow's loose", () => {
  const lock = readFileSync(new URL("../../art.lock", import.meta.url), "utf8") as string;
  it("workers alternate man and girl by uid; both, and the soldier, are in the art image", () => {
    expect([1, 2, 3, 4].map((u) => modelName(KIND.villager, u))).toEqual(["fang-worker-girl", "fang-worker", "fang-worker-girl", "fang-worker"]);
    expect(modelName(KIND.soldier, 3)).toBe("fang-soldier");
    expect(modelName(KIND.hero, 3)).toBe("fang-hero");
    expect(MODELS).toContain("fang-worker-girl");
    for (const m of ["fang-worker", "fang-worker-girl", "fang-soldier"]) expect(lock, m).toContain(`characters/game/${m}.glb`);
  });
  it("heights from the brief (man 1.72, girl 1.64, soldier 1.76); the stand-in keeps its kind's", () => {
    expect(heightFor(KIND.villager, "fang-worker")).toBe(1.72);
    expect(heightFor(KIND.villager, "fang-worker-girl")).toBe(1.64);
    expect(heightFor(KIND.soldier, "fang-soldier")).toBe(1.76);
    expect(heightFor(KIND.villager, "fang-hero")).toBe(1.75);
  });
  it("every work clip and carry_<load> is named as in the brief; attack, shoot, hit and die play once", () => {
    expect(LOADS).toEqual(["wood", "stone", "water", "berries", "meat"]);
    expect([...ONE_SHOT].sort()).toEqual(["attack", "die", "hide-release", "hit", "shoot"]);
    expect([24, 7, 8].map((st) => clipFor(KIND.villager, st))).toEqual(["butcher", "build", "shoot"]);
    expect(SOLDIER_LOOSE).toBe(1.43);
    expect(SHOOT_CLIP_S).toBe(2.07); // artist round 2 (the server holds state 8 as long: fang_village.SHOOT_S)
  });
});

describe("art 5.6: the vampire at dawn and dusk is never a black shape on black ground", () => {
  const cyc = DAY_S + NIGHT_S;
  const ts: number[] = [];
  for (let t = 0; t < cyc; t += 0.5) ts.push(t);
  const elOf = (dir: number[]) => (Math.asin(dir[1]) * 180) / Math.PI;
  it("the screen model puts the vampires' night meadow at 0.19-0.22 and the humans' at 0.08-0.16", () => {
    const night = DAY_S + NIGHT_S / 2;
    const v = lookAt(night, "normal", VAMPIRES), h = lookAt(night, "normal", HUMANS);
    expect(onScreen(lightAt(v.key, v.key.sun.elevation).open)).toBeGreaterThan(0.18);
    expect(onScreen(lightAt(v.key, v.key.sun.elevation).open)).toBeLessThan(0.23);
    expect(onScreen(lightAt(h.key, h.key.sun.elevation).open)).toBeGreaterThan(0.08);
    expect(onScreen(lightAt(h.key, h.key.sun.elevation).open)).toBeLessThan(0.16);
    expect(SCREEN.dayGround).toBe(0.35);
  });
  it("vampire view, every half second of a whole day: open ground >= 0.12, shade >= 0.06 (at the real sun or moon)", () => {
    for (const sp of ["slow", "normal", "fast"]) for (const t0 of ts) {
      const t = t0 * (sp === "slow" ? 1.5 : sp === "fast" ? 0.5 : 1);
      const l = lookAt(t, sp, VAMPIRES), g = lightAt(l.key, elOf(l.dir));
      expect(onScreen(g.open), `${sp} t=${t}`).toBeGreaterThanOrEqual(VAMP_FLOOR.ground - 1e-9);
      expect(onScreen(g.shade), `${sp} t=${t}`).toBeGreaterThanOrEqual(VAMP_FLOOR.shade - 1e-9);
    }
  });
  it("own vampire >= 0.05 off the shade it hides in (its body or its moon-rim edge), in every phase", () => {
    for (const t of ts) {
      const sep = vampSeparation(lookAt(t, "normal", VAMPIRES).key);
      expect(Math.max(sep.body, sep.edge), `t=${t}`).toBeGreaterThanOrEqual(VAMP_FLOOR.sep - 1e-9);
      expect(hideDarken(lookAt(t, "normal", VAMPIRES).key)).toBeGreaterThanOrEqual(HIDE.lum); // never darker than x 0.6
    }
  });
  it("the hidden edge is a faint cool moon-rim (#c9d6ff, <= +0.08), and hidden still reads >= 30% darker", () => {
    expect(VAMP_FLOOR.rimColor).toBe("#c9d6ff");
    expect(VAMP_FLOOR.rim).toBeLessThanOrEqual(0.08);
    expect(HIDE.lum).toBeLessThanOrEqual(0.7);
  });
  it("the human view is unchanged (no floor: humans need light)", () => {
    expect(lookAt(cyc + 10, "normal", HUMANS).key).toEqual(LIGHT_KEYS.dawn);
    const night = DAY_S + NIGHT_S / 2, h = lookAt(night, "normal", HUMANS);
    expect(onScreen(lightAt(h.key, 0).shade)).toBeLessThan(VAMP_FLOOR.shade * 3); // stays dark; never lifted
  });
});

describe("step 6: the vampire core's clips, bodies and tiles", () => {
  const S = STATE_6;
  it("states 30-36 play the step 6 clips by name, falling back to the vampire's existing clips", () => {
    expect([S.feeding, S.dragging, S.covering, S.sleeping].map((s) => clipFor(KIND_6.vampire, s))).toEqual(["feed", "hide-drag", "hide-cover", "sleep"]);
    expect(clipFor(KIND_6.villager, S.drained)).toBe("die");
    expect(clipFor(KIND_6.villager, S.sinking)).toBe("die");
    const old = new Set(["idle", "walk", "run", "strike", "die"]); // fang-vampire today
    for (const c of ["feed", "hide-drag", "hide-cover", "sleep", "attack"]) expect(clipOrFallback((n) => old.has(n), c), c).not.toBe(null);
    expect(clipOrFallback((n) => n === "feed" || n === "idle", "feed")).toBe("feed"); // the real file wins once it lands
  });
  it("a fresh fall stands where it fell; a dragged body glides (nothing snaps)", () => {
    const a = [{ uid: 1, kind: 2, x: 0, y: 0, a: 0, state: 1, hp: 50 }], b = [{ uid: 1, kind: 2, x: 1, y: 0, a: 0, state: S.dead, hp: 0 }];
    expect(blendUnits(a, b, 0.5)[0].x).toBe(1);
    const c = [{ ...b[0], x: 2 }];
    expect(blendUnits(b, c, 0.5)[0].x).toBe(1.5);
  });
  it("tiles dim with nothing to do (never hidden); feed and hide only by night", () => {
    const me = { u: 9 };
    const v = { uid: 9, kind: KIND_6.vampire, x: 100, y: 100, a: 0, state: 0, hp: 100 };
    const body = { uid: 3, kind: KIND_6.villager, x: 101.5, y: 100, a: 0, state: S.dead, hp: 0 };
    const spots = [{ x: 103, y: 100 }];
    expect(vampireTiles(me, [v, body], true, spots)).toEqual({ strike: false, feed: true, hide: true, nest: true });
    expect(vampireTiles(me, [v, body], false, [])).toEqual({ strike: false, feed: false, hide: false, nest: false });
    // N16: dragging, H lights only from 3 m off the fall spot; N and F wait for the drop
    expect(vampireTiles({ ...me, act: "drag", drag: [9, 12] as [number, number] }, [v, body], true, spots)).toEqual({ strike: false, feed: false, hide: false, nest: false });
    expect(vampireTiles({ ...me, act: "drag", drag: [9, 30] as [number, number] }, [v, body], true, spots)).toEqual({ strike: false, feed: false, hide: true, nest: false });
    expect(vampireTiles(me, [v, { ...body, state: S.drained }], true, [])).toMatchObject({ feed: false, hide: true });
    expect(vampireTiles(me, [v, { ...body, state: 0, hp: 100 }], true, [])).toMatchObject({ strike: true });
    expect(vampireTiles(me, [], true, spots)).toEqual({ strike: false, feed: false, hide: false, nest: false });
  });
  it("X lights beside a building this side knows, by the server's reach; a beast's own rules; never during a channel", () => {
    const v = { uid: 9, kind: KIND_6.vampire, x: 100, y: 100, a: 0, state: 0, hp: 100 };
    const row = (kind: string, y0: number, more = {}) => ({ bid: 5, kind, x0: 98, x1: 102, y0, y1: y0 + 2, stone: false, stage: 3, hp: 100, solid: true, ...more }) as any;
    const lit = (rows: any[], me = {}) => vampireTiles({ u: 9, ...me }, [v], true, [], rows).strike;
    for (const k of ["wall", "gate", "tower", "torch", "brazier", "bell", "storehouse"]) expect(lit([row(k, 102)]), k).toBe(true);
    expect(lit([row("gate", 102.1)])).toBe(false);
    expect(lit([row("wall", 101, { solid: false, stage: 0 })])).toBe(false); // a site not begun can't be hit
    expect(lit([])).toBe(false);
    for (const act of ["feed", "ritual", "sabotage"]) expect(lit([row("gate", 101)], { act }), act).toBe(false);
    expect(lit([row("gate", 101)], { act: "drag" })).toBe(true); // X drops the body first
    const at = (kind: number) => ({ x: 100, y: 100, kind });
    expect([KIND_6.bear, KIND_6.boar, KIND_6.wolf].map((k) => canClaw([row("wall", 101)], at(k)))).toEqual([true, true, false]);
    expect(canClaw([row("tower", 101)], at(KIND_6.bear))).toBe(false);
  });
  it("the nest bearing and the burn list", () => {
    expect(bearing(0, 0, 0, 60)).toBe("60 m N");
    expect(bearing(0, 0, 42, 42)).toBe("59 m NE");
    expect(bearing(0, 0, -10, -10)).toBe("14 m SW");
    expect(bearing(0, 0, 1, 1)).toBe("here");
    expect([...burning([5, 18, 7, 3]).entries()]).toEqual([[5, 1.8], [7, 0.3]]);
  });
});

describe("the scene viewer carries the sun burn (art 6.2)", () => {
  it("maps the view's sun list to uid -> seconds in the sun, empty when nobody burns", async () => {
    const { fangViewer } = await import("./fangLogic");
    const v = fangViewer({ side: 1, u: 7, hidden: true }, 0.6, [7, 25, 12, 3]);
    expect(v).toMatchObject({ side: 1, uid: 7, hidden: true, timeFactor: 0.6 });
    expect([...v.burn]).toEqual([[7, 2.5], [12, 0.3]]);
    expect(fangViewer(null, 1, undefined).burn.size).toBe(0);
    expect(fangViewer(null, 1, undefined).side).toBe(0);
  });
  it("fang.ts draws the scene with it (the burn reaches fangScene's Viewer.burn)", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node)
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("./fang.ts", import.meta.url), "utf8") as string;
    expect(src).toMatch(/scene\.draw\([^)]*fangViewer\(me, factor\(speed\), sun, HUMANS\), follows: !steered \}\)/);
    expect(src).toMatch(/sun = g\.sun;/);
  });
});

describe("bodies: pale only when drained (verifier round 3)", () => {
  it("a never-fed body sinking under a hide keeps its colour; a drained one stays pale", async () => {
    const { isBody, isDrained, isSinking, clipFor } = await import("./fangLogic");
    expect(STATE_6.sinkingDrained).toBe(37); // fang_vampire.SINKING_DRAINED
    for (const s of [STATE_6.dead, STATE_6.drained, STATE_6.sinking, STATE_6.sinkingDrained]) {
      expect(isBody(s)).toBe(true);
      expect(clipFor(KIND_6.stag, s)).toBe("die"); // fallen pose
    }
    expect(isDrained(STATE_6.sinking)).toBe(false);
    expect(isDrained(STATE_6.dead)).toBe(false);
    expect(isDrained(STATE_6.drained) && isDrained(STATE_6.sinkingDrained)).toBe(true);
    expect(isSinking(STATE_6.sinking) && isSinking(STATE_6.sinkingDrained) && !isSinking(STATE_6.drained)).toBe(true);
  });
});

describe("a sleeping vampire stays lying (owner 2026-12-19, the Menagerie Lie down popped upright at ~3 s)", () => {
  it("the sleeping state plays the sleep clip (lying throughout, art 6.1) on a loop, never a one-shot that hands back to idle", async () => {
    const { clipFor, ONE_SHOT } = await import("./fangLogic");
    expect(clipFor(KIND_6.vampire, STATE_6.sleeping)).toBe("sleep");
    expect(ONE_SHOT.has("sleep")).toBe(false);
  });
});
