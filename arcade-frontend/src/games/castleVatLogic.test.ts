import { describe, expect, it } from "vitest";
import { FADE_S, GAIT_FADE_S, MARCH_FPS, SlotTable, gaitPhase, switchGait, timeAtPhase, UnitRoster, bakeTime, layoutClips, newAnim, onRect, resetAnim, startClip, stepAnim, vatFrame, vatRows, vatShape, vatTexel } from "./castleVatLogic";
import { CULL_PAD, PAD, UNIT_CAP } from "./castleUnitsLogic";

describe("VAT clip layout (P5)", () => {
  const L = layoutClips([{ duration: 1, loop: true }, { duration: 2, loop: true }, { duration: 1.5, loop: false }], 15);
  it("puts clips one after the other, each with one extra row", () => {
    expect(L.map((c) => [c.start, c.frames])).toEqual([[0, 15], [16, 30], [47, 23]]);
    expect(vatRows(L)).toBe(16 + 31 + 24);
  });
  it("a loop wraps and a one-shot holds its last pose", () => {
    expect(vatFrame(L[0], 0)).toBe(0);
    expect(vatFrame(L[0], 0.5)).toBeCloseTo(7.5);
    expect(vatFrame(L[0], 1.25)).toBeCloseTo(3.75);
    expect(vatFrame(L[0], -0.25)).toBeCloseTo(11.25);
    expect(vatFrame(L[2], 99)).toBe(47 + 23);
    expect(vatFrame(L[2], -1)).toBe(47);
  });
  it("frame f and f + 1 stay inside the clip (the shader's blend never reads the next clip)", () => {
    for (const c of L) for (let t = 0; t < 5; t += 0.013) {
      const f = vatFrame(c, t);
      expect(Math.floor(f)).toBeGreaterThanOrEqual(c.start);
      expect(Math.floor(f) + (f % 1 > 0 ? 1 : 0)).toBeLessThanOrEqual(c.start + c.frames);
    }
  });
  it("bakes from the clip's start to its end", () => {
    expect(bakeTime(2, 0, 30)).toBe(0);
    expect(bakeTime(2, 30, 30)).toBe(2);
  });
});

describe("VAT texture shape", () => {
  it("fits vertices x frames under the texture limit", () => {
    for (const [v, f] of [[500, 70], [2065, 90], [8446, 80], [20000, 200]]) {
      const [w, r, h] = vatShape(v, f, 4096);
      expect(w * r).toBeGreaterThanOrEqual(v);
      expect(h).toBe(r * f);
      expect(h).toBeLessThanOrEqual(4096);
    }
  });
  it("texel of (vertex, frame) is unique", () => {
    const [w, r] = vatShape(2500, 10);
    const seen = new Set<string>();
    for (let f = 0; f < 10; f++) for (let v = 0; v < 2500; v++) seen.add(vatTexel(v, f, w, r).join());
    expect(seen.size).toBe(25000);
  });
});

describe("instance slots", () => {
  it("a unit keeps its slot, slots are reused once freed, at most cap", () => {
    const s = new SlotTable(3);
    expect([s.take(10), s.take(11), s.take(12)]).toEqual([0, 1, 2]);
    expect(s.take(10)).toBe(0);
    expect(s.take(13)).toBeNull();
    s.release(11);
    expect(s.take(13)).toBe(1);
    expect(s.size).toBe(3);
  });
  it("cap per kind is UNIT_CAP x 2 (both teams)", () => {
    expect(UNIT_CAP * 2).toBe(400);
  });
});

describe("clip cross-fade", () => {
  it("fades from the shown clip to the new one over FADE_S", () => {
    const u = newAnim();
    resetAnim(u, 1, 0, 0.3, 1);
    startClip(u, 1, 0.3, 2);
    expect([u.a.clip, u.a.t, u.b.clip, u.b.t, u.w]).toEqual([0, 0.3, 1, 0.3, 0]);
    stepAnim(u, FADE_S / 2);
    expect(u.w).toBeCloseTo(0.5);
    expect(u.b.t).toBeCloseTo(0.3 + FADE_S);
    stepAnim(u, FADE_S);
    expect(u.w).toBe(1);
  });
});

describe("culling", () => {
  it("draws units in the rect grown by the pad only", () => {
    const r = { x0: 0, y0: 0, x1: 1000, y1: 600 };
    expect(onRect(r, 500, 300, CULL_PAD)).toBe(true);
    expect(onRect(r, -CULL_PAD + 1, 300, CULL_PAD)).toBe(true);
    expect(onRect(r, 1000 + CULL_PAD + 1, 300, CULL_PAD)).toBe(false);
    expect(onRect(r, 500, -CULL_PAD - 1, CULL_PAD)).toBe(false);
    expect(CULL_PAD).toBeGreaterThan(PAD);
  });
});

