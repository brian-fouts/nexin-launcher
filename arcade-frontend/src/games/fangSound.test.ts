// Of Fire and Fang's sounds (art brief step 11 task 3): the event -> clip mapping and levels, the K1 rule (a sound only
// for what this view holds and shows on the canvas), distance and pan, the rate limits, the lazy ff_* loader, and no
// allocation on the frame path (A1).
// @ts-ignore: Node builtins (vitest runs in Node; the app has no @types/node)
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { KIND, STATE, WORKING } from "./fangLogic";
import { BELL_FLOOR, FF_CLIPS, FangSound, LOON_DB, LOON_GAP, LOON_NIGHT, LOON_PAN, LOOP_DB, QUIET_S, RateGate, SFX, VERDICT_S, distDb, panOf, rowSound, volOf, workSound, type SfxKey } from "./fangSound";

const W = 1000, H = 600;
/** A flat camera: map x 0..100 -> canvas x 0..W, map y 0..60 -> canvas y H..0; off that box = off screen. */
const flatScreen = (x: number, y: number, w: number, h: number, out: Float64Array) => {
  out[0] = (x / 100) * w; out[1] = h - (y / 60) * h;
  return x >= 0 && x <= 100 && y >= 0 && y <= 60;
};
type Call = { clip: string; vol: number; pan: number; delay: number; exact?: boolean };
function rig(rand?: () => number) {
  const calls: Call[] = [];
  const loops: { clip: string; vol: number; pan: number }[] = [];
  const s = new FangSound({
    onScreen: flatScreen,
    play: ((clip: string, o: any) => { calls.push({ clip, vol: o.vol, pan: o.pan ?? 0, delay: o.delay ?? 0, exact: o.exact }); }) as any,
    loop: (clip) => { const l = { clip, vol: 0, pan: 0 }; loops.push(l); return { get vol() { return l.vol; }, set(v: number, p = 0) { l.vol = v; l.pan = p; }, stop() { l.vol = -1; } }; },
    load: () => Promise.resolve(),
    ready: () => true,
    rand,
  });
  s.log = [];
  return { s, calls, loops };
}
const loaded = async (s: FangSound) => { s.ensureLoaded(); await Promise.resolve(); await Promise.resolve(); };
/** One unit row: [uid, kind, x*10, y*10, angle, state, hp]. */
const row = (uid: number, kind: number, x: number, y: number, state: number, hp = 100) => [uid, kind, x * 10, y * 10, 0, state, hp];
const T0 = 100; // the match's first frame (s); events from T0 + QUIET_S on

