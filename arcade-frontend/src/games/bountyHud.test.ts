import { describe, expect, it } from "vitest";
import { BOUNTY_CD, BOUNTY_VERBS, bountyBoard, bountyStatus, bountyTimer, bountyVerb } from "./bountyHud";

describe("bounty HUD (nothing drawn over the map)", () => {
  it("has a tile for every verb with its key", () => {
    expect(BOUNTY_VERBS.map((v) => [v.key, v.hot])).toEqual([["fire", "LMB"], ["dash", "Space"], ["cloak", "Q"], ["decoy", "E"]]);
    for (const v of BOUNTY_VERBS) expect(BOUNTY_CD[v.key]).toBeGreaterThan(0);
  });
  it("verb tiles: ready, recharging sweep, greyed while down", () => {
    const cd = { fire: 0, dash: 2, cloak: 11, decoy: 0 };
    expect(bountyVerb("fire", { alive: true, cd })).toEqual({ ready: true, cool: 0, cost: "" });
    expect(bountyVerb("dash", { alive: true, cd })).toEqual({ ready: false, cool: 0.5, cost: "2.0s" });
    expect(bountyVerb("cloak", { alive: true, cd }).cool).toBe(1);
    expect(bountyVerb("decoy", { alive: false, cd })).toEqual({ ready: false, cool: 1, cost: "" });
  });
  it("timer is a top-bar counter", () => {
    expect(bountyTimer({ limit: 10, tl: 180, t: 60 })).toMatchObject({ key: "time", value: "2:00" });
  });
  it("scoreboard rows best first, marking you, the bounty and streaks (bottom panel board)", () => {
    const board = [
      { id: "a", n: "Ann", s: 2, k: 2, d: 1, st: 1, c: 0 },
      { id: "b", n: "Bo", s: 5, k: 4, d: 0, st: 3, b: true },
    ];
    expect(bountyBoard(board, "a")).toEqual([
      { name: "👑 Bo 🔥3", color: "", score: "5 (4/0)", me: false },
      { name: "Ann", color: expect.stringMatching(/^#/), score: "2 (2/1)", me: true },
    ]);
  });
  it("status shows the respawn countdown in the HUD", () => {
    const row = { id: "a", n: "Ann", s: 0, k: 0, d: 1, st: 0 };
    expect(bountyStatus(null, row)).toEqual({ title: "Watching", watching: true });
    expect(bountyStatus({ alive: true, respawn: 0 }, row).title).toBe("Ann");
    expect(bountyStatus({ alive: false, respawn: 2.34 }, row)).toMatchObject({ title: "Ann", respawn: "2.3 s" });
  });
});
