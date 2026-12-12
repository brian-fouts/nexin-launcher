import { describe, expect, it } from "vitest";
import { AIM_NEAR, Aims, CASTLE_ROSTER, CONE, FLIER_BEATS, FLIER_BEATS_PER_CLIP, FLIER_BOB, FLIER_MARCH_BEATS, FLIER_PITCH, MARCH,
  FLIER_CRUISE, MARCH_CADENCE_OFF, MARCH_CADENCE_ON, MARCH_OFF, MARCH_ON, MARCH_STRIDE, MAX_CADENCE, PITCH_EASE_S, TROLL_SMASH_S, TURN, UNIT_SPEED, VEHICLES, cadenceAt, castleGaitRate,
  easePitch, flierBob, flierPitchTarget, flierRate, headingFrom, marchShare, marchSpeed, marching, setGait, strideAt, unitSpeed,
  SWEEP_LIFE, sweepArc, sweepStyle } from "./castleUnitsLogic";
import { MARCH_LOOKS } from "./marchClips";
import { ATTACK_S, CONTACT_S } from "../td/render/airborne";

describe("Castle Squabble's monsters (owner: real monsters)", () => {
  it("every unit is a monster from the art package", () => {
    // the 10 units of the roster (brief "Roster", owner 2026-12-10: Archer added, the Catapult Wagon; "The Troll returns")
    expect(Object.keys(CASTLE_ROSTER).sort()).toEqual(["archer", "bowman", "catapult", "drake", "footman", "knight", "raider", "troll", "wizard", "wyrm"]);
    for (const r of Object.values(CASTLE_ROSTER)) expect(["warrok", "centaur", "minotaur", "goblin", "archer", "nightshade", "fire-dragon", "harpy", "siege-catapult", "troll"]).toContain(r.model);
    // the Catapult Wagon (owner 2026-12-10): a vehicle about a grunt's footprint, a bit lower
    expect(CASTLE_ROSTER.catapult.name).toBe("Catapult Wagon");
    expect(VEHICLES.has("catapult")).toBe(true);
    expect(CASTLE_ROSTER.catapult.height).toBeLessThan(CASTLE_ROSTER.footman.height);
    // owner 2026-12-09: "the dragons are quite big compared to everything else": no bigger than an orc grunt
    for (const k of ["drake", "wyrm"]) expect(CASTLE_ROSTER[k].height, k).toBeLessThan(CASTLE_ROSTER.footman.height);
    // the Harpy (owner 2026-12-10: "harpy would be my preference"): hovers, claws ("attack"), wing feathers in the
    // owner's colour, body untinted
    expect(CASTLE_ROSTER.wyrm).toMatchObject({ model: "harpy", name: "Harpy", gait: "fly", attack: "attack", paint: "^paint" });
    expect(new RegExp(CASTLE_ROSTER.wyrm.paint!).test("paint_feathers")).toBe(true);
    for (const m of ["skin", "hair", "claws", "eyes"]) expect(new RegExp(CASTLE_ROSTER.wyrm.paint!).test(m), m).toBe(false);
    expect(CASTLE_ROSTER.wyrm.height).toBeGreaterThan(CASTLE_ROSTER.raider.height); // stronger than a hawk; reads big
  });

  it("the Troll is the Menagerie's troll with its own clips (walk, attack, hit, die), the biggest on the ground", () => {
    expect(CASTLE_ROSTER.troll).toMatchObject({ model: "troll", name: "Troll", gait: "walk" });
    expect(CASTLE_ROSTER.troll.attack ?? "attack").toBe("attack"); // the Menagerie labels it "Smash"
    expect(VEHICLES.has("troll")).toBe(false);
    for (const k of ["footman", "knight", "raider", "archer", "bowman", "wizard"]) expect(CASTLE_ROSTER.troll.height, k).toBeGreaterThan(CASTLE_ROSTER[k].height);
  });

  it("the Archer is Erika shooting her bow (her game GLB has walk, shoot, hit and die), a head below a grunt", () => {
    expect(CASTLE_ROSTER.bowman).toMatchObject({ model: "archer", name: "Archer", gait: "walk", attack: "shoot" });
    expect(CASTLE_ROSTER.bowman.height).toBeLessThan(CASTLE_ROSTER.footman.height);
    expect(VEHICLES.has("bowman")).toBe(false);
  });

  it("the Harpy rakes once per hit, her contact frame on the server's damage tick (docs/art/harpy-attack.md)", () => {
    const h = CASTLE_ROSTER.wyrm;
    expect(h.attackRate ?? 1).toBe(1); // the clip is one 1.2 s cycle, played at its own pace
    expect(ATTACK_S).toBeCloseTo(1.2); // castle.py wyrm cd 1.2
    // castle.py hits as the fight starts; the clip starts at attackStart and fades in over 0.15 s: contact as it ends
    expect(CONTACT_S - h.attackStart!).toBeCloseTo(0.15);
  });

  it("the troll smashes once per hit, and its club sweep is a half circle of the splash round the target, on its far side", () => {
    expect(CASTLE_ROSTER.troll.attackRate! * 1.6).toBeCloseTo(TROLL_SMASH_S); // castle.py troll cd 1.6
    const a = sweepArc(0, 0, 30, 0, 40, 0); // the troll west of its target
    expect(a).toMatchObject({ cx: 30, cy: 0, r: 40 });
    expect(a.a0).toBeCloseTo(-Math.PI / 2);
    expect(a.a1).toBeCloseTo(a.a0); // nothing swept yet
    expect(sweepArc(0, 0, 30, 0, 40, 0.25).a1).toBeCloseTo(0); // halfway: straight through the far side
    expect(sweepArc(0, 0, 30, 0, 40, 0.9).a1).toBeCloseTo(Math.PI / 2); // done: the whole half circle
    expect(sweepArc(5, 5, 5, 5, 40, 1).a1 - sweepArc(5, 5, 5, 5, 40, 1).a0).toBeCloseTo(Math.PI); // on top of it: still a sweep
  });

  it("units face the way they move, the enemy when new, and keep facing while they stand", () => {
    expect(headingFrom(undefined, 0, 0, 0)).toBe(0);
    expect(headingFrom(undefined, 0, 0, 1)).toBe(Math.PI);
    expect(headingFrom({ x: 0, y: 0, heading: 0 }, 3, 2, 0, 1)).toBeCloseTo(Math.atan2(2, 3));
    expect(headingFrom({ x: 3, y: 3, heading: 0.9 }, 3, 3, 0, 1)).toBeCloseTo(0.9, 12);
  });
  it("the sweep's dust is one dark, thick, short-lived stroke that fades out", () => {
    const a = sweepStyle(0), b = sweepStyle(0.5), end = sweepStyle(1);
    const rgba = (c: string) => c.match(/[\d.]+/g)!.map(Number);
    const [r, g, bl, al] = rgba(a.color);
    expect(0.299 * r + 0.587 * g + 0.114 * bl).toBeLessThan(90); // darker than the grey road
    expect(al).toBeGreaterThan(0.9);
    expect(a.width).toBeGreaterThanOrEqual(12);
    expect(rgba(b.color)[3]).toBeLessThan(al);
    expect(rgba(end.color)[3]).toBe(0);
    expect(SWEEP_LIFE).toBeLessThanOrEqual(500);
  });
});

