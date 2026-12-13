// Feedback 30c1ef55 (Bounty Hunters plan step 2; CTO BH2, T3, T4): "none of the chat messages should go over the game.
// the ping should be in the hud". The kill feed and the lag notices go to a fixed-size message line in the HUD top bar,
// never the stage's .toasts overlay; the ping badge sits in the HUD top bar; nothing resizes; DOM written only on change.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import css from "./hud.css?raw";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { MSG_LINES, MSG_TTL, MessageLog, PING_EVERY_MS, PingGate } from "./hudLogic";
import { LAG_KEY, lagBanner, recoveryNotice } from "../netMeter";

vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./modelLayer", () => ({ ModelLayer: class { dispose() {} } }));

const rule = (sel: string) => {
  const m = css.match(new RegExp(`(^|\\n)${sel.replace(".", "\\.")} \\{([^}]*)\\}`));
  return m ? m[2] : "";
};

describe("MessageLog: the HUD message line", () => {
  it("keeps the newest MSG_LINES (at most 4)", () => {
    expect(MSG_LINES).toBeLessThanOrEqual(4);
    const log = new MessageLog();
    for (let i = 0; i < 10; i++) log.post(`m${i}`, 0);
    expect(log.visible(1).map((m) => m.text)).toEqual(Array.from({ length: MSG_LINES }, (_, i) => `m${10 - MSG_LINES + i}`));
  });
  it("a keyed line replaces its earlier self (the lag line counting up is one line)", () => {
    const log = new MessageLog();
    log.post("kill", 0);
    log.post("Lag: 0.5 s", 0, undefined, LAG_KEY);
    log.post("Lag: 0.6 s", 0, undefined, LAG_KEY);
    expect(log.visible(1).map((m) => m.text)).toEqual(["kill", "Lag: 0.6 s"]);
    log.clear(LAG_KEY);
    expect(log.visible(1).map((m) => m.text)).toEqual(["kill"]);
  });
  it("lines run out after MSG_TTL", () => {
    const log = new MessageLog();
    log.post("old", 0);
    expect(log.visible(MSG_TTL - 1)).toHaveLength(1);
    expect(log.visible(MSG_TTL)).toHaveLength(0);
  });
});

describe("PingGate: the HUD ping", () => {
  it("writes only on change and at most twice a second; a held-back change lands later", () => {
    const g = new PingGate();
    expect(g.offer("good", "40 ms", 0)).toEqual({ level: "good", badge: "40 ms" });
    expect(g.offer("good", "40 ms", 2000)).toBeNull(); // unchanged
    expect(g.offer("good", "42 ms", 2100)).not.toBeNull();
    expect(g.offer("good", "45 ms", 2100 + PING_EVERY_MS - 1)).toBeNull(); // too soon
    expect(g.offer("good", "45 ms", 2100 + PING_EVERY_MS)).toEqual({ level: "good", badge: "45 ms" });
    expect(PING_EVERY_MS).toBeGreaterThanOrEqual(500);
  });
});

describe("the message line and ping never resize (hud.css, T3)", () => {
  it("fixed width and height, MSG_LINES lines fit", () => {
    const msg = rule(".hud-msg"), line = rule(".hud-msg-line"), ping = rule(".hud-ping");
    expect(msg).toMatch(/flex: 0 0 \d+px/);
    expect(msg).toMatch(/\bwidth: \d+px/);
    const h = Number(msg.match(/\bheight: (\d+)px/)![1]);
    const lh = Number(line.match(/\bheight: (\d+)px/)![1]);
    expect(MSG_LINES * lh).toBeLessThanOrEqual(h);
    expect(msg).toContain("overflow: hidden");
    expect(line).toContain("white-space: nowrap");
    expect(line).toContain("text-overflow: ellipsis");
    expect(ping).toMatch(/flex: 0 0 \d+px/);
    expect(ping).toMatch(/\bwidth: \d+px/);
    expect(ping).toMatch(/\bheight: \d+px/);
    for (const lv of ["good", "ok", "bad", "stalled", "lost"]) expect(css).toContain(`.hud-ping.${lv}`); // netMeter levels
  });
});

