import { describe, expect, it } from "vitest";
import { BOUNTY_CD, BOUNTY_VERBS, bountyBoardRows, bountyStatusTitle, bountyTimer, bountyVerb } from "./bountyHud";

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
  it("scoreboard rows best first, marking you, the bounty and streaks", () => {
    const board = [
      { id: "a", n: "Ann", s: 2, k: 2, d: 1, st: 1 },
      { id: "b", n: "Bo", s: 5, k: 4, d: 0, st: 3, b: true },
    ];
    expect(bountyBoardRows(board, "a")).toEqual([["👑 Bo 🔥3", "5 (4/0)"], ["▶ Ann", "2 (2/1)"]]);
  });
  it("status title shows the respawn countdown in the HUD", () => {
    const row = { id: "a", n: "Ann", s: 0, k: 0, d: 1, st: 0 };
    expect(bountyStatusTitle(null, row)).toBe("Watching");
    expect(bountyStatusTitle({ alive: true, respawn: 0 }, row)).toBe("Ann");
    expect(bountyStatusTitle({ alive: false, respawn: 2.34 }, row)).toBe("Ann: respawning in 2.3s");
  });
});