// forward only, also in the look (plan "Feedback 2026-12-12" step 1, CTO L1)
const rel = (h: number, team: number) => { // radians from the team's forward, in (-PI, PI]
  let a = (h - (team === 0 ? 0 : Math.PI)) % (2 * Math.PI);
  if (a > Math.PI) a -= 2 * Math.PI;
  if (a <= -Math.PI) a += 2 * Math.PI;
  return a;
};
const EPS = 1e-9;

describe("headingFrom: forward only (L1)", () => {
  it("every step of a dx, dy grid in [-5, 5] keeps both teams within 60 degrees of forward, dx < 0 too", () => {
    for (const team of [0, 1]) for (const h0 of [-CONE, 0, CONE]) {
      for (let dx = -5; dx <= 5; dx += 0.25) for (let dy = -5; dy <= 5; dy += 0.25) {
        const prev = { x: 100, y: 100, heading: (team === 0 ? 0 : Math.PI) + h0 };
        const h = headingFrom(prev, 100 + dx, 100 + dy, team, 1);
        expect(Number.isNaN(h)).toBe(false);
        expect(Math.abs(rel(h, team))).toBeLessThanOrEqual(CONE + EPS);
      }
    }
  });

  it("a y-only move or a straight-back move faces a cone edge, not side-on or backwards", () => {
    expect(rel(headingFrom({ x: 0, y: 0, heading: 0 }, 0, 5, 0, 1), 0)).toBeCloseTo(CONE);
    expect(rel(headingFrom({ x: 0, y: 0, heading: 0 }, 0, -5, 0, 1), 0)).toBeCloseTo(-CONE);
    expect(rel(headingFrom({ x: 0, y: 0, heading: Math.PI }, 0, 5, 1, 1), 1)).toBeCloseTo(-CONE); // East: +y is its right
    expect(Math.abs(rel(headingFrom({ x: 0, y: 0, heading: 0 }, -5, 0, 0, 1), 0))).toBeCloseTo(CONE);
    expect(Math.abs(rel(headingFrom({ x: 0, y: 0, heading: Math.PI }, 5, 0.01, 1, 1), 1))).toBeCloseTo(CONE);
  });

  it("a fighting unit faces its target, clamped to the nearest cone edge when it is off the cone", () => {
    expect(rel(headingFrom({ x: 0, y: 0, heading: 0 }, 0, 0, 0, 1, 10, 3), 0)).toBeCloseTo(Math.atan2(3, 10));
    expect(rel(headingFrom({ x: 0, y: 0, heading: 0 }, 0, 0, 0, 1, -10, 30), 0)).toBeCloseTo(CONE); // behind-left
    expect(rel(headingFrom({ x: 0, y: 0, heading: 0 }, 0, 0, 0, 1, -10, -30), 0)).toBeCloseTo(-CONE);
    expect(rel(headingFrom({ x: 0, y: 0, heading: Math.PI }, 0, 0, 1, 1, -10, -3), 1)).toBeCloseTo(Math.atan2(3, 10));
    expect(Math.abs(rel(headingFrom({ x: 0, y: 0, heading: Math.PI }, 0, 0, 1, 1, 20, 0), 1))).toBeCloseTo(CONE);
  });

  it("1 000 random steps with targets and switches: always in the cone, never more than 360 degrees/s x dt a frame", () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const team of [0, 1]) {
      const p = { x: 500, y: 500, heading: team === 0 ? 0 : Math.PI };
      for (let i = 0; i < 1000; i++) {
        const dt = 0.005 + rnd() * 0.1;
        const x = p.x + (rnd() - 0.5) * 10, y = p.y + (rnd() - 0.5) * 10;
        const fight = rnd() < 0.4;
        const h = fight ? headingFrom(p, x, y, team, dt, x + (rnd() - 0.5) * 400, y + (rnd() - 0.5) * 400) : headingFrom(p, x, y, team, dt);
        expect(Math.abs(rel(h, team))).toBeLessThanOrEqual(CONE + EPS);
        expect(Math.abs(rel(h, team) - rel(p.heading, team))).toBeLessThanOrEqual(TURN * dt + EPS);
        p.x = x; p.y = y; p.heading = h;
      }
    }
  });

  it("a cone-edge flip or a target switch eases over frames, no snap", () => {
    let h = 0;
    const p = { x: 0, y: 0, heading: CONE };
    const frames: number[] = [];
    for (let i = 0; i < 30; i++) { h = headingFrom(p, 0, 0, 0, 1 / 60, 10, -30); frames.push(h); p.heading = h; }
    expect(frames[0]).toBeCloseTo(CONE - TURN / 60);
    expect(h).toBeCloseTo(-CONE); // 120 degrees at 360/s: there in 20 frames
  });
});

