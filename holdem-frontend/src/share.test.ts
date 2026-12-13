import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { View } from "./net/protocol";
import type { Store } from "./game/store";
import { inviteUrl, isTouchDevice, shareLink } from "./share";
import { Waiting } from "./ui/Waiting";

const ID = "3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6a7b";
const LAUNCHER = "https://matchmaker.loki-console.com/";
const HOSTILE = "<img src=x onerror=alert(1)>";

describe("inviteUrl", () => {
  it("builds the launcher join link from the session id", () => {
    expect(inviteUrl(ID, LAUNCHER)).toBe(`${LAUNCHER}join/${ID}`);
    expect(inviteUrl(ID.toUpperCase(), LAUNCHER)).toBe(`${LAUNCHER}join/${ID.toUpperCase()}`);
    expect(new URL(inviteUrl(ID, "https://matchmaker.loki-console.com")!).origin).toBe("https://matchmaker.loki-console.com");
  });

  it.each([
    null, undefined, "", "abc", ID.replace(/-/g, ""), ID + "x", " " + ID, "//evil.com", `../${ID}`,
    "https://evil.com/", `${ID}/../../x`, `${ID}?next=//evil.com`,
  ])("is null (no button) for non-UUID id %s", (id) => {
    expect(inviteUrl(id as string | null, LAUNCHER)).toBeNull();
  });
});

const pointer = (coarse: boolean) =>
  vi.stubGlobal("matchMedia", (m: string) => ({ matches: coarse && m === "(pointer: coarse)" }));

describe("shareLink", () => {
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(() => pointer(true));

  it("desktop (fine pointer) copies even though the browser has a share sheet", async () => {
    pointer(false);
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share, clipboard: { writeText } });
    expect(await shareLink("u", "t")).toBe("copied");
    expect(writeText).toHaveBeenCalledWith("u");
    expect(share).not.toHaveBeenCalled();
    vi.stubGlobal("navigator", { share });
    expect(await shareLink("u", "t")).toBe("manual");
    expect(share).not.toHaveBeenCalled();
  });

  it("isTouchDevice follows the coarse-pointer media query; no matchMedia means desktop", () => {
    expect(isTouchDevice()).toBe(true);
    pointer(false);
    expect(isTouchDevice()).toBe(false);
    vi.stubGlobal("matchMedia", undefined);
    expect(isTouchDevice()).toBe(false);
  });

  it("uses the share sheet; cancelling is not an error", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share });
    expect(await shareLink("u", "t")).toBe("shared");
    expect(share).toHaveBeenCalledWith({ title: "t", url: "u" });
    vi.stubGlobal("navigator", { share: vi.fn().mockRejectedValue(Object.assign(new Error("x"), { name: "AbortError" })) });
    expect(await shareLink("u", "t")).toBe("cancelled");
  });

  it("falls back to the clipboard, then the copy box", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share: vi.fn().mockRejectedValue(new Error("NotAllowed")), clipboard: { writeText } });
    expect(await shareLink("u", "t")).toBe("copied");
    expect(writeText).toHaveBeenCalledWith("u");
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("blocked")) } });
    expect(await shareLink("u", "t")).toBe("manual");
    vi.stubGlobal("navigator", {});
    expect(await shareLink("u", "t")).toBe("manual");
  });
});

describe("Waiting lobby", () => {
  const view = {
    state: "waiting", now: 0, host: HOSTILE, max_players: 6,
    seats: [{ seat: 0, name: HOSTILE, color: "#f00", host: true, you: true, connected: true }],
    you: { seat: 0, role: "player", identity: "a", name: HOSTILE, color: "#f00", host: true },
  } as unknown as View;
  const store = {
    hello: { settings: { starting_chips: 1000, blind_minutes: 10, action_seconds: 30, antes: false }, schedule: [] },
  } as unknown as Store;
  const render = (invite: string | null) =>
    renderToStaticMarkup(createElement(Waiting, { view, store, start: () => {}, invite }));

  it("shows Invite friends with a valid invite link", () => {
    expect(render(inviteUrl(ID, LAUNCHER))).toContain("Invite friends");
  });

  it("hides Invite friends without one", () => {
    expect(render(inviteUrl("not-a-uuid", LAUNCHER))).not.toContain("Invite friends");
  });

  it("renders player names as text", () => {
    const html = render(null);
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });
});
