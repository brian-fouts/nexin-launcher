import { afterEach, describe, expect, it, vi } from "vitest";
import { inviteControl, inviteTitle, isTouchDevice, lobbyInviteUrl, shareLink } from "./share";
import { launcherUrl } from "./lobby";
import { miniDom, type MiniEl } from "./games/miniDom.fixture";

const ID = "3f2b8c1e-5a6d-4e7f-9a0b-1c2d3e4f5a6b";
const LAUNCHER = launcherUrl("arcade.loki-console.com");
const HOSTILE = "<img src=x onerror=alert(1)>";

describe("invite link (S1/S9)", () => {
  it("is the launcher's /join/<session_id>", () => {
    expect(lobbyInviteUrl(ID, LAUNCHER)).toBe(`https://matchmaker.loki-console.com/join/${ID}`);
    expect(lobbyInviteUrl(ID.toUpperCase(), LAUNCHER)).toBe(`https://matchmaker.loki-console.com/join/${ID}`);
  });
  it("a non-UUID session id gives no link (the button is hidden)", () => {
    for (const bad of ["", "s1", ID.replace(/-/g, ""), ID + "0", "../../x", `${ID}/../evil`, "//evil.com",
      "https://evil.com", `${ID}?next=//e`, " " + ID]) expect(lobbyInviteUrl(bad, LAUNCHER)).toBeNull();
  });
  it("always lands on the launcher origin", () => {
    expect(new URL(lobbyInviteUrl(ID, "https://matchmaker.localhost/")!).origin).toBe("https://matchmaker.localhost");
  });
});

describe("shareLink fallbacks", () => {
  it("uses the share sheet when there is one", async () => {
    const share = vi.fn(async () => {});
    expect(await shareLink("u", "t", { share }, true)).toBe("shared");
    expect(share).toHaveBeenCalledWith({ title: "t", url: "u" });
  });
  it("cancelling the share sheet is not an error", async () => {
    const writeText = vi.fn(async () => {});
    const nav = { share: async () => { throw Object.assign(new Error("x"), { name: "AbortError" }); }, clipboard: { writeText } };
    expect(await shareLink("u", "t", nav, true)).toBe("cancelled");
    expect(writeText).not.toHaveBeenCalled();
  });
  it("share not allowed -> clipboard", async () => {
    const writeText = vi.fn(async () => {});
    const nav = { share: async () => { throw Object.assign(new Error("x"), { name: "NotAllowedError" }); }, clipboard: { writeText } };
    expect(await shareLink("u", "t", nav, true)).toBe("copied");
    expect(writeText).toHaveBeenCalledWith("u");
  });
  it("no share sheet -> clipboard; clipboard blocked or missing -> manual", async () => {
    expect(await shareLink("u", "t", { clipboard: { writeText: async () => {} } })).toBe("copied");
    expect(await shareLink("u", "t", { clipboard: { writeText: async () => { throw new Error("blocked"); } } })).toBe("manual");
    expect(await shareLink("u", "t", {})).toBe("manual");
    expect(await shareLink("u", "t", undefined)).toBe("manual");
  });
});

describe("desktop copies (no share sheet without a touch screen)", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("fine pointer: clipboard even though navigator.share exists", async () => {
    const share = vi.fn(async () => {});
    const writeText = vi.fn(async () => {});
    expect(await shareLink("u", "t", { share, clipboard: { writeText } }, false)).toBe("copied");
    expect(writeText).toHaveBeenCalledWith("u");
    expect(await shareLink("u", "t", { share }, false)).toBe("manual");
    expect(share).not.toHaveBeenCalled();
  });
  it("touch defaults from the coarse-pointer media query", async () => {
    const pointer = (coarse: boolean) => vi.stubGlobal("matchMedia", (q: string) => ({ matches: coarse && q === "(pointer: coarse)" }));
    const share = vi.fn(async () => {});
    pointer(false);
    expect(isTouchDevice()).toBe(false);
    expect(await shareLink("u", "t", { share, clipboard: { writeText: async () => {} } })).toBe("copied");
    expect(share).not.toHaveBeenCalled();
    pointer(true);
    expect(isTouchDevice()).toBe(true);
    expect(await shareLink("u", "t", { share })).toBe("shared");
    vi.stubGlobal("matchMedia", undefined);
    expect(isTouchDevice()).toBe(false);
  });
});

describe("Invite friends control", () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const build = (nav: any, host = "Ann") => {
    const dom = miniDom();
    const doc = dom.document as any;
    const make = doc.createElement;
    doc.createElement = (tag: string) => Object.assign(make(tag), { focus(this: any) { this.focused = true; }, select() {} });
    const url = lobbyInviteUrl(ID, LAUNCHER)!;
    const wrap = inviteControl(doc, url, () => inviteTitle("Chonk Sticks", host), nav) as unknown as MiniEl;
    const [btn, note, box] = wrap.children;
    return { wrap, btn, note, box, url };
  };
  it("copies the link and says so for 2 s", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(async () => {});
    const { btn, note, box, url } = build({ clipboard: { writeText } });
    expect(btn.textContent).toBe("Invite friends");
    await btn.onclick();
    expect(writeText).toHaveBeenCalledWith(url);
    expect(note.textContent).toBe("Link copied");
    expect(box.hidden).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(note.textContent).toBe("");
  });
  it("clipboard blocked -> a read-only box holding the link", async () => {
    const { btn, box, url } = build({});
    await btn.onclick();
    expect(box.hidden).toBe(false);
    expect(box.readOnly).toBe(true);
    expect(box.value).toBe(url);
    expect(box.focused).toBe(true);
  });
  it("a hostile host name stays a plain string: share title text, no HTML anywhere", async () => {
    const share = vi.fn(async (_d: { title: string; url: string }) => {});
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { wrap, btn } = build({ share }, HOSTILE);
    await btn.onclick();
    expect(share.mock.calls[0][0].title).toBe(`Join ${HOSTILE}'s Chonk Sticks game on Nexin`);
    const walk = (e: MiniEl): MiniEl[] => [e, ...e.children.flatMap(walk)];
    for (const e of walk(wrap)) {
      expect(e.innerHTML).toBe("");
      expect(e.tagName).not.toBe("IMG");
    }
  });
});
