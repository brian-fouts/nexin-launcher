import { describe, expect, it } from "vitest";
import { WAITING_RIVAL, checkpointText, deathSound, levelClearText, pickupText, raceLine, readyText, reviveTip, raceTip } from "./escapeRace";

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

describe("racing alone (non-roster-locked Ice: a rival may drop in)", () => {
  it("the HUD says Waiting for a rival instead of standings while one team is here", () => {
    const line = raceLine({ mode: "2 teams", rw: "finish order", wr: true, pl: [{ tm: 0, n: "A" }] }, TEAMS);
    expect(line).toBe(WAITING_RIVAL);
    expect(line).toMatch(/^Waiting for a rival/);
  });
  it("standings come back once a rival is here", () => {
    expect(raceLine({ mode: "2 teams", rw: "finish order", wr: false, pl: pl.slice(0, 2) }, TEAMS)).toMatch(/^Finish order: /);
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

describe("level clear toast", () => {
  it("Polar Pickup shows the score breakdown and par (no penguins)", () => {
    expect(levelClearText({ n: 2, t: 41.5, clear: 100, bonus: 38, par: 81 })).toBe("Level clear +100, time +38 (par 81s) · 41.5s");
    expect(levelClearText({ n: 2, t: 90, clear: 100, bonus: 0, par: 81 })).toBe("Level clear +100, time +0 (par 81s) · 90s");
  });
  it("other games keep the time, races the winner", () => {
    expect(levelClearText({ n: 1, t: 12 })).toBe("Level 1 cleared in 12s");
    expect(levelClearText({ n: 1, t: 12, winner: "Red team" })).toBe("Red team won level 1 (12s)");
  });
  it("no penguin anywhere in the arcade frontend", () => {
    const files = import.meta.glob("../**/*.{ts,css,html}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    expect(Object.keys(files).length).toBeGreaterThan(10);
    for (const [f, text] of Object.entries(files)) expect(text.toLowerCase().includes("pen" + "guin"), f).toBe(false);
  });
});

describe("death sound (owner 2026-12-13: glass on a snowbank made no sense, too intrusive)", () => {
  it("polar: the shared dying groan, quiet; never glass, never the old thud (owner 9826b80d)", () => {
    const d = deathSound(false);
    expect(d.name).not.toContain("glass");
    expect(d.name.split("|")).toEqual(["groan1", "groan2"]);
    expect(d.vol).toBeLessThan(0.25);
  });
  it("Shroom World keeps its splash", () => {
    expect(deathSound(true).name).toBe("splash1"); // one take (owner 2026-12-20)
  });
});

describe("pickup messages (Ice skates, Polar boots): HUD message line text", () => {
  it("your own pickup reads plainly; someone else's names them", () => {
    expect(pickupText("skates", "Ann", true)).toBe("Skates on (yours for good)");
    expect(pickupText("boots", "Ann", true)).toBe("Boots on");
    expect(pickupText("skates", "Bo", false)).toBe("Bo: skates on (yours for good)");
    expect(pickupText("boots", "Bo", false)).toBe("Bo: boots on");
  });
});

describe("revive tip (hint row; the downed marker shows only the name)", () => {
  const team = [{ id: "a", n: "Me", tm: 0, al: true }, { id: "b", n: "Ann", tm: 0, al: false }, { id: "c", n: "Rival", tm: 1, al: false }];
  it("names downed teammates while you're alive", () => {
    expect(reviveTip({ mode: "2 teams", rules: { touch: true } }, team[0], team)).toBe("Touch Ann to revive");
    expect(reviveTip({ mode: "co-op", rules: { milestones: true } }, team[0], team)).toBe("Touch Ann to revive");
    expect(reviveTip({ mode: "co-op", rules: {} }, team[0], team)).toBe("Reach a checkpoint to bring Ann back");
  });
  it("nothing when you're down, in free for all, or with no teammate down", () => {
    expect(reviveTip({ rules: { touch: true } }, { ...team[0], al: false }, team)).toBe("");
    expect(reviveTip({ mode: "free for all", rules: { touch: true } }, team[0], team)).toBe("");
    expect(reviveTip({ rules: { touch: true } }, team[0], [team[0], team[2]])).toBe("");
    expect(reviveTip({ rules: { touch: true } }, undefined, team)).toBe("");
  });
});

describe("respawn countdown text (hint row, own hero only)", () => {
  it("Ready… then GO!, nothing once free", () => {
    expect([1, 0.6, 0.5, 0.2, 0, -1, undefined].map(readyText)).toEqual(["Ready…", "Ready…", "GO!", "GO!", "", "", ""]);
  });
});
