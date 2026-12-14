// The Gunner motion preview's script (art AD6): each move holds its angle, fires at the gun's pace, and the die move
// lies still until the respawn on the far side.
import { describe, expect, it } from "vitest";
import { DIE_AT, FIRE_EVERY, LIE_S, MOVES, RADIUS, RUN, flatYard, moveAt } from "./flintlockMotionLogic";
import { moveRel } from "./flintlockLogic";

const by = (id: string) => MOVES.find((m) => m.id === id)!;

describe("Gunner motion preview script", () => {
  it("has the AD6 moves: run, strafe both ways, backpedal, diagonals, crank while walking, die -> body -> respawn", () => {
    expect(MOVES.map((m) => m.id)).toEqual(["forward", "strafe-right", "strafe-left", "back", "diagonal", "back-diagonal", "turn",
      "crank", "crank-strafe", "die"]);
  });

  it("the motion between frames matches the move's angle against the aim (what the game computes)", () => {
    for (const id of ["forward", "strafe-right", "strafe-left", "back", "diagonal", "back-diagonal"]) {
      const a = moveAt(by(id), 1, 0.05, 1280, 768, false), b = moveAt(by(id), 1.05, 0.05, 1280, 768, false);
      const r = moveRel({ x: a.x, y: a.y }, { x: b.x, y: b.y }, b.a)!;
      expect(Math.cos(r - by(id).rel), id).toBeGreaterThan(0.99);
      expect(Math.hypot(b.x - a.x, b.y - a.y) / 0.05).toBeCloseTo(RUN, -1);
    }
  });

  it("fires once per gun pace while firing is on, never as a body", () => {
    let shots = 0;
    for (let t = 0.01; t < 3; t += 0.01) if (moveAt(by("forward"), t, 0.01, 0, 0, true).shot) shots++;
    expect(shots).toBe(4); // 0.6, 1.2, 1.8, 2.4 s
    expect(FIRE_EVERY.gun).toBe(0.6);
    expect(moveAt(by("forward"), 0.6, 0.02, 0, 0, false).shot).toBe(false);
    expect(moveAt(by("die"), DIE_AT + 0.6, 0.02, 0, 0, true).shot).toBe(false);
  });

  it("die: lies still where it fell, then respawns across the circle once", () => {
    const fall = moveAt(by("die"), DIE_AT + 0.1, 0.02, 0, 0, true), lie = moveAt(by("die"), DIE_AT + LIE_S - 0.1, 0.02, 0, 0, true);
    expect(fall.dead && lie.dead).toBe(true);
    expect([lie.x, lie.y]).toEqual([fall.x, fall.y]);
    const up = moveAt(by("die"), DIE_AT + LIE_S + 0.01, 0.02, 0, 0, true);
    expect(up.dead).toBe(false);
    expect(up.respawn).toBe(true);
    expect(Math.hypot(up.x - lie.x, up.y - lie.y)).toBeGreaterThan(RADIUS);
    expect(moveAt(by("die"), DIE_AT + LIE_S + 0.1, 0.02, 0, 0, true).respawn).toBe(false);
  });

  it("the yard is flat inside walls", () => {
    const y = flatYard(6, 4);
    expect(y).toEqual(["######", "#0000#", "#0000#", "######"]);
  });
});
