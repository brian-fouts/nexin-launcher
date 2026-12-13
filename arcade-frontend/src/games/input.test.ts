// Feedback 30c1ef55 BH3: a move key goes to the server at once (no 0-50 ms timer wait), the timer only fills in when
// nothing went for INPUT_EVERY, and mashing keys stays well under the server's 30 msg/s limiter. Shared by every
// arenaInput game (Bounty Hunters, Chonk).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { arenaInput, INPUT_EVERY, KEEPALIVE, MIN_GAP, type ArenaInput } from "./input";

let dom: MiniDom;
let sent: { m: any; t: number }[];
let input: ArenaInput;

const make = (opts = {}) => {
  input = arenaInput(dom.canvas as any, () => ({ s: 1, ox: 0, oy: 0 }), () => {}, { " ": "dash" }, "fire",
    { now: () => Date.now(), onSend: (m: any, t: number) => sent.push({ m, t }), ...opts });
};

beforeEach(() => {
  dom = miniDom();
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", dom.window);
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
  sent = [];
});
afterEach(() => { input?.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

const key = (type: "keydown" | "keyup", k: string) => dom.dispatch(dom.canvas, type, { key: k });

describe("arenaInput sends on change (BH3)", () => {
  it("a key press goes at once, not on the next timer tick", () => {
    make();
    vi.advanceTimersByTime(20); // mid-way between timer ticks
    sent.length = 0;
    key("keydown", "d");
    expect(sent).toHaveLength(1);
    expect(sent[0].m).toMatchObject({ mx: 1, my: 0 });
  });

  it("letting go goes at once too", () => {
    make();
    key("keydown", "d");
    vi.advanceTimersByTime(130);
    sent.length = 0;
    key("keyup", "d");
    expect(sent).toHaveLength(1);
    expect(sent[0].m).toMatchObject({ mx: 0, my: 0 });
  });

  it("window blur (keys dropped) goes at once", () => {
    make();
    key("keydown", "w");
    vi.advanceTimersByTime(130);
    sent.length = 0;
    dom.dispatch(dom.window as any, "blur");
    expect(sent.at(-1)!.m).toMatchObject({ mx: 0, my: 0 });
    expect(sent).toHaveLength(1);
  });

  it("a second change within INPUT_EVERY waits for the rest of it, then sends the latest vector", () => {
    make();
    vi.advanceTimersByTime(200);
    key("keydown", "d");
    sent.length = 0;
    vi.advanceTimersByTime(10);
    key("keydown", "w");
    expect(sent).toHaveLength(0);
    vi.advanceTimersByTime(INPUT_EVERY - 10);
    expect(sent.at(-1)!.m).toMatchObject({ mx: 1, my: -1 });
  });

  it("a key that comes back before the wait ends sends nothing extra", () => {
    make();
    vi.advanceTimersByTime(200);
    key("keydown", "d");
    sent.length = 0;
    key("keydown", "w");
    key("keyup", "w");
    vi.advanceTimersByTime(INPUT_EVERY - 1);
    expect(sent).toHaveLength(0);
  });

  it("the timer sends the moving aim every INPUT_EVERY, and only a keepalive when nothing changes", () => {
    make();
    key("keydown", "d");
    sent.length = 0;
    for (let i = 0; i < 100; i++) { // the mouse moves all the time
      dom.dispatch(dom.canvas, "pointermove", { clientX: i * 3, clientY: 10 });
      vi.advanceTimersByTime(10);
    }
    expect(sent.length).toBeGreaterThanOrEqual(19);
    expect(sent.length).toBeLessThanOrEqual(21);
    sent.length = 0;
    vi.advanceTimersByTime(1000); // the mouse rests: keepalives only
    expect(sent.length).toBeGreaterThanOrEqual(3);
    expect(sent.length).toBeLessThanOrEqual(1000 / KEEPALIVE);
  });

  it("with the aim moving (a packet every INPUT_EVERY), a key change waits at most MIN_GAP, ~16 ms on average", () => {
    make();
    key("keydown", "d");
    let worst = 0, sum = 0;
    for (let i = 0; i < 50; i++) { // a key change every 100-117 ms at every phase of the timer
      for (let j = 0; j < 10 + (i % 17) / 10; j++) {
        dom.dispatch(dom.canvas, "pointermove", { clientX: i * 30 + j, clientY: 10 });
        vi.advanceTimersByTime(10);
      }
      vi.advanceTimersByTime(i % 10);
      const at = Date.now(), n = sent.length;
      key(i % 2 ? "keyup" : "keydown", "w");
      while (sent.length === n) vi.advanceTimersByTime(1);
      const w = Date.now() - at;
      worst = Math.max(worst, w); sum += w;
    }
    expect(worst).toBeLessThanOrEqual(MIN_GAP);
    expect(sum / 50).toBeLessThan(25); // today's timer: 25 on average
  });

  it("100 alternating key events in 1 s send at most 30 packets (the limiter allows 30/s), ~20 in fact", () => {
    for (const mouse of [false, true]) {
      input?.destroy();
      make();
      vi.advanceTimersByTime(500);
      sent.length = 0;
      for (let i = 0; i < 100; i++) {
        if (mouse) dom.dispatch(dom.canvas, "pointermove", { clientX: i * 3, clientY: i });
        key(i % 2 ? "keyup" : "keydown", "a");
        vi.advanceTimersByTime(10);
      }
      expect(sent.length).toBeLessThanOrEqual(1000 / MIN_GAP);
      expect(sent.length).toBeGreaterThan(10);
      for (let i = 1; i < sent.length; i++) expect(sent[i].t - sent[i - 1].t).toBeGreaterThanOrEqual(MIN_GAP);
    }
  });

  it("one-shot actions still go at once, alongside", () => {
    make();
    key("keydown", "d");
    key("keydown", " ");
    expect(sent.map((s) => s.m.act)).toContain("dash");
  });

  it("seq: off by default; numbered 1, 2, 3 ... when asked, on every packet", () => {
    make();
    key("keydown", "d");
    expect(sent[0].m.seq).toBeUndefined();
    input.destroy();
    sent = [];
    make({ seq: true });
    key("keydown", "s");
    vi.advanceTimersByTime(100);
    dom.dispatch(dom.canvas, "pointerdown", { button: 0, clientX: 5, clientY: 5 });
    input.act("stop");
    expect(sent.map((s) => s.m.seq)).toEqual(sent.map((_, i) => i + 1));
    expect(sent.length).toBe(3); // the key, the click, the stop (no keepalive within 100 ms)
  });
});
