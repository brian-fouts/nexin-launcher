// Regression (verifier 2026-12-13): a second setTiles() at the same width skipped the re-layout, so the grid kept the
// first call's columns (84px, one column) and most tiles fell below the screen (Bounty showed only Dagger and Dash).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { BAR_H, barLayout } from "./commandBarLogic";

let dom: MiniDom;
beforeEach(() => {
  dom = miniDom();
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", dom.window);
  dom.canvas.parentElement = dom.stage;
});
afterEach(() => { vi.unstubAllGlobals(); });

const tiles = (n: number) => Array.from({ length: n }, (_, i) => ({ key: `t${i}`, hot: String(i), label: `T${i}`, icon: "x",
  desc: "", onClick: () => {} }));

describe("CommandBar re-lays out on every setTiles (not per frame)", () => {
  it("setTiles twice at one width: the grid fits the new tile count and every tile is within the bar", async () => {
    const { CommandBar } = await import("./commandBar");
    const bar = new CommandBar(dom.canvas as any, dom.hud as any);
    bar.setTiles(tiles(1));
    bar.setTiles(tiles(9));
    const want = barLayout(9, dom.stage.clientWidth);
    const grid = (bar.el as any).all("cmdbar-grid")[0];
    expect(grid.style.gridTemplateColumns).toBe(`repeat(${want.cols}, var(--tile-w))`);
    expect((bar.el.style as any)["--tile-w"]).toBe(`${want.tileW}px`);
    const rows = Math.ceil(9 / want.cols);
    expect(rows * want.tileH).toBeLessThanOrEqual(BAR_H);
    expect(grid.children).toHaveLength(9);
  });

  it("fit() every frame reads no layout and writes nothing until a resize or new tiles", async () => {
    const { CommandBar } = await import("./commandBar");
    const bar = new CommandBar(dom.canvas as any, dom.hud as any);
    bar.setTiles(tiles(4));
    let reads = 0;
    Object.defineProperty(dom.stage, "clientWidth", { get: () => { reads++; return 1280; } });
    for (let i = 0; i < 60; i++) bar.fit();
    expect(reads).toBe(0);
    bar.setTiles(tiles(4));
    expect(reads).toBe(1);
  });
});

// @ts-ignore: a Node builtin
import { readFileSync } from "node:fs";
const css = readFileSync(new URL("./hud.css", import.meta.url), "utf8") as string;
const rule = (sel: string) => { const i = css.indexOf(`${sel} {`); expect(i, sel).toBeGreaterThanOrEqual(0); return css.slice(i, css.indexOf("}", i)); };

describe("top bar boxes are fixed: the resource row never runs under the message box (H2, Ice 'Race: waiting for a rival')", () => {
  it("the row clips and its slots shrink instead of spilling", () => {
    expect(rule(".hud-res")).toMatch(/overflow: hidden/);
    expect(rule(".hud-res")).toMatch(/min-width: 0/);
    expect(rule(".hud-res-slot")).toMatch(/min-width: 0;[^}]*overflow: hidden/);
    expect(rule(".hud-box.res")).toMatch(/flex: 0 1 auto/); // counters sized to their text
    expect(rule(".hud-box.msg")).toMatch(/flex: none/);
    expect(rule(".hud-msg")).toMatch(/clamp\(200px, calc\(100vw - 1080px\), 380px\)/); // window-sized, never by text
    expect(rule(".hud-goal")).toMatch(/flex: 0 0 var\(--hud-goal-w\)/);
  });
});

