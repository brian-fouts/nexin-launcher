import { describe, expect, it } from "vitest";
import { isSafeRedirect, websocketUrl } from "./protocol";

const loc = { protocol: "https:", host: "towerdefense.loki-console.com" };

describe("websocketUrl", () => {
  it("carries ticket and session", () => {
    expect(websocketUrl(loc, new URLSearchParams("ticket=t&session_id=s"))).toBe(
      "wss://towerdefense.loki-console.com/ws/tower-defense/?ticket=t&session_id=s");
  });
  it("goes to the one server that holds the game, and only to an address", () => {
    const url = (p: string) => websocketUrl(loc, new URLSearchParams({ ticket: "t", p }));
    expect(url("10-42-1-5")).toBe("wss://towerdefense.loki-console.com/p/10-42-1-5/ws/tower-defense/?ticket=t");
    for (const bad of ["", "evil.com", "../x", "10-42-1"]) {
      expect(url(bad)).toBe("wss://towerdefense.loki-console.com/ws/tower-defense/?ticket=t");
    }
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