describe("Fang sound mapping (brief step 11 task 3)", () => {
  it("every event plays one of the brief's ff_* clips, which exist; never thud, boom, groan, whoosh, zap or e_*", () => {
    for (const d of Object.values(SFX)) {
      expect(FF_CLIPS).toContain(d.clip);
      expect(d.clip).not.toMatch(/thud|boom|groan|whoosh|zap|^e_/);
    }
    // pass B: ff_stone and ff_wall_break are Epidemic files (never in git; deploy.sh copies them in), credited as such
    const credits = readFileSync(new URL("../../public/sfx/CREDITS.txt", import.meta.url), "utf8");
    const epidemic = (c: string) => credits.includes(`\n  ${c}.mp3: Epidemic Sound (subscription)\n`);
    for (const c of FF_CLIPS) expect(existsSync(new URL(`../../public/sfx/${c}.mp3`, import.meta.url)) || epidemic(c), c).toBe(true);
    expect(new Set(FF_CLIPS).size).toBe(35);
    // every one-shot clip of the brief has an event; the rest are the loops
    const used = new Set<string>(Object.values(SFX).map((d) => d.clip));
    expect(FF_CLIPS.filter((c) => !used.has(c)).sort()).toEqual(["ff_amb_day", "ff_amb_night", "ff_burn", "ff_fire_loop", "ff_loon", "ff_torch"]); // + the loon, played by frame
  });
  it("arrows sound like bows and arrows: loose + a land sound, never an explosion", () => {
    expect([SFX.loose.clip, SFX.arrowBody.clip, SFX.arrowWood.clip, SFX.arrowGround.clip]).toEqual(["ff_bow_loose", "ff_arrow_body", "ff_arrow_wood", "ff_arrow_ground"]);
  });
  it("the brief's heard levels, own / others', never above -22 dB", () => {
    const want: Partial<Record<SfxKey, [number, number]>> = { bell: [-24, -24], loose: [-32, -38], arrowBody: [-32, -38], swing: [-32, -38],
      claw: [-32, -38], chop: [-36, -36], stone: [-36, -36], build: [-36, -36], water: [-36, -36], bear: [-30, -30], wolf: [-30, -30],
      fireCatch: [-30, -30], dawn: [-30, -30], dusk: [-30, -30] };
    for (const [k, [o, x]] of Object.entries(want)) expect([SFX[k as SfxKey].own, SFX[k as SfxKey].other]).toEqual([o, x]);
    for (const d of Object.values(SFX)) expect(Math.max(d.own, d.other)).toBeLessThanOrEqual(-22);
    expect(LOOP_DB).toEqual({ burn: -30, fire: -30, amb: -40, torch: -42 });
    expect(volOf(-24)).toBeCloseTo(0.631, 3); // vol = 10^((heard + 20) / 20)
    expect(volOf(-40)).toBeCloseTo(0.1, 5);
  });
  it("unit-row changes -> events (first sight never sounds)", () => {
    const p = (s: number, hp = 100) => ({ s, hp });
    expect(rowSound(KIND.villager, null, STATE.attacking, 100)).toBeNull();
    expect(rowSound(KIND.hero, p(STATE.idle), STATE.attacking, 100)).toBe("swing");
    expect(rowSound(KIND.soldier, p(STATE.moving), STATE.attacking, 100)).toBe("swing");
    expect(rowSound(KIND.vampire, p(STATE.moving), STATE.attacking, 100)).toBe("claw");
    expect(rowSound(KIND.bear, p(STATE.moving), STATE.attacking, 100)).toBe("bear");
    expect(rowSound(KIND.boar, p(STATE.moving), STATE.attacking, 100)).toBe("boar");
    expect(rowSound(KIND.wolf, p(STATE.moving), STATE.attacking, 100)).toBe("wolf");
    expect(rowSound(KIND.villager, p(STATE.idle, 100), STATE.idle, 80)).toBe("hit");
    expect(rowSound(KIND.villager, p(STATE.idle, 100), STATE.dead, 0)).toBe("fall");
    expect(rowSound(KIND.villager, p(STATE.dead, 0), STATE.drained, 0)).toBeNull(); // a body stays a body
    expect(rowSound(KIND.stag, p(STATE.grazing, 100), STATE.grazing, 60)).toBe("deer"); // the herd's alarm
    expect(rowSound(KIND.vampire, p(STATE.idle), STATE.feeding, 100)).toBe("feed");
    expect(rowSound(KIND.vampire, p(STATE.attacking), STATE.attacking, 100)).toBeNull(); // one swing, one sound
    expect([workSound(WORKING), workSound(WORKING + 1), workSound(WORKING + 2), workSound(WORKING + 3), workSound(STATE.building)])
      .toEqual(["chop", "stone", "water", null, "build"]);
  });
});

