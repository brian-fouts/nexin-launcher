// Play area stays clear (owner 2026-12-13: "nothing will obscure the play area unless it can't fit on the hud"):
// every message, goal, tip, board and cooldown has a fixed slot in the HUD bars (docs/tech/hud-messages.md H1-H3,
// D1-D5, S1-S2, V1-V2). The shared Hud on a tiny DOM: each slot lands inside .hud-top / .hud-bottom, the canvas
// never moves or resizes, DOM writes only on change, untrusted text and colours stay inert.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import css from "./hud.css?raw";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import {
  BOARD_GAP, BOARD_ROW, BOARD_W, LOG_MERGE_MS, LOG_NAME_MAX, LOG_RATE, LOG_ROWS, LogRing, logKind, logName, stripOverflow, MSG_BUSY_MS, MSG_MAX_PENDING, MSG_MS, MSG_STEP_MS, MessageQueue, boardLayout, boardRows, msgKind, safeColor,
  type ScoreRow,
} from "./hudLogic";
import { BAR_H, LOG_LEFT_W, LOG_LEFT_W_WIDE, ROW_H, barLayout, coolStep, freeWidth, leftWidth } from "./commandBarLogic";
import { NoticeBuffer, NOTICE_HOLD } from "../noticeBuffer";

// ------------------------------------------------------------------------------------------------ pure logic
describe("MessageQueue (D5): one line, ~4 s each, max 8 waiting, keyed replace, x2 merge", () => {
  const run = (q: MessageQueue, from: number, ms: number, hold = false) => { for (let t = from; t <= from + ms; t += 16) q.tick(t, hold); return from + ms; };

  it("shows one message for MSG_MS of seen frames, then the next", () => {
    const q = new MessageQueue();
    q.tick(0);
    q.post("a"); q.post("b");
    expect(q.current?.text).toBe("a");
    expect(q.pending.map((m) => m.text)).toEqual(["b"]);
    let t = run(q, 16, MSG_BUSY_MS - 100);
    expect(q.current?.text).toBe("a"); // still reading
    t = run(q, t + 16, 200);
    expect(q.current?.text).toBe("b"); // others waiting: the line moves on after MSG_BUSY_MS
    t = run(q, t + 16, MSG_MS - 200);
    expect(q.current?.text).toBe("b"); // nothing waiting: the full MSG_MS
    run(q, t + 16, 400);
    expect(q.current).toBeNull();
    expect(MSG_MS).toBeGreaterThanOrEqual(3500);
    expect(MSG_MS).toBeLessThanOrEqual(4500);
  });

  it("50 messages: at most MSG_MAX_PENDING (8) wait, the oldest waiting dropped", () => {
    const q = new MessageQueue();
    for (let i = 0; i < 50; i++) q.post(`m${i}`);
    expect(MSG_MAX_PENDING).toBe(8);
    expect(q.current?.text).toBe("m0");
    expect(q.pending.map((m) => m.text)).toEqual(Array.from({ length: 8 }, (_, i) => `m${42 + i}`));
  });

  it("a key replaces in place (current or waiting); empty text with a key clears it", () => {
    const q = new MessageQueue();
    q.post("Lag 0.5 s", "warn", "lag");
    q.post("kill");
    q.post("Lag 0.6 s", "warn", "lag");
    expect(q.current?.text).toBe("Lag 0.6 s");
    expect(q.pending.map((m) => m.text)).toEqual(["kill"]);
    q.post("", "warn", "lag");
    expect(q.current?.text).toBe("kill");
  });

  it("identical text on the line or waiting merges into one with a count (x2)", () => {
    const q = new MessageQueue();
    q.post("p1 got p2"); q.post("other"); q.post("p1 got p2"); q.post("other");
    expect(q.current).toMatchObject({ text: "p1 got p2", count: 2 });
    expect(q.pending).toHaveLength(1);
    expect(q.pending[0]).toMatchObject({ text: "other", count: 2 });
  });

  it("held while loading, and one long frame ages it by at most MSG_STEP_MS (Polar Pickup step 11)", () => {
    const q = new MessageQueue();
    q.tick(0);
    q.post("Level clear +100", "good");
    q.tick(3400); // the next board built in one 3.4 s frame
    expect(q.current?.shown).toBe(MSG_STEP_MS);
    run(q, 3416, 5000, true); // loading screen: held
    expect(q.current?.text).toBe("Level clear +100");
  });

  it("no change = the version stays (the DOM key), a change bumps it", () => {
    const q = new MessageQueue();
    q.post("a");
    const v = q.version;
    run(q, 0, 1000);
    expect(q.version).toBe(v);
    q.post("a");
    expect(q.version).toBe(v + 1); // x2
  });
});

