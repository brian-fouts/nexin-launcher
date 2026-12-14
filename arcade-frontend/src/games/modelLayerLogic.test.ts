import { describe, expect, it } from "vitest";
import { BOUNTY_ROSTER, bountyCast, CastFrame, faceFrom, HEROES, IDLE_ENTER, IDLE_LEAVE, IdTable, SHROOM_IDLE, SHROOM_ROSTER, SHROOM_WALK,
  shroomCast, stillFrom } from "./modelLayerLogic";

describe("Menagerie cast", () => {
  it("gives every string key a stable number", () => {
    const t = new IdTable();
    expect(t.get("a")).toBe(t.get("a"));
    expect(t.get("a")).not.toBe(t.get("b"));
  });

  it("faces the way it moved, and keeps facing when it stops", () => {
    expect(faceFrom(undefined, 0, 0)).toBeCloseTo(Math.PI / 2);
    expect(faceFrom({ x: 0, y: 0, heading: 1 }, 5, 0)).toBeCloseTo(0);
    expect(faceFrom({ x: 5, y: 0, heading: 1 }, 5, 0)).toBe(1);
  });

  it("draws every Shroom World player and hazard as a Menagerie character", () => {
    const g = { lvl: { i: 2 }, pl: [{ id: "a", c: 1, x: 10, y: 20, a: 0.5, al: true }, { id: "b", c: 0, x: 0, y: 0, a: 0, al: false }],
      en: [{ k: "patrol", p: [[1, 2]], f: [3] }, { k: "chase", p: [[4, 5]] }, { k: "spin", p: [[9, 9]], c: [7, 8] },
        { k: "boom", p: [[50, 50]], h: [50, 50], s: [10, 50], fz: 0.6, bl: false },
        { k: "boom", by: "fire-dragon", p: [[90, 90]], h: [90, 90], s: [90, 20], fz: 0.1, bl: true }] };
    const cast = shroomCast(g);
    expect(cast.map((c) => c.kind)).toEqual([HEROES[1], "mutant", "nightshade", "troll", "archer", "fire-dragon"]);
    for (const c of cast) expect(SHROOM_ROSTER[c.kind]).toBeTruthy();
    const archer = cast[4];
    expect([archer.x, archer.y]).toEqual([10, 50]); // standing off the path, at its post
    expect(archer.heading).toBeCloseTo(0); // aiming at the spot
    expect(archer.fight).toBe(true); // drawing its bow while the spot fills
    expect(cast[5].fight).toBe(true); // the dragon breathes when it blasts
    expect(new Set(cast.map((c) => c.key)).size).toBe(cast.length);
  });

  it("draws Bounty Hunters' hunters as dagger-wielding ninja assassins, stabbing when mid-stab", () => {
    const cast = bountyCast([{ id: "x", c: 2, x: 1, y: 2, a: 1.5, st: true }]);
    expect(cast).toEqual([{ key: "h:x", kind: "ninja", x: 1, y: 2, heading: 1.5, fight: true }]);
    expect(BOUNTY_ROSTER.ninja.weapon?.kind).toBe("dagger");
  });
});

describe("Shroom World dragons breathe Tower Defense's fire", () => {
  it("only a blasting fire dragon breathes, from its post onto the spot", async () => {
    const { shroomBreaths } = await import("./modelLayerLogic");
    const en = [{ k: "boom", by: "fire-dragon", bl: true, s: [10, 20], h: [110, 20], r: 40 },
      { k: "boom", by: "fire-dragon", bl: false, s: [0, 0], h: [1, 1], r: 40 },
      { k: "boom", bl: true, s: [0, 0], h: [5, 5], r: 20 }];
    const b = shroomBreaths(en);
    expect(b).toHaveLength(1);
    expect([b[0].x, b[0].z, b[0].x2, b[0].z2]).toEqual([10, 20, 110, 20]);
  });
});

