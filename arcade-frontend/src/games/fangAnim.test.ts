// AS4 (plan "Animation state graphs", docs/arcade/of-fire-and-fang.md; cto AG1-AG7): the game's rows through each
// kind's AnimFsm, frame by frame as fangScene.draw runs them (replaces fangSleepTurn.test.ts: the sleep turns are
// graph edges now). Clip clocks are simulated: a once-clip ends after its length / the rate the FSM asks for.
import { describe, expect, it } from "vitest";
import { AnimFsm, COMPRESS, CUT_S } from "../art/animGraph";
import { GRAPHS, STEP, animStep, beastWant, deerGait, graphOf, isMoving, isUrgent, playsOnce, viaGaps, wantOf } from "./fangAnim";
import { KIND } from "./fangLogic";

/** fang-vampire's clip lengths (s, menagerie art audit) and the others the runs touch. */
const DUR: Record<string, number> = { "lie-down": 2.73, "get-up": 2.73, sleep: 6.9, idle: 5, run: 1, walk: 1.3, feed: 1.07, attack: 2.43, die: 2, "hide-release": 0.37, graze: 10.67, "graze-up": 0.6, shoot: 2.07 };

type Frame = { s: string; rate: number; snapped: boolean };
/** Runs one unit: `wants` one clipFor name a frame (dt apart), `gone` frames it is out of the view (not drawn). */
/** `speeds` (AS6): the drawn speed each frame (m/s); given, urgency is isUrgent (the scene), else the row alone. */
function sim(kind: number, wants: string[], o: { dt?: number; tf?: number; has?: (c: string) => boolean; gone?: Set<number>; speeds?: number[]; len?: Record<string, number> } = {}): Frame[] {
  const g = graphOf(kind), f = new AnimFsm(g), gaps = viaGaps(g, o.has ?? ((c) => c in DUR));
  const dt = o.dt ?? 0.1, tf = o.tf ?? 1;
  let t = 0, ct = 0, done = false;
  const out: Frame[] = [];
  wants.forEach((want, i) => {
    t += dt;
    if (o.gone?.has(i)) return;
    const urgent = o.speeds ? isUrgent(want, o.speeds[i] ?? 0) : isMoving(want);
    const s = animStep(f, gaps, i, wantOf(g, want), t, tf, urgent, ct, done);
    if (f.changed) { ct = 0; done = false; }
    out.push({ s: g.names[s], rate: f.rate, snapped: STEP.snapped });
    ct += (dt * f.rate) / tf;
    const len = o.len?.[g.clips[g.clip[s]]] ?? DUR[g.clips[g.clip[s]]] ?? 1;
    if (playsOnce(g, s)) done = ct >= len; else ct %= len;
  });
  return out;
}
const rep = (c: string, n: number) => Array<string>(n).fill(c);
const runs = (xs: Frame[]) => xs.reduce<[string, number][]>((r, x) => (r.length && r[r.length - 1][0] === x.s ? r[r.length - 1][1]++ : r.push([x.s, 1]), r), []);
const names = (xs: Frame[]) => runs(xs).map((r) => r[0]);