describe("Aims: whom a fighting unit faces, from what the client already gets", () => {
  const row = (id: number, tm: number, x: number, y: number, fight: number) => [id, "footman", tm, x, y, 1, fight, 1, 0] as const;
  it("a shot or a splash swing names its attacker by its spot; a plain swing falls back to the nearest enemy", () => {
    const a = new Aims();
    const rows = [row(1, 0, 100, 100, 1), row(2, 1, 130, 110, 1), row(3, 0, 300, 300, 1), row(4, 1, 900, 900, 0), row(5, 0, 600, 600, 1)];
    a.update(rows, [{ k: "shot", x: 299.6, y: 300.2, x2: 450, y2: 280 }, { k: "swing", x: 100, y: 100 }]);
    expect(a.get(3)).toMatchObject({ x: 450, y: 280 }); // its shot's target, not the nearest enemy
    expect(a.get(1)).toMatchObject({ x: 130, y: 110 });
    expect(a.get(2)).toMatchObject({ x: 100, y: 100 });
    expect(a.get(4)).toBeUndefined(); // not fighting
    expect(a.get(5)).toBeUndefined(); // nobody within AIM_NEAR
    expect(AIM_NEAR).toBeGreaterThanOrEqual(60);
    const kept = a.get(3);
    a.update(rows, []); // no shot this snapshot: its last shot's target holds (the same object)
    expect(a.get(3)).toBe(kept);
    a.update([row(3, 0, 300, 300, 0)], []); // stopped fighting: forgotten
    expect(a.get(3)).toBeUndefined();
  });
});