// plan docs/feedback-2026-12-13.md step 1c (SW23)
describe("CastFrame: the ModelLayer's per-frame draws", () => {
  const rect = [0, 0, 320, 320] as const; // the game's view plus its margin
  const at = (x: number, y: number, kind = "knight") => ({ key: `${kind}:${x}:${y}`, kind, x, y });
  const off = (d: { key: string; kind: string; x: number; y: number }) =>
    new CastFrame(SHROOM_ROSTER).build([d], rect, 1 / 60).get(d.kind)![0].off;

  it("characters outside the rect are off; one standing just below it still pokes its head in, so stays on", () => {
    expect(off(at(160, 160))).toBe(false);
    expect(off(at(-60, 160))).toBe(true);
    expect(off(at(400, 160))).toBe(true);
    expect(off(at(160, -5))).toBe(true); // above: its body goes up, away from the view
    expect(off(at(160, 320 + 40))).toBe(false); // knight 47 tall, 40 below: its head is in
    expect(off(at(160, 320 + 60))).toBe(true);
    expect(off(at(160, 320 + 120, "fire-dragon"))).toBe(false); // 96 tall flying 40 up
    expect(off(at(-40, 160, "fire-dragon"))).toBe(false); // its wings reach in
  });

  it("allocates nothing once warm: same arrays, draw objects and tint colours every frame", () => {
    const cast = new CastFrame(SHROOM_ROSTER);
    const list = [at(10, 10), { ...at(20, 20, "mutant"), tint: "#ff0000" }, at(30, 30, "troll")];
    const first = cast.build(list, rect, 1 / 60);
    const arrays = [...first.values()], objs = [...first.values()].flat(), tint = first.get("mutant")![0].tint;
    for (let i = 0; i < 5; i++) {
      list[0].x += 1;
      const next = cast.build(list, rect, 1 / 60);
      expect(next).toBe(first);
      expect([...next.values()]).toEqual(arrays);
      [...next.values()].forEach((a, k) => expect(a).toBe(arrays[k]));
      [...next.values()].flat().forEach((d, k) => expect(d).toBe(objs[k]));
      expect(next.get("mutant")![0].tint).toBe(tint);
    }
    expect(first.get("knight")![0].heading).toBeCloseTo(0); // faces the way it moved
    expect(first.get("knight")![0].speed).toBeGreaterThan(0);
  });

  it("forgets a character that left (facing starts fresh when it comes back)", () => {
    const cast = new CastFrame(SHROOM_ROSTER);
    const k = { key: "k", kind: "knight" };
    cast.build([{ ...k, x: 0, y: 0 }], rect, 1 / 60);
    expect(cast.build([{ ...k, x: 5, y: 0 }], rect, 1 / 60).get("knight")![0].heading).toBeCloseTo(0); // remembered
    cast.build([], rect, 1 / 60);
    expect(cast.build([{ ...k, x: 5, y: 0 }], rect, 1 / 60).get("knight")![0].heading).toBeCloseTo(Math.PI / 2);
  });
});