describe("vampire: sleep turns are graph edges (was sleepTurn)", () => {
  it("idle -> sleep: lie-down once (its 2.73 s), then the sleep loop", () => {
    expect(runs(sim(KIND.vampire, [...rep("idle", 3), ...rep("sleep", 40)]))).toEqual([["idle", 3], ["lie-down", 28], ["sleep", 12]]);
  });

  it("sleep -> idle: get-up once, then idle; a ritual waits for the get-up too", () => {
    expect(names(sim(KIND.vampire, [...rep("sleep", 40), ...rep("idle", 35)]))).toEqual(["sleep", "get-up", "idle"]);
    expect(runs(sim(KIND.vampire, [...rep("sleep", 30), ...rep("ritual", 35)])).slice(-3)).toEqual([["get-up", 28], ["idle", 1], ["ritual", 6]]);
  });

  it("sleeping -> moving (AG7): the get-up plays compressed (2.5x), cut after 0.4 s x the time factor; never sleep -> run", () => {
    for (const tf of [1, 2]) {
      const fr = sim(KIND.vampire, [...rep("sleep", 20), ...rep("run", 20)], { tf, dt: 0.05 });
      expect(names(fr)).toEqual(["sleep", "get-up", "run"]);
      const up = fr.filter((x) => x.s === "get-up");
      expect(up.every((x) => x.rate === COMPRESS)).toBe(true);
      expect(up.length * 0.05).toBeLessThanOrEqual(CUT_S * tf + 0.05 + 1e-9);
    }
  });

  it("a death never waits (mid get-up) and a dead row never leaves die", () => {
    const fr = sim(KIND.vampire, [...rep("sleep", 20), ...rep("idle", 3), ...rep("die", 30)]);
    expect(names(fr)).toEqual(["sleep", "get-up", "die"]);
    expect(fr.findIndex((x) => x.s === "die")).toBe(23);
  });

  it("feed kneel / rise: a model without the AS5 clips fades straight in and out (no stand-in clip)", () => {
    const fr = sim(KIND.vampire, [...rep("idle", 2), ...rep("feed", 10), ...rep("idle", 3)], { has: (c) => c in DUR && c !== "feed-kneel" && c !== "feed-rise" });
    expect(names(fr)).toEqual(["idle", "feed", "idle"]);
    const withClips = sim(KIND.vampire, [...rep("idle", 2), ...rep("feed", 20), ...rep("idle", 20)], { has: () => true });
    expect(names(withClips)).toEqual(["idle", "idle~feed", "feed", "feed~idle", "idle"]);
  });

  it("AS6: standing still after a drain, feed-rise plays its full 0.8 s at rate 1, even through a one-tick move flicker", () => {
    const dt = 0.05, len = { "feed-kneel": 0.93, "feed-rise": 0.8 };
    const wants = [...rep("idle", 2), ...rep("feed", 40), "run", ...rep("idle", 30)]; // the row flickers to move once
    const fr = sim(KIND.vampire, wants, { dt, has: () => true, len, speeds: wants.map(() => 0) });
    const rise = fr.filter((x) => x.s === "feed~idle");
    expect(rise.length * dt).toBeGreaterThanOrEqual(0.8 - 1e-9);
    expect(rise.every((x) => x.rate === 1)).toBe(true);
    expect(names(fr)).toEqual(["idle", "idle~feed", "feed", "feed~idle", "idle"]);
  });

  it("AS6 (AG7): already moving away after a drain, the rise is compressed and cut after 0.4 s x the time factor", () => {
    const dt = 0.05, wants = [...rep("idle", 2), ...rep("feed", 40), ...rep("run", 30)];
    const fr = sim(KIND.vampire, wants, { dt, has: () => true, len: { "feed-rise": 0.8 }, speeds: wants.map((w) => (w === "run" ? 3 : 0)) });
    const rise = fr.filter((x) => x.s === "feed~idle");
    expect(rise.length).toBeGreaterThan(0);
    expect(rise.every((x) => x.rate === COMPRESS)).toBe(true);
    expect(rise.length * dt).toBeLessThanOrEqual(CUT_S + dt + 1e-9);
    expect(isUrgent("run", 0.1)).toBe(false);
    expect(isUrgent("run", 0.2)).toBe(true);
    expect(isUrgent("idle", 5)).toBe(false);
  });

  it("drag: hold -> run lets go first (hide-release), never drag -> run", () => {
    expect(names(sim(KIND.vampire, [...rep("hide-drag", 5), ...rep("hide-drag-hold", 5), ...rep("hide-release", 10), ...rep("run", 5)])))
      .toEqual(["hide-drag", "hide-drag-hold", "hide-release", "idle", "run"]);
    expect(names(sim(KIND.vampire, [...rep("hide-drag", 5), ...rep("run", 10)], { dt: 0.05 }))).toEqual(["hide-drag", "hide-release", "idle", "run"]);
  });
});

