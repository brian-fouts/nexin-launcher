import { describe, expect, it } from "vitest";
import * as Logic from "./castleUnitsLogic";
import { AIM_NEAR, Aims, CASTLE_ROSTER, CONE, FLIER_CRUISE, MAX_CADENCE, PACE_SLACK, PITCH_EASE_S, PaceLimiter, TROLL_SMASH_S, TURN, UNIT_SPEED, VEHICLES,
  WALKERS, cadenceAt, castleGaitRate, easePitch, flierPitchTarget, headingFrom, paceStep, setGait, unitSpeed,
  SWEEP_LIFE, sweepArc, sweepStyle } from "./castleUnitsLogic";
import { RowBlender, Snapshots } from "../util";
import logicSrc from "./castleUnitsLogic.ts?raw";
import vatSrc from "./castleVat.ts?raw";
import castleSrc from "./castle.ts?raw";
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

describe("Castle Squabble one pace (owner 2026-12-19, aafd4caa: \"the normal walking pace is the ONLY pace\")", () => {
  it("no march table, march clip choice, march beat or march pitch is left (grep)", () => {
    for (const name of ["MARCH", "MARCH_STRIDE", "marching", "marchSpeed", "marchShare", "flierBob", "FLIER_PITCH", "FLIER_MARCH_BEATS", "strideAt"])
      expect(name in Logic, name).toBe(false);
    expect(logicSrc).not.toMatch(/\bMARCH\b|MAX_MARCH|marchSpeed|marchShare/);
    expect(vatSrc).not.toMatch(/marchClip\(|MARCH_LOOKS|hasMarch|marching\(|flierBob/);
  });
  it("walking kinds: every unit that is not a flier or a vehicle; each plants its feet at its walking pace", () => {
    const walkers = Object.keys(CASTLE_ROSTER).filter((k) => CASTLE_ROSTER[k].gait !== "fly" && !VEHICLES.has(k));
    expect([...WALKERS].sort()).toEqual(walkers.sort());
    expect(MAX_CADENCE).toBe(5);
    for (const k of walkers) expect(cadenceAt(unitSpeed(k), 1.3 * CASTLE_ROSTER[k].height), k).toBeLessThanOrEqual(MAX_CADENCE);
  });
  it("the clip rate is cadence x the clip's length, frozen 0, a standing unit idles at 0.25", () => {
    const clipS = 0.72, stride = 1.3 * 80;
    expect(castleGaitRate(62, stride, clipS, true)).toBe(0);
    expect(castleGaitRate(0, stride, clipS, false)).toBe(0.25);
    expect(castleGaitRate(62, stride, clipS, false)).toBeCloseTo(Math.max(0.25, (62 / stride) * clipS), 9);
    for (const scale of [1, 1.4, 1.63]) expect(castleGaitRate(1, stride * scale, clipS, false)).toBeGreaterThanOrEqual(0.25);
  });
  it("the server's static sets the walking speeds; an old static's `march` key is ignored (no crash)", () => {
    expect(unitSpeed("raider")).toBe(UNIT_SPEED.raider);
    setGait({ march: { raider: 1500 }, units: { raider: { speed: 100 } } } as any);
    expect(unitSpeed("raider")).toBe(100);
    setGait({ units: Object.fromEntries(Object.entries(UNIT_SPEED).map(([k, v]) => [k, { speed: v }])) });
    expect(unitSpeed("raider")).toBe(UNIT_SPEED.raider);
    setGait(null); // no static yet: nothing changes
    expect(Object.keys(UNIT_SPEED).sort()).toEqual(Object.keys(CASTLE_ROSTER).sort());
  });
  it("the Dragon leans 45 deg whenever it travels (head where it flies), eased over 0.3 s; the Harpy stays level", () => {
    expect(PITCH_EASE_S).toBe(0.3);
    expect(FLIER_CRUISE.drake).toBeCloseTo((45 * Math.PI) / 180, 9);
    expect(FLIER_CRUISE.wyrm).toBeUndefined();
    expect(flierPitchTarget("drake", 0)).toBe(0);
    expect(flierPitchTarget("drake", unitSpeed("drake"))).toBeCloseTo(FLIER_CRUISE.drake, 9);
    expect(flierPitchTarget("drake", 10 * unitSpeed("drake"))).toBeCloseTo(FLIER_CRUISE.drake, 9); // no extra pitch for speed
    let p = 0, frames = 0;
    while (p < FLIER_CRUISE.drake - 1e-9 && frames < 1000) { p = easePitch("drake", p, FLIER_CRUISE.drake, 1 / 60); frames++; }
    expect(frames / 60).toBeCloseTo(0.3, 1);
    expect(flierPitchTarget("wyrm", unitSpeed("wyrm"))).toBe(0);
  });
});

describe("Castle Squabble drawn pace (CTO CQ2): never faster than 1.05 x walking speed", () => {
  it("paceStep: within reach it lands on the spot; beyond, it walks 1.05 x speed x dt; a stall snaps", () => {
    const o = { x: 0, y: 0 };
    expect(paceStep(0, 0, 5, 0, 100, 0.1, o)).toEqual({ x: 5, y: 0 });
    paceStep(0, 0, 30, 0, 100, 0.1, o);
    expect(o.x).toBeCloseTo(PACE_SLACK * 100 * 0.1, 9);
    paceStep(0, 0, 0, 30, 100, 0.1, o);
    expect(o.y).toBeCloseTo(10.5, 9);
    paceStep(0, 0, 500, 0, 100, 0.1, o); // > PACE_SNAP_S of walking behind: a jump, not a sprint
    expect(o).toEqual({ x: 500, y: 0 });
    expect(PACE_SLACK).toBe(1.05);
  });

  // a unit walking at `speed` on the server, sent at 10 Hz, received with jitter: on time, one late, one early and one
  // dropped; drawn at 60 fps through Snapshots (110 ms behind), RowBlender and PaceLimiter
  function drawnSpeeds(arrivals: (number | null)[], speed: number): number[] {
    const snaps = new Snapshots<any>(110), blend = new RowBlender(), pace = new PaceLimiter();
    const out: number[] = [];
    let last: { x: number; y: number } | null = null, k = 0;
    for (let ms = 0; ms <= 3000; ms += 1000 / 60) {
      while (k < arrivals.length && (arrivals[k] === null || (arrivals[k] as number) <= ms)) {
        if (arrivals[k] !== null) snaps.push({ u: [[7, "raider", 0, speed * k * 0.1, 500]] }, arrivals[k] as number);
        k++;
      }
      const pr = snaps.pair(ms);
      if (!pr) continue;
      const rows = blend.blend(pr[0].u, pr[1].u, pr[2], 3, 4);
      pace.begin();
      const p = pace.step(rows[0][0], rows[0][3], rows[0][4], speed, 1 / 60);
      pace.sweep();
      if (last) out.push(Math.hypot(p.x - last.x, p.y - last.y) * 60);
      last = { x: p.x, y: p.y };
    }
    return out;
  }
  const even = Array.from({ length: 28 }, (_, i) => i * 100);

  it("a late, an early and a dropped snapshot never show the unit faster than 1.05 x its speed (a late one waits)", () => {
    const speed = 115;
    const jitter = even.map((t, i) => (i === 8 ? t + 70 : i === 14 ? t - 45 : i === 20 ? null : t)); // late, early, dropped
    for (const arr of [even, jitter]) {
      const v = drawnSpeeds(arr, speed);
      expect(v.length).toBeGreaterThan(100);
      expect(Math.max(...v)).toBeLessThanOrEqual(1.05 * speed + 1e-6);
    }
    // without the limiter the early snapshot makes it sprint (what CQ2 rules out)
    const snaps = new Snapshots<any>(110);
    let k = 0, lastX = NaN, top = 0;
    for (let ms = 0; ms <= 3000; ms += 1000 / 60) {
      while (k < jitter.length && (jitter[k] === null || (jitter[k] as number) <= ms)) {
        if (jitter[k] !== null) snaps.push({ x: speed * k * 0.1 }, jitter[k] as number);
        k++;
      }
      const pr = snaps.pair(ms);
      if (!pr) continue;
      const x = pr[0].x + (pr[1].x - pr[0].x) * pr[2];
      if (lastX === lastX) top = Math.max(top, (x - lastX) * 60);
      lastX = x;
    }
    expect(top).toBeGreaterThan(1.05 * speed);
  });

  it("castle.ts draws every unit through the PaceLimiter at its walking speed", () => {
    expect(castleSrc).toMatch(/paceLimit\.step\(r\[0\], r\[3\], r\[4\], unitSpeed\(r\[1\]\), dt\)/);
  });
});
