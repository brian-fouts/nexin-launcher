// Step 4 client follow-up: hooktip teach line, team-kill feed line, every river snack drifting (chonkRiverLogic.ts).
import { describe, expect, it } from "vitest";
import src from "./chonk.ts?raw";
import { hookTipLine, riverSnacks, snacksOf, teamKillLine } from "./chonkRiverLogic";

describe("D2: the hooktip event goes into the HUD log as a teach line", () => {
  it("mine: its text; someone else's or empty: nothing", () => {
    const e = { k: "hooktip", to: "p1", text: "Hooked? Your hook still works: throw it!" };
    expect(hookTipLine(e, "p1")).toBe(e.text);
    expect(hookTipLine(e, "p2")).toBeNull();
    expect(hookTipLine({ to: "p1" }, "p1")).toBeNull();
  });
  it("chonk.ts logs it with the teach kind (the HUD log, never over the play view)", () => {
    expect(src).toMatch(/e\.k === "hooktip"\)[^\n]*hookTipLine\(e, myId\)[^\n]*shell\.log\(tip, "teach"\)/);
  });
});

describe("D3: a team-kill is a feed line, not the killer's level-up toast", () => {
  it("'<by> team-killed <v>' for a tk kill, null for a normal kill", () => {
    expect(teamKillLine({ tk: 1, by: "Grub", v: "Mog" })).toBe("Grub team-killed Mog");
    expect(teamKillLine({ by: "Grub", v: "Mog" })).toBeNull();
  });
  it("chonk.ts skips killToast (the level-up) when the kill is a team-kill and logs the line", () => {
    expect(src).toMatch(/const kt = tk \? null : killToast\(e, myId\)/);
    expect(src).toMatch(/if \(tk\) shell\.log\(tk,/);
  });
});

describe("D8: every river snack is drawn, drifting downstream", () => {
  const a = { snacks: [{ x: 2100, y: 400, k: "speed" }, { x: 2100, y: 40, k: "heal" }] };
  const b = { snacks: [{ x: 2100, y: 420, k: "speed" }, { x: 2100, y: 60, k: "heal" }] };
  it("reads snacks, else the single snack, else none", () => {
    expect(snacksOf(b)).toHaveLength(2);
    expect(snacksOf({ snack: { x: 1, y: 2, k: "big" } })).toEqual([{ x: 1, y: 2, k: "big" }]);
    expect(snacksOf({ snack: null })).toHaveLength(0);
  });
  it("both snacks, each blended from its own last spot (downstream: y grows)", () => {
    const s = riverSnacks(a, b, 0.5).map((q) => ({ ...q }));
    expect(s).toEqual([{ x: 2100, y: 410, k: "speed" }, { x: 2100, y: 50, k: "heal" }]);
  });
  it("a new snack (none of its kind nearby before) is drawn where it is; a gone one is not drawn", () => {
    const s = riverSnacks({ snack: { x: 2100, y: 400, k: "speed" } }, { snack: { x: 2100, y: -30, k: "big" } }, 0.5);
    expect(s.map((q) => ({ ...q }))).toEqual([{ x: 2100, y: -30, k: "big" }]);
  });
  it("chonk.ts draws riverSnacks, not only g.snack", () => {
    expect(src).toMatch(/for \(const sn of riverSnacks\(a, b, t\)\)/);
    expect(src).not.toMatch(/if \(g\.snack\) \{/);
  });
});