describe("message kinds and colours (S2, art brief: HUD palette only)", () => {
  it("legacy toast colours map to kinds; palette names pass; anything else is normal", () => {
    expect(msgKind("#ff8080")).toBe("warn");
    expect(msgKind("#ff8787")).toBe("warn");
    expect(msgKind("#ffd43b")).toBe("good");
    expect(msgKind("#69db7c")).toBe("good");
    expect(msgKind("#9aa0b8")).toBe("normal");
    expect(msgKind("warn")).toBe("warn");
    expect(msgKind("good")).toBe("good");
    expect(msgKind(undefined)).toBe("normal");
    expect(msgKind("red;background:url(x)")).toBe("normal");
    expect(msgKind("expression(alert(1))")).toBe("normal");
  });
  it("safeColor takes plain hex only", () => {
    expect(safeColor("#d62828")).toBe("#d62828");
    expect(safeColor("#abc")).toBe("#abc");
    expect(safeColor("red")).toBeNull();
    expect(safeColor("#d62828;background:url(x)")).toBeNull();
    expect(safeColor(42)).toBeNull();
  });
});

describe("board layout and the can't-fit rule (H3)", () => {
  const rows = (n: number, me = -1): ScoreRow[] => Array.from({ length: n }, (_, i) => ({ name: `p${i}`, color: "#fff", me: i === me }));
  it("rows beyond the free cells collapse into '+N more'; never more cells than capacity", () => {
    const r = boardRows(rows(20), 6);
    expect(r.rows.map((x) => x.name)).toEqual(["p0", "p1", "p2", "p3", "p4"]);
    expect(r.more).toBe(15);
    expect(boardRows(rows(6), 6)).toEqual({ rows: rows(6), more: 0 });
  });
  it("your own row always shows", () => {
    const r = boardRows(rows(20, 17), 6);
    expect(r.rows.map((x) => x.name)).toEqual(["p0", "p1", "p2", "p3", "p17"]);
    expect(r.rows.length + 1).toBeLessThanOrEqual(6);
    expect(boardRows(rows(20, 17), 1)).toEqual({ rows: [rows(20, 17)[17]], more: 0 });
  });
  it("capacity comes from the free width right of the tiles and the panel's inner height (no layout reads)", () => {
    const inner = BAR_H - 20;
    expect(boardLayout(BOARD_W, inner).cols).toBe(1);
    expect(boardLayout(BOARD_W - 1, inner).cols).toBe(0);
    expect(boardLayout(2 * BOARD_W + BOARD_GAP, inner).cols).toBe(2);
    const { rows: r } = boardLayout(BOARD_W, inner);
    expect(r * BOARD_ROW + (r - 1) * BOARD_GAP).toBeLessThanOrEqual(inner);
    expect(freeWidth(1, 1280)).toBeGreaterThan(BOARD_W * 3); // one Stop tile: room for a few columns at 1280
    expect(freeWidth(40, 1280)).toBeGreaterThanOrEqual(0);
  });
  it("cooldowns round up to 5 % steps (D3)", () => {
    expect(coolStep(0)).toBe(0);
    expect(coolStep(1)).toBe(1);
    expect(coolStep(0.001)).toBe(0.05);
    expect(coolStep(0.951)).toBe(1);
    expect(coolStep(0.95)).toBe(0.95);
    expect(coolStep(-1)).toBe(0);
  });
});

describe("notices before the game is up wait, then go to its HUD line", () => {
  it("holds at most NOTICE_HOLD, flushes in order", () => {
    const b = new NoticeBuffer();
    for (let i = 0; i < 12; i++) b.post(null, `n${i}`);
    expect(b.size).toBe(NOTICE_HOLD);
    const got: string[] = [];
    b.flush({ notice: (t) => { got.push(t); return true; } });
    expect(got[0]).toBe(`n${12 - NOTICE_HOLD}`);
    expect(b.size).toBe(0);
    b.post({ notice: (t) => { got.push(t); return true; } }, "now");
    expect(got.at(-1)).toBe("now");
  });
});