describe("Fang sound K1: only what this view holds, on the canvas", () => {
  it("an off-screen swing makes no sound; the same swing on screen does", async () => {
    const { s, calls } = rig();
    await loaded(s);
    s.listen(1, 0, 50, 30, W, H);
    s.frame(T0, 0, undefined, [], false);
    const t = T0 + QUIET_S + 1;
    s.rows([...row(1, KIND.hero, 50, 30, 0), ...row(5, KIND.villager, 150, 30, 0), ...row(6, KIND.villager, 55, 30, 0)], t);
    s.rows([...row(1, KIND.hero, 50, 30, 0), ...row(5, KIND.villager, 150, 30, STATE.attacking), ...row(6, KIND.villager, 55, 30, STATE.attacking)], t + 0.1);
    expect(calls.map((c) => c.clip)).toEqual(["ff_swing"]);
    expect(s.log!.find((l) => l.x === 150)).toMatchObject({ key: "swing", played: false, why: "off screen" });
  });
  it("a hidden unit (not in the rows) never sounds: its arrow's loose is skipped, only the land you see plays", async () => {
    const { s, calls } = rig();
    await loaded(s);
    s.listen(1, 1, 50, 30, W, H); // a vampire
    s.frame(T0, 1, undefined, [], false);
    const t = T0 + QUIET_S + 1;
    s.rows(row(1, KIND.vampire, 50, 30, 0), t);
    s.fx({ k: "arrow", a: 77, x0: 60, y0: 30, x1: 50, y1: 30, tg: 1, h: 1, fl: 0.4, lo: 1430, tw: 0 }, t, () => null, () => false);
    expect(calls).toEqual([]); // ruling R3: a hit on a vampire waits for the landing verdict
    s.frame(t + 1.83 + VERDICT_S, 1, undefined, [], false); // no arrowmiss came: the body hit, at landing + VERDICT_S
    expect(calls.map((c) => c.clip)).toEqual(["ff_arrow_body"]);
    expect(calls[0].delay).toBe(0);
    // the same shot from an archer you see: loose at the loose, then the land
    s.rows([...row(1, KIND.vampire, 50, 30, 0), ...row(78, KIND.soldier, 60, 30, STATE.shooting)], t + 2.1);
    s.rows([...row(1, KIND.vampire, 50, 30, 0), ...row(78, KIND.soldier, 60, 30, STATE.shooting)], t + 2.2);
    s.fx({ k: "arrow", a: 78, x0: 60, y0: 30, x1: 52, y1: 31, tg: 1, h: 0, fl: 0.3, lo: 1430, tw: 0 }, t + 2.3, () => null, () => false);
    expect(calls.slice(1).map((c) => [c.clip, Math.round(c.delay * 100) / 100])).toEqual([["ff_bow_loose", 1.43], ["ff_arrow_ground", 1.73]]);
  });
  it("ruling R3: a dodged arrow (fx arrowmiss) plays the miss sound at its aim spot and never the body hit", async () => {
    const { s, calls } = rig();
    await loaded(s);
    s.listen(1, 1, 50, 30, W, H); // the vampire it was shot at
    s.frame(T0, 1, undefined, [], false);
    const t = T0 + QUIET_S + 1;
    s.rows(row(1, KIND.vampire, 52, 30, 0), t);
    s.fx({ k: "arrow", a: 77, x0: 60, y0: 30, x1: 50, y1: 30, tg: 1, h: 1, fl: 0.4, lo: 0, tw: 0 }, t, () => null, () => false);
    s.fx({ k: "arrowmiss", a: 77, tg: 1, x: 50, y: 30 }, t + 0.47, () => null, () => false); // the verdict, just after landing
    for (let k = 0; k < 20; k++) s.frame(t + 0.5 + k * 0.05, 1, undefined, [], false);
    expect(calls.map((c) => c.clip)).toEqual(["ff_arrow_ground"]);
    expect(calls.some((c) => c.clip === "ff_arrow_body")).toBe(false);
    s.fx({ k: "arrow", a: 77, x0: 60, y0: 30, x1: 50, y1: 30, tg: 1, h: 1, fl: 0.4, lo: 0, tw: 0 }, t + 2, () => null, () => false);
    s.fx({ k: "arrowmiss", a: 77, tg: 1, x: 50, y: 30 }, t + 2.1, () => null, () => true); // early verdict, into a wall
    expect(calls.slice(1).map((c) => [c.clip, Math.round(c.delay * 100) / 100])).toEqual([["ff_arrow_wood", 0.3]]);
    s.fx({ k: "arrow", a: 77, x0: 60, y0: 30, x1: 50, y1: 30, tg: 1, h: 1, fl: 0.4, lo: 0, tw: 0 }, t + 4, () => null, () => false);
    s.frame(t + 4.4 + VERDICT_S - 0.01, 1, undefined, [], false);
    expect(calls.length).toBe(2); // a real hit waits for the verdict ...
    s.frame(t + 4.4 + VERDICT_S, 1, undefined, [], false);
    expect(calls.slice(2).map((c) => c.clip)).toEqual(["ff_arrow_body"]); // ... then sounds in the body
  });
  it("an arrow hit is one land sound (no extra body hit when the HP drops); a miss into a wall thunks into wood", async () => {
    const { s, calls } = rig();
    await loaded(s);
    s.listen(1, 0, 50, 30, W, H);
    s.frame(T0, 0, undefined, [], false);
    const t = T0 + QUIET_S + 1;
    s.rows([...row(1, KIND.hero, 50, 30, 0), ...row(9, KIND.vampire, 54, 30, 1)], t);
    s.fx({ k: "arrow", a: 1, x0: 50, y0: 30, x1: 54, y1: 30, tg: 9, h: 1, fl: 0.2, lo: 0, tw: 0 }, t, () => null, () => false);
    s.rows([...row(1, KIND.hero, 50, 30, 0), ...row(9, KIND.vampire, 54, 30, 1, 70)], t + 0.2);
    s.frame(t + 0.2 + VERDICT_S, 0, undefined, [], false); // ruling R3: no arrowmiss, so the body hit
    s.fx({ k: "arrow", a: 1, x0: 50, y0: 30, x1: 56, y1: 32, tg: 9, h: 0, fl: 0.2, lo: 0, tw: 0 }, t + 1, () => null, () => true);
    expect(calls.map((c) => c.clip)).toEqual(["ff_bow_loose", "ff_arrow_body", "ff_bow_loose", "ff_arrow_wood"]);
    expect(calls[0].vol).toBeCloseTo(volOf(-32), 5); // your own shot
  });
  it("nothing in the first 2 s after load but the ambience", async () => {
    const { s, calls, loops } = rig();
    await loaded(s);
    s.listen(1, 0, 50, 30, W, H);
    s.frame(T0, 0, undefined, [[52, 30, 10, 1]], true);
    s.rows(row(6, KIND.villager, 55, 30, 0), T0 + 0.5);
    s.rows(row(6, KIND.villager, 55, 30, STATE.attacking), T0 + 0.6);
    s.fx({ k: "bell", b: 3 }, T0 + 1, () => [50, 30], () => false);
    expect(calls).toEqual([]);
    expect(loops.find((l) => l.clip === "ff_amb_day")).toBeUndefined(); // rejected 2026-12-20: no day loop
    expect(loops.find((l) => l.clip === "ff_torch")?.vol ?? 0).toBe(0);
  });
  it("level by distance from your character (full to 8 m, -6 dB per doubling, silent past 45 m) and pan by screen x", async () => {
    expect(distDb(5)).toBe(0); expect(distDb(16)).toBeCloseTo(-6, 9); expect(distDb(32)).toBeCloseTo(-12, 9); expect(distDb(46)).toBe(-Infinity);
    expect(panOf(0, W)).toBe(-0.6); expect(panOf(W, W)).toBe(0.6); expect(panOf(W / 2, W)).toBe(0);
    const { s, calls } = rig();
    await loaded(s);
    s.listen(1, 0, 4, 30, W, H);
    s.frame(T0, 0, undefined, [], false);
    const t = T0 + QUIET_S + 1;
    const units = (st: number) => [...row(1, KIND.hero, 4, 30, 0), ...row(6, KIND.villager, 20, 30, st), ...row(7, KIND.villager, 60, 30, st)];
    s.rows(units(0), t); s.rows(units(STATE.attacking), t + 0.1);
    expect(calls).toHaveLength(1); // the one at 56 m is on screen but too far
    expect(calls[0].vol).toBeCloseTo(volOf(-38 - 6), 5); // others' swing at 16 m
    expect(calls[0].pan).toBeCloseTo(panOf(200, W), 5);
  });
  it("the bell is heard by the side it tells at any distance, never below -30", async () => {
    const { s, calls } = rig();
    await loaded(s);
    s.listen(1, 0, 5, 5, W, H);
    s.frame(T0, 0, undefined, [], false);
    s.fx({ k: "bell", b: 3 }, T0 + 3, () => [400, 400], () => false);
    expect(calls.map((c) => [c.clip, c.exact])).toEqual([["ff_bell", true]]);
    expect(calls[0].vol).toBeCloseTo(volOf(BELL_FLOOR), 5);
  });
  it("burn loops only for a burning vampire this view shows on screen; torches on the 4 lit lights nearest you", async () => {
    const { s, loops } = rig();
    await loaded(s);
    s.listen(1, 0, 50, 30, W, H);
    s.frame(T0, 0, undefined, [], false);
    const t = T0 + QUIET_S + 1;
    s.rows([...row(1, KIND.hero, 50, 30, 0), ...row(9, KIND.vampire, 52, 30, 0)], t);
    s.frame(t, 0, [9, 30, 44, 50], [], false); // 44: not in the rows (hidden from you)
    const burn = loops.find((l) => l.clip === "ff_burn")!;
    expect(burn.vol).toBeCloseTo(volOf(-30), 5);
    s.frame(t + 0.1, 0, [44, 50], [], false);
    expect(burn.vol).toBe(0);
    const lights = [[51, 30, 10, 1], [70, 30, 10, 1], [52, 31, 10, 0], [53, 30, 10, 1], [55, 30, 10, 1], [60, 30, 10, 1], [90, 59, 10, 1]];
    s.frame(t + 0.2, 1, undefined, lights, true);
    const torch = loops.filter((l) => l.clip === "ff_torch");
    expect(torch).toHaveLength(4);
    expect(torch.map((l) => l.pan).sort((a, b) => a - b).map((p) => Math.round(p * 1000) / 1000))
      .toEqual([51, 53, 55, 60].map((x) => Math.round(panOf((x / 100) * W, W) * 1000) / 1000).sort((a, b) => a - b));
    expect(loops.find((l) => l.clip === "ff_amb_night")!.vol).toBeCloseTo(volOf(-40), 5); // full night
    expect(loops.find((l) => l.clip === "ff_amb_day")).toBeUndefined();
  });
});

