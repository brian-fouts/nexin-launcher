// Feedback 30c1ef55 (Bounty Hunters plan step 2; CTO BH2, T3, T4): "none of the chat messages should go over the game.
// the ping should be in the hud". The kill feed goes to a fixed-size message line in the HUD top bar, never the stage's
// .toasts overlay; nothing resizes; DOM written only on change. Owner 2026-12-13: "just put ping next to framerate on the
// hud" (fpsMeter.ts, in the top bar's FPS badge); no lag notices, no separate ping badge.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import css from "./hud.css?raw";
import { miniDom, type MiniDom } from "./miniDom.fixture";

vi.mock("../audio", () => ({ play: () => {}, loadClips: () => {} }));
vi.mock("./modelLayer", () => ({ ModelLayer: class { dispose() {} } }));

const rule = (sel: string) => {
  const m = css.match(new RegExp(`(^|\\n)${sel.replace(".", "\\.")} \\{([^}]*)\\}`));
  return m ? m[2] : "";
};

describe("the message line and FPS+ping badge never resize (hud.css, T3, H2)", () => {
  it("fixed width and height, one line, ellipsized", () => {
    const msg = rule(".hud-msg"), line = rule(".hud-msg-line"), fps = rule(".hud-fps");
    // one width for the whole game: set by the window only (200 px at 1280 .. 380 px), never by the text (2026-12-14)
    expect(msg).toMatch(/--hud-msg-w: clamp\(200px, calc\(100vw - 1080px\), 380px\); flex: 0 0 var\(--hud-msg-w\); width: var\(--hud-msg-w\)/);
    const h = Number(msg.match(/\bheight: (\d+)px/)![1]);
    const lh = Number(line.match(/\bheight: (\d+)px/)![1]);
    expect(lh).toBeLessThanOrEqual(h);
    expect(msg).toContain("overflow: hidden");
    expect(msg).toContain("contain: layout size");
    expect(line).toContain("white-space: nowrap");
    expect(line).toContain("text-overflow: ellipsis");
    expect(fps).toMatch(/flex: 0 0 \d+px/);
    expect(Number(fps.match(/\bwidth: (\d+)px/)![1])).toBeGreaterThanOrEqual(120); // "60 FPS" and "42 ms" fit
    expect(fps).toMatch(/\bheight: \d+px/);
    expect(css).not.toContain(".hud-ping"); // no second ping badge
  });
});