// ------------------------------------------------------------------------------------------------ the Hud on a DOM
describe("the Hud's slots (V1, H1, V2, S1, S2)", () => {
  let dom: MiniDom, hud: any, clock: number, fps: MiniEl;
  const within = (el: MiniEl, cls: string) => { for (let n: MiniEl | null = el; n; n = n.parent) if (n.classList.contains(cls)) return true; return false; };
  const canvasBox = () => ({ top: dom.canvas.style.top, height: dom.canvas.style.height, bar: hud.bar.el.style.height });
  const frames = (n: number) => { for (let i = 0; i < n; i++) { clock += 16; hud.fit(); } };

  beforeEach(async () => {
    dom = miniDom();
    clock = 1000;
    fps = dom.document.createElement("div");
    fps.setAttribute("data-fps", "");
    fps.style.cssText = "position:fixed;right:6px;bottom:6px";
    dom.document.body.append(fps);
    (dom.document as any).querySelector = (sel: string) => (sel === "[data-fps]" ? fps : null);
    (dom.canvas as any).parentElement = dom.stage;
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, setTimeout: () => 1 }));
    vi.stubGlobal("performance", { now: () => clock });
    const { Hud } = await import("./hud");
    hud = new Hud({ canvas: dom.canvas, g2: {} as any, hud: dom.hud, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any,
      { game: "test", onStop: () => {} });
    hud.setTiles([{ key: "a", hot: "1", label: "A", icon: "", desc: "", onClick: () => {} },
      { key: "b", hot: "2", label: "B", icon: "", desc: "", onClick: () => {} }]);
    hud.fit();
  });
  afterEach(() => { hud.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("V1: message, goal and FPS (with the ping) in .hud-top; status, hint, tiles and board in .hud-bottom; nothing else on the stage", () => {
    hud.message("hello");
    hud.goal("15", "First to");
    hud.board([{ name: "Ann", color: "#d62828", me: true }]);
    hud.select({ title: "You" });
    hud.afford(100, [{ label: "Bow", cost: 50, how: "press 1" }]);
    const one = (cls: string) => dom.hud.all(cls)[0];
    for (const cls of ["hud-msg", "hud-goal"]) expect(within(one(cls), "hud-top"), cls).toBe(true);
    expect(within(fps, "hud-top")).toBe(true);
    expect(fps.classList.contains("hud-fps")).toBe(true);
    expect(fps.style.cssText).toBe(""); // no longer fixed in the page corner over the panel
    for (const cls of ["cmdbar-status", "hud-hint", "hud-board", "cmdtile"]) expect(within(one(cls), "hud-bottom"), cls).toBe(true);
    expect(one("hud-hint").textContent).toBe("You can afford Bow (50 coins): press 1");
    expect(one("hud-hint").classList.contains("show")).toBe(true);
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]); // no overlay plaque or scoreboard
  });

  it("H1: the canvas top/height and the bars never change: 50 messages, a 200-char message, an 80-char goal, too many board rows, every tile cooling", () => {
    const before = canvasBox();
    expect(before.top).toBe("40px");
    expect(before.bar).toBe(`${BAR_H}px`);
    for (let i = 0; i < 50; i++) hud.message(`message ${i}`);
    hud.message("x".repeat(200));
    hud.goal("y".repeat(80), "Goal");
    hud.board(Array.from({ length: 200 }, (_, i) => ({ name: `player ${i}`, color: "#123456", score: i, me: i === 150 })));
    hud.bar.update("a", { cool: 0.7 }); hud.bar.update("b", { cool: 0.2 });
    frames(10);
    expect(canvasBox()).toEqual(before);
    expect(hud.messagesWaiting).toBeLessThanOrEqual(MSG_MAX_PENDING);
    const cells = dom.hud.all("hud-board-row");
    expect(cells.length).toBeLessThanOrEqual(hud.bar.boardFit.capacity);
    expect(cells.at(-1)!.textContent).toMatch(/^\+\d+ more$/);
    expect(cells.some((c) => c.classList.contains("me"))).toBe(true);
  });

  it("V2: 100 steady frames write nothing to message, goal, board, status, hint or tiles", () => {
    hud.message("steady"); hud.goal("12:30"); hud.board([{ name: "Ann", color: "#fff" }]); hud.select({ title: "You" });
    hud.bar.update("a", { cool: 0.5 });
    const w = { ...hud.writes }, t = hud.bar.tileWrites.get("a");
    for (let i = 0; i < 100; i++) {
      clock += 16;
      hud.goal("12:30"); hud.board([{ name: "Ann", color: "#fff" }]); hud.select({ title: "You" });
      hud.bar.update("a", { cool: 0.5 }, clock);
      hud.fit();
    }
    expect(hud.writes).toEqual(w);
    expect(hud.bar.tileWrites.get("a")).toBe(t);
  });

  it("V2/D3: a 10 s cooldown at 60 FPS is at most 21 writes per tile", () => {
    let writes = 0;
    const tile = hud.bar.tileEl("a");
    tile.style.setProperty = () => { writes++; };
    for (let ms = 0; ms <= 10_000; ms += 1000 / 60) hud.bar.update("a", { cool: Math.max(0, 1 - ms / 10_000) }, 5000 + ms);
    hud.bar.update("a", { cool: 0 }, 20_000);
    expect(hud.bar.tileWrites.get("a")).toBeLessThanOrEqual(21);
    expect(writes).toBeLessThanOrEqual(21);
    expect(tile.classList.contains("cooling")).toBe(false);
  });

  it("the message line: one class swap per change, kinds in the HUD palette, x2 merges in place", () => {
    hud.message("Your castle is under attack!", "#ff8080");
    const on = () => dom.hud.all("hud-msg-line").filter((l) => l.classList.contains("on"));
    expect(on()).toHaveLength(1);
    expect(on()[0].className).toContain("warn");
    expect(on()[0].style.color).toBeUndefined(); // no inline colour: CSS kinds only
    const w = hud.writes.msg;
    hud.message("Your castle is under attack!", "#ff8080");
    expect(hud.writes.msg).toBe(w + 1);
    expect(on()).toHaveLength(1);
    expect(dom.hud.all("hud-msg-n")[0].textContent).toBe("x2");
    clock += 100; hud.fit();
    for (let i = 0; i < 400; i++) { clock += 16; hud.fit(); } // > MSG_MS: the line fades out (class only)
    expect(on()).toHaveLength(0);
  });

  it("S1: a hostile name renders as text in the board and the message line", () => {
    const evil = "<img src=x onerror=alert(1)>";
    hud.board([{ name: evil, color: "#fff", score: evil }]);
    hud.message(`${evil} got you`);
    const row = dom.hud.all("hud-board-row")[0];
    expect(row.children[1].textContent).toBe(evil);
    expect(dom.hud.all("hud-msg-text")[0].textContent).toBe(`${evil} got you`);
    const walk = (e: MiniEl): string[] => [e.innerHTML ?? "", ...e.children.flatMap(walk)];
    expect(walk(dom.hud).join("")).not.toContain("<img");
  });

  it("S2: a bad colour falls back to the default swatch / normal kind", () => {
    hud.board([{ name: "a", color: "red;background:url(https://x)" }, { name: "b", color: "#3fbf6a" }]);
    const [a, b] = dom.hud.all("hud-board-row");
    expect(a.children[0].style.background).toBeUndefined();
    expect(b.children[0].style.background).toBe("#3fbf6a");
    hud.message("hi", "red;background:url(https://x)");
    expect(dom.hud.all("hud-msg-line").find((l) => l.classList.contains("on"))!.className).toBe("hud-msg-line normal on");
  });

  it("notice: every arcade notice lands on the line; empty text with a key clears it", () => {
    expect(hud.notice("Lag: 1 s", { color: "warn", key: "lag" })).toBe(true);
    expect(dom.hud.all("hud-msg-text")[0].textContent).toBe("Lag: 1 s");
    hud.notice("", { key: "lag" });
    expect(dom.hud.all("hud-msg-line").some((l) => l.classList.contains("on"))).toBe(false);
  });

  it("D1: fit() reads the width only after a resize or new tiles", () => {
    let reads = 0;
    Object.defineProperty(dom.stage, "clientWidth", { get: () => { reads++; return 1280; } });
    frames(50);
    expect(reads).toBe(0);
    (dom.window.listeners.resize ?? []).forEach((f) => f({}));
    frames(5);
    expect(reads).toBe(1);
  });
});

