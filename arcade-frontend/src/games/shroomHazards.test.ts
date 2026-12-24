import { describe, expect, it } from "vitest";
import { FLIGHT_CAP, SHOOT } from "./arrowFlightLogic";
import { FLIGHT_STATE, MarkPool, KIND } from "./groundMarksLogic";
import { drawFires, drawMarks, drawTells } from "./groundMarksArt";
import { boomSfx, SHROOM_CLIPS, shroomHazard2D, type HazardCtx, type Shot } from "./shroomHazards";

/** A 2D context that records every call by name (and setLineDash's argument). */
function recorder() {
  const calls: string[] = [];
  const dashes: number[][] = [];
  const g = new Proxy({} as any, {
    get(_t, k: string) {
      if (k === "calls") return calls;
      if (k === "setLineDash") return (d: number[]) => { calls.push(k); dashes.push(d); };
      return (..._a: unknown[]) => { calls.push(k); };
    },
    set() { return true; },
  });
  return { g: g as CanvasRenderingContext2D, calls, dashes };
}

const ctx = (over: Partial<HazardCtx> = {}): HazardCtx => ({ now: 0, T: 32, key: "0:0", marks: new MarkPool(), rng: Math.random, atlas: {} as any,
  shots: new Map<string, Shot>(), has: () => true, ok: () => true, emoji: {}, ...over });

const archer = (fz: number, bl: boolean) => ({ k: "boom", p: [[48, 48]], c: [48, 48], r: 22.4, h: [48, 48], fz, bl, by: "archer", s: [48, -40] });
const dragon = (fz: number, bl: boolean) => ({ ...archer(fz, bl), r: 44.8, by: "fire-dragon" });

describe("Shroom World hazards draw no flat circles (owner: the target circle 'feels like a debug feature')", () => {
  it("archers and dragons (the old puffball 'boom' hazard): no arc, ellipse or dashed line, over a whole fuse and blast", () => {
    for (const make of [archer, dragon]) {
      const { g, calls, dashes } = recorder();
      const c = ctx();
      for (let t = 0; t <= 4000; t += 16) {
        const k = (t % 2000) / 2000, e = make(Math.min(1, k / 0.8), k > 0.82);
        c.now = t; c.key = "1:3";
        c.marks.update(t);
        shroomHazard2D(g, e, c);
        drawTells(g, c.atlas, [e], t);
        drawMarks(g, c.atlas, c.marks, t, [0, 0, 2000, 2000], false);
        drawFires(g, c.atlas, c.marks, [e], t);
      }
      expect(calls).not.toContain("arc");
      expect(calls).not.toContain("ellipse");
      expect(dashes.every((d) => d.length === 0)).toBe(true);
      expect(calls).toContain("drawImage"); // the tells and marks are sprites
      expect(c.marks.count()).toBeGreaterThan(0); // and the ground kept the damage
    }
  });

  it("mutants and the necromancer: no red ellipse under them once they're models", () => {
    for (const k of ["patrol", "pack", "chase"]) {
      const { g, calls } = recorder();
      shroomHazard2D(g, { k, p: [[10, 10], [40, 10]], c: [0, 0] }, ctx());
      expect(calls).toEqual([]);
    }
  });

  it("troll flails keep their real chains (lines) and spiked balls", () => {
    const { g, calls } = recorder();
    shroomHazard2D(g, { k: "spin", p: [[10, 10]], c: [0, 0] }, ctx());
    expect(calls).toContain("lineTo");
    expect(calls).not.toContain("ellipse");
    expect(calls).not.toContain("setLineDash");
  });

  it("a blast leaves its mark once per blast, not once per frame", () => {
    const { g } = recorder();
    const c = ctx();
    for (let t = 0; t < 300; t += 16) { c.now = t; shroomHazard2D(g, dragon(1, true), c); }
    expect(c.marks.marks.filter((m) => m.live && m.kind === KIND.crater).length).toBe(1);
  });
});

/** The server's archer (arcade-backend escape.py "boom"): every `every` s a fuse of `fuse` s, then a blast of 0.35 s;
 *  snapshots at 15 Hz (a new entry object each), frames at 60 Hz. Calls `frame(now ms, entry)` every frame. */
function serverArcher(secs: number, frame: (now: number, e: any) => void, o: { every?: number; fuse?: number; ph?: number; s?: number[]; h?: number[] } = {}) {
  const every = o.every ?? 4, fuse = o.fuse ?? 1.5, blast = 0.35;
  let e: any = null;
  for (let f = 0; f <= secs * 60; f++) {
    const t = f / 60;
    if (f % 4 === 0) {
      const k = (t + (o.ph ?? 0) * every) % every, live = k >= every - blast;
      e = { k: "boom", p: [[0, 0]], c: [0, 0], r: 22.4, h: o.h ?? [300, 300], s: o.s ?? [300, 200], by: "archer", bl: live,
        fz: live ? 1 : Math.round(Math.max(0, (k - (every - blast - fuse)) / fuse) * 100) / 100 };
    }
    frame(10_000 + t * 1000, e);
  }
}