describe("Fang sound rate limits", () => {
  it("the hiss at most once per 4 s per vampire; two vampires each hiss", () => {
    const g = new RateGate();
    expect(g.ok("hiss", 10, 1)).toBe(true);
    expect(g.ok("hiss", 12, 1)).toBe(false);
    expect(g.ok("hiss", 12, 2)).toBe(true);
    expect(g.ok("hiss", 14.01, 1)).toBe(true);
  });
  it("a whole-event gap: the deer alarm once per 6 s whichever deer", () => {
    const g = new RateGate();
    expect(g.ok("deer", 0, 4)).toBe(true);
    expect(g.ok("deer", 3, 5)).toBe(false);
    expect(g.ok("deer", 6, 5)).toBe(true);
  });
  it("a chopping worker repeats ff_chop at its gap, not every view", async () => {
    const { s, calls } = rig();
    await loaded(s);
    s.listen(1, 0, 50, 30, W, H);
    s.frame(T0, 0, undefined, [], false);
    for (let i = 0; i < 30; i++) s.rows(row(6, KIND.villager, 52, 30, WORKING), T0 + QUIET_S + i * 0.1); // 3 s of views
    expect(calls.filter((c) => c.clip === "ff_chop")).toHaveLength(3); // at 0.1, 1.2, 2.3 s (first sight is silent)
  });
});