describe("Castle Squabble march gait (brief \"Step 1 brief: march numbers\", Done means 4)", () => {
  it("every walking kind plants its feet at march: <= MAX_CADENCE cycles a second", () => {
    expect(MAX_CADENCE).toBe(5);
    const walkers = Object.keys(CASTLE_ROSTER).filter((k) => CASTLE_ROSTER[k].gait !== "fly" && !VEHICLES.has(k));
    expect(Object.keys(MARCH_STRIDE).sort()).toEqual(walkers.sort());
    for (const k of walkers) expect(MARCH[k] / MARCH_STRIDE[k], k).toBeLessThanOrEqual(MAX_CADENCE);
  });
  it("the flagged strides are the brief's fixes; fliers and the wagon are excluded", () => {
    expect(MARCH_STRIDE.raider).toBe(372);
    expect(MARCH_STRIDE.archer).toBe(300); // art step 3: the Centaur's body measured 53 u, 300 = 5.7 body lengths at 4.5 c/s
    for (const k of ["drake", "wyrm", "catapult"]) expect(MARCH_STRIDE[k], k).toBeUndefined();
  });
  it("MARCH has every unit, fastest/slowest >= 2, within 1740 u/s", () => {
    expect(Object.keys(MARCH).sort()).toEqual(Object.keys(CASTLE_ROSTER).sort());
    const v = Object.values(MARCH);
    expect(Math.max(...v)).toBeLessThanOrEqual(1740);
    expect(Math.max(...v) / Math.min(...v)).toBeGreaterThanOrEqual(2);
  });
});

