// @vitest-environment jsdom
// Feedback d5d6408b step 1: emotes and teases are picked and shown in the HUD, never over the table (owner rule:
// play area stays clear), and the bottom bar never changes size (H1, HQ6-HQ8).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
// @ts-ignore: a Node builtin
import { readFileSync } from "node:fs";
import { mountApp, type Mounted } from "../testkit/mountApp";
import { hello, LEGAL_CALL, MENUS, state, table } from "../testkit/fixtures";
import { renders as controlRenders } from "./Controls";
import { renders as msgRenders, pickMessage } from "./MessageLine";
import { EMOTE_ICONS } from "../audio/sounds";
import { addReaction, MAX_REACTIONS, nextTease, safeColor, TEASE_KEY, teaseSound } from "../game/reactions";

const css: string = readFileSync("src/index.css", "utf8") // vitest runs in holdem-frontend;
const rule = (sel: string) => css.match(new RegExp(`(^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`))?.[2] ?? "";
const px = (sel: string, prop: string) => Number(rule(sel).match(new RegExp(`(^|[;\\s])${prop}: (\\d+)px`))?.[2] ?? NaN);

let m: Mounted;
beforeEach(() => {
  localStorage.clear();
  m = mountApp();
  m.emit(hello(), state(1, table({ players: 4, toAct: 1 })));
});
afterEach(() => { m.unmount(); vi.useRealTimers(); });

const line = () => m.$("header.top .msg-line")!;

describe("incoming emotes and teases land in the top bar's message line", () => {
  it("an emote shows as name: icon label in the bar, and nothing is rendered over the table", () => {
    m.emit({ type: "emote", from: "Ada", seat: 1, id: "clap", color: "#F3990F" });
    expect(line().textContent).toBe("Ada: 👏 clap");
    expect(m.$("header.top .msg-name")!.style.color).toBe("rgb(243, 153, 15)");
    const main = m.$("main.main")!;
    expect(main.textContent).not.toContain("👏");
    expect(main.querySelector(".bubble, .watcher-bubbles, .menu")).toBeNull();
    expect(m.el.querySelector(".bubble, .menu")).toBeNull();
  });

  it("a tease shows too; a burst from one sender replaces in place; unknown ids are dropped (HQ6)", () => {
    m.emit({ type: "tease", from: "Bram", color: "#7ef0a8", target_seat: 1, sound: "crickets" });
    expect(line().textContent).toBe("Bram: 🦗 crickets");
    m.emit({ type: "emote", from: "Bram", seat: 2, id: "boing", color: "#7ef0a8" });
    expect(line().textContent).toBe("Bram: 🤪 boing");
    m.emit({ type: "emote", from: "Cleo", seat: 3, id: "not-an-emote", color: "#fff" });
    expect(line().textContent).toBe("Bram: 🤪 boing");
    m.emit({ type: "emote", from: "Cleo", seat: 3, id: "laugh", color: "#fff" }, { type: "emote", from: "Bram", seat: 2, id: "gg", color: "#7ef0a8" });
    expect([...line().querySelectorAll(".msg-react")].map((e) => e.textContent)).toEqual(["Cleo: 😂 laugh", "Bram: 🔔 GG (ding ding)"]);
    let list: ReturnType<typeof addReaction> = [];
    for (let i = 0; i < 12; i++) list = addReaction(list, { from: `p${i % 10}`, color: "#fff", icon: "x", label: "y", at: i });
    expect(list.length).toBe(MAX_REACTIONS);
    expect(addReaction(list, { ...list[0], at: 99 }).map((r) => r.from)).toEqual(list.map((r) => r.from)); // in place
    expect(new Set(list.map((r) => r.from)).size).toBe(list.length);
  });

  it("a hostile sender name renders as text and a bad colour is replaced (HQ6, S1/S2)", () => {
    m.emit({ type: "emote", from: "<img src=x onerror=alert(1)>", seat: 1, id: "kiss", color: "red;background:url(x)" });
    const l = line();
    expect(l.querySelector("img")).toBeNull();
    expect(l.textContent).toBe("<img src=x onerror=alert(1)>: 😘 kiss");
    expect(l.innerHTML).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(m.$("header.top .msg-name")!.style.color).toBe("rgb(244, 238, 242)"); // the default text colour
    expect(safeColor("#abc")).toBe("#abc");
    expect(safeColor("url(x)")).toBe("#f4eef2");
  });

  it("names get an ellipsis inside the fixed 520 px line", () => {
    expect(rule(".msg-line")).toMatch(/max-width: 520px/);
    expect(rule(".msg-name")).toMatch(/max-width: 120px;.*white-space: nowrap; overflow: hidden; text-overflow: ellipsis/);
    expect(rule(".msg-text")).toMatch(/white-space: nowrap; overflow: hidden; text-overflow: ellipsis/);
  });

  it("H2 priority: fatal, error, queued-clear reason, then emotes and teases, then a notice", () => {
    const r = [{ from: "Ada", color: "#fff", icon: "👏", label: "clap", at: 0 }];
    const base = { fatal: null, error: null, notice: "N", note: { text: "Queued call cleared: the bet went up" }, reactions: r };
    expect(pickMessage({ ...base, fatal: "F" }).text).toBe("F");
    expect(pickMessage({ ...base, error: "E" }).text).toBe("E");
    expect(pickMessage(base).text).toBe("Queued call cleared: the bet went up"); // an emote never replaces it
    expect(pickMessage({ ...base, note: null }).reactions).toEqual(r);
    expect(pickMessage({ ...base, note: null, reactions: [] }).text).toBe("N");
  });

  it("the reaction leaves the line after 3 s", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
    m.unmount(); m = mountApp(); m.emit(hello(), state(1, table()));
    m.emit({ type: "emote", from: "Ada", seat: 1, id: "clap", color: "#F3990F" });
    expect(line().textContent).toContain("clap");
    act(() => { vi.advanceTimersByTime(3300); });
    expect(line().textContent).toBe("");
  });
});