describe("real arrows (step 8: f541174a 'Archer shoots real arrows, not lasers', 5e70a20e)", () => {
  it("no tracer line, bow flash or landing spark is left in shroomHazards.ts", async () => {
    // @ts-ignore: @types/node isn't in this frontend; vitest runs in node
    const fs: any = await import("node:fs");
    const src = (fs.readFileSync(new URL("./shroomHazards.ts", import.meta.url), "utf8") as string).replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const bad of ["TRACER", "drawFlash", "flash", "spark", "lighter", "strokeStyle = `rgba(255,220"]) expect(src).not.toContain(bad);
    const boom = src.slice(src.indexOf("function boom("));
    for (const draw of ["stroke(", "lineTo(", "moveTo(", "drawImage(", "fillRect("]) expect(boom).not.toContain(draw); // archers draw nothing in 2D
  });

  it("an archer's shot draws nothing on the 2D layer, whatever the fuse", () => {
    const { g, calls } = recorder();
    const c = ctx();
    serverArcher(9, (now, e) => { c.now = now; c.marks.update(now); shroomHazard2D(g, e, c); });
    expect(calls).toEqual([]);
  });

  it("draws, holds, looses on the release frame and lands at blast time: one arrow per blast, never two at once", () => {
    const { g } = recorder();
    const c = ctx({ rng: () => 0.3 }); // 0.3 < STICK: every arrow stands
    const fl = c.marks.flights;
    let blasts = 0, wasBl = false, launches: number[] = [], blastsAt: number[] = [], arrivals: number[] = [], prevLive = 0;
    let lastClip = -1, holes = 0, maxInUse = 0, both = 0;
    serverArcher(17, (now, e) => {
      c.now = now;
      const holesBefore = c.marks.marks.filter((m) => m.live && m.kind === KIND.hole).length;
      c.marks.update(now);
      if (c.marks.marks.filter((m) => m.live && m.kind === KIND.hole).length > holesBefore) { arrivals.push(now); holes++; }
      shroomHazard2D(g, e, c);
      if (e.bl && !wasBl) { blasts++; blastsAt.push(now); }
      wasBl = e.bl;
      const flying = fl.slots.filter((f) => f.state === FLIGHT_STATE.flying).length;
      if (flying > prevLive && fl.slots.some((f) => f.state === FLIGHT_STATE.flying && f.t0 === now)) {
        launches.push(now);
        expect(e.ac).toBeCloseTo(SHOOT.release, 6); // loosed on the release frame
        expect(lastClip).toBeLessThan(SHOOT.release + 1e-9); // the draw was held up to it
        expect(lastClip).toBeGreaterThanOrEqual(SHOOT.full - 1e-9);
      }
      prevLive = flying;
      maxInUse = Math.max(maxInUse, fl.count());
      // never a flight and its stuck arrow at once (no double arrow at the handover)
      const settling = fl.slots.some((f) => f.state === FLIGHT_STATE.flying && now >= f.t0 + f.dur);
      if (settling && c.marks.marks.some((m) => m.live && m.kind === KIND.arrow && m.born === now)) both++;
      lastClip = e.ac ?? -1;
    });
    expect(launches.length).toBeGreaterThanOrEqual(3);
    expect(maxInUse).toBe(1); // one arrow per shot: the nocked one becomes the flying one
    expect(both).toBe(0);
    expect(launches.length).toBeGreaterThanOrEqual(blasts - 1); // the first blast may come before her fuse can be timed
    expect(holes).toBe(blasts); // one hole per blast (fallback or arrow)
    // once she's timed (after the first blast), each arrow lands within a frame or two of its blast
    const timed = arrivals.slice(-3), due = blastsAt.slice(-3);
    for (let i = 0; i < timed.length; i++) expect(Math.abs(timed[i] - due[i])).toBeLessThanOrEqual(34);
    expect(c.marks.marks.filter((m) => m.live && m.kind === KIND.arrow).length).toBe(holes);
  });

  it("at most FLIGHT_CAP arrows on strings and in the air, the slots made once", () => {
    const { g } = recorder();
    const c = ctx();
    const slots = [...c.marks.flights.slots];
    let max = 0;
    const archers = 48;
    const shots = Array.from({ length: archers }, () => null as any);
    serverArcher(9, (now, e0) => {
      c.now = now; c.marks.update(now);
      for (let i = 0; i < archers; i++) {
        if (!shots[i] || shots[i].src !== e0) shots[i] = { src: e0, e: { ...e0, h: [100 + i * 50, 300], s: [100 + i * 50, 200] } };
        c.key = `0:${i}`;
        shroomHazard2D(g, shots[i].e, c);
      }
      max = Math.max(max, c.marks.flights.count());
    });
    expect(max).toBe(FLIGHT_CAP);
    expect(c.marks.flights.slots.every((f, i) => f === slots[i])).toBe(true);
  });

  it("the archer's shoot clip goes to her model: fight while shooting, at the clip time the arrow sets", async () => {
    const { shroomCast } = await import("./modelLayerLogic");
    const e = { k: "boom", h: [300, 300], s: [300, 200], r: 22.4, fz: 0.2, bl: false, by: "archer", ac: 2.5 };
    const d = shroomCast({ lvl: { i: 0 }, pl: [], en: [e] })[0];
    expect(d.fight).toBe(true); expect(d.clip).toBe(2.5);
    const idle = shroomCast({ lvl: { i: 0 }, pl: [], en: [{ ...e, fz: 0.9, ac: -1 }] })[0];
    expect(idle.fight).toBe(false); expect(idle.clip).toBeUndefined();
    const untimed = shroomCast({ lvl: { i: 0 }, pl: [], en: [{ ...e, fz: 0.9, ac: undefined }] })[0];
    expect(untimed.fight).toBe(true); expect(untimed.clip).toBeUndefined(); // as before: shooting over the end of the fuse
  });
});

describe("Shroom World blast sounds (owner feedback 7d016fc3)", () => {
  it("an archer's volley is arrows into the earth, never an explosion; the dragon's fire still booms", () => {
    expect(boomSfx("archer")[0]).toBe("ff_arrow_ground");
    expect(boomSfx(undefined)[0]).toBe("ff_arrow_ground");
    expect(boomSfx("archer")[0]).not.toMatch(/boom/);
    expect(boomSfx("fire-dragon")[0]).toBe("boom1|boom2|boom3");
    expect(SHROOM_CLIPS).toContain("ff_arrow_ground");
  });
});
