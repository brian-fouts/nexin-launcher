import { describe, expect, it } from "vitest";
import { chonkBoard, chonkHook, chonkStatus } from "./chonkHudLogic";

const TEAM = ["#ff7b54", "#4cc9f0"];

describe("Chonk Sticks HUD content (owner 2026-12-13: nothing over the play area)", () => {
  it("team lists go to the board, Left bank first, team colours, you marked", () => {
    const rows = chonkBoard([{ id: "b", n: "Bo", tm: 1, k: 2, d: 0 }, { id: "a", n: "Ann", tm: 0, k: 1, d: 3, lv: 2 }], "b", TEAM);
    expect(rows).toEqual([{ name: "Ann", color: TEAM[0], me: false, score: "1/3 ★2" }, { name: "Bo", color: TEAM[1], me: true, score: "2/0" }]);
  });
  it("the Hook tile: ready, cooling with seconds, off while down", () => {
    expect(chonkHook({ alive: true, cd: 0 }, 0)).toMatchObject({ ready: true, cool: 0 });
    expect(chonkHook({ alive: true, cd: 1.3 }, 2.6)).toMatchObject({ ready: false, cool: 0.5, cost: "1.3s" });
    expect(chonkHook({ alive: false, cd: 0 }, 0)).toMatchObject({ disabled: true });
  });
  it("down: the respawn countdown and the U: shop cue sit in the status box", () => {
    const row = { n: "Ann", tm: 0, k: 1, d: 1 };
    const s = chonkStatus(row, { alive: false, respawn: 3.21, cd: 0 }, true, true, 0, "U: shop", "hint");
    expect(s).toMatchObject({ title: "Ann (down)", respawn: "3.2 s", banner: "U: shop" });
    expect(chonkStatus(row, { alive: true, respawn: 0, cd: 0 }, true, true, 0, "U: shop", "h").respawn).toBeUndefined();
    expect(chonkStatus(undefined, null, false, false, 0, "U: shop", "h")).toEqual({ title: "Watching", watching: true });
  });
});
