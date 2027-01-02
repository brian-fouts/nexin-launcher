import { describe, expect, it } from "vitest";
import { clampRaise, presets, raiseLabel } from "./betMath";
import { cardUrl, chipStack, clock, formatChips, seatPositions } from "./layout";
import { initial, reduce, secondsUntil } from "./store";
import { isSafeRedirect, parse, websocketUrl } from "../net/protocol";
import { soundsFor, EMOTE_ICONS, TEASE_ICONS } from "../audio/sounds";

const legal = { fold: true, check: false, call: 20, bet: false, min_raise_to: 60, max_raise_to: 1000 };

describe("bet maths (clamped to what the server allows)", () => {
  it("clamps raises and builds presets", () => {
    expect(clampRaise(10, legal)).toBe(60);
    expect(clampRaise(5000, legal)).toBe(1000);
    expect(clampRaise(NaN, legal)).toBe(60);
    const p = presets(legal, 30, 20);
    expect(p[0]).toEqual({ label: "Min", to: 60 });
    expect(p.find((x) => x.label === "Pot")!.to).toBe(90); // call to 40, pot after call 50: 40 + 50
    expect(p.at(-1)).toEqual({ label: "All in", to: 1000 });
    expect(presets({ ...legal, min_raise_to: null, max_raise_to: null }, 30, 0)).toEqual([]);
    expect(raiseLabel(legal, 1000)).toBe("All in 1000");
    expect(raiseLabel({ ...legal, bet: true }, 60)).toBe("Bet 60");
  });
});

describe("layout", () => {
  it("puts you at the bottom and everyone on the oval", () => {
    const p = seatPositions(9, 4);
    expect(p[4].y).toBeGreaterThan(90);
    expect(Math.round(p[4].x)).toBe(50);
    for (const s of Object.values(p)) expect(s.x >= 0 && s.x <= 100 && s.y >= 0 && s.y <= 100).toBe(true);
  });
  it("cards, chips, numbers and clocks", () => {
    expect(cardUrl("Ah")).toBe("/cards/Ah.png");
    expect(cardUrl(null)).toBe("");
    expect(cardUrl("../x")).toBe("");
    expect(chipStack(1126)).toEqual(["chipBlackWhite", "chipRedWhite", "chipGreenWhite", "chipWhite"]);
    expect(formatChips(1500)).toBe("1500");
    expect(formatChips(25000)).toBe("25k");
    expect(formatChips(2_500_000)).toBe("2.5M");
    expect(clock(61.2)).toBe("1:02");
  });
});

describe("protocol", () => {
  it("socket URL from the ticket, safe redirects only", () => {
    expect(websocketUrl({ protocol: "https:", host: "holdem.loki-console.com" }, new URLSearchParams("ticket=abc")))
      .toBe("wss://holdem.loki-console.com/ws/holdem/?ticket=abc");
    expect(websocketUrl({ protocol: "https:", host: "x" }, new URLSearchParams(""))).toBeNull();
    const own = "holdem.loki-console.com";
    expect(isSafeRedirect("https://holdem.loki-console.com/?ticket=1", own)).toBe(true);
    expect(isSafeRedirect("https://evil.com/", own)).toBe(false);
    // rematch through the launcher lobby (matchmaker-spec §13)
    expect(isSafeRedirect("https://matchmaker.loki-console.com/join/0b6a1f2e-0000-4000-8000-000000000001", own)).toBe(true);
  });
  it("goes to the one server that holds the game, and only to an address", () => {
    const url = (p: string) => websocketUrl({ protocol: "https:", host: "h" }, new URLSearchParams({ ticket: "t", p }));
    expect(url("10-42-1-5")).toBe("wss://h/p/10-42-1-5/ws/holdem/?ticket=t");
    for (const bad of ["", "evil.com", "../x", "10-42-1"]) expect(url(bad)).toBe("wss://h/ws/holdem/?ticket=t");
  });
  it("redirects only to the launcher or Hold'em's own host, not any *.loki-console.com", () => {
    const own = "holdem.loki-console.com";
    for (const bad of [
      "https://game.loki-console.com/checkers?ticket=1",
      "https://arcade.loki-console.com/",
      "https://loki-console.com/",
      "https://evil.loki-console.com/",
      "https://holdem.loki-console.com.evil.com/",
      "http://holdem.loki-console.com/?ticket=1",
      "http://matchmaker.loki-console.com/",
      "https://user@matchmaker.loki-console.com/",
      "https://matchmaker.loki-console.com:8443/",
      "javascript:alert(1)",
      "not a url",
    ]) expect(isSafeRedirect(bad, own), bad).toBe(false);
    expect(isSafeRedirect("https://holdem.loki-console.com/", "")).toBe(false); // own host unknown: launcher only
    expect(isSafeRedirect("https://matchmaker.loki-console.com/", "")).toBe(true);
    expect(parse("nope")).toBeNull();
  });
});