describe("Bounty Hunters: chat off the arena, ping in the HUD", () => {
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
  const msgLines = () => dom.hud.all("hud-msg-line").map((d: any) => d.textContent);
  const ping = () => dom.hud.all("hud-ping")[0];
  const sizes = () => ({ top: dom.canvas.style.top, height: dom.canvas.style.height, kids: top().children.length,
    msg: dom.hud.all("hud-msg")[0].className });

  it("kill feed goes to the HUD message line in the top bar, never the .toasts overlay or ctx.toast", () => {
    client.state(g, [kill(0), kill(1)], undefined, 1000);
    expect(toasts).toEqual([]);
    expect(toastEl.children).toHaveLength(0);
    expect(msgLines()).toEqual(["💰 p0 claimed the BOUNTY on me!", "p1 got me"]);
    expect(dom.hud.all("hud-msg")[0].parent).toBe(top()); // off the arena
    expect(ping().parent).toBe(top());
  });

  it("keeps the newest MSG_LINES with one DOM write per message; HUD and canvas sizes equal before and after 10 messages and a ping change", () => {
    client.frame(1000);
    const before = sizes();
    const box = dom.hud.all("hud-msg")[0];
    let writes = 0;
    const rc = box.replaceChildren.bind(box);
    box.replaceChildren = (...els: any[]) => { writes++; rc(...els); };
    for (let i = 0; i < 10; i++) client.notice(`message ${i} ${"long ".repeat(i * 10)}`);
    expect(writes).toBe(10);
    expect(msgLines()).toHaveLength(MSG_LINES);
    expect(msgLines().at(-1)).toMatch(/^message 9 /);
    for (let f = 0; f < 30; f++) client.frame(1000 + f * 16); // frames with nothing new: no writes
    expect(writes).toBe(10);
    client.ping("good", "40 ms", 1000);
    client.ping("bad", "300 ms", 2000);
    client.frame(2000);
    expect(sizes()).toEqual(before);
    expect(ping().className).toBe("hud-ping bad");
  });

  it("the ping shows netMeter levels, written only on change and at most 2x/s", () => {
    const el = ping();
    let writes = 0;
    let txt = el.textContent;
    Object.defineProperty(el, "textContent", { get: () => txt, set: (v) => { writes++; txt = v; } });
    client.ping("good", "40 ms", 0);
    for (let t = 1; t < 400; t += 16) client.ping("good", "40 ms", t); // every frame, unchanged
    expect(writes).toBe(1);
    client.ping("ok", "120 ms", 100); // too soon: held back
    expect(writes).toBe(1);
    client.ping("ok", "120 ms", 600);
    expect(writes).toBe(2);
    expect(txt).toBe("120 ms");
    expect(el.className).toBe("hud-ping ok");
  });

  it("lag notices take the HUD line (one keyed line), never the toast or the lag banner on the stage", () => {
    // main.ts's lag banner (a real element there: parentNode); this stand-in records whether it is on the stage
    const banner: any = { textContent: "", parentNode: dom.stage, remove() { this.parentNode = null; }, classList: { toggle: () => {} } };
    const attach = () => { banner.parentNode = dom.stage; };
    const toast = (t: string) => toasts.push(t);
    lagBanner("Lag: no updates from the server for 0.5 s", client, banner, attach);
    lagBanner("Lag: no updates from the server for 0.6 s", client, banner, attach);
    expect(banner.parentNode).toBeNull();
    expect(msgLines()).toEqual(["Lag: no updates from the server for 0.6 s"]);
    lagBanner(null, client, banner, attach);
    expect(msgLines()).toEqual([]);
    recoveryNotice(700, client, toast);
    expect(msgLines()).toEqual(["Back after 0.7 s of lag: everyone jumped to where they are now"]);
    expect(toasts).toEqual([]);
  });

  it("main.ts hides the page top bar's ping for a game that shows it in its HUD", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
    const { readFileSync } = await import("node:fs");
    const main = readFileSync(new URL("../main.ts", import.meta.url), "utf8") as string;
    expect(main).toMatch(/netBadge\.style\.display = client\.ping \? "none" : ""/);
    expect(main).toMatch(/client\?\.ping\?\.\(look\.level, look\.badge, now\)/);
  });
});