describe("the emote tiles and the tease tile in the bottom bar", () => {
  /** What the player said: not the "here" any key sends (net/here.ts). */
  const said = () => (m.ws.sent as { type?: string }[]).filter((x) => x.type !== "here");
  it("12 fixed tiles in the bar, each sends its own id; Alt+N still works", () => {
    const tiles = m.el.querySelectorAll<HTMLButtonElement>("footer.bottom .emotes .tile");
    expect([...tiles].map((t) => t.dataset.emote)).toEqual(Object.keys(MENUS.emotes).filter((id) => id in EMOTE_ICONS));
    expect([...tiles].map((t) => t.dataset.emote)).not.toContain("moneyrain"); // owner 2026-12-20: rejected
    expect([...tiles].map((t) => t.dataset.emote)).not.toContain("rimshot");
    m.click('[data-emote="kiss"]');
    m.key({ code: "Digit2", key: "2", altKey: true });
    expect(said()).toEqual([{ type: "emote", id: "kiss" }, { type: "emote", id: "clap" }]);
  });

  it("HQ5: Alt+N does nothing while typing in chat or with another modifier", () => {
    const input = m.$(".chat-input input")!;
    m.key({ code: "Digit1", key: "1", altKey: true }, input);
    m.key({ code: "Digit1", key: "1", altKey: true, ctrlKey: true });
    m.key({ code: "Digit1", key: "1", altKey: true, metaKey: true });
    m.key({ code: "Digit1", key: "1" });
    expect(said()).toEqual([]);
  });

  it("the tease tile cycles to the next sound and saves it; the button teases with it (HQ7)", () => {
    const pick = () => m.$(".tease-pick")!;
    expect(pick().dataset.sound).toBe("crickets");
    m.click(".tease-pick");
    expect(pick().dataset.sound).toBe("snore");
    expect(localStorage.getItem(TEASE_KEY)).toBe("snore");
    m.click(".tease-btn");
    expect(m.ws.sent).toEqual([{ type: "tease", sound: "snore" }]);
    expect(nextTease("oogah", MENUS.teases)).toBe("clock"); // wraps
    expect(teaseSound("not-a-sound", MENUS.teases)).toBe("crickets");
    expect(teaseSound(null, { clock: "x" })).toBe("clock");
    expect(teaseSound("snore", MENUS.teases)).toBe("snore");
    expect(m.el.querySelector(".menu")).toBeNull(); // no popover
  });

  it("a stored value that isn't a sound falls back, and a throwing storage doesn't break the tile", () => {
    m.unmount();
    localStorage.setItem(TEASE_KEY, "<script>");
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("denied"); });
    m = mountApp(); m.emit(hello(), state(1, table()));
    expect(m.$(".tease-pick")!.dataset.sound).toBe("crickets");
    get.mockRestore();
  });
});

