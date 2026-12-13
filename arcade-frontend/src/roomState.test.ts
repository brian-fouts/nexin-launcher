import { describe, expect, it } from "vitest";
import { STARTING_TEXT, keptRoom, launcherUrl, overlayFor } from "./roomState";

describe("game page phases (no in-game lobby, matchmaker-spec §13)", () => {
  it("starting shows the Starting... loading state, playing shows nothing, ended the game-over card", () => {
    expect(overlayFor("starting")).toBe("starting");
    expect(overlayFor("playing")).toBe("none");
    expect(overlayFor("ended")).toBe("ended");
    expect(STARTING_TEXT).toBe("Starting...");
  });
  it("an old server's lobby phase never shows a lobby: it reads as connecting", () => {
    expect(overlayFor("lobby")).toBe("connecting");
  });
  it("keeps the last room block when a playing state leaves it out (room.py room_sent)", () => {
    const r1 = { players: [] }, r2 = { players: [{ id: "a" }] };
    expect(keptRoom({ room: r1 }, null)).toBe(r1);
    expect(keptRoom({}, r1)).toBe(r1);
    expect(keptRoom({ room: r2 }, r1)).toBe(r2);
  });
  it("the launcher sits next to the arcade", () => {
    expect(launcherUrl("arcade.loki-console.com")).toBe("https://matchmaker.loki-console.com/");
    expect(launcherUrl("localhost:5300")).toBe("https://matchmaker.loki-console.com/");
  });
});