describe("Castle Squabble gait (art step 3: two gait clips, each with one stride; cadence = speed / stride)", () => {
  const walkers = Object.keys(MARCH_STRIDE);
  // the fight gait clip covers ~1.3 heights a cycle (a walk's own stride, feet planted); the march clip MARCH_STRIDE
  const clipStride = (k: string) => 1.3 * CASTLE_ROSTER[k].height;

  it("each walking kind's march look is built to its MARCH_STRIDE (heights a cycle x drawn height), the Centaur's in code", () => {
    for (const k of walkers) {
      const look = MARCH_LOOKS[CASTLE_ROSTER[k].model];
      if (k === "archer") { expect(look, "the Centaur gallops (centaurClips GALLOP)").toBeUndefined(); continue; }
      expect(look, k).toBeDefined();
      expect(look.strideH * CASTLE_ROSTER[k].height, k).toBeCloseTo(MARCH_STRIDE[k], 6);
    }
  });

  it("clip choice and hysteresis: march above max(0.45 x march, 2.8 cycles/s), back below max(0.30 x, 2.5 cycles/s)", () => {
    expect([MARCH_ON, MARCH_OFF, MARCH_CADENCE_ON, MARCH_CADENCE_OFF]).toEqual([0.45, 0.3, 2.8, 2.5]);
    for (const k of walkers) {
      const m = marchSpeed(k), st = MARCH_STRIDE[k];
      const on = Math.max(MARCH_ON * m, MARCH_CADENCE_ON * st), off = Math.max(MARCH_OFF * m, MARCH_CADENCE_OFF * st);
      expect(on, `${k} marches at its march speed`).toBeLessThan(m);
      expect(marching(k, unitSpeed(k), false), `${k} at unit speed`).toBe(false);
      expect(marching(k, on - 1, false), k).toBe(false);
      expect(marching(k, on + 1, false), k).toBe(true);
      expect(marching(k, (on + off) / 2, true), `${k} holds the march between the two`).toBe(true);
      expect(marching(k, (on + off) / 2, false), `${k} holds the walk between the two`).toBe(false);
      expect(marching(k, off - 1, true), k).toBe(false);
      expect(marching(k, m, true), k).toBe(true);
      // review r1: the run clip never plays slower than 2.5 cycles a second (a wide stride held reads as a freeze)
      expect(off / st, k).toBeGreaterThanOrEqual(2.5 - 1e-9);
    }
    for (const k of ["drake", "wyrm", "catapult"]) expect(marching(k, 5000, false), k).toBe(false);
  });

  it("cadence x clip stride == speed within 5% for each walking kind and both clips, up to MAX_CADENCE", () => {
    for (const k of walkers) {
      const m = marchSpeed(k);
      for (const march of [false, true]) {
        const st = strideAt(k, march, clipStride(k));
        expect(st, `${k} ${march}`).toBeCloseTo(march ? MARCH_STRIDE[k] : clipStride(k), 9);
        // the speeds each clip shows at: the fight gait up to MARCH_ON x march, the march clip from MARCH_OFF x march
        const lo = march ? Math.max(MARCH_OFF * m, MARCH_CADENCE_OFF * MARCH_STRIDE[k]) : 0, hi = march ? m : Math.max(MARCH_ON * m, MARCH_CADENCE_ON * MARCH_STRIDE[k]);
        for (let v = lo; v <= hi; v += 10) {
          const c = cadenceAt(v, st);
          expect(c, `${k} ${v}`).toBeLessThanOrEqual(MAX_CADENCE + 1e-9);
          if (c < MAX_CADENCE) expect(Math.abs(c * st - v), `${k} ${march} ${v}`).toBeLessThanOrEqual(0.05 * Math.max(v, 1e-9));
        }
      }
      // at march the march clip plants its feet under the cap (comfortable: <= 4.5 for all but the Raider's 4.4 and Grunt's 3.9)
      expect(cadenceAt(m, strideAt(k, true, clipStride(k))), k).toBeLessThanOrEqual(4.5 + 1e-9);
      expect(strideAt(k, true, clipStride(k), 1.5)).toBeCloseTo(1.5 * MARCH_STRIDE[k], 9); // a levelled unit: longer
    }
  });

  it("the clip rate is cadence x the clip's length, frozen 0, a standing unit idles at 0.25; no 3x cap", () => {
    const k = "footman", clipS = 0.72;
    expect(castleGaitRate(600, MARCH_STRIDE[k], clipS, true)).toBe(0);
    expect(castleGaitRate(0, MARCH_STRIDE[k], clipS, false)).toBe(0.25);
    const r = castleGaitRate(MARCH[k], MARCH_STRIDE[k], clipS, false);
    expect(r).toBeCloseTo((MARCH[k] / MARCH_STRIDE[k]) * clipS, 6);
    const walk = castleGaitRate(MARCH_ON * MARCH[k], 1.3 * 80, 1.03, false);
    expect(walk).toBeGreaterThan(3); // td/render/horde.ts gaitRate stops at 3: the walk would slide before the switch
  });

  it("a level-10 unit's clip runs from its first frame like a level 1's (verifier 2026-12-12: L10 stood still in the Menagerie)", () => {
    for (const k of walkers) {
      const h = CASTLE_ROSTER[k].height, clipS = 1.1, strideH = 1.3; // the clip covers 1.3 heights a cycle
      for (const scale of [1, 1.4, 1.63]) {
        const stride = strideH * h * scale; // a levelled unit is drawn bigger: its stride grows with it
        expect(castleGaitRate(0, stride, clipS, false), `${k} x${scale} standing`).toBeGreaterThanOrEqual(0.25);
        expect(castleGaitRate(1, stride, clipS, false), `${k} x${scale} just moving`).toBeGreaterThanOrEqual(0.25);
        expect(castleGaitRate(MARCH[k], stride, clipS, false), `${k} x${scale} marching`).toBeGreaterThan(0.25);
      }
    }
  });

  it("the server's static replaces the stand-in tables (no copy to drift: castle.py sends `march`)", () => {
    expect([unitSpeed("raider"), marchSpeed("raider")]).toEqual([UNIT_SPEED.raider, MARCH.raider]);
    setGait({ march: { raider: 1500 }, units: { raider: { speed: 100 } } });
    expect([unitSpeed("raider"), marchSpeed("raider")]).toEqual([100, 1500]);
    setGait({ march: MARCH, units: Object.fromEntries(Object.entries(UNIT_SPEED).map(([k, v]) => [k, { speed: v }])) });
    expect([unitSpeed("raider"), marchSpeed("raider")]).toEqual([UNIT_SPEED.raider, MARCH.raider]);
    setGait(null); // no static yet: nothing changes
    expect(Object.keys(UNIT_SPEED).sort()).toEqual(Object.keys(MARCH).sort());
  });

  it("the gait reads its tables without allocating (no object per call, CTO M8)", () => {
    const src = (castleGaitRate.toString() + strideAt.toString() + marching.toString() + cadenceAt.toString() + marchShare.toString());
    expect(src).not.toMatch(/\{\s*speed:|new |\[\s*\.\.\./);
  });
});

describe("Castle Squabble fliers at march (art step 3: beat 4.5-5 a second, pitched forward, never below hover height)", () => {
  it("the wingbeat: the clip's own rate at unit speed, 4.5-5 beats a second at march, rising with speed", () => {
    for (const k of ["wyrm", "drake"]) {
      expect(flierRate(k, unitSpeed(k), false), k).toBeCloseTo(1, 9);
      expect(flierRate(k, 0, false), k).toBeCloseTo(1, 9);
      const beats = flierRate(k, marchSpeed(k), false) * FLIER_BEATS[k];
      expect(beats, k).toBeGreaterThanOrEqual(4.5);
      expect(beats, k).toBeLessThanOrEqual(5);
      expect(FLIER_MARCH_BEATS).toBeCloseTo(beats, 9);
      let last = 0;
      for (let v = 0; v <= marchSpeed(k); v += 25) { const r = flierRate(k, v, false); expect(r).toBeGreaterThanOrEqual(last - 1e-9); last = r; }
      expect(flierRate(k, marchSpeed(k), true)).toBe(0);
      expect(FLIER_BEATS_PER_CLIP[k] > 0).toBe(true);
    }
    expect(FLIER_BEATS.wyrm).toBeCloseTo(6 / 2.63, 6); // airborne.ts: 6 beats of BEAT_S fitted to the 2.63 s hover loop
  });
  it("pitch: Harpy 0 at unit speed, 20 deg nose-down at march; the upright-hovering Dragon leans 45 deg whenever it travels (head where it flies, review r1) plus 15 at march; eased over 0.3 s", () => {
    expect(PITCH_EASE_S).toBe(0.3);
    expect(FLIER_PITCH.wyrm).toBeCloseTo((20 * Math.PI) / 180, 9);
    expect(FLIER_PITCH.drake).toBeCloseTo((15 * Math.PI) / 180, 9);
    expect(FLIER_CRUISE.drake).toBeCloseTo((45 * Math.PI) / 180, 9);
    expect(FLIER_CRUISE.wyrm).toBeUndefined(); // the Harpy's fly clip is already level
    for (const k of ["wyrm", "drake"]) {
      const cruise = FLIER_CRUISE[k] ?? 0, full = cruise + FLIER_PITCH[k];
      expect(flierPitchTarget(k, 0), `${k} hovers upright when still`).toBe(0);
      expect(flierPitchTarget(k, unitSpeed(k))).toBeCloseTo(cruise, 9);
      expect(flierPitchTarget(k, marchSpeed(k))).toBeCloseTo(full, 9);
      let p = 0, frames = 0;
      while (p < full - 1e-9 && frames < 1000) { p = easePitch(k, p, full, 1 / 60); frames++; }
      expect(frames / 60, k).toBeCloseTo(0.3, 1);
      const back = easePitch(k, full, 0, 1 / 60);
      expect(back).toBeLessThan(full);
      expect(back).toBeGreaterThan(full * 0.9);
    }
    expect(FLIER_PITCH.footman).toBeUndefined();
  });
  it("the body rises with each downstroke at march (>= 0.03 h), never below hover height, none at unit speed", () => {
    for (const k of ["wyrm", "drake"]) {
      const n = FLIER_BEATS_PER_CLIP[k], ys = Array.from({ length: 400 }, (_, i) => flierBob(k, i / 400, 1));
      expect(Math.max(...ys) - Math.min(...ys), k).toBeGreaterThanOrEqual(FLIER_BOB - 1e-9);
      expect(Math.min(...ys), k).toBeGreaterThanOrEqual(0);
      expect(flierBob(k, 0, 1), "top at the bottom of the downstroke (clip time 0)").toBeCloseTo(FLIER_BOB, 9);
      expect(flierBob(k, 0.5 / n, 1)).toBeCloseTo(0, 9);
      expect(flierBob(k, 0.3, 0)).toBe(0);
    }
  });
});
