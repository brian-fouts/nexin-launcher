import { describe, expect, it } from "vitest";
import { isSafeRedirect, shouldReportGameOver, websocketUrl } from "./v2Protocol";

const loc = { protocol: "https:", host: "towerdefense.loki-console.com" };

describe("websocketUrl", () => {
  it("carries ticket and session", () => {
    expect(websocketUrl(loc, new URLSearchParams("ticket=t&session_id=s"))).toBe(
      "wss://towerdefense.loki-console.com/ws/tower-defense/?ticket=t&session_id=s");
  });
  it("is null without a ticket", () => {
    expect(websocketUrl(loc, new URLSearchParams("room=dev"))).toBeNull();
  });
});

describe("isSafeRedirect", () => {
  it("only https loki-console.com", () => {
    expect(isSafeRedirect("https://towerdefense.loki-console.com/?ticket=x")).toBe(true);
    expect(isSafeRedirect("https://evil.com/")).toBe(false);
    expect(isSafeRedirect("javascript:alert(1)")).toBe(false);
  });
});

describe("shouldReportGameOver", () => {
  it("player, once, when lives hit 0", () => {
    expect(shouldReportGameOver("player", 0, false, null)).toBe(true);
    expect(shouldReportGameOver("player", 0, true, null)).toBe(false);
    expect(shouldReportGameOver("player", 3, false, null)).toBe(false);
    expect(shouldReportGameOver("watcher", 0, false, null)).toBe(false);
    expect(shouldReportGameOver("player", 0, false, "A reached wave 3")).toBe(false);
  });
});