// ------------------------------------------------------------------------------------------------ CSS and wiring
describe("every slot is a fixed box (H2) and the page has no overlay toasts", () => {
  const rule = (sel: string) => css.match(new RegExp(`(^|\\n)${sel.replace(/\./g, "\\.")} \\{([^}]*)\\}`))?.[2] ?? "";
  it("message, goal, hint, board and FPS: fixed size, overflow hidden, contain: layout size", () => {
    for (const sel of [".hud-msg", ".hud-goal", ".hud-hint", ".hud-board", ".hud-fps"]) {
      const r = rule(sel);
      expect(r, sel).toContain("overflow: hidden");
      expect(r, sel).toContain("contain: layout size");
    }
    for (const sel of [".hud-msg", ".hud-goal", ".hud-hint", ".hud-fps"]) expect(rule(sel), sel).toMatch(/\bheight: \d+px/);
    for (const sel of [".hud-goal", ".hud-hint", ".hud-msg-line", ".hud-msg-text"]) expect(rule(sel), sel).toContain("text-overflow: ellipsis");
    expect(rule(".hud-board")).toContain(`--hud-board-w: ${BOARD_W}px`);
    expect(rule(".hud-board")).toContain(`--hud-board-row: ${BOARD_ROW}px`);
    expect(rule(".hud-board")).toContain(`gap: ${BOARD_GAP}px`);
  });
  it("HUD palette only: the charge strip is brass, not cyan; board rows are recessed, not rimmed tiles", () => {
    expect(css).not.toContain("#7fd4ff");
    expect(rule(".cmdtile .fillbar")).toContain("var(--hud-brass)");
    const row = rule(".hud-board-row");
    expect(row).toContain("var(--hud-recess)");
    expect(row).not.toMatch(/border: 2px/);
    expect(rule(".hud-msg-line.warn")).toContain("var(--hud-danger)");
    expect(rule(".hud-msg-line.good")).toContain("var(--hud-brass-hi)");
    expect(rule(".hud-msg-line")).toMatch(/transition: opacity \.15s/);
  });
  it("main.ts has no toast stack, toast clock or lag banner; every arcade game takes notices on its HUD line", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
    const { readFileSync } = await import("node:fs");
    const read = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8") as string;
    const main = read("../main.ts");
    expect(main).not.toMatch(/class: "toasts"|ToastClock|class: "lag/);
    const style = read("../style.css");
    expect(style).not.toMatch(/^\.(toasts|toast|lag) /m);
    for (const g of ["bounty", "chonk", "castle", "bling", "escape", "flintlock"]) expect(read(`./${g}.ts`), g).toMatch(/notice: (shell|hud)\.notice/);
    expect(read("./skimmer.ts")).toMatch(/notice: shell\.notice/); // Skimmer too: one message line, the HUD's (step 3)
  });
});