describe("cooldown + charge strips cost no layout (CTO D7)", () => {
  it("sweep and charge bar are child layers scaled by transform; no inherited custom properties; contained tiles", () => {
    expect(css).not.toMatch(/@property --(cool|fill)|var\(--(cool|fill)/);
    expect(rule(".cmdtile .sweep")).toMatch(/transform-origin: bottom;[^}]*will-change: transform/);
    expect(rule(".cmdtile .fillbar")).toMatch(/transform-origin: left;[^}]*will-change: transform/);
    expect(rule(".cmdtile.cooling .sweep")).toMatch(/display: block/);
    expect(rule(".cmdtile.fill .fillbar")).toMatch(/display: block/);
    expect(rule(".cmdtile")).toMatch(/contain: strict/);
    expect(rule(".cmdbar-status")).toMatch(/contain: strict/);
  });
  it("the sweep child's transform follows cool (5 % steps, 10 Hz) and the bar's follows fill", async () => {
    const { CommandBar } = await import("./commandBar");
    const bar = new CommandBar(dom.canvas as any, dom.hud as any);
    bar.setTiles(tiles(2));
    const [a, b] = (bar.el as any).all("cmdtile");
    const sweep = a.all("sweep")[0], fillbar = b.all("fillbar")[0];
    bar.update("t0", { cool: 0.5 }, 0);
    expect(a.classList.contains("cooling")).toBe(true);
    expect(sweep.style.transform).toBe("scaleY(0.5)");
    bar.update("t0", { cool: 0.25 }, 50); // within 100 ms: gated
    expect(sweep.style.transform).toBe("scaleY(0.5)");
    bar.update("t0", { cool: 0.25 }, 150);
    expect(sweep.style.transform).toBe("scaleY(0.25)");
    bar.update("t0", { cool: 0.249 }, 300); // rounds up to the same 5 % step: no write
    expect(sweep.style.transform).toBe("scaleY(0.25)");
    bar.update("t0", { cool: 0 }, 310);
    expect(a.classList.contains("cooling")).toBe(false);
    bar.update("t1", { fill: 0.25 }, 0);
    expect(b.classList.contains("fill")).toBe(true);
    expect(fillbar.style.transform).toBe("scaleX(0.25)");
  });
});

describe("coin pulse: opacity + transform via Web Animations, no forced reflow (CTO D7)", () => {
  it("hud.css animates nothing but a glow layer; hud.ts restarts with el.animate, never offsetWidth", () => {
    const hud = readFileSync(new URL("./hud.ts", import.meta.url), "utf8") as string;
    expect(hud).not.toMatch(/offsetWidth/);
    expect(hud).toMatch(/animate\(\[\{ opacity: 1 \}, \{ opacity: 0 \}\][^)]*pseudoElement: "::after"/);
    expect(hud).toMatch(/animate\(\[\{ transform: "scale\(1\.35\)" \}/);
    expect(css).not.toMatch(/hud-res-pulse|@keyframes hud-res/);
    expect(rule(".hud-res-slot::after")).toMatch(/opacity: 0;[^}]*box-shadow/);
  });
  it("runPulse cancels the running pulse and starts glow + pop", async () => {
    const { runPulse } = await import("./hud");
    const made: any[] = [];
    const mk = () => ({ cancelled: false, cancel() { this.cancelled = true; } });
    const num: any = { animate: (k: any, o: any) => { const a = { k, o, ...mk() }; made.push(a); return a; } };
    const el: any = { animate: num.animate, querySelector: () => num };
    runPulse(el, 0, 600);
    expect(made.map((a) => Object.keys(a.k[0])[0])).toEqual(["opacity", "transform"]);
    expect(made[0].o.pseudoElement).toBe("::after");
    runPulse(el, 200, 600);
    expect(made.slice(0, 2).every((a) => a.cancelled)).toBe(true);
    expect(made[2].o.delay).toBe(-200);
  });
});

describe("the empty generic board takes no room (verifier 2026-12-13: Skimmer's minimap squeezed to a sliver)", () => {
  it("hidden with zero width until a game writes rows, then sized to its columns, and hidden again when cleared", async () => {
    const { CommandBar } = await import("./commandBar");
    const bar = new CommandBar(dom.canvas as any, dom.hud as any);
    bar.setTiles(tiles(2));
    expect(bar.board.style.display).toBe("none");
    expect(bar.board.style.width).toBe("0px");
    bar.setBoardFilled(true);
    expect(bar.board.style.display).toBe("");
    expect(parseInt(bar.board.style.width)).toBeGreaterThan(0);
    bar.setBoardFilled(false);
    expect(bar.board.style.width).toBe("0px");
  });
});

describe("status text patched in place (CTO D7: no new elements to style when only a number changed)", () => {
  it("same elements: only the changed text node is written; a different shape falls back to innerHTML", async () => {
    const { patchHtml } = await import("./commandBar");
    const txt = (v: string) => ({ nodeType: 3, nodeValue: v, childNodes: [] as any[] });
    const live = { childNodes: [txt("HP 5/9")], innerHTML: "" } as any;
    let parsed: any[] = [];
    vi.stubGlobal("document", { createElement: () => ({ content: { get childNodes() { return parsed; } }, set innerHTML(h: string) { parsed = [txt(h)]; } }) });
    const node = live.childNodes[0];
    expect(patchHtml(live, "HP 4/9")).toBe(true);
    expect(live.childNodes[0]).toBe(node);
    expect(node.nodeValue).toBe("HP 4/9");
    expect(live.innerHTML).toBe("");
    live.childNodes = [];
    expect(patchHtml(live, "<b>x</b>")).toBe(false);
    expect(live.innerHTML).toBe("<b>x</b>");
  });
});

describe("fixed slots are relayout boundaries (CTO D7)", () => {
  it("goal, counters and message each sit in a plain .hud-box; the slot itself is contained", async () => {
    const { Hud } = await import("./hud");
    const hud = new Hud({ canvas: dom.canvas, g2: {}, hud: dom.hud, send: () => {}, meId: "me", role: "player", toast: () => {} } as any, { game: "t" });
    for (const cls of ["hud-goal", "hud-res", "hud-msg"]) {
      const el = (dom.hud as any).all(cls)[0];
      expect(el.parent.classList.contains("hud-box"), cls).toBe(true);
      expect(el.parent.parent.classList.contains("hud-top"), cls).toBe(true);
    }
    expect(rule(".hud-box")).toMatch(/display: block/);
    expect(rule(".hud-top")).toMatch(/contain: strict/);
    expect(rule(".hud-msg")).toMatch(/contain: layout size/);
    expect(rule(".hud-goal")).toMatch(/contain: layout size/);
    expect(rule(".cmdbar-status")).toMatch(/position: absolute;[^}]*contain: strict/);
    hud.goal("", "");
    expect((dom.hud as any).all("hud-goal")[0].parent.hidden).toBe(true);
    hud.destroy();
  });
});