describe("Fang sound loader (lazy, Fang only)", () => {
  it("unlock fetches no ff_*; the match fetches all 30 once, only after unlock", async () => {
    const fetched: string[] = [];
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
    vi.stubGlobal("AudioContext", class {
      currentTime = 0; state = "running"; destination = {};
      createGain() { return { gain: { value: 1 }, connect: (x: any) => x }; }
      decodeAudioData(b: any) { return Promise.resolve(b); }
      resume() {}
    });
    vi.stubGlobal("fetch", (u: string) => { fetched.push(u); return Promise.resolve({ arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }); });
    vi.resetModules();
    const audio = await import("../audio");
    const { FangSound: Fresh, FF_CLIPS: clips } = await import("./fangSound");
    const s = new Fresh({ onScreen: flatScreen });
    s.ensureLoaded(); // before any click: nothing
    expect(fetched).toEqual([]);
    audio.unlock();
    expect(fetched.some((u) => u.includes("/ff_"))).toBe(false); // not in the global FILES
    const n = fetched.length;
    s.ensureLoaded(); s.ensureLoaded();
    for (let i = 0; i < 10; i++) await Promise.resolve();
    expect(fetched.slice(n).sort()).toEqual(clips.map((c) => `/sfx/${c}.mp3`).sort());
    await new Promise((r) => setTimeout(r, 0));
    expect(s.loaded).toBe(true);
    expect(audio.hasClip("ff_bell")).toBe(true);
    vi.unstubAllGlobals();
  });
});