describe("repairs and sabotage clips (step 12 art, sent by the server from step 13)", () => {
  const len = { "tear-in": 0.3, tear: 1.1, "tear-end": 0.6, "repair-in": 0.4, repair: 2.1, "repair-end": 0.4667 }, has = (c: string) => c in DUR || c in len;
  it("tear: steps in from the run, loops, and lets go through tear-end; broken off it runs at once", () => {
    const o = { len, has, dt: 0.05 };
    expect(names(sim(KIND.vampire, [...rep("run", 4), ...rep("tear", 40), ...rep("idle", 20)], o))).toEqual(["run", "run~tear", "tear", "tear~idle", "idle"]);
    expect(names(sim(KIND.vampire, [...rep("tear", 30), ...rep("run", 5)], o)).slice(-2)).toEqual(["tear", "run"]);
    expect(names(sim(KIND.vampire, [...rep("tear", 30), ...rep("die", 5)], o)).slice(-2)).toEqual(["tear", "die"]);
  });
  it("repair: a villager's work loop, stepped into from the walk (repair-in); back to idle by a step (repair-end), straight into a walk, a hit or a death", () => {
    const o = { len, has, dt: 0.05 };
    const fr = names(sim(KIND.villager, [...rep("walk", 4), ...rep("repair", 40), ...rep("idle", 20)], o));
    expect(fr).toEqual(["walk", "walk~repair", "repair", "repair~idle", "idle"]);
    expect(names(sim(KIND.villager, [...rep("idle", 4), ...rep("repair", 40)], o))).toEqual(["idle", "idle~repair", "repair"]);
    expect(names(sim(KIND.villager, [...rep("idle", 4), ...rep("repair", 4), ...rep("die", 5)], o))).toEqual(["idle", "idle~repair", "die"]);
    expect(names(sim(KIND.villager, [...rep("idle", 4), ...rep("repair", 10)], { ...o, has: (c) => has(c) && c !== "repair-in" }))).toEqual(["idle", "repair"]);
    for (const to of ["walk", "run", "die"]) expect(names(sim(KIND.villager, [...rep("repair", 30), ...rep(to, 5)], o)).slice(-2)).toEqual(["repair", to]);
  });
});

describe("K1 (AG4): only what this viewer saw", () => {
  it("a unit first seen moving starts in run (no get-up), with no fade", () => {
    const fr = sim(KIND.vampire, rep("run", 5));
    expect(names(fr)).toEqual(["run"]);
    expect(fr[0].snapped).toBe(true);
  });

  it("seen again after fog: it snaps to its row (asleep when it left, running now: no get-up it never saw)", () => {
    const fr = sim(KIND.vampire, [...rep("idle", 2), ...rep("sleep", 38), ...rep("run", 10)], { gone: new Set([40, 41, 42]) });
    expect(names(fr)).toEqual(["idle", "lie-down", "sleep", "run"]);
    expect(names(sim(KIND.vampire, rep("sleep", 3)))).toEqual(["sleep"]); // first seen asleep: asleep (no lie-down it never saw)
    expect(fr[40].snapped).toBe(true);
  });

  it("a body first seen lies dead at once (snap into die, the scene shows its end pose)", () => {
    const fr = sim(KIND.villager, rep("die", 3));
    expect(fr[0]).toEqual({ s: "die", rate: 1, snapped: true });
  });
});

describe("humans, deer and beasts", () => {
  it("soldier: shoot and attack from idle; a moving soldier stops first", () => {
    expect(names(sim(KIND.soldier, [...rep("run", 3), ...rep("shoot", 30)]))).toEqual(["run", "idle", "shoot"]);
    expect(names(sim(KIND.soldier, [...rep("idle", 3), ...rep("guard", 3), ...rep("attack", 3)]))).toEqual(["idle", "guard", "attack"]);
  });

  it("deer: gait by speed with 10% hysteresis; Flee from Graze lifts the head first", () => {
    expect(deerGait("walk", 1.9)).toBe("walk");
    expect(deerGait("walk", 2.3)).toBe("run");
    expect(deerGait("run", 1.9)).toBe("run"); // inside the band: no flicker
    expect(deerGait("run", 1.7)).toBe("walk");
    expect(deerGait("run", 5.2)).toBe("gallop");
    expect(deerGait("gallop", 4.2)).toBe("gallop");
    expect(deerGait("gallop", 3.9)).toBe("run");
    expect(names(sim(KIND.stag, [...rep("graze", 20), ...rep("gallop", 20)], { dt: 0.05 }))).toEqual(["graze", "graze~idle", "idle", "gallop"]);
  });

  it("beasts: attacking -> moving plays no rear (the game graph has none); a dead row stays dead", () => {
    const g = GRAPHS.beast, f = new AnimFsm(g), gaps = viaGaps(g, () => true);
    const seen: string[] = [];
    const rows = [...rep("attack", 5), ...rep("walk", 5), ...rep("death", 5), ...rep("death", 5)];
    rows.forEach((r, i) => {
      const want = beastWant(r === "death", r === "attack", r === "walk");
      animStep(f, gaps, i, want, i * 0.1, 1, r === "walk", 0, true);
      if (seen[seen.length - 1] !== g.names[f.s]) seen.push(g.names[f.s]);
    });
    expect(seen).toEqual(["attack", "stand", "walk", "death"]);
    expect(Object.keys(g.ids).sort()).toEqual(["attack", "death", "stand", "walk"]);
  });
});