// Live bug 2026-12-11 (empty rings): one slot owned by a live unit and a corpse at once.
describe("UnitRoster: every instance has one owner", () => {
  /** No anim object (instance) is in both lists or twice in one; live keys match their anims' ids. */
  const unique = (r: UnitRoster) => {
    const all = [...r.live.values(), ...r.dead];
    expect(new Set(all).size).toBe(all.length);
    expect(new Set(all.map((u) => r.slot(u))).size).toBe(all.length);
    for (const [id, u] of r.live) expect(u.id).toBe(id);
  };
  const fadedOut = () => false; // sweep keeps none: every corpse has finished fading

  it("a killed id still listed does not come back on its corpse's slot", () => {
    const r = new UnitRoster(4);
    const u = r.enter(1)!.u;
    r.kill(1);
    expect(r.enter(1)).toBeNull(); // still listed by a late snapshot: stays a corpse only
    expect(r.live.has(1)).toBe(false);
    expect(r.dead).toEqual([u]);
    unique(r);
  });

  it("a corpse fading out after its id was listed again never frees a live unit's slot", () => {
    const r = new UnitRoster(2);
    r.enter(1); r.kill(1);
    r.enter(1); // ignored while it lies
    const b = r.enter(2)!.u;
    r.sweep(fadedOut); // corpse of 1 fades out: frees only its own slot
    expect(r.dead.length).toBe(0);
    expect(r.live.get(2)).toBe(b);
    const c = r.enter(3)!.u; // takes 1's old slot, not 2's
    expect(r.slot(c)).not.toBe(r.slot(b));
    expect(r.enter(1)).toBeNull(); // may return once its corpse is gone, on a fresh slot (none left here)
    unique(r);
  });

  it("revival after the corpse is gone gets a fresh slot", () => {
    const r = new UnitRoster(3);
    r.enter(1); r.kill(1); r.sweep(fadedOut);
    const e = r.enter(1)!;
    expect(e.fresh).toBe(true);
    unique(r);
  });

  it("SlotTable frees a slot only for its owner", () => {
    const t = new SlotTable(2);
    const a = t.take(1)!;
    t.release(1, a + 1);
    expect(t.get(1)).toBe(a);
    t.release(1, a);
    expect(t.get(1)).toBeUndefined();
  });

  it("20000 seeded spawn/kill/leave/fade steps never share an instance", () => {
    let s = 12345;
    const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
    const cap = 24;
    const r = new UnitRoster(cap);
    const done = new Set<object>();
    for (let step = 0; step < 20000; step++) {
      const id = 1 + Math.floor(rnd() * 40);
      const op = rnd();
      if (op < 0.45) r.enter(id);
      else if (op < 0.65) r.kill(id);
      else if (op < 0.75) r.leave(id);
      else {
        done.clear();
        for (const u of r.dead) if (rnd() < 0.3) done.add(u); // some corpses finish fading
        r.sweep((u) => !done.has(u));
      }
      unique(r);
      expect(r.live.size + r.dead.length).toBeLessThanOrEqual(cap);
    }
  });
});

// art step 3 (docs/art/castle-squabble.md "Step 3 brief: march gait"): two gait clips, switched with a phase-matched
// 0.2 s crossfade; the march clip baked at 30 fps so its short stance has >= 2 baked frames
describe("march gait: phase-matched switch, 0.2 s fade, per-clip bake rate", () => {
  it("a clip can ask for its own frames a second (the march clip at MARCH_FPS)", () => {
    const l = layoutClips([{ duration: 1, loop: true }, { duration: 0.8, loop: true, fps: MARCH_FPS }]);
    expect(MARCH_FPS).toBe(30);
    expect(l[0].frames).toBe(15);
    expect(l[1].frames).toBe(24);
    expect(l[1].start).toBe(16);
  });
  it("the march stance (>= 10% of a >= 0.7 s cycle) gets >= 2 baked frames at MARCH_FPS", () => {
    expect(0.1 * 0.7 * MARCH_FPS).toBeGreaterThanOrEqual(2);
  });
  it("gaitPhase / timeAtPhase: phase 0 is the left contact, round trip within a loop", () => {
    expect(gaitPhase(0.3, 1, 0.3)).toBeCloseTo(0);
    expect(gaitPhase(0.2, 1, 0.3)).toBeCloseTo(0.9);
    for (const p of [0, 0.1, 0.5, 0.99]) expect(gaitPhase(timeAtPhase(p, 0.72, 0.03), 0.72, 0.03)).toBeCloseTo(p, 9);
  });
  it("switching starts the incoming clip at the outgoing clip's phase (same foot forward), over GAIT_FADE_S", () => {
    const gaits = { 0: { duration: 1.03, contact: 0.3 }, 3: { duration: 0.72, contact: 0.03 } };
    const u = newAnim();
    resetAnim(u, 1, 0, (0.3 + 0.4) * 1.03, 1); // walk at phase 0.4 (contact is a share of the cycle)
    switchGait(u, 3, 2, gaits);
    expect(GAIT_FADE_S).toBe(0.2);
    expect(u.fade).toBe(GAIT_FADE_S);
    expect(u.b.clip).toBe(3);
    expect(gaitPhase(u.b.t, 0.72, 0.03)).toBeCloseTo(0.4, 9);
    expect(u.a.clip).toBe(0);
    stepAnim(u, 0.1);
    expect(u.w).toBeCloseTo(0.5, 9); // half way at 0.1 s of 0.2
    stepAnim(u, 0.1);
    expect(u.w).toBe(1);
    // and back: the walk starts where the march is
    const ph = gaitPhase(u.b.t, 0.72, 0.03);
    switchGait(u, 0, 1, gaits);
    expect(gaitPhase(u.b.t, 1.03, 0.3)).toBeCloseTo(ph, 9);
    // other switches keep FADE_S
    startClip(u, 1, 0, 1);
    expect(u.fade).toBe(FADE_S);
  });
});