describe("Fang sound: the loon by day, now and then (owner 2026-12-20)", () => {
  const run = (s: FangSound, from: number, to: number, night: (t: number) => number) => { for (let t = from; t <= to; t += 0.5) s.frame(t, night(t), undefined, [], false); };
  it("calls every 30-90 s by day at a gentle random level and pan, never by night, and waits afresh at dawn", async () => {
    let i = 0;
    const seq = [0, 0.999, 0.5, 0.25, 0.75, 0.1, 0.9, 0.3]; // the waits and the level/pan draws, in turn
    const { s, calls } = rig(() => seq[i++ % seq.length]);
    await loaded(s);
    s.listen(1, 0, 50, 30, W, H);
    run(s, T0, T0 + 600, () => 0); // ten minutes of day
    const at = s.log!.filter((l) => l.key === "loon").map((l) => l.t);
    expect(at.length).toBeGreaterThanOrEqual(600 / 90 - 1);
    const gaps = [at[0], ...at.slice(1).map((t, k) => t - at[k])];
    for (const g of gaps) { expect(g).toBeGreaterThanOrEqual(LOON_GAP[0]); expect(g).toBeLessThanOrEqual(LOON_GAP[1] + 0.5); }
    expect(Math.min(...gaps)).toBeLessThan(31); expect(Math.max(...gaps)).toBeGreaterThan(89); // the whole range is used
    const loon = calls.filter((c) => c.clip === "ff_loon");
    expect(loon.length).toBe(at.length);
    for (const c of loon) {
      expect(c.vol).toBeLessThanOrEqual(volOf(LOON_DB) + 1e-9); expect(c.vol).toBeGreaterThanOrEqual(volOf(LOON_DB - 3) - 1e-9);
      expect(Math.abs(c.pan)).toBeLessThanOrEqual(LOON_PAN);
      expect(c.exact).toBe(true);
    }
    // night: no call, however long; dawn starts a fresh wait (no call at once)
    const n0 = loon.length;
    run(s, T0 + 600.5, T0 + 1200, () => LOON_NIGHT);
    expect(calls.filter((c) => c.clip === "ff_loon").length).toBe(n0);
    run(s, T0 + 1200.5, T0 + 1200.5 + LOON_GAP[0] - 1, () => 0);
    expect(calls.filter((c) => c.clip === "ff_loon").length).toBe(n0);
  });
  it("skips a call while this view shows a fight", async () => {
    const { s, calls } = rig(() => 0);
    await loaded(s);
    s.listen(1, 0, 50, 30, W, H);
    s.rows([...row(1, KIND.hero, 50, 30, 0), ...row(2, KIND.wolf, 52, 30, 0)], T0);
    s.rows([...row(1, KIND.hero, 50, 30, STATE.attacking), ...row(2, KIND.wolf, 52, 30, STATE.attacking)], T0 + 1);
    run(s, T0, T0 + 40, () => 0);
    expect(calls.some((c) => c.clip === "ff_loon")).toBe(false);
    expect(s.log!.some((l) => l.key === "loon" && l.why === "fight in view")).toBe(true);
  });
});