describe("store", () => {
  const view = { state: "playing", now: 1000, seats: [] } as never;
  it("keeps the newest view, merges log lines, and drops stale states", () => {
    let s = reduce(initial, { type: "state", seq: 2, view, events: [], log: [{ n: 1, t: 0, hand_no: 1, kind: "post", seat: 0, text: "a" }] }, 990);
    s = reduce(s, { type: "state", seq: 1, view: { ...(view as object), state: "ended" } as never, events: [], log: [] }, 990);
    expect((s.view as { state: string }).state).toBe("playing");
    s = reduce(s, { type: "state", seq: 3, view, events: [], log: [{ n: 1, t: 0, hand_no: 1, kind: "post", seat: 0, text: "a" }, { n: 2, t: 0, hand_no: 1, kind: "fold", seat: 0, text: "b" }] }, 990);
    expect(s.log.map((l) => l.n)).toEqual([1, 2]);
    expect(secondsUntil(1010, s, 990)).toBeCloseTo(10); // server clock 1000 when local was 990
  });
  it("chat passes text through; emotes and teases become message-line reactions that expire", () => {
    const hello = { type: "hello", protocol: 1, role: "player", identity: "i", name: "me", host: "h", settings: {} as never,
      schedule: [], menus: { emotes: { clap: "Clap" }, teases: { crickets: "Crickets" } }, log: [], chat: [], now: 100 } as never;
    let s = reduce(reduce(initial, hello, 100), { type: "chat", n: 1, t: 0, name: "Sam", role: "player", color: "#fff", text: "f*** this" });
    expect(s.chat[0].text).toBe("f*** this");
    s = reduce(s, { type: "emote", from: "Sam", seat: 2, id: "clap", color: "#fff" }, 100);
    s = reduce(s, { type: "tease", from: "Jo", color: "#fff", target_seat: 1, sound: "crickets" }, 101);
    expect(s.reactions.map((r) => [r.from, r.icon, r.label])).toEqual([["Sam", "👏", "Clap"], ["Jo", "🦗", "Crickets"]]);
    s = reduce(s, { type: "expire", now: 103.5 });
    expect(s.reactions.map((r) => r.from)).toEqual(["Jo"]);
    expect(reduce(s, { type: "expire", now: 103.6 })).toBe(s); // nothing expired: the same store, nothing re-renders
  });
});

describe("sounds", () => {
  it("every game event has a sound and every menu id has an icon and a clip", async () => {
    expect(soundsFor([{ e: "hand_start" }, { e: "action", action: "fold" }, { e: "action", action: "raise", all_in: true }, { e: "street" }]))
      .toEqual(["shuffle", "fold", "chipsbig", "flip"]);
    expect(soundsFor([{ e: "level" }])).toEqual(["blinds_up"]); // a chip rack on the felt, not the old bell
    // @ts-expect-error: no @types/node here; vitest runs in node
    const { readFileSync } = await import("node:fs");
    const clips = JSON.parse(readFileSync(new URL("../../public/sfx/clips.json", import.meta.url), "utf8"));
    for (const id of Object.keys(EMOTE_ICONS)) expect(clips[`e_${id}`], id).toBeGreaterThan(0);
    for (const id of Object.keys(TEASE_ICONS)) expect(clips[`t_${id}`], id).toBeGreaterThan(0);
    for (const s of ["flip", "fold", "check", "chips1", "chips2", "chipsbig", "shuffle", "turn", "blinds_up", "chat"]) expect(clips[s], s).toBeGreaterThan(0);
    const credits = readFileSync(new URL("../../public/sfx/CREDITS.txt", import.meta.url), "utf8");
    expect(clips.level).toBeUndefined();
    expect(clips.deal1).toBeUndefined(); // never played: removed in pass B
    expect(credits).not.toMatch(/level\.mp3/);
    expect(credits).toMatch(/CC BY 3\.0/);
    expect(credits).toMatch(/Joe Lamb/);
  });
});
