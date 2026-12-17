// The Gunner motion preview's script (art AD6): each move holds its angle, fires at the gun's pace, and the die move
// lies still until the respawn at the start; the aim stays fixed.
import { describe, expect, it } from "vitest";
import { AIM, DIE_AT, FIRE_EVERY, JUMP, LIE_S, MOVES, MOVE_S, RUN, cycleAt, filmSeconds, flatYard, moveAt, moveLength, previewShot } from "./flintlockMotionLogic";
import { moveRel } from "./flintlockLogic";

const by = (id: string) => MOVES.find((m) => m.id === id)!;

describe("Gunner motion preview script", () => {
  it("has the AD6 moves: run, strafe both ways, backpedal, diagonals, crank while walking, die -> body -> respawn", () => {
    expect(MOVES.map((m) => m.id)).toEqual(["forward", "strafe-right", "strafe-left", "back", "diagonal", "back-diagonal", "turn",
      "crank", "crank-strafe", "crank-strafe-left", "die"]);
  });

  it("the motion between frames matches the move's angle against the aim (what the game computes)", () => {
    for (const id of ["forward", "strafe-right", "strafe-left", "back", "diagonal", "back-diagonal"]) {
      const a = moveAt(by(id), 1, 0.05, 1280, 768, false), b = moveAt(by(id), 1.05, 0.05, 1280, 768, false);
      const r = moveRel({ x: a.x, y: a.y }, { x: b.x, y: b.y }, b.a)!;
      expect(Math.cos(r - by(id).rel), id).toBeGreaterThan(0.99);
      expect(Math.hypot(b.x - a.x, b.y - a.y) / 0.05).toBeCloseTo(RUN, -1);
    }
  });

  it("the aim is held fixed and only the move direction changes (a straight line through the yard's middle)", () => {
    for (const m of MOVES.filter((x) => !x.turn)) {
      for (let t = 0; t < filmSeconds(m); t += 0.25) expect(moveAt(m, t, 0.05, 2000, 2000, false).a, m.id).toBeCloseTo(AIM, 9);
      const a = moveAt(m, 0, 0.05, 2000, 2000, false), b = moveAt(m, MOVE_S, 0.05, 2000, 2000, false);
      if (!m.die) expect(Math.hypot((a.x + b.x) / 2 - 2000, (a.y + b.y) / 2 - 2000), m.id).toBeLessThan(1e-6);
    }
  });

  it("turn: the path holds while the aim sweeps a full circle over the move", () => {
    const m = by("turn"), ps = [0, 2, 4, 6].map((t) => moveAt(m, t, 0.05, 0, 0, false));
    const dir = ps.map((p, i) => (i ? Math.atan2(p.y - ps[i - 1].y, p.x - ps[i - 1].x) : null)).filter((d) => d !== null);
    for (const d of dir) expect(d!).toBeCloseTo(AIM, 9);
    expect(ps.map((p) => Math.round((((p.rel * 180) / Math.PI) % 360)))).toEqual([0, 90, 180, 270]);
    expect(filmSeconds(m)).toBe(MOVE_S);
  });

  it("fires once per gun pace while firing is on, never as a body", () => {
    let shots = 0;
    for (let t = 0.01; t < 3; t += 0.01) if (moveAt(by("forward"), t, 0.01, 0, 0, true).shot) shots++;
    expect(shots).toBe(4); // 0.6, 1.2, 1.8, 2.4 s
    expect(FIRE_EVERY.gun).toBe(0.6);
    expect(moveAt(by("forward"), 0.6, 0.02, 0, 0, false).shot).toBe(false);
    expect(moveAt(by("die"), DIE_AT + 0.6, 0.02, 0, 0, true).shot).toBe(false);
  });

  it("die: lies still where it fell for over 3 s after the die clip (about 3.8 s), then respawns at the start once", () => {
    expect(LIE_S - 3.833).toBeGreaterThanOrEqual(3);
    expect(filmSeconds(by("die"))).toBeGreaterThan(DIE_AT + LIE_S);
    // filmed from 1 s in, the die move does not start again before the film ends (round 1: it restarted at 8 s)
    expect(1 + filmSeconds(by("die"))).toBeLessThan(moveLength(by("die")));
    const fall = moveAt(by("die"), DIE_AT + 0.1, 0.02, 0, 0, true), lie = moveAt(by("die"), DIE_AT + LIE_S - 0.1, 0.02, 0, 0, true);
    expect(fall.dead && lie.dead).toBe(true);
    expect([lie.x, lie.y]).toEqual([fall.x, fall.y]);
    const up = moveAt(by("die"), DIE_AT + LIE_S + 0.01, 0.02, 0, 0, true);
    expect(up.dead).toBe(false);
    expect(up.respawn).toBe(true);
    const start = moveAt(by("die"), 0, 0.02, 0, 0, true);
    expect(Math.hypot(up.x - start.x, up.y - start.y)).toBeLessThan(5);
    expect(moveAt(by("die"), DIE_AT + LIE_S + 0.1, 0.02, 0, 0, true).respawn).toBe(false);
  });

  it("crank-strafe-left films the walk set's left strafe (walk_left, 89006b01 round 3): cranking, 90 deg left of the aim", () => {
    const m = by("crank-strafe-left"), r = by("crank-strafe");
    expect(m.crank).toBe(true);
    expect(m.rel).toBeCloseTo(-r.rel, 9);
    expect(moveAt(m, 1, 0.02, 0, 0, true).cranking).toBe(true);
  });
  it("the yard is flat inside walls", () => {
    const y = flatYard(6, 4);
    expect(y).toEqual(["######", "#0000#", "#0000#", "######"]);
  });
  it("Cycle all runs each move for its own length, the die move whole", () => {
    expect(cycleAt(0)).toEqual({ m: by("forward"), t: 0 });
    expect(cycleAt(MOVE_S + 1)).toEqual({ m: by("strafe-right"), t: 1 });
    const dieStart = MOVES.slice(0, -1).length * MOVE_S;
    expect(cycleAt(dieStart + 9).m.id).toBe("die");
    expect(cycleAt(dieStart + 9).t).toBeCloseTo(9, 9);
    expect(cycleAt(dieStart + moveLength(by("die")) + 0.5).m.id).toBe("forward");
  });
});

describe("the preview camera snaps on a jump, never on a stride (fix round 2: Gunner sliding in from off-screen)", () => {
  it("JUMP is above any frame's run step even at 10 fps, and below a respawn's move", () => {
    const by = (id: string) => MOVES.find((m) => m.id === id)!;
    expect(JUMP).toBeGreaterThan(RUN * 0.1 * 1.4); // haste included
    const m = by("die");
    const before = moveAt(m, DIE_AT + LIE_S - 0.01, 0.016, 0, 0, false), after = moveAt(m, DIE_AT + LIE_S + 0.01, 0.016, 0, 0, false);
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeGreaterThan(JUMP);
  });
});

describe("preview shots fly like the server's (feedback 2026-12-17 step 6 films)", () => {
  it("crank: volley balls; &gun=musket: musket balls; default: blunderbuss pellets", () => {
    expect(previewShot(true, null)).toEqual({ k: "ball", speed: 1900 });
    expect(previewShot(true, "musket")).toEqual({ k: "ball", speed: 1900 });
    expect(previewShot(false, "musket")).toEqual({ k: "ball", speed: 2600 });
    expect(previewShot(false, null)).toEqual({ k: "pellet", speed: 1500 });
  });
});
