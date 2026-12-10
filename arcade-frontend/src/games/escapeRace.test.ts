import { describe, expect, it } from "vitest";
import { checkpointText, raceLine, raceTip } from "./escapeRace";

const TEAMS = ["Red team", "Blue team", "Green team", "Gold team"];
const pl = [{ tm: 0, n: "A" }, { tm: 1, n: "B" }, { tm: 2, n: "C" }];

describe("race standings", () => {
  it("finish order: teams by points with this level's places", () => {
    const line = raceLine({ mode: "3 teams", rw: "finish order", pts: { 1: 5, 0: 3 }, fin: [1], out: [2], pl }, TEAMS);
    expect(line).toBe("Finish order: Blue team 5pt ✔1st · Red team 3pt · Green team 0pt (out this level)");
  });
  it("last standing: who's left, by player name in free for all", () => {
    const line = raceLine({ mode: "free for all", rw: "last standing", elim: [2], fin: [0], pl }, TEAMS);
    expect(line).toBe("Last standing (2 left): A ✔1st · B · C ✖ out of the race");
  });
  it("tips: finished, out, and the closing countdown", () => {
    const g = { mode: "2 teams", rw: "finish order", fin: [1], close: 41.2, pl };
    expect(raceTip(g, { tm: 1 })).toBe("Finished 1st! Waiting for the others (42s left)");
    expect(raceTip(g, { tm: 0 })).toBe("42s left to reach the exit!");
    expect(raceTip({ ...g, rw: "last standing", fin: [], close: null, elim: [0] }, { tm: 0 })).toBe("Out of the race: watching the survivors");
    expect(raceTip({ mode: "2 teams", pl }, { tm: 0 })).toBe("");
  });
});

describe("checkpoint toast", () => {
  it("a Shroom World band reads as race progress, k of n", () => {
    expect(checkpointText({ who: "A", band: 2, of: 5 })).toBe("Checkpoint 2/5! (A)");
  });
  it("a checkpoint pad without a band number keeps the plain toast", () => {
    expect(checkpointText({ who: "B" })).toBe("Checkpoint! (B)");
  });
});