describe("hint row spans the panel (art ruling 2026-12-14: tips readable without hovering)", () => {
  it("is a direct child of the bottom panel, not the 260 px status column", async () => {
    const { CommandBar } = await import("./commandBar");
    const bar = new CommandBar(dom.canvas as any, dom.hud as any);
    expect((bar.hint as any).parent).toBe(bar.el);
    expect(((bar.el as any).all("cmdbar-left")[0]).all("hud-hint")).toHaveLength(0);
    expect(rule(".hud-hint")).toMatch(/left: 10px; right: 10px/);
  });
});

describe("Ice top bar at 1280 (verifier 2026-12-14: '1/6 Bunn', 'warm-up: wip' clipped beside an empty message box)", () => {
  it("the counters fit unclipped beside the message box at its 1280 width", () => {
    const px = (sel: string, re: RegExp) => Number(rule(sel).match(re)![1]);
    const goal = Number(css.match(/--hud-goal-w: (\d+)px/)![1]);
    const msgMin = Math.min(380, Math.max(200, 1280 - 1080)); // .hud-msg clamp at a 1280 window
    const fps = px(".hud-fps", /width: (\d+)px/);
    const cam = 142; // "Camera: Follow (C)" button (measured in the live shot)
    const gap = 10, pad = 2 * 18;
    const room = 1280 - pad - goal - msgMin - fps - cam - 4 * gap;
    // each slot: 2 x 10 px padding + icon + 6 px gap + text at ~7.3 px per serif character (live shot)
    const slot = (text: string) => 20 + 21 + text.length * 7.3;
    const need = ["1/6 Bunny Slope", "warm-up: wipes are free", "0", "48s"].map(slot).reduce((a, b) => a + b) + 3 * 8;
    expect(need).toBeLessThanOrEqual(room);
    expect(rule(".hud-res-slot")).toMatch(/flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis/); // shrink only when full
  });
});

describe("relabel with the game's own icon markup (Fang's sabotage tile, RP step 13)", () => {
  it("writes the markup only when it changes, again after setTiles; without svg it stays plain text", async () => {
    const { CommandBar } = await import("./commandBar");
    const bar = new CommandBar(dom.canvas as any, dom.hud as any);
    bar.setTiles(tiles(2));
    const ic = { textContent: "x", writes: 0, html: "", set innerHTML(v: string) { this.writes++; this.html = v; }, get innerHTML() { return this.html; } };
    (bar.tileEl("t0") as any).querySelector = (q: string) => (q === ".ic" ? ic : { textContent: "" });
    bar.relabel("t0", { icon: "<svg>a</svg>", label: "Break bar", desc: "", svg: true });
    bar.relabel("t0", { icon: "<svg>a</svg>", label: "Break bar", desc: "", svg: true });
    expect([ic.writes, ic.html]).toEqual([1, "<svg>a</svg>"]);
    bar.relabel("t0", { icon: "<b>", label: "x", desc: "" });
    expect([ic.writes, ic.textContent]).toEqual([1, "<b>"]);
  });
});
