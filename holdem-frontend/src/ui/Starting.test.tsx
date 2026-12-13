import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Starting } from "./Starting";
import { mainScreen } from "../game/screen";

describe("Starting (the game never waits for players or shares)", () => {
  it("is a static Starting… card: no buttons, no seats, no Start", () => {
    const html = renderToStaticMarkup(<Starting />);
    expect(html).toContain("Starting…");
    expect(html).not.toMatch(/<button|open seat|start the game|waiting for/i);
  });
  it("has no share or invite control (owner rule: sharing is the launcher only)", () => {
    expect(renderToStaticMarkup(<Starting />)).not.toMatch(/invite|share|copy link|link copied/i);
  });
  it("shows Starting… until the table exists, then the table", () => {
    expect(mainScreen({ state: "starting" })).toBe("starting");
    expect(mainScreen({ state: "playing" })).toBe("table");
    expect(mainScreen({ state: "ended" })).toBe("table");
  });
});