// ------------------------------------------------------------------------------------------------ bottom-panel log
describe("the message log (G1, G2): 5 rows, newest at the bottom, <= 4 new lines a second, x2 merges", () => {
  it("50 posts in one frame: 4 shown at once, at most 5 wait (the oldest dropped), released at <= 4 a second", () => {
    const q = new LogRing();
    for (let i = 0; i < 50; i++) q.post(`kill ${i}`, "normal", 1000);
    expect(q.lines).toEqual(["kill 0", "kill 1", "kill 2", "kill 3"]);
    expect(q.pending.map((l) => l.text)).toEqual(["kill 45", "kill 46", "kill 47", "kill 48", "kill 49"]);
    q.tick(1999);
    expect(q.lines).toHaveLength(4); // still inside the second
    q.tick(2000);
    expect(q.lines).toEqual(["kill 0", "kill 1", "kill 2", "kill 3", "kill 45", "kill 46", "kill 47", "kill 48"].slice(-LOG_ROWS));
    q.tick(3000);
    expect(q.lines.at(-1)).toBe("kill 49");
    expect(q.pending).toHaveLength(0);
    expect(LOG_RATE).toBe(4);
  });
  it("identical text within LOG_MERGE_MS merges into the shown line with a count; later it is a new line", () => {
    const q = new LogRing();
    q.post("Ann grabbed speed", "normal", 0);
    q.post("Ann grabbed speed", "normal", 500);
    expect(q.lines).toEqual(["Ann grabbed speed"]);
    expect(q.slots[q.head]!.count).toBe(2);
    q.post("Ann grabbed speed", "normal", 500 + LOG_MERGE_MS);
    expect(q.lines).toEqual(["Ann grabbed speed", "Ann grabbed speed"]);
  });
  it("kinds: legacy colours map like the message line, teach passes; names are cut to 12 characters", () => {
    expect(logKind("teach")).toBe("teach");
    expect(logKind("#ff8787")).toBe("warn");
    expect(logKind("good")).toBe("good");
    expect(logKind("javascript:x")).toBe("normal");
    expect(logName("Abcdefghijklmnop")).toBe("Abcdefghijkl…");
    expect(logName("Ann")).toBe("Ann");
    expect(LOG_NAME_MAX).toBe(12);
  });
  it("the left column is 340 px below 1500, 400 from 1500 up, 260 without the log; the tiles and board take the rest", () => {
    expect(leftWidth(true, 1280)).toBe(LOG_LEFT_W);
    expect(leftWidth(true, 1499)).toBe(340);
    expect(leftWidth(true, 1500)).toBe(LOG_LEFT_W_WIDE);
    expect(leftWidth(true, 1920)).toBe(400);
    expect(leftWidth(false, 1920)).toBe(260);
    // Chonk at 1280 (Hook, 6 slots, Shop): 84 px tiles in one row and room for the one-column board (layout brief)
    const L = barLayout(8, 1280, 340);
    expect(L).toMatchObject({ cols: 8, rows: 1, tileW: 84, height: BAR_H });
    expect(freeWidth(8, 1280, 340)).toBeGreaterThanOrEqual(BOARD_W);
    expect(freeWidth(8, 1920, 400)).toBeGreaterThanOrEqual(4 * BOARD_W + 3 * BOARD_GAP); // 4 columns at 1920
  });
});

