// @vitest-environment jsdom
// Feedback d5d6408b step 2: pick Fold, Check/Call or Raise any time in a hand; it fires once when it is your turn and the
// rules allow it, otherwise it is cleared with a reason in the top bar (HQ1-HQ5, HQ8, H3, H4).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mountApp, type Mounted } from "../testkit/mountApp";
import { hello, LEGAL_CALL, state, table, type TableOpts } from "../testkit/fixtures";
import { OFF_TURN_HINT } from "./Controls";
// @ts-ignore: a Node builtin
import { readFileSync } from "node:fs";

let m: Mounted;
let seq = 1;
const view = (o: TableOpts) => m.emit(state(++seq, table(o)));
const offTurn = (o: TableOpts = {}) => view({ toAct: 2, bets: { 1: 10, 2: 20 }, ...o });
const myTurn = (o: TableOpts = {}) => view({ toAct: 0, legal: LEGAL_CALL, bets: { 1: 10, 2: 20 }, seq: 9, ...o });
const acts = () => m.ws.sent.filter((x) => x.type === "act");
const pressed = () => [...m.el.querySelectorAll("footer .actions [aria-pressed=true]")].map((e) => e.textContent);
const line = () => m.$("header.top .msg-line")!.textContent;
const btn = (sel: string) => m.$(`footer .actions ${sel}`)!;

beforeEach(() => {
  seq = 1;
  m = mountApp();
  m.emit(hello());
  offTurn();
});
afterEach(() => m.unmount());

describe("off-turn the full bar queues", () => {
  it("Fold, Call and the raise controls show off-turn, with the one fixed hint", () => {
    expect(btn(".btn.danger").textContent).toBe("Fold");
    expect(btn(".btn.call").textContent).toBe("Call 20");
    expect(btn(".raise-btn").textContent).toBe("Raise to 40");
    expect(m.$(".act-hint")!.textContent).toBe(OFF_TURN_HINT);
    expect(m.el.querySelector(".menu, .pre input")).toBeNull(); // no popover, no pre-action checkboxes
  });

  it("one queued action at a time, shown pressed; clicking it again clears it (H3)", () => {
    m.click(btn(".btn.call"));
    expect(pressed()).toEqual(["Call 20"]);
    expect(btn(".btn.call").className).toContain(" on");
    m.click(btn(".btn.danger"));
    expect(pressed()).toEqual(["Fold"]);
    m.click(btn(".btn.danger"));
    expect(pressed()).toEqual([]);
    expect(acts()).toEqual([]);
    const on = (readFileSync("src/index.css", "utf8") as string).match(/\n\.btn\.on \{([^}]*)\}/)![1];
    expect(on).not.toMatch(/animation|0 0 \d+px/); // pressed in, no pulse or glow
  });

  it("the queued state keeps the bar's groups and slots (HQ8)", () => {
    const skeleton = () => [...m.el.querySelectorAll("footer.bottom > *, footer.bottom .actions > *, footer.bottom .act-left > *")]
      .map((e) => e.className.replace(/ (mine|ready)/g, ""));
    const before = skeleton();
    m.click(btn(".raise-btn"));
    expect(skeleton()).toEqual(before);
    myTurn({ seq: 20, legal: { ...LEGAL_CALL, min_raise_to: 500 } }); // raise cleared, your turn
    expect(skeleton()).toEqual(before);
    expect(m.$(".act-hint")!.textContent).toBe(""); // the hint's slot stays, empty
  });

  it("raise limits update in place off-turn (H4)", () => {
    const range = () => m.$(".raise-row input[type=range]") as HTMLInputElement;
    expect([range().min, range().max]).toEqual(["40", "1480"]);
    offTurn({ toAct: 3, bets: { 1: 10, 2: 20, 3: 60 } });
    expect([range().min, range().max]).toEqual(["100", "1480"]);
  });
});

