// Play area stays clear (owner 2026-12-13: "nothing will obscure the play area unless it can't fit on the hud"):
// every message, goal, tip, board and cooldown has a fixed slot in the HUD bars (docs/tech/hud-messages.md H1-H3,
// D1-D5, S1-S2, V1-V2). The shared Hud on a tiny DOM: each slot lands inside .hud-top / .hud-bottom, the canvas
// never moves or resizes, DOM writes only on change, untrusted text and colours stay inert.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import css from "./hud.css?raw";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import {
  BOARD_GAP, BOARD_ROW, BOARD_W, MSG_BUSY_MS, MSG_MAX_PENDING, MSG_MS, MSG_STEP_MS, MessageQueue, boardLayout, boardRows, msgKind, safeColor,
  type ScoreRow,
} from "./hudLogic";
import { BAR_H, coolStep, freeWidth } from "./commandBarLogic";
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
      { game: "test", ping: true, onStop: () => {} });
    hud.setTiles([{ key: "a", hot: "1", label: "A", icon: "", desc: "", onClick: () => {} },
      { key: "b", hot: "2", label: "B", icon: "", desc: "", onClick: () => {} }]);
    hud.fit();
  });
  afterEach(() => { hud.destroy(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("V1: message, goal, ping and FPS in .hud-top; status, hint, tiles and board in .hud-bottom; nothing else on the stage", () => {
    hud.message("hello");
    hud.goal("15", "First to");
    hud.board([{ name: "Ann", color: "#d62828", me: true }]);
    hud.select({ title: "You" });
    hud.afford(100, [{ label: "Bow", cost: 50, how: "press 1" }]);
    const one = (cls: string) => dom.hud.all(cls)[0];
    for (const cls of ["hud-msg", "hud-goal", "hud-ping"]) expect(within(one(cls), "hud-top"), cls).toBe(true);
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
    expect(rule(".cmdtile.fill::before")).toContain("var(--hud-brass)");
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