describe("the Hud's log slot (G1, V1, H1, D2, S1)", () => {
  let dom: MiniDom, hud: any, clock: number;
  const within = (el: MiniEl, cls: string) => { for (let n: MiniEl | null = el; n; n = n.parent) if (n.classList.contains(cls)) return true; return false; };
  const rows = () => dom.hud.all("hud-log-row");
  const byAge = () => [4, 3, 2, 1, 0].map((a) => rows().find((r) => r.classList.contains(`a${a}`))!);
  let reads = 0;

  beforeEach(async () => {
    dom = miniDom();
    clock = 1000;
    reads = 0;
    (dom.document as any).querySelector = () => null;
    (dom.canvas as any).parentElement = dom.stage;
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, setTimeout: () => 1 }));
    vi.stubGlobal("performance", { now: () => clock });
    const { Hud } = await import("./hud");
    hud = new Hud({ canvas: dom.canvas, g2: {} as any, hud: dom.hud, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any,
      { game: "test", log: true });
    hud.setTiles([{ key: "a", hot: "1", label: "A", icon: "", desc: "does a", onClick: () => {} }]);
    hud.fit();
  });
  afterEach(() => { hud.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("the log is a fixed box at the top of the bottom panel's left column, with 5 rows, not in the top bar or over the canvas", () => {
    hud.log("Ann killed Bob with hook", "good");
    const log = dom.hud.all("hud-log")[0];
    expect(within(log, "hud-bottom")).toBe(true);
    expect(within(log, "cmdbar-left")).toBe(true);
    expect(within(log, "hud-top")).toBe(false);
    expect(log.parent!.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-log", "cmdbar-status-box", "cmdbar-desc"]);
    expect(log.children).toHaveLength(LOG_ROWS);
    expect(dom.hud.children.map((c) => c.className.split(" ")[0])).toEqual(["hud-top", "cmdbar"]);
    expect(hud.bar.el.style["--hud-left-w"]).toBe("340px");
    const newest = byAge()[4];
    expect(newest.children[0].textContent).toBe("Ann killed Bob with hook");
    expect(newest.className).toBe("hud-log-row a0 good");
    expect(dom.hud.all("hud-msg-text").every((t) => t.textContent === "")).toBe(true); // not on the top line
  });

  it("50 posts in one frame leave at most 5 nodes, no layout reads, and the canvas never moves", () => {
    for (const el of [dom.stage, dom.canvas, dom.hud]) for (const k of ["clientWidth", "clientHeight", "offsetHeight", "offsetWidth"])
      Object.defineProperty(el, k, { get: () => { reads++; return 1280; }, configurable: true });
    const before = { top: dom.canvas.style.top, height: dom.canvas.style.height, bar: hud.bar.el.style.height };
    for (let i = 0; i < 50; i++) hud.log(`Player${i} killed Victim${i} with musket`, i % 2 ? "warn" : "normal");
    clock += 16; hud.fit();
    const log = dom.hud.all("hud-log")[0];
    expect(log.children.length).toBeLessThanOrEqual(5);
    expect(rows().length).toBeLessThanOrEqual(5);
    expect(dom.hud.all("hud-log-text")).toHaveLength(5);
    expect(reads).toBe(0);
    expect({ top: dom.canvas.style.top, height: dom.canvas.style.height, bar: hud.bar.el.style.height }).toEqual(before);
    for (let i = 0; i < 200; i++) { clock += 16; hud.fit(); } // the waiting lines drain at <= 4 a second
    expect(hud.logShown.at(-1)).toBe("Player49 killed Victim49 with musket");
    expect(rows().length).toBe(5);
  });

  it("newest at the bottom, older rows step down (one age class per row), the full text in the title", () => {
    for (const t of ["one", "two", "three", "four"]) hud.log(t);
    clock += 1000; hud.fit();
    hud.log("five"); hud.log("six");
    expect(byAge().map((r) => r.children[0].textContent)).toEqual(["two", "three", "four", "five", "six"]);
    expect(byAge()[4].title).toBe("six");
    const css2 = css.replace(/\n\s+/g, " ");
    const op = (a: number) => Number(css2.match(new RegExp(`\\.hud-log-row\\.a${a} \\{[^}]*opacity: ([\\d.]+)`))![1]);
    expect([0, 1, 2, 3, 4].map(op)).toEqual([1, 0.85, 0.7, 0.6, 0.55]);
    expect(css2).toMatch(/\.hud-log-row\.a0 \{[^}]*animation: hud-log-in \.15s/);
  });

  it("D2: 100 steady frames write nothing; a repeat merges in place with x2", () => {
    hud.log("Ann grabbed speed");
    const w = hud.writes.log;
    for (let i = 0; i < 100; i++) { clock += 16; hud.fit(); }
    expect(hud.writes.log).toBe(w);
    hud.log("Ann grabbed speed");
    expect(hud.writes.log).toBe(w + 1);
    expect(byAge()[4].children[1].textContent).toBe("x2");
    expect(hud.logShown).toEqual(["Ann grabbed speed"]);
  });

  it("S1: a hostile name stays text", () => {
    const evil = "<img src=x onerror=alert(1)>";
    hud.log(`${evil} killed you`, "warn");
    expect(byAge()[4].children[0].textContent).toBe(`${evil} killed you`);
    expect(dom.hud.all("hud-log").flatMap((l) => [l.innerHTML, ...l.children.map((c) => c.innerHTML)]).join("")).not.toContain("<img");
  });

  it("a hovered tile's details cover the left column only while hovered; the status strip keeps the selection", () => {
    hud.select({ title: "You (down)", respawn: "3" });
    const tile = hud.bar.tileEl("a"), desc = dom.hud.all("cmdbar-desc")[0], status = dom.hud.all("cmdbar-status")[0];
    tile.onpointerenter();
    expect(desc.classList.contains("on")).toBe(true);
    expect(desc.innerHTML).toContain("does a");
    expect(status.innerHTML).toContain("Respawn");
    tile.onpointerleave();
    expect(desc.classList.contains("on")).toBe(false);
  });

  it("from 1500 px the column is 400 wide; a game without the log keeps 260 and log() falls back to the top line", async () => {
    (dom.stage as any).clientWidth = 1920;
    (dom.window.listeners.resize ?? []).forEach((f) => f({}));
    hud.fit();
    expect(hud.bar.el.style["--hud-left-w"]).toBe("400px");
    const { Hud } = await import("./hud");
    const d2 = miniDom();
    (d2.canvas as any).parentElement = d2.stage;
    const plain = new Hud({ canvas: d2.canvas, g2: {} as any, hud: d2.hud, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any, { game: "t2" });
    expect(d2.hud.all("hud-log")).toHaveLength(0);
    expect((plain.bar.el.style as any)["--hud-left-w"]).toBe("260px");
    plain.log("hello");
    expect(d2.hud.all("hud-msg-text")[0].textContent).toBe("hello");
    plain.destroy();
  });
});

describe("the status strip's clipped instructions go to the hint row (art ruling 2026-12-17)", () => {
  it("stripOverflow: the cue past the 2 shown lines, the hint line past them; nothing when shown or watching", () => {
    expect(stripOverflow({ title: "Ann (down)", respawn: "4", banner: "U: shop", rows: [["Bank", "Left"]], hint: "X stops" }))
      .toEqual({ cue: "U: shop", hint: "X stops" });
    expect(stripOverflow({ title: "Ann", banner: "U: shop", hint: "X stops" })).toEqual({ cue: "", hint: "X stops" });
    expect(stripOverflow({ title: "Ann", hint: "X stops" })).toEqual({ cue: "", hint: "" });
    expect(stripOverflow({ title: "Watching", watching: true, hint: "x" })).toEqual({ cue: "", hint: "" });
  });
});

describe("a fixed tile grid (Chonk 5 x 2 at 70 px) beside the log", () => {
  let dom: MiniDom, hud: any;
  beforeEach(async () => {
    dom = miniDom();
    (dom.document as any).querySelector = () => null;
    (dom.canvas as any).parentElement = dom.stage;
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, setTimeout: () => 1, clearTimeout: () => {} }));
    vi.stubGlobal("performance", { now: () => 1000 });
    const { Hud } = await import("./hud");
    hud = new Hud({ canvas: dom.canvas, g2: {} as any, hud: dom.hud, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any,
      { game: "test", log: true, grid: { cols: 5, rows: 2, tile: 70 }, stopAt: 5, onStop: () => {}, stopKey: "x" });
    const t = (key: string, hot: string) => ({ key, hot, label: key, icon: "", desc: "", onClick: () => {} });
    hud.setTiles([t("hook", "Space"), t("q", "Q"), t("e", "E"), t("r", "R"), t("shop", "U"), t("f", "F"), t("g", "G"), t("c", "C"),
      { ...t("blank", ""), blank: true }]);
    hud.fit();
  });
  afterEach(() => { hud.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("Stop opens the second row, the blank recess closes it; 70 px tiles; 3 board columns at 1280 show all 10 players", () => {
    const tiles = dom.hud.all("cmdtile");
    expect(tiles.map((b) => /class="hot">([^<]*)</.exec(b.innerHTML)?.[1])).toEqual(["Space", "Q", "E", "R", "U", "X", "F", "G", "C", undefined]);
    expect(tiles[9].className).toBe("cmdtile empty blank");
    expect(hud.bar.el.style["--tile-w"]).toBe("70px");
    expect(hud.bar.el.style["--tile-h"]).toBe("70px");
    expect(hud.bar.el.style.height).toBe(`${BAR_H}px`);
    expect(hud.bar.boardFit.cols).toBe(3);
    hud.board(Array.from({ length: 10 }, (_, i) => ({ name: `p${i}`, color: "#fff", score: "0/0", me: i === 0 })));
    const rows = dom.hud.all("hud-board-row");
    expect(rows).toHaveLength(10);
    expect(rows.some((r) => r.classList.contains("more"))).toBe(false);
  });

  it("a cue the status strip clips (down: respawn first) shows in the hint row; back up, the game's hint returns", () => {
    hud.hint("right-click: walk");
    const hint = dom.hud.all("hud-hint")[0];
    expect(hint.textContent).toBe("right-click: walk");
    hud.select({ title: "Ann (down)", respawn: "4.0 s", banner: "U: shop", rows: [["Bank", "Left"]], hint: "X stops" });
    expect(hint.textContent).toBe("U: shop");
    expect(within(hint, "hud-bottom")).toBe(true);
    hud.select({ title: "Ann", rows: [["Bank", "Left"]], hint: "X stops" });
    expect(hint.textContent).toBe("right-click: walk");
    hud.hint("");
    expect(hint.textContent).toBe("X stops"); // no game hint: the clipped hint line
  });
  const within = (el: MiniEl, cls: string) => { for (let n: MiniEl | null = el; n; n = n.parent) if (n.classList.contains(cls)) return true; return false; };
});

describe("the log's CSS: a fixed carved box (H2), the column width from one variable", () => {
  const flat = css.replace(/\n\s+/g, " ");
  const rule = (sel: string) => flat.match(new RegExp(`(^|\\n)${sel.replace(/\./g, "\\.").replace(/>/g, ">")} \\{([^}]*)\\}`))?.[2] ?? "";
  it("92 px log, 16 px rows, 48 px status strip, recessed, ellipsized; the left column reads --hud-left-w", () => {
    expect(rule(".hud-log")).toMatch(/height: 92px/);
    expect(rule(".hud-log")).toContain("overflow: hidden");
    expect(rule(".hud-log")).toContain("contain: strict");
    expect(rule(".hud-log")).toContain("var(--hud-recess)");
    expect(rule(".hud-log-row")).toMatch(/height: 16px/);
    expect(rule(".hud-log-row")).toContain("font: 600 12px/16px");
    expect(rule(".hud-log-text")).toContain("text-overflow: ellipsis");
    expect(rule(".hud-log-row.good")).toContain("var(--hud-brass-hi)");
    expect(rule(".hud-log-row.warn")).toContain("var(--hud-danger-text)");
    expect(rule(".hud-log-row.teach")).toContain("inset 2px 0 0 var(--hud-brass)");
    expect(rule(".cmdbar.has-log > .cmdbar-left")).toContain("width: var(--hud-left-w");
    expect(rule(".cmdbar.has-log .cmdbar-status-box")).toContain("flex: 0 0 48px");
    expect(92 + 6 + 48).toBe(ROW_H); // log + gap + status strip = the content row
    expect(flat).toContain(".cmdbar.has-log .cmdbar-status > :nth-child(n+3) { display: none; }"); // a 2-line strip
    expect(rule(".cmdbar.has-log .hud-sel-respawn")).toContain("order: -1"); // the countdown first
    expect(rule(".cmdbar-desc")).toMatch(/background-color: #[0-9a-f]{6};/); // opaque: the log never shows through
  });
});