describe("Bounty Hunters: chat off the arena", () => {
  let dom: MiniDom, client: any, toasts: any[], toastEl: any;
  beforeEach(async () => {
    dom = miniDom();
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined }));
    vi.stubGlobal("performance", { now: () => 1000 });
    toastEl = dom.document.createElement("div"); toastEl.className = "toasts"; dom.stage.append(toastEl);
    toasts = [];
    (dom.hud.style as any).removeProperty = function (this: any, k: string) { delete this[k]; };
    const g2 = new Proxy({}, { get: () => () => {}, set: () => true }); // no state pushed: frame() only fills the background
    const bounty = (await import("./bounty")).default;
    client = bounty({ canvas: dom.canvas, g2, hud: dom.hud, send: () => {}, meId: "me", role: "player",
      toast: (t: string) => toasts.push(t) } as any);
  });
  afterEach(() => { client.destroy(); vi.unstubAllGlobals(); });

  const g = { me: { id: "me" }, board: [], limit: 15 };
  const kill = (i: number) => ({ k: "kill", x: 0, y: 0, by: `p${i}`, v: "me", kid: `p${i}`, vid: "me", streak: 0, bounty: i % 2 === 0 });
  const top = () => dom.hud.all("hud-top")[0];
  const shown = () => dom.hud.all("hud-msg-line").filter((d: any) => d.classList.contains("on"));
  const msgLines = () => shown().map((d: any) => d.title);
  const sizes = () => ({ top: dom.canvas.style.top, height: dom.canvas.style.height, kids: top().children.length,
    msg: dom.hud.all("hud-msg")[0].className });

  it("kill feed goes to the HUD message line in the top bar, never the .toasts overlay or ctx.toast", () => {
    client.state(g, [kill(0), kill(1)], undefined, 1000);
    expect(toasts).toEqual([]);
    expect(toastEl.children).toHaveLength(0);
    expect(msgLines()).toEqual(["💰 p0 claimed the BOUNTY on me!"]); // one line; the next waits its turn
    expect(dom.hud.all("hud-msg")[0].parent!.parent).toBe(top()); // off the arena (in its slot box)
    expect(dom.hud.all("hud-ping")).toHaveLength(0); // the ping is next to the framerate
  });

  it("one DOM write per change; HUD and canvas sizes equal before and after 10 long messages", () => {
    // (the shield/backstab notes use this same shell.message line: steady state 0 writes, H1/D2)
    client.frame(1000);
    const before = sizes();
    for (let i = 0; i < 10; i++) client.notice(`message ${i} ${"long ".repeat(i * 10)}`);
    expect(msgLines()).toEqual(["message 0 "]);
    const lines = dom.hud.all("hud-msg-line");
    let writes = 0;
    for (const l of lines) { const rc = l.replaceChildren.bind(l); l.replaceChildren = (...els: any[]) => { writes++; rc(...els); }; }
    for (let f = 0; f < 100; f++) client.frame(1000 + f * 16); // frames with nothing new: no writes
    expect(writes).toBe(0);
    client.frame(2000);
    expect(sizes()).toEqual(before);
  });

  // open work 2026-12-14 step 1 (OW1-2): shield and backstab notes go to the HUD message line, not over the arena
  it("a shield block posts to .hud-msg inside .hud-top, not the stage's .toasts overlay", () => {
    client.state(g, [{ k: "block", x: 300, y: 200, by: "p1", v: "me" }], undefined, 1000);
    expect(msgLines()).toEqual(["Your shield blocked a stab"]);
    expect(dom.hud.all("hud-msg")[0].parent!.parent).toBe(top());
    expect(toasts).toEqual([]);
    expect(toastEl.children).toHaveLength(0);
  });

  it("my stab on a shield and a backstab reach the striker and victim only; a third player gets nothing", () => {
    client.state(g, [{ k: "block", x: 0, y: 0, by: "p1", v: "p2" }, { k: "hit", x: 0, y: 0, back: true, by: "p1", v: "p2" }],
      undefined, 1000);
    expect(shown()).toHaveLength(0);
    client.state(g, [{ k: "block", x: 0, y: 0, by: "me", v: "p2" }], undefined, 1000);
    expect(msgLines()).toEqual(["Stab blocked by a shield"]);
    client.state(g, [{ k: "block", x: 0, y: 0, by: "me", v: "p2" }], undefined, 1001); // same text in the TTL: coalesced
    expect(msgLines()).toHaveLength(1);
    expect(msgLines()[0]).toMatch(/^Stab blocked by a shield.*2/);
  });

  it("bounty.ts draws no floating text fx over the arena", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
    const { readFileSync } = await import("node:fs");
    expect(readFileSync(new URL("./bounty.ts", import.meta.url), "utf8")).not.toMatch(/kind: "text"/);
  });

  it("main.ts: no lag notice and no top-bar ping; the ping goes to the FPS badge", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
    const { readFileSync } = await import("node:fs");
    const main = readFileSync(new URL("../main.ts", import.meta.url), "utf8") as string;
    const style = readFileSync(new URL("../style.css", import.meta.url), "utf8") as string;
    expect(main).not.toMatch(/lagNotice|recoveryNotice|netBadge|of lag|Lag:/);
    expect(main).toMatch(/setPing\(meter\.ping\)/);
    expect(style).not.toMatch(/\.top \.net/);
  });
});