describe("queued actions fire once when the rules allow, else clear with a reason", () => {
  it("a queued call fires on your turn with that view's hand_id/seq, once (HQ2, HQ3)", () => {
    m.click(btn(".btn.call"));
    for (let i = 0; i < 5; i++) myTurn();
    expect(acts()).toEqual([{ type: "act", hand_id: 3, seq: 9, action: "call" }]);
    expect(pressed()).toEqual([]);
  });

  it("a queued call is cleared when the bet goes up; the reason stays in the bar while an emote arrives (H2)", () => {
    m.click(btn(".btn.call"));
    offTurn({ toAct: 3, bets: { 1: 10, 2: 20, 3: 80 } });
    expect(pressed()).toEqual([]);
    expect(line()).toBe("Queued call cleared: the bet went up");
    m.emit({ type: "emote", from: "Ada", seat: 1, id: "laugh", color: "#F3990F" });
    expect(line()).toBe("Queued call cleared: the bet went up");
    myTurn({ bets: { 1: 10, 2: 20, 3: 80 }, legal: { ...LEGAL_CALL, call: 80 } });
    expect(acts()).toEqual([]);
  });

  it("a queued fold checks when checking is free", () => {
    m.click(btn(".btn.danger"));
    myTurn({ legal: { ...LEGAL_CALL, check: true, call: 0 } });
    expect(acts()).toEqual([{ type: "act", hand_id: 3, seq: 9, action: "check" }]);
  });

  it("a queued raise fires with its amount, or clears when below the new minimum", () => {
    m.click(m.el.querySelectorAll<HTMLElement>(".presets .chip-btn")[3]); // Pot
    m.click(btn(".raise-btn"));
    expect(pressed()).toEqual(["Raise to 70"]);
    myTurn();
    expect(acts()).toEqual([{ type: "act", hand_id: 3, seq: 9, action: "raise", amount: 70 }]);
    m.click(btn(".raise-btn")); // on your turn the button acts at once
    expect(acts().length).toBe(2);
    offTurn({ seq: 10 });
    m.click(btn(".raise-btn"));
    myTurn({ seq: 11, legal: { ...LEGAL_CALL, min_raise_to: 300 } });
    expect(acts().length).toBe(2);
    expect(line()).toBe("Queued raise cleared: the minimum is now 300");
  });

  it("C queues off-turn and acts on your turn; nothing while typing in chat (HQ5)", () => {
    m.key({ key: "c" }, m.$(".chat-input input")!);
    expect(pressed()).toEqual([]);
    m.key({ key: "c", ctrlKey: true });
    expect(pressed()).toEqual([]);
    m.key({ key: "c" });
    expect(pressed()).toEqual(["Call 20"]);
    m.key({ key: "c" });
    expect(pressed()).toEqual([]);
    myTurn();
    m.key({ key: "c" });
    expect(acts()).toEqual([{ type: "act", hand_id: 3, seq: 9, action: "call" }]);
  });

  it("emptied on hand end, fold, sit-out and reconnect (HQ4)", () => {
    m.click(btn(".btn.call"));
    view({ toAct: 2, hand: 4, bets: { 1: 10, 2: 20 } });
    expect(pressed()).toEqual([]);
    expect(line()).toBe("Queued call cleared: the hand ended");
    m.click(btn(".btn.danger"));
    view({ toAct: 2, hand: 4, folded: [0] });
    expect(line()).toBe("Queued fold cleared: you folded");
    view({ toAct: 2, hand: 5 });
    m.click(btn(".btn.call"));
    const away = table({ toAct: 2, hand: 5 });
    away.you.sitting_out = true;
    m.emit(state(++seq, away));
    expect(line()).toBe("Queued check cleared: check-fold mode is on");
    view({ toAct: 2, hand: 6, bets: { 2: 20 } });
    m.click(btn(".btn.call"));
    expect(pressed()).toEqual(["Call 20"]);
    m.emit(hello()); // reconnect
    expect(pressed()).toEqual([]);
    expect(localStorage.length === 0 || !Object.keys(localStorage).some((k) => /queue/i.test(k))).toBe(true);
  });
});