describe("budgets (cto AG1, AG2; I2b)", () => {
  it("AG2: animStep, deerGait and the scene's per-frame block allocate nothing (source scan)", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
    const { readFileSync } = await import("node:fs");
    const src: string = readFileSync(new URL("./fangAnim.ts", import.meta.url), "utf8");
    for (const fn of ["export function animStep", "export function deerGait", "export function wantOf", "export function isMoving"]) {
      const body = src.slice(src.indexOf(fn), src.indexOf("\n}\n", src.indexOf(fn)));
      expect(body.length, fn).toBeGreaterThan(40);
      expect(body.replace(/^export function[^\n]*\n/, ""), fn).not.toMatch(/new |=>|`|\{ *\w+:|\.map\(|\.filter\(/);
    }
    const scene: string = readFileSync(new URL("./fangScene.ts", import.meta.url), "utf8");
    const block = scene.slice(scene.indexOf("      const tf = viewer.timeFactor ?? 1;"), scene.indexOf("      if (u.uid === viewer.uid && viewer.side === VAMPIRES)"));
    expect(block).toContain("animStep(a.fsm, a.gaps, this.frameNo");
    expect(block).not.toMatch(/new |`|=> |\.map\(|\.filter\(|\[\]/);
    // cto advisory (AS4 PASS e596ccf4): the actor loop's map -> scene step fills a scratch pair, no [x, y] per actor
    const loop = scene.slice(scene.indexOf("    for (const u of units) {\n      if (beastOf(u.kind)) continue;"), scene.indexOf("    if (this.drag.draw(units, dt, this.anchorOf))"));
    expect(loop.length).toBeGreaterThan(1000);
    expect(loop).toContain("toScene(ux, uy, SCENE_XZ)");
    expect(loop).not.toMatch(/toScene\([^,()]+,[^,()]+\)/); // every toScene in the loop passes the scratch
    expect(loop).not.toMatch(/const \[\w+, \w+\] = toScene/); // (destructuring would allocate an iterator)
    const beasts: string = readFileSync(new URL("./fangBeastView.ts", import.meta.url), "utf8");
    expect(beasts).toContain("toScene(u.x, u.y, SCENE_XZ)");
    const { toScene } = await import("./fangLogic");
    const pair: [number, number] = [0, 0];
    expect(toScene(3, 4, pair)).toBe(pair);
    expect(pair).toEqual([3, -4]);
    expect(toScene(3, 4)).toEqual([3, -4]);
  });

  it("AG1: 60 units x 1000 frames of mixed rows <= 20 ms (prints; asserts 40 ms, I2b), best of 5", () => {
    const kinds = [KIND.vampire, KIND.villager, KIND.soldier, KIND.stag, KIND.hero];
    const units = Array.from({ length: 60 }, (_, i) => { const g = graphOf(kinds[i % 5]); return { g, f: new AnimFsm(g), gaps: viaGaps(g, () => false) }; });
    const cycle = ["sleep", "run", "idle", "feed", "walk", "die", "attack", "graze"];
    const ids = units.map((u) => cycle.map((c) => wantOf(u.g, c)));
    const moving = cycle.map(isMoving);
    let best = Infinity;
    for (let round = 0; round < 5; round++) {
      units.forEach((u) => u.f.snap(u.g.entry, 0));
      const t0 = performance.now();
      for (let fr = 0; fr < 1000; fr++) {
        const k = (fr >> 6) % cycle.length;
        for (let i = 0; i < 60; i++) animStep(units[i].f, units[i].gaps, fr, ids[i][(k + i) % cycle.length], fr / 60, 1, moving[(k + i) % cycle.length], (fr % 30) / 30, (fr & 15) === 0);
      }
      best = Math.min(best, performance.now() - t0);
    }
    console.log(`AG1 (game): 60 units x 1000 frames ${best.toFixed(2)} ms (budget 20 ms; ${(best / 1000).toFixed(4)} ms a frame, budget 0.05)`);
    if (best > 20) console.warn(`AG1 (game): over the 20 ms budget (${best.toFixed(2)} ms)`);
    expect(best).toBeLessThanOrEqual(40);
  });
});