describe("the bottom bar never changes size (H1, HQ8)", () => {
  it("fixed rows: top 52 px, bottom 88 px; nothing in the bar wraps", () => {
    expect(rule(".app")).toMatch(/grid-template-rows: 52px 1fr 88px/);
    expect(rule(".bottom")).toMatch(/height: 88px/);
    expect(rule(".bottom")).toMatch(/flex-wrap: nowrap/);
    expect(css).not.toMatch(/flex-wrap: wrap/);
    for (const sel of [".actions", ".act-left", ".act-raise", ".emotes", ".tease"]) expect(rule(sel), sel).toMatch(/flex: none; width: \d+px/);
    expect(px(".tile", "width")).toBeGreaterThanOrEqual(28);
    expect(px(".tile", "width")).toBeLessThanOrEqual(32);
  });

  it("the groups fit the bar's width at 1280x720 and at the smallest supported width (1024)", () => {
    const need = px(".actions", "width") + px(".emotes", "width") + px(".tease", "width") + 2 * 10 + 2 * 12;
    expect(need).toBeLessThanOrEqual(1280 - 320);
    expect(css).toMatch(/@media \(min-width: 901px\) and \(max-width: 1199px\) \{ :root \{ --side: 200px; \} \}/);
    expect(need).toBeLessThanOrEqual(1024 - 200);
    expect(px(".act-left", "width") + 10 + px(".act-raise", "width")).toBeLessThanOrEqual(px(".actions", "width"));
    // two emote rows, the raise block's two rows and the three left rows fit inside the bar's 88 - 16 - 3 px
    expect(2 * px(".tile", "height") + 3).toBeLessThanOrEqual(px(".emotes", "height"));
    expect(px(".act-info", "height") + px(".act-hint", "height") + px(".act-btns", "height") + 2 * 2).toBeLessThanOrEqual(px(".act-left", "height"));
    expect(px(".presets", "height") + px(".raise-row", "height") + 4).toBeLessThanOrEqual(px(".act-raise", "height"));
    expect(px(".actions", "height")).toBeLessThanOrEqual(88 - 16 - 3);
  });

  it("nothing is clipped beside the bars at 1024-1199: chat Send stays in the panel, the blinds keep their width", () => {
    // measured in a real browser by tools/hud-shots/shoot.mjs (Send's right edge <= window, page scrollWidth <= window)
    expect(rule(".chat-input input")).toMatch(/flex: 1; min-width: 0;/);
    expect(rule(".chat-input button")).toMatch(/flex: none;/);
    expect(css).toMatch(/@media \(min-width: 901px\) and \(max-width: 1199px\) \{ \.top \{ gap: 10px; \} \.blinds \{ gap: 8px; flex: none; \} \}/);
    expect(rule(".top")).toMatch(/height: 52px/);
    // your name never wraps (measured: .me height <= 20 px at 1024 with a long name, tools/hud-shots)
    expect(rule(".me")).toMatch(/max-width: 140px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis/);
  });

  const skeleton = () => [...m.el.querySelectorAll("footer.bottom > *, footer.bottom .actions > *, footer.bottom .act-left > *")]
    .map((e) => e.className.replace(/ (mine|ready)/g, ""));

  it("the same groups and slots off-turn, on-turn and with the raise controls shown", () => {
    const off = skeleton();
    m.emit(state(2, table({ toAct: 0, legal: LEGAL_CALL })));
    expect(m.$(".act-raise .raise-row")).not.toBeNull();
    expect(skeleton()).toEqual(off);
    m.emit(state(3, table({ toAct: 0, legal: { ...LEGAL_CALL, min_raise_to: null, max_raise_to: null } })));
    expect(m.$(".act-raise")!.children.length).toBe(0);
    expect(skeleton()).toEqual(off);
    expect(m.el.querySelectorAll(".emotes .tile").length).toBe(9); // rimshot, moneyrain and gasp tiles gone (owner 2026-12-20)
  });

  it("HQ8: a tick or a chat line doesn't re-render the bars, the emote grid or the message line", () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    m.unmount(); m = mountApp(); m.emit(hello(), state(1, table()));
    const before = { ...controlRenders, msg: msgRenders.messageLine };
    act(() => { vi.advanceTimersByTime(2000); }); // 8 clock ticks
    m.emit({ type: "chat", n: 1, t: 0, name: "Ada", role: "player", color: "#fff", text: "hi" });
    expect({ ...controlRenders, msg: msgRenders.messageLine }).toEqual(before);
    m.emit({ type: "emote", from: "Ada", seat: 1, id: "clap", color: "#F3990F" });
    expect(msgRenders.messageLine).toBe(before.msg + 1);
    expect(controlRenders.emotes).toBe(before.emotes);
  });
});