// plan docs/feedback-2026-12-13.md step 3 (SW5): heroes stand idle when they stop, never flicker at stop-start
describe("CastFrame: heroes idle when standing", () => {
  const rect = [0, 0, 2000, 2000] as const;
  const dt = 1 / 60;
  /** Moves one character along x at `v` units/s for `n` frames; returns its `still` each frame. */
  function run(cast: CastFrame, pos: { x: number }, v: number, n: number, kind = "knight"): boolean[] {
    const out: boolean[] = [];
    for (let i = 0; i < n; i++) {
      pos.x += v * dt;
      out.push(!!cast.build([{ key: "p:1", kind, x: pos.x, y: 100 }], rect, dt).get(kind)![0].still);
    }
    return out;
  }

  it("hysteresis: enters below 5% of walk, leaves above 30%", () => {
    const w = SHROOM_WALK;
    expect(stillFrom(false, 0, w)).toBe(true);
    expect(stillFrom(false, IDLE_ENTER * w + 0.01, w)).toBe(false);
    expect(stillFrom(true, IDLE_LEAVE * w - 0.01, w)).toBe(true);
    expect(stillFrom(true, IDLE_LEAVE * w + 0.01, w)).toBe(false);
    expect(stillFrom(false, 0.2 * w, w)).toBe(false); // in the band: keeps what it was
    expect(stillFrom(true, 0.2 * w, w)).toBe(true);
  });

  it("every Shroom hero idles; monsters keep their gait", () => {
    for (const h of HEROES) expect(SHROOM_IDLE[h]).toBe(SHROOM_WALK);
    expect(SHROOM_IDLE.mutant).toBeUndefined();
    const cast = new CastFrame(SHROOM_ROSTER, SHROOM_IDLE);
    expect(run(cast, { x: 0 }, 0, 3, "mutant").every((s) => !s)).toBe(true);
  });

  it("standing: idle; walking: run; stopping: idle again once about stopped", () => {
    const cast = new CastFrame(SHROOM_ROSTER, SHROOM_IDLE), pos = { x: 100 };
    expect(run(cast, pos, 0, 5).every(Boolean)).toBe(true); // spawned standing
    const walk = run(cast, pos, SHROOM_WALK, 60);
    expect(walk.indexOf(false)).toBeLessThan(6); // leaves idle within ~0.1 s of starting
    expect(walk.slice(6).every((s) => !s)).toBe(true);
    const stop = run(cast, pos, 0, 60);
    const at = stop.indexOf(true);
    expect(at).toBeGreaterThan(0); // not on the first stopped frame (smoothed)
    expect(at).toBeLessThan(15); // within 0.25 s: no treading in place after the stop
    expect(stop.slice(at).every(Boolean)).toBe(true);
  });

  it("no flicker at stop-start around a threshold", () => {
    const cast = new CastFrame(SHROOM_ROSTER, SHROOM_IDLE), pos = { x: 100 };
    run(cast, pos, 0, 10);
    // creeping between the enter and leave speeds, with jitter, never toggles
    const creep: boolean[] = [];
    for (let i = 0; i < 120; i++) creep.push(...run(cast, pos, SHROOM_WALK * (i % 2 ? 0.08 : 0.22), 1));
    expect(new Set(creep).size).toBe(1);
    // stop-start: walk 0.3 s, pause 0.1 s, repeat: once running, a short pause is no stop (no idle blip)
    const seq: boolean[] = [];
    for (let k = 0; k < 6; k++) { seq.push(...run(cast, pos, SHROOM_WALK, 18)); seq.push(...run(cast, pos, 0, 6)); }
    const first = seq.indexOf(false);
    expect(first).toBeLessThan(10);
    expect(seq.slice(first).every((s) => !s)).toBe(true);
  });

  it("a late snapshot (motion pauses ~70 ms mid-walk) is no stop", () => {
    const cast = new CastFrame(SHROOM_ROSTER, SHROOM_IDLE), pos = { x: 100 };
    run(cast, pos, SHROOM_WALK, 30);
    const seq = [...run(cast, pos, 0, 4), ...run(cast, pos, SHROOM_WALK * 1.2, 4), ...run(cast, pos, SHROOM_WALK, 20)];
    expect(seq.some(Boolean)).toBe(false);
  });

  it("switching idle/run allocates nothing: same draw objects", () => {
    const cast = new CastFrame(SHROOM_ROSTER, SHROOM_IDLE), pos = { x: 0 };
    const first = cast.build([{ key: "p:1", kind: "knight", x: 0, y: 100 }], rect, dt).get("knight")![0];
    run(cast, pos, SHROOM_WALK, 30); run(cast, pos, 0, 60);
    expect(cast.build([{ key: "p:1", kind: "knight", x: pos.x, y: 100 }], rect, dt).get("knight")![0]).toBe(first);
  });
});
