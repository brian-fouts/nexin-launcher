import { describe, expect, it } from "vitest";
import { teamHeading } from "../summaryLogic";
import { NEBULA_TEAMS } from "./nebulaMaterial";
import { headingTeam, plainHeading, plainName } from "./nebulaScreens";

describe("Nexin Nebula results", () => {
  it("each team's heading finds its emblem, and the shared trophy is left out", () => {
    NEBULA_TEAMS.forEach((t, i) => {
      for (const o of [{ won: true }, { won: false }, { won: false, draw: true }]) {
        const { text } = teamHeading({ name: t.name, note: "12 kills", ...o });
        expect(headingTeam(text)).toBe(i); expect(plainHeading(text)).toMatch(/^(Winners|Defeated|Draw): \w+ \(12 kills\)$/);
      }
    });
    expect(headingTeam("Defeated: The rest")).toBe(-1);
  });
  it("bots are named in words", () => { expect(plainName("Vega \u{1F916}")).toEqual(["Vega", true]); expect(plainName("Ann")).toEqual(["Ann", false]); });
});
