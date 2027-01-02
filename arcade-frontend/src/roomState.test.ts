import { describe, expect, it } from "vitest";
import { EndCard, LOADING_TEXT, STARTING_TEXT, keptRoom, launcherUrl, loadingNote, overlayFor, overlayNow } from "./roomState";

describe("game page phases (no in-game lobby, matchmaker-spec §13)", () => {
  it("starting shows the Starting... loading state, playing shows nothing, ended the game-over card", () => {
    expect(overlayFor("starting")).toBe("starting");
    expect(overlayFor("playing")).toBe("none");
    expect(overlayFor("ended")).toBe("ended");
    expect(STARTING_TEXT).toBe("Starting...");
  });
  it("a game still fetching its files keeps the loading card over a running match; other games never do", () => {
    expect(overlayNow("playing", "")).toBe("loading"); expect(overlayNow("playing", "It keeps trying.")).toBe("loading");
    expect(overlayNow("playing", null)).toBe("none"); // its files are in
    expect(overlayNow("playing", undefined)).toBe("none"); // a game without loadNote
    for (const note of ["", null, undefined]) { expect(overlayNow("ended", note)).toBe("ended"); expect(overlayNow("starting", note)).toBe("starting"); }
  });
  it("holds the game-over card back while a game shows what ended it, and only on a page that saw it", () => {
    const c = new EndCard(); let asked = 0; const hold = () => { asked++; return 2000; };
    expect([c.wait("playing", 100, hold), c.wait("ended", 1100, hold), c.wait("ended", 2100, hold)]).toEqual([2000, 1000, 0]); expect(asked).toBe(1);
    expect(new EndCard().wait("connecting", 100, hold)).toBe(0); expect(new EndCard().wait("playing", 100, () => 0)).toBe(0); // opened after the end; every other game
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
  it("loading covers the game with Loading... and names who it still waits for (owner 2026-12-20)", () => {
    expect(overlayFor("loading")).toBe("loading");
    expect(LOADING_TEXT).toBe("Loading...");
    const room = { players: [{ name: "A" }, { name: "B", loading: true }, { name: "C", loading: true }] };
    expect(loadingNote(room, false)).toBe("Waiting for B, C to finish loading.");
    expect(loadingNote(room, true)).toBe("You're ready. Waiting for B, C to finish loading.");
    expect(loadingNote({ players: [{ name: "A" }] }, true)).toBe("Everyone has loaded. Starting...");
    expect(loadingNote(null, false)).toBe("");
    const two = { players: [{ id: "p1", name: "Ann", loading: true }, { id: "p2", name: "Bob", loading: true }] };
    expect(loadingNote(two, true, "p1")).toBe("You're ready. Waiting for Bob to finish loading."); // never your own name
    expect(loadingNote({ players: [two.players[0]] }, false, "p1")).toBe("");
  });
});