describe("Fang sound: no allocation a frame (A1)", () => {
  it("1000 frames make each loop once; the frame path holds no new, spread, map/filter/slice or closure", async () => {
    const { s, loops } = rig();
    await loaded(s);
    s.listen(1, 0, 50, 30, W, H);
    const lights = [[51, 30, 10, 1], [70, 30, 10, 1], [53, 30, 10, 1], [55, 30, 10, 1], [60, 30, 10, 1]];
    s.rows([...row(1, KIND.hero, 50, 30, 0), ...row(9, KIND.vampire, 52, 30, 0)], T0);
    for (let i = 0; i < 1000; i++) s.frame(T0 + i / 60, (i % 100) / 100, [9, 30], lights, true);
    expect(loops.map((l) => l.clip).sort()).toEqual(["ff_amb_night", "ff_burn", "ff_torch", "ff_torch", "ff_torch", "ff_torch"]);
    const src = readFileSync(new URL("./fangSound.ts", import.meta.url), "utf8") as string;
    const body = (name: string) => { const i = src.indexOf(`\n  ${name}(`); const j = src.indexOf("\n  }\n", i); return src.slice(i, j); };
    for (const f of ["frame", "private nearestTorches", "private place", "private loonTick"]) {
      const b = body(f);
      expect(b.length).toBeGreaterThan(50);
      expect(b).not.toMatch(/\bnew |\.\.\.|\.map\(|\.filter\(|\.slice\(|=>|\[[^\]]*,[^\]]*\] ?[;)]/);
    }
  });
});

describe("RP step 13: the hammer, the bar, the brazier", () => {
  it("a mallet blow is a tap on wood or on stone, at its own level, once a blow per worker", async () => {
    const { s, calls } = rig(); await loaded(s);
    s.listen(1, 0, 50, 30, W, H); s.frame(T0, 0, undefined, [], false);
    const t = T0 + QUIET_S + 1;
    s.blow(40, 50, 30, false, t); s.blow(41, 52, 30, true, t);
    expect(calls.map((c) => c.clip)).toEqual(["ff_repair", "ff_repair_stone"]);
    s.blow(40, 50, 30, false, t + 0.1); // the same blow, not a second one
    expect(calls.length).toBe(2);
    s.blow(40, 500, 30, false, t + 2); // off this screen: silent (K1)
    expect(calls.length).toBe(2);
  });
  it("fx sab: the bar's break or the brazier's fall, at the building", async () => {
    const { s, calls } = rig(); await loaded(s);
    s.listen(1, 0, 50, 30, W, H); s.frame(T0, 0, undefined, [], false);
    const t = T0 + QUIET_S + 1, at = (b: number): [number, number] | null => (b === 7 ? [50, 30] : b === 8 ? [52, 30] : null);
    s.fx({ k: "sab", b: 7, kd: "gate" }, t, at, () => false);
    s.fx({ k: "sab", b: 8, kd: "brazier" }, t + 1, at, () => false);
    s.fx({ k: "sab", b: 9, kd: "gate" }, t + 2, at, () => false); // a building this view doesn't hold
    expect(calls.map((c) => c.clip)).toEqual(["ff_bar_break", "ff_brazier_fall"]);
  });
  it("a vampire that starts to feed as it loses blood still sounds its feeding; tearing is no claw and no hiss", () => {
    const p = (s: number, hp = 100) => ({ s, hp } as any);
    expect(rowSound(KIND.vampire, p(STATE.idle, 100), STATE.feeding, 80)).toBe("feed");
    expect(rowSound(KIND.vampire, p(STATE.feeding, 100), STATE.feeding, 80)).toBe("hit"); // hit while it feeds
    expect(rowSound(KIND.vampire, p(STATE.idle), STATE.tearing, 100)).toBeNull();
    expect(rowSound(KIND.villager, p(STATE.idle), STATE.repairing, 100)).toBeNull();
  });
});
