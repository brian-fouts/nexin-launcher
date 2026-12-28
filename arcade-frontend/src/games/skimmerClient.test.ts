// Skimmer Skirmish's client (step 3): the camera hotkey is V, input packets carry an increasing seq, the death screen
// names the killer with textContent (S4), and a frame draws the arena chunks, skiffs and bolts without throwing.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { cameraKeyOf } from "./hudLogic";
import { GAP, LEFT_W, PAD, barLayout } from "./commandBarLogic";

const hudOpts: any[] = [];
const selects: any[] = [];
const boards: any[] = [];
const messages: string[] = []; // the HUD's one message line (top bar)
const hints: string[] = [];
const tileSets: any[][] = [];
const tileState = new Map<string, any>();
vi.mock("../audio", () => ({ play: () => {} }));
import { setShipArt } from "./skimmerShip";
import { PREDICT } from "./skimmerLogic";
vi.mock("./hud", () => ({
  Hud: class {
    cameraMode = "follow";
    bar: any;
    constructor(c: any, opts: unknown) {
      hudOpts.push(opts);
      // like the real CommandBar: a fixed bottom panel whose left column holds the status element
      const el = document.createElement("div"); el.classList.add("cmdbar");
      const left = document.createElement("div"); left.classList.add("cmdbar-left");
      const status = document.createElement("div");
      left.append(status); el.append(left); c.hud.append(el);
      (status as any).parentElement = left;
      this.bar = { el, status, update: (k: string, st: any) => tileState.set(k, st) };
    }
    setTiles(t: any[]) { tileSets.push(t); }
    notice = (t: string) => { messages.push(t); return true; };
    resources() {} scoreboard(rows: unknown) { boards.push(rows); } select(s: unknown) { selects.push(s); } fit() {} board() {} hold() {} goal() {}
    hint(t: string) { hints.push(t); } message(t: string) { messages.push(t); } clearMessage() {} cameraAvailable() {} showTip() {} destroy() {}
  },
}));

// a 2D context that accepts every call (and records drawImage)
const draws: number[] = [];
const ctx = (): any => new Proxy({}, {
  get: (t: any, k) => (k in t ? t[k] : k === "drawImage" ? () => draws.push(1) : k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => {}),
  set: (t: any, k, v) => { t[k] = v; return true; },
});

let dom: MiniDom;
let client: any;
let sent: any[];
const grid = ["########", "#s..o.t#", "#1....2#", "########"];
const stat = { arena: "Test", tile: 32, grid, w: 256, h: 128, stands: [[48, 80], [208, 80]], base_zone: 6, capture_r: 48,
  teams: ["Red", "Green"], mana_max: 100, bolt_mana: 10, hp: 100, respawn: 5, fall: 0.6,
  causes: { bolt: { name: "laser", counter: "Strafe across its line" } },
  special_ids: ["ricochet", "seeker"],
  specials: { ricochet: { name: "ricochet", cd: 0.4, regen: 5, max: 3, strength: "Bounces round corners.", weak: "a short range." },
    seeker: { name: "seeker", cd: 0.6, regen: 9, max: 3, strength: "Flies straight and hits hard.", weak: "strafing hard." } } };
const view = (me: any, ev: any[] = []) => ({ t: 590, score: [1, 0],
  s: [{ id: "me", tm: 0, x: 60, y: 60, vx: 0, vy: 0, hd: 0, a: 0, hp: 80 }, { id: "<b>bot</b>", tm: 1, x: 150, y: 60, vx: 0, vy: 0, hd: 3, a: 3, hp: 100, fl: 0 }],
  b: [[1, 100, 60, 600, 0, 0]], fl: [{ tm: 0, st: "carried", x: 0, y: 0, w: 0 }, { tm: 1, st: "home", x: 208, y: 80, w: 0 }],
  board: [{ id: "me", n: "Me", tm: 0, k: 1, d: 2, c: 1, bot: false }, { id: "<b>bot</b>", n: "<b>bot</b> (bot)", tm: 1, k: 0, d: 0, c: 0, bot: true }],
  ev, bv: 1, me });
const meAlive = { id: "me", tm: 0, alive: true, rs: 0, hp: 80, mana: 60, k: 1, d: 2, c: 1, fl: -1, seq: 3, vx: 0, vy: 0, x: 60, y: 60, base: true, sh: 0, sp: "ricochet", ch: [2, 0], rf: [0.5, 0.25] };

beforeEach(async () => {
  dom = miniDom();
  dom.document.createElement = ((tag: string) => { const e: any = new (dom.canvas.constructor as any)(tag.toUpperCase()); e.getContext = () => ctx(); return e; }) as any;
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", dom.window);
  vi.useFakeTimers();
  sent = []; hudOpts.length = 0; tileSets.length = 0; tileState.clear(); selects.length = 0; boards.length = 0; messages.length = 0; hints.length = 0; draws.length = 0;
  const skimmer = (await import("./skimmer")).default;
  client = skimmer({ canvas: dom.canvas, g2: ctx(), hud: dom.hud, send: (m: any) => sent.push(m), meId: "me", role: "player", toast: () => {} } as any);
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Skimmer Skirmish client", () => {
  it("owner rule 22: no camera toggle or key; every input carries the map aspect for the server's view box", () => {
    expect(hudOpts[0].camera).toBeUndefined();
    expect(hudOpts[0].cameraKey).toBeUndefined();
    expect(cameraKeyOf(hudOpts[0].cameraKey)).not.toBe("v");
    vi.advanceTimersByTime(60);
    expect(typeof sent[0].aspect).toBe("number");
    expect(sent[0].aspect).toBeGreaterThanOrEqual(0.5); expect(sent[0].aspect).toBeLessThanOrEqual(3.0);
  });

  it("owner rule 23: the minimap sits in the bottom panel and draws dots without throwing", () => {
    const mini = dom.hud.all("sk-mini");
    expect(mini.length).toBe(1);
    let inBar = false; for (let p: any = mini[0]; p; p = p.parent) if (p.classList?.contains("cmdbar")) inBar = true;
    expect(inBar).toBe(true);
    const v: any = view(meAlive); v.d = [[0, 1, 5, 2], [1, 0, 6, 2], [2, 1, 7, 3], [3, 1, 2, 2]];
    v.fl = [{ tm: 0, st: "dropped", w: 3 }, { tm: 1, st: "home", x: 208, y: 80, w: 0 }]; // a far flag: no spot
    client.state(v, [], stat, 0);
    client.state(v, [], undefined, 70);
    expect(() => client.frame(300)).not.toThrow();
  });

  it("verifier 2026-12-13, 1280x720: the empty generic board takes no room; minimap and scoreboard fit inside 1280 px", () => {
    client.state(view(meAlive), [], stat, 0);
    client.frame(100);
    // Skimmer never writes the generic board (hud.board), so it stays hidden at 0 px (commandBarRelayout.test.ts).
    expect(dom.hud.all("hud-board-row")).toHaveLength(0);
    // the bottom panel's row at 1280: padding, status column, tiles, then minimap 280 + scoreboard 300
    const n = tileSets[tileSets.length - 1].length;
    const { cols, tileW } = barLayout(n, 1280);
    const grid = cols * (tileW + GAP) - GAP;
    const flexGap = 10; // .cmdbar gap
    const right = PAD + LEFT_W + flexGap + grid + flexGap + 280 + flexGap + 300 + PAD;
    expect(right).toBeLessThanOrEqual(1280);
  });

  it("sends input every 50 ms with an increasing seq, and at once on a WASD press", () => {
    vi.advanceTimersByTime(160);
    expect(sent.length).toBe(3);
    expect(sent.map((m) => m.seq)).toEqual([1, 2, 3]);
    dom.dispatch(dom.document.body, "keydown", { key: "d" });
    expect(sent[sent.length - 1]).toMatchObject({ mx: 1, my: 0, seq: 4 });
  });

  it("feedback bb7292bd: mashing keys and clicks stays under the server's 30/s, 60 burst limit; the last turn always goes", () => {
    const clock = vi.spyOn(performance, "now").mockImplementation(() => Date.now()); // the faked clock
    const at: number[] = [];
    const key = (t: string, k: string) => dom.dispatch(dom.document.body, t, { key: k, code: `Key${k.toUpperCase()}` });
    for (let i = 0; i < 600; i++) { // 12 s, a change every 20 ms (50 a second)
      if (i % 2) key(i % 4 === 1 ? "keydown" : "keyup", "w");
      else dom.dispatch(dom.canvas, i % 4 ? "pointerup" : "pointerdown", { button: 0, buttons: i % 4 ? 0 : 1 });
      const before = sent.length;
      vi.advanceTimersByTime(20);
      for (let j = before; j < sent.length; j++) at.push(i * 20);
    }
    expect(at.length).toBeGreaterThan(200);
    let tokens = 60, was = 0; // the server's limiter (ratelimit.py), with the page's ping on top
    for (const t of at) { tokens = Math.min(60, tokens + ((t - was) / 1000) * 29); was = t; expect(tokens).toBeGreaterThanOrEqual(1); tokens--; }
    key("keyup", "w"); key("keydown", "a");
    vi.advanceTimersByTime(60);
    expect(sent[sent.length - 1]).toMatchObject({ mx: -1, my: 0 });
    clock.mockRestore();
  });

  it("feedback bb7292bd: E fires the special (Opera's gestures take the right button); a short tap still fires", () => {
    dom.dispatch(dom.document.body, "keydown", { key: "e", code: "KeyE" });
    expect(sent[sent.length - 1]).toMatchObject({ fire2: 1, fire: 0, mx: 0, my: 0 });
    dom.dispatch(dom.document.body, "keyup", { key: "e", code: "KeyE" });
    expect(sent[sent.length - 1]).toMatchObject({ fire2: 0 });
  });

  it("feedback bb7292bd: a turn counts with Ctrl or Option down; losing the window lets go at once", () => {
    dom.dispatch(dom.document.body, "keydown", { key: "∂", code: "KeyD", altKey: true });
    expect(sent[sent.length - 1]).toMatchObject({ mx: 1 });
    dom.dispatch(dom.window as any, "blur");
    expect(sent[sent.length - 1]).toMatchObject({ mx: 0, my: 0, fire: 0, fire2: 0 });
  });

  const canvasEv = (type: string, button: number, buttons: number, clientX = 0, clientY = 0) =>
    dom.dispatch(dom.canvas, type, { button, buttons, clientX, clientY });

  it("owner 8872185d: every press of the special counts once (n2): right button, E, and clicks between packets", () => {
    client.state(view(meAlive), [], stat, 0);
    const n = () => sent[sent.length - 1].n2;
    vi.advanceTimersByTime(60);
    expect(n()).toBe(0);
    canvasEv("pointerdown", 2, 2);
    expect(n()).toBe(1);
    vi.advanceTimersByTime(300); // held: still the one press
    canvasEv("pointermove", -1, 2, 30, 30);
    expect(n()).toBe(1);
    canvasEv("pointerup", 2, 0);
    dom.dispatch(dom.document.body, "keydown", { key: "e", code: "KeyE" });
    dom.dispatch(dom.document.body, "keydown", { key: "e", code: "KeyE", repeat: true });
    expect(n()).toBe(2);
    dom.dispatch(dom.document.body, "keyup", { key: "e", code: "KeyE" });
    canvasEv("pointerdown", 0, 1); // the laser is no press of the special
    expect(n()).toBe(2);
    canvasEv("pointerup", 0, 0);
    // out of packets: two more clicks wait together for the next one, and both are in it
    for (let i = 0; i < 40; i++) dom.dispatch(dom.document.body, i % 2 ? "keyup" : "keydown", { key: "w", code: "KeyW" });
    const before = sent.length;
    for (let i = 0; i < 2; i++) { canvasEv("pointerdown", 2, 2); canvasEv("pointerup", 2, 0); }
    expect(sent.length).toBe(before);
    vi.advanceTimersByTime(200);
    expect(sent.length).toBeGreaterThan(before);
    expect(sent[before].n2).toBe(4);
  });

  it("owner 8872185d (lasers fired the wrong direction): a flick and a click aim where the mouse is, not where it was", () => {
    client.state(view(meAlive), [], stat, 0);
    client.frame(100);
    const cam = (globalThis as any).window.__skimPerf.cam;
    canvasEv("pointermove", -1, 0, 1200, 360);
    client.frame(116); // the last frame saw the mouse on the right
    canvasEv("pointerdown", 0, 1, 80, 360); // ... and the click is on the left
    const m = sent[sent.length - 1];
    expect(m.fire).toBe(1);
    expect(m.ax).toBeLessThan(cam.x);
    expect(Math.cos(m.aa)).toBeLessThan(-0.99);
    canvasEv("pointerup", 0, 0);
    canvasEv("pointermove", -1, 0, 1200, 360);
    vi.advanceTimersByTime(60);
    expect(sent[sent.length - 1].ax).toBeGreaterThan(cam.x);
  });

  it("owner 8872185d: a packet carries the angle you see, from your ship as it is drawn", () => {
    vi.advanceTimersByTime(60);
    expect(sent[sent.length - 1].aa).toBeUndefined(); // no ship on screen yet
    client.state(view(meAlive), [], stat, 0);
    client.frame(100);
    const cam = (globalThis as any).window.__skimPerf.cam; // your ship is the camera's centre
    canvasEv("pointerdown", 0, 1, 640 + 90, 360 - 90);
    const m = sent[sent.length - 1];
    expect(m.aa).toBeCloseTo(-Math.PI / 4, 1);
    expect(Math.atan2(m.ay - cam.y, m.ax - cam.x)).toBeCloseTo(m.aa, 1);
  });

  it("playtest 2026-12-29: dying while you fly doesn't jolt the camera to the server's place and back", () => {
    const cam = (globalThis as any).window.__skimPerf.cam;
    client.state(view({ ...meAlive, x: 100 }), [], stat, 0);
    client.frame(16);
    let now = 0;
    for (; now < 400; now += 67) { client.state(view({ ...meAlive, x: 100 }), [], undefined, now); client.frame(now + 16); }
    const at = cam.x;
    const seen: number[] = [];
    for (let k = 0; k < 24; k++, now += 16) { // killed 20 px behind where you see yourself; the shot lands a moment later
      if (k % 4 === 0) { const v: any = view({ ...meAlive, alive: false, dn: 1, hp: 0, rs: 4, x: 80 }); v.s = v.s.slice(1); client.state(v, [], undefined, now); }
      client.frame(now + 8);
      seen.push(cam.x);
    }
    expect(Math.max(...seen.map((x) => Math.abs(x - at)))).toBeLessThan(0.01);
  });

  it("owner 3e65ed4f: carrying while your own flag is away, the hint row says why you can't score", () => {
    const v = (fl: number, st: string) => ({ ...view({ ...meAlive, fl }), fl: [{ tm: 0, st, w: 0 }, { tm: 1, st: "carried", w: 0 }] });
    const gone = "Your flag is gone: get it back to score \u00b7 F: drop flag";
    client.state(v(1, "carried"), [], stat, 0);
    expect(hints[hints.length - 1]).toBe(gone);
    client.state(v(1, "dropped"), [], undefined, 70);
    expect(hints[hints.length - 1]).toBe(gone);
    client.state(v(1, "home"), [], undefined, 140);
    expect(hints[hints.length - 1]).toBe("F: drop flag");
    client.state(v(-1, "carried"), [], undefined, 210);
    expect(hints[hints.length - 1]).toBe("");
    expect(messages).not.toContain(gone); // the hint row only
  });

  it("owner 8872185d (hitching): a view 80 ms late does not stop the others, nor make them jump", async () => {
    client.destroy();
    let botX = NaN;
    const g2 = new Proxy({}, {
      get: (t: any, k) => (k in t ? t[k] : k === "fillText" ? (text: string, x: number) => { if (/bot/.test(text)) botX = x; }
        : k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => {}),
      set: (t: any, k, v) => { t[k] = v; return true; },
    });
    const skimmer = (await import("./skimmer")).default;
    client = skimmer({ canvas: dom.canvas, g2, hud: dom.hud, send: () => {}, meId: "me", role: "player", toast: () => {} } as any);
    const wide = { ...stat, w: 100 * 32, h: 128, grid: ["#".repeat(100), "#" + ".".repeat(98) + "#", "#" + ".".repeat(98) + "#", "#".repeat(100)] };
    const VIEW = 1000 / 15, FRAME = 1000 / 60, SPEED = 96;
    let k = 0, due = 0;
    const steps: number[] = [];
    let was = NaN;
    for (let now = 0; now < 4000; now += FRAME) { // one view (the 30th) comes 80 ms late
      while (due <= now) {
        const v: any = view({ ...meAlive });
        v.s[1] = { ...v.s[1], x: Math.round(100 + (k * VIEW * SPEED) / 1000), vx: SPEED, vy: 0 };
        client.state(v, [], k ? undefined : wide, due);
        k++;
        due = Math.max(due, k * VIEW + (k % 30 === 0 ? 80 : 0));
      }
      client.frame(now);
      if (now > 1000) steps.push((botX - was) / ((SPEED * FRAME) / 1000));
      was = botX;
    }
    expect(steps.every(Number.isFinite)).toBe(true);
    expect(steps.filter((d) => d < 0.1).length, "frames it stood still").toBe(0);
    expect(Math.max(...steps)).toBeLessThan(1.7);
  });

  it("FB3: the first snapshot after the pen replays no tick from before your death (D held at death, released in the pen)", () => {
    const perf = () => (globalThis as any).window.__skimPerf;
    const at = (m: any, x: number, y: number, pn = 0) => { const v: any = view({ ...m, x, y }); v.s = [{ ...v.s[0], x, y, pn }, v.s[1]]; return v; };
    let now = 1000;
    const clock = vi.spyOn(performance, "now").mockImplementation(() => now); // the round trip is measured on it
    const run = (ms: number) => { for (let t = 0; t < ms; t += 20) { vi.advanceTimersByTime(20); now += 20; client.frame(now); } };
    client.state(at(meAlive, 60, 60), [], stat, 0);
    dom.dispatch(dom.document.body, "keydown", { key: "d" });
    run(300);
    // the server echoes a seq sent ~200 ms ago: the round trip is known (6 ticks), as in play
    const echo = sent[sent.length - 4].seq;
    client.state(at({ ...meAlive, seq: echo, vx: 96 }, 70, 60), [], undefined, 100);
    expect(perf().pred.rtt).toBeGreaterThan(120);
    run(100);
    // killed: down, then the pen; D let go meanwhile (every input still goes out, and the server echoes them)
    const down = { ...meAlive, alive: false, dn: 1, hp: 0, rs: 4.5, cause: { by: "Ann", bt: 1, w: "bolt" } };
    const dv = (m: any) => { const v: any = view(m); v.s = v.s.slice(1); return v; };
    client.state(dv({ ...down, x: 90, y: 60 }), [], undefined, 200);
    dom.dispatch(dom.document.body, "keyup", { key: "d" });
    run(1000);
    client.state(at({ ...meAlive, alive: false, rs: 1, seq: sent[sent.length - 2].seq }, 40, 40, 1), [], undefined, 300);
    run(500);
    const snaps = perf().pred.snaps;
    // released: the first alive snapshot echoes a recent seq (D up); the drawn ship is where the server has it
    client.state(at({ ...meAlive, seq: sent[sent.length - 3].seq }, 40, 40), [], undefined, 400);
    expect(perf().pred.snaps).toBe(snaps + 1);
    expect(perf().pred.replay).toBeLessThanOrEqual(PREDICT.maxReplay);
    let off = 0;
    for (let t = 0; t < 500; t += 20) { vi.advanceTimersByTime(20); now += 20; client.frame(now); off = Math.max(off, Math.abs(perf().cam.x - 40)); }
    clock.mockRestore();
    expect(off).toBeLessThan(0.5); // never carried east by the pre-death D (it was: ~13 px of replayed ticks)
  });

  it("FB5: F sends one drop (not on repeat), never fires or moves; the hint slot says F: drop flag only while carrying", () => {
    client.state(view(meAlive), [], stat, 0);
    expect(hints[hints.length - 1]).toBe("");
    client.state({ ...view({ ...meAlive, fl: 1 }), fl: [{ tm: 0, st: "home", w: 0 }, { tm: 1, st: "carried", w: 0 }] }, [], undefined, 100);
    expect(hints[hints.length - 1]).toBe("F: drop flag"); // the HUD hint slot, nothing on the map
    sent.length = 0;
    dom.dispatch(dom.document.body, "keydown", { key: "f" });
    expect(sent.length).toBe(1);
    expect(sent[0]).toMatchObject({ drop: 1, mx: 0, my: 0, fire: 0 });
    dom.dispatch(dom.document.body, "keydown", { key: "f", repeat: true });
    dom.dispatch(dom.document.body, "keydown", { key: "F", repeat: true });
    expect(sent.length).toBe(1);
    vi.advanceTimersByTime(120); // the 50 ms input stream: F is never a held key, so no later input carries drop
    expect(sent.length).toBeGreaterThan(1);
    expect(sent.slice(1).every((m) => !m.drop && m.mx === 0 && m.my === 0 && !m.fire)).toBe(true);
    // dropped: the hint goes; down or in the pen: no hint either
    client.state(view({ ...meAlive, fl: -1 }), [], undefined, 200);
    expect(hints[hints.length - 1]).toBe("");
    client.state(view({ ...meAlive, fl: 1, alive: false, dn: 1, hp: 0, rs: 4 }), [], undefined, 300);
    expect(hints[hints.length - 1]).toBe("");
  });

  it("FB5: a drop's news goes on the top message line, as a death drop's", () => {
    client.state(view(meAlive, [{ k: "flag", e: "dropped", tm: 1, who: "Me", by: 0, i: 7 }]), [], stat, 0);
    expect(messages).toContain("Me dropped the Green flag");
  });

  it("draws a frame: arena chunks, skiffs, bolts", () => {
    client.state(view(meAlive), [], stat, 0);
    client.state(view(meAlive), [], undefined, 100);
    client.frame(400);
    expect(draws.length).toBeGreaterThan(0);
  });

  it("v2 step 7: every ship goes through the drawShip seam, which never learns where anyone aims", () => {
    const seen: any[] = [];
    setShipArt((_g, st) => seen.push({ ...st }));
    try {
      client.state(view({ ...meAlive, sh: 1 }), [], stat, 0);
      client.state(view(meAlive), [], undefined, 100);
      client.frame(400);
    } finally { setShipArt(null); }
    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(seen.some((s) => s.mine)).toBe(true);
    for (const s of seen) {
      expect(Object.keys(s).sort()).toEqual(["carry", "carrying", "fireAge", "fireDir", "hitAge", "hitDir", "hitTeam", "level",
        "mine", "moving", "now", "pen", "shield", "team", "vx", "vy", "x", "y"]);
      if (s.fireAge >= 0.1) expect(s.fireDir).toBe(0); // the shot's direction only while its flash shows
    }
  });

  it("v2 step 5: the camera centre is your ship at every platform corner (no clamp: space shows past the edge)", () => {
    const perf = () => (globalThis as any).window.__skimPerf;
    for (const [x, y] of [[44, 44], [212, 44], [44, 84], [212, 84]]) {
      const me = { ...meAlive, x, y };
      const v = view(me); v.s[0].x = x; v.s[0].y = y;
      client.state(v, [], stat, 0);
      client.state(v, [], undefined, 100);
      client.frame(400);
      expect(perf().cam.x).toBeCloseTo(x, 0);
      expect(perf().cam.y).toBeCloseTo(y, 0);
    }
  });

  it("FB2: down at the death spot: the camera holds there, your hull reads 0, the countdown is only on the pen line, then the pen snaps", () => {
    const perf = () => (globalThis as any).window.__skimPerf;
    client.state(view(meAlive), [], stat, 0);
    // killed at (150, 90): your row is gone from `s` (nothing is drawn there), `me` has dn and the spot
    const down = { ...meAlive, alive: false, dn: 1, hp: 0, rs: 4.5, x: 150, y: 90, cause: { by: "Ann", bt: 1, w: "bolt" } };
    const dv = (m: any) => { const v: any = view(m); v.s = v.s.slice(1); return v; };
    client.state(dv(down), [], undefined, 100);
    client.state(dv({ ...down, rs: 4.0 }), [], undefined, 200);
    client.frame(500);
    expect(perf().cam.x).toBeCloseTo(150, 0);
    expect(perf().cam.y).toBeCloseTo(90, 0);
    expect(texts()).toContain("Hull 0/100");
    expect(penText()).toBe("Released in 4 · Destroyed by Ann's laser. Counter: Strafe across its line");
    expect(dom.hud.children.filter((c: any) => c !== dom.hud.all("cmdbar")[0]).length).toBe(0); // nothing over the map
    expect(perf().pred.snaps).toBe(1); // the prediction is stopped: only the alive snapshot reconciled
    // the pen 3 tiles away: the camera is there at once (a snap, never a slide)
    const pen = { ...meAlive, alive: false, hp: 100, rs: 2.9, x: 40, y: 40, cause: down.cause };
    const pv = (m: any) => { const v: any = view(m); v.s = [{ ...v.s[0], x: 40, y: 40, pn: 1 }, v.s[1]]; return v; };
    client.state(pv(pen), [], undefined, 300);
    client.state(pv({ ...pen, rs: 2.8 }), [], undefined, 400);
    for (const now of [700, 717, 734]) {
      client.frame(now);
      expect(perf().cam.x).toBeCloseTo(40, 0);
      expect(perf().cam.y).toBeCloseTo(40, 0);
    }
    expect(perf().pred.snaps).toBe(1);
  });

  it("V6: the galaxy (<= 3 layers) and the chunks are built once; a frame makes no canvas, pattern, gradient or blur", () => {
    const made: string[] = [];
    const real = dom.document.createElement;
    dom.document.createElement = ((tag: string) => { made.push(tag); return (real as any)(tag); }) as any;
    client.state(view(meAlive), [], stat, 0);
    client.state(view(meAlive), [], undefined, 100);
    client.frame(400);
    const built = made.length;
    expect(built).toBeGreaterThan(0);
    const perf = (globalThis as any).window.__skimPerf;
    expect(perf.layers).toBeGreaterThan(0); expect(perf.layers).toBeLessThanOrEqual(3);
    expect(perf.offscreenMB).toBeGreaterThan(0); expect(perf.offscreenMB).toBeLessThanOrEqual(64);
    for (let i = 0; i < 5; i++) { client.state(view(meAlive), [], undefined, 150 + i * 66); client.frame(450 + i * 33); }
    expect(made.length).toBe(built); // nothing created per frame
  });

  it("the scoreboard shows a bot's name once tagged (the server's name already ends in \"(bot)\")", () => {
    client.state(view(meAlive), [], stat, 0);
    client.state(view(meAlive), [], undefined, 100);
    client.frame(400);
    // layout v3: each row is the name (ellipsized) then the stats (never cut)
    const rows = (dom.hud.all("sk-board")[0] as any).children[1].children.map((d: any) => d.children.map((c: any) => c.textContent));
    expect(rows).toEqual([["Me", "1 · 1/2"], ["<b>bot</b> (bot)", "0 · 0/0"]]);
    expect((dom.hud.all("sk-board")[0] as any).children[0].textContent).toBe("Red 1  ·  Green 0");
  });

  it("fix round 1: nothing of Skimmer's sits over the map: the scoreboard is in the bottom panel, never the shared top-right one", () => {
    client.state(view(meAlive), [], stat, 0);
    client.state(view({ ...meAlive, alive: false, rs: 2, cause: { by: "Ann", bt: 1, w: "bolt" } }), [], undefined, 100);
    client.frame(400);
    expect(boards.length).toBe(0); // the shared overlay scoreboard is never used
    // every element Skimmer adds to the HUD layer lives inside the bottom panel (the top bar is the shell's, above the canvas)
    const cmdbar = dom.hud.all("cmdbar")[0] as any;
    const inPanel = (n: any) => { for (let p = n; p; p = p.parent) if (p === cmdbar) return true; return false; };
    for (const cls of ["sk-box", "sk-pen", "sk-board"]) {
      const els = dom.hud.all(cls);
      expect(els.length, cls).toBe(1);
      expect(inPanel(els[0]), cls).toBe(true);
    }
    expect(dom.hud.children.filter((c: any) => c !== cmdbar).length).toBe(0); // no other node over the canvas
  });

  const msgText = () => messages[messages.length - 1] ?? ""; // the HUD message line's newest post
  // the kill feed's rows, top (newest) first: killer + arrow + victim + "(cause)"
  const feedLines = () => dom.hud.all("sk-feed-row").map((r: any) => r.children.map((c: any) => c.textContent).join(""));
  const penText = () => dom.hud.all("sk-pen")[0].textContent as string;
  const texts = () => { const out: string[] = []; const walk = (n: any) => { out.push(n.textContent); n.children.forEach(walk); }; walk(dom.hud); return out; };

  it("v2 step 6: your killer, cause and counter go on the pen line (bottom panel) as text (never HTML), with the countdown", () => {
    const dead = { ...meAlive, alive: false, rs: 3.2, cause: { by: "<i>Ann</i>", bt: 1, w: "bolt" } };
    client.state(view(dead), [], stat, 0);
    client.frame(400);
    expect(penText()).toBe("Released in 4 · Destroyed by <i>Ann</i>'s laser. Counter: Strafe across its line");
    expect(dom.hud.all("sk-box")[0].innerHTML ?? "").toBe("");
  });

  it("one message line (owner 2026-12-13): news goes to the HUD's line while your pen line stays in the panel", () => {
    const dead = { ...meAlive, alive: false, rs: 3, cause: { by: "Ann", bt: 1, w: "bolt" } };
    client.state(view(dead), [], stat, 0);
    client.state(view(dead, [{ k: "kill", x: 1, y: 1, tm: 1, v: "Bob", by: "Ann", bt: 1, w: "bolt" },
      { k: "flag", e: "captured", tm: 0, who: "Ann", by: 1 }]), [], undefined, 100);
    client.frame(400);
    expect(penText()).toMatch(/Destroyed by Ann's laser/);
    expect(feedLines()[0]).toBe("Ann \u2192 Bob (laser)"); // layout v3: kills go to the feed, not the message line
    expect(messages.some((m) => m.includes("\u2192"))).toBe(false);
    expect(messages).toContain("Ann captured the Red flag!");
    client.state(view(meAlive), [], undefined, 200); // out of the pen: the pen line empties
    expect(penText()).toBe("");
  });

  it("walking dead (owner 2026-12-16): your death shows when the shot lands on screen, not when the view arrives", () => {
    client.state(view(meAlive), [], stat, 0);
    client.state(view(meAlive), [], undefined, 67);
    client.frame(100);
    const dead = { ...meAlive, alive: false, rs: 5, cause: { by: "Ann", bt: 1, w: "bolt" } };
    const kill = { k: "kill", x: 60, y: 60, tm: 0, v: "Me", vid: "me", by: "Ann", kid: "x", bt: 1, w: "bolt" };
    client.state(view(dead, [kill]), [], undefined, 133);
    const shown = () => feedLines()[0] === "Ann \u2192 Me (laser)";
    expect(shown()).toBe(false); // the server has you dead; on screen the shot is still on its way
    expect(penText()).toBe("");
    client.frame(200);
    client.frame(300); // the render clock (~100 ms behind) has not drawn the shot landing yet
    expect(shown()).toBe(false);
    expect(penText()).toBe("");
    client.state(view(dead), [], undefined, 200);
    expect(penText()).toBe(""); // a later view doesn't give it away either
    client.frame(420); // render clock past the death view + the dropped bolt's flight: it landed
    expect(shown()).toBe(true);
    expect(penText()).toMatch(/Destroyed by Ann's laser/);
  });

  it("walking dead never holds your death longer than WALKING_DEAD_MAX_MS", async () => {
    const { WALKING_DEAD_MAX_MS } = await import("./skimmerLogic");
    client.state(view(meAlive), [], stat, 0);
    client.frame(50);
    const dead = { ...meAlive, alive: false, rs: 5, cause: { by: "Ann", bt: 1, w: "bolt" } };
    client.state(view(dead, [{ k: "kill", x: 60, y: 60, tm: 0, v: "Me", vid: "me", by: "Ann", bt: 1, w: "bolt" }]), [], undefined, 67);
    client.frame(67 + WALKING_DEAD_MAX_MS);
    expect(feedLines()[0]).toBe("Ann \u2192 Me (laser)");
  });

  it("layout v3: kill news goes in the kill feed as text (S1: a name is never HTML), never on the message line", () => {
    client.state(view(meAlive, [{ k: "kill", i: 7, x: 1, y: 1, tm: 1, v: "<b>bot</b> (bot)", vid: "<b>bot</b>", by: "Me", kid: "me", bt: 0, w: "bolt" }]), [], stat, 0);
    expect(feedLines()[0]).toBe("Me \u2192 <b>bot</b> (laser)");
    const row = dom.hud.all("sk-feed-row")[0] as any;
    expect(row.children.map((c: any) => c.innerHTML)).toEqual(["", "", "", ""]); // textContent only
    expect(row.className).toBe("sk-feed-row sk-k-mine");
    expect(messages).toEqual([]);
  });

  it("FB6: the feed: 6 rows made once, newest on top, a repeat event id ignored, yours brass / your deaths rust / others bone", () => {
    const rows = dom.hud.all("sk-feed-row");
    expect(rows).toHaveLength(6);
    const feed = dom.hud.all("sk-feed")[0] as any;
    let inLeft = false; for (let p = feed; p; p = p.parent) if (p.classList?.contains("cmdbar-left")) inLeft = true;
    expect(inLeft).toBe(true); // inside the bottom panel's left column, never over the canvas
    const k = (i: number, by: string, kid: string, v: string, vid: string, w = "bolt") => ({ k: "kill", i, x: 1, y: 1, tm: 1, by, kid, v, vid, bt: 0, w });
    client.state(view(meAlive, [k(1, "Me", "me", "Bo", "b1"), k(2, "Ann", "a1", "Me", "me"), k(3, "Ann", "a1", "Bo", "b1")]), [], stat, 0);
    // the same kill again in the next view (seen twice): one row
    client.state(view(meAlive, [k(3, "Ann", "a1", "Bo", "b1")]), [], undefined, 70);
    expect(feedLines().slice(0, 4)).toEqual(["Ann \u2192 Bo (laser)", "Ann \u2192 Me (laser)", "Me \u2192 Bo (laser)", ""]);
    expect(dom.hud.all("sk-feed-row").map((r: any) => r.className).slice(0, 4))
      .toEqual(["sk-feed-row sk-k-other", "sk-feed-row sk-k-death", "sk-feed-row sk-k-mine", "sk-feed-row"]); // other = bone
    for (let i = 4; i <= 8; i++) client.state(view(meAlive, [k(i, "Cy", "c1", `V${i}`, `v${i}`)]), [], undefined, 70 * i);
    expect(feedLines()).toEqual(["Cy \u2192 V8 (laser)", "Cy \u2192 V7 (laser)", "Cy \u2192 V6 (laser)", "Cy \u2192 V5 (laser)",
      "Cy \u2192 V4 (laser)", "Ann \u2192 Bo (laser)"]); // the 7th and 8th pushed the oldest two out
    expect(dom.hud.all("sk-feed-row")).toEqual(rows); // the same 6 nodes
    // D2: 100 steady snapshots (no new kill, the last one repeated) write nothing
    const perf = (globalThis as any).window.__skimPerf;
    const w0 = perf.feedWrites;
    for (let i = 0; i < 100; i++) client.state(view(meAlive, i % 2 ? [k(8, "Cy", "c1", "V8", "v8")] : []), [], undefined, 1000 + 70 * i);
    expect(perf.feedWrites).toBe(w0);
  });

  it("layout v3: the feed keeps its rows while you are down, in the pen and after you respawn", () => {
    const kill = { k: "kill", i: 11, x: 60, y: 60, tm: 0, v: "Me", vid: "me", by: "Ann", kid: "a1", bt: 1, w: "bolt" };
    client.state(view({ ...meAlive, alive: false, dn: 1, hp: 0, rs: 5, cause: { by: "Ann", bt: 1, w: "bolt" } }, [kill]), [], stat, 0);
    client.frame(900);
    expect(feedLines()[0]).toBe("Ann \u2192 Me (laser)");
    client.state(view({ ...meAlive, alive: false, rs: 2, cause: { by: "Ann", bt: 1, w: "bolt" } }), [], undefined, 1000);
    expect(feedLines()[0]).toBe("Ann \u2192 Me (laser)");
    client.state(view(meAlive), [], undefined, 2000);
    expect(feedLines()[0]).toBe("Ann \u2192 Me (laser)");
  });

  it("server msg events (old hints and refusals) go on the message line, never a tip or a toast", () => {
    client.state(view(meAlive, [{ k: "msg", m: "current" }]), [], stat, 0);
    expect(msgText()).toBe("A flag carrier can't push against a conveyor: find another way.");
    client.state(view(meAlive, [{ k: "sudden" }]), [], undefined, 100);  // owner rule 26: no sudden death any more
    expect(msgText()).not.toContain("Sudden death");
  });

  it("bottom HUD bars read hull (red) and energy (blue)", () => {
    client.state(view({ ...meAlive, hp: 80, mana: 60 }), [], stat, 0);
    expect(texts()).toContain("Hull 80/100");
    expect(texts()).toContain("Energy 60/100 · 6 shots");
    // layout v3: the bars sit in the panel's centre column (hud.css .cmdbar.sk-bar rows 2 and 4), above the tiles
    const bars = ["sk-hp", "sk-en"].map((c) => dom.hud.all(c)[0] as any);
    expect(bars.map((r: any) => r.children[0].style.width)).toEqual(["80%", "60%"]);
    for (const b of bars) expect(b.parent.classList.contains("cmdbar")).toBe(true); // inside the bottom panel
    expect(bars[0].parent.classList.contains("sk-bar")).toBe(true);
    const box = dom.hud.all("sk-box")[0] as any;
    expect(box.parent.classList.contains("cmdbar-left")).toBe(true);
  });

  it("the selector: one tile per special; a pick shows its strength / counter line; a tile click never fires", () => {
    client.state(view(meAlive), [], stat, 0);
    expect(tileSets.length).toBe(1);
    expect(tileSets[0].map((t: any) => t.label)).toEqual(["Ricochet", "Seeker"]);
    sent.length = 0;
    tileSets[0][1].onClick();
    const m = sent[sent.length - 1];
    expect(m.special).toBe("seeker");
    expect(sent.some((x) => x.fire || x.alt)).toBe(false);
    expect(msgText()).toBe("Seeker: Flies straight and hits hard. Countered by: strafing hard.");
    client.state(view(meAlive), [], undefined, 100);
    expect(tileSets.length).toBe(1); // tiles set once: the fixed-size bar never re-lays out
  });

  it("Q cycles the special anywhere (owner rule 18: no base or pen gate)", () => {
    client.state(view({ ...meAlive, sp: "ricochet", base: false }), [], stat, 0);
    sent.length = 0;
    dom.dispatch(dom.document.body, "keydown", { key: "q" });
    expect(sent[sent.length - 1]?.special).toBe("seeker");
    dom.dispatch(dom.document.body, "keyup", { key: "q" });
    dom.dispatch(dom.document.body, "keydown", { key: "q" });
    expect(sent[sent.length - 1]?.special).toBe("ricochet"); // wraps
    expect(tileState.get("seeker").disabled).toBeFalsy();
  });

  it("the mouse wheel cycles the selection (down = next, one per notch) and never scrolls the page", () => {
    client.state(view({ ...meAlive, sp: "ricochet" }), [], stat, 0);
    sent.length = 0;
    let prevented = 0;
    const wheel = (deltaY: number, deltaMode = 0) => { if (dom.dispatch(dom.canvas, "wheel", { deltaY, deltaMode }).defaultPrevented) prevented++; };
    const picks = () => sent.map((m) => m.special).filter(Boolean);
    wheel(3, 1); // a line-mode notch down
    expect(picks()).toEqual(["seeker"]);
    wheel(40); wheel(40); // a trackpad: small deltas add up to one notch
    expect(picks()).toEqual(["seeker"]);
    wheel(40);
    expect(picks()).toEqual(["seeker", "ricochet"]);
    wheel(-3, 1); // up = previous
    expect(picks()).toEqual(["seeker", "ricochet", "seeker"]);
    expect(prevented).toBe(5); // every wheel event over the canvas
    expect(sent.some((x) => x.fire2)).toBe(false); // selecting never fires
  });

  it("the strip shows n/max, the refill bar and the selection; an empty special is dimmed; death empties it", () => {
    client.state(view({ ...meAlive, sp: "ricochet", ch: [2, 0], rf: [0.5, 0.25] }), [], stat, 0);
    expect(tileState.get("ricochet")).toMatchObject({ cost: "2/3", on: true, dim: false, fill: 0.5 });
    expect(tileState.get("seeker")).toMatchObject({ cost: "0/3", on: false, dim: true, fill: 0.25 });
    const dead = { ...meAlive, alive: false, rs: 4, sp: "ricochet", ch: [0, 0], rf: [0, 0], cause: { by: "Ann", bt: 1, w: "bolt" } };
    client.state(view(dead), [], undefined, 100);
    expect(tileState.get("ricochet")).toMatchObject({ cost: "0/3", dim: true, fill: 0 });
    expect(tileState.get("seeker")).toMatchObject({ cost: "0/3", dim: true, fill: 0 });
  });

  it("nothing is drawn over the map but world objects: no own bars, no bars over ships", () => {
    const rects: number[][] = [];
    client.destroy();
    const g2 = new Proxy({}, {
      get: (t: any, k) => (k in t ? t[k] : k === "fillRect" ? (...a: number[]) => rects.push(a)
        : k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => {}),
      set: (t: any, k, v) => { t[k] = v; return true; },
    });
    return import("./skimmer").then(({ default: skimmer }) => {
      client = skimmer({ canvas: dom.canvas, g2, hud: dom.hud, send: () => {}, meId: "me", role: "player", toast: () => {} } as any);
      client.state(view(meAlive), [], stat, 0);
      client.state(view(meAlive), [], undefined, 100);
      rects.length = 0;
      client.frame(400);
      // the old hull bars were 30 x 3 px over every ship; the old own bars 8 px tall strips along the bottom
      expect(rects.filter(([, , w, h]) => w === 30 && h === 3).length).toBe(0);
      expect(rects.filter(([, , , h]) => h === 8).length).toBe(0);
    });
  });
});

describe("Skimmer Skirmish client: other skiffs move smoothly (step 6 fix round 1)", () => {
  it("15 Hz snapshots + 60 Hz frames: the blend rises steadily and a remote skiff moves every frame", async () => {
    client.destroy();
    const labels: { text: string; x: number }[] = [];
    const g2 = new Proxy({}, {
      get: (t: any, k) => (k in t ? t[k] : k === "fillText" ? (text: string, x: number) => labels.push({ text, x })
        : k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => {}),
      set: (t: any, k, v) => { t[k] = v; return true; },
    });
    const skimmer = (await import("./skimmer")).default;
    client = skimmer({ canvas: dom.canvas, g2, hud: dom.hud, send: () => {}, meId: "me", role: "player", toast: () => {} } as any);
    const snap = (k: number) => {
      const v: any = view({ ...meAlive, seq: k });
      v.s = [{ ...v.s[0] }, { ...v.s[1], x: 100 + k * 10 }]; // the bot: 10 px a snapshot (150 px/s)
      return v;
    };
    const SNAP = 1000 / 15, FRAME = 1000 / 60;
    let k = 0;
    client.state(snap(k++), [], stat, 0);
    const xs: number[] = [];
    for (let now = FRAME; now < 3000; now += FRAME) {
      while (k * SNAP <= now) client.state(snap(k++), [], undefined, k * SNAP - SNAP);
      labels.length = 0;
      client.frame(now);
      const bot = labels.find((l) => l.text === "<b>bot</b> (bot)");
      if (now > 500 && bot) xs.push(bot.x);
    }
    expect(xs.length).toBeGreaterThan(100);
    const steps = xs.slice(1).map((x, i) => x - xs[i]);
    const still = steps.filter((d) => d < 0.5).length;
    expect(still, `steps ${steps.slice(0, 16).map((d) => d.toFixed(1)).join(" ")}`).toBe(0);
    expect(Math.max(...steps)).toBeLessThan(5); // 150 px/s at 60 fps = 2.5 px a frame, never a jump
  });
});

describe("Skimmer Skirmish client: the camera on your predicted skiff stays smooth (step 6 fix round 1)", () => {
  it("while you thrust (local, ~0 ms ping), a remote skiff's screen position changes evenly every frame", async () => {
    const { moveSkiff, TileGrid, PHYS } = await import("./skimmerLogic");
    client.destroy();
    const rows = ["#".repeat(64), ...Array.from({ length: 18 }, () => "#" + ".".repeat(62) + "#"), "#".repeat(64)];
    const big = { ...stat, grid: rows, w: 64 * 32, h: 20 * 32 };
    const grid = new TileGrid(rows);
    const labels: { text: string; x: number }[] = [];
    let camX: number | null = null;
    const g2 = new Proxy({}, {
      get: (t: any, k) => (k in t ? t[k]
        : k === "fillText" ? (text: string, x: number) => labels.push({ text, x })
        : k === "translate" ? (x: number) => { if (camX === null) camX = x; } // the first translate of a frame: the camera
        : k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => {}),
      set: (t: any, k, v) => { t[k] = v; return true; },
    });
    const skimmer = (await import("./skimmer")).default;
    client = skimmer({ canvas: dom.canvas, g2, hud: dom.hud, send: (m: any) => sent.push(m), meId: "me", role: "player", toast: () => {} } as any);
    dom.dispatch(dom.document.body, "keydown", { key: "d" }); // thrust right, held
    // the server: the same physics at 30 Hz, a view every second tick, echoing the last seq; the bot drifts right
    const srv = { x: 700, y: 300, vx: 0, vy: 0 }; // inside the camera's free range (not clamped at the arena edge)
    const snap = (tick: number) => {
      const v: any = view({ ...meAlive, x: srv.x, y: srv.y, vx: srv.vx, vy: srv.vy, seq: sent[sent.length - 1]?.seq ?? 0 });
      v.s = [{ ...v.s[0], x: srv.x, y: srv.y }, { ...v.s[1], x: 600 + tick * 4, y: 300 }];
      return v;
    };
    const TICK = 1000 / 30, FRAME = 1000 / 60;
    client.state(snap(0), [], big, 0);
    let tick = 0;
    const screen: number[] = [];
    for (let now = FRAME; now < 2500; now += FRAME) {
      while ((tick + 1) * TICK <= now) {
        tick++;
        moveSkiff(srv, 1, 0, PHYS.speed, grid);
        if (tick % 2 === 0) client.state(snap(tick), [], undefined, tick * TICK);
      }
      labels.length = 0; camX = null;
      client.frame(now);
      const bot = labels.find((l) => l.text === "<b>bot</b> (bot)");
      if (now > 1500 && bot && camX !== null) screen.push(bot.x + camX); // near top speed: steady motion
    }
    expect(screen.length).toBeGreaterThan(40);
    const steps = screen.slice(1).map((x, i) => x - screen[i]);
    const jerk = Math.max(...steps.slice(1).map((d, i) => Math.abs(d - steps[i])));
    expect(jerk, `screen steps ${steps.slice(0, 12).map((d) => d.toFixed(2)).join(" ")}`).toBeLessThan(1);
  });
});

describe("Skimmer Skirmish client: remote skiffs stay smooth over a long match (step 6 fix round 2)", () => {
  it("15 Hz views with jitter and an early hiccup + burst, through state() (reconcile + HUD): a bot moves every frame", async () => {
    client.destroy();
    const labels: { text: string; x: number }[] = [];
    const g2 = new Proxy({}, {
      get: (t: any, k) => (k in t ? t[k] : k === "fillText" ? (text: string, x: number) => labels.push({ text, x })
        : k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => {}),
      set: (t: any, k, v) => { t[k] = v; return true; },
    });
    const skimmer = (await import("./skimmer")).default;
    client = skimmer({ canvas: dom.canvas, g2, hud: dom.hud, send: (m: any) => sent.push(m), meId: "me", role: "player", toast: () => {} } as any);
    let seed = 11;
    const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const snap = (k: number) => {
      const v: any = view({ ...meAlive, seq: sent[sent.length - 1]?.seq ?? 0 });
      v.s = [{ ...v.s[0] }, { ...v.s[1], x: 20 + (k % 20) * 8 / 3, y: 60 }]; // 40 px/s, back and forth (a 51 px wrap: under the 64 px jump snap)
      return v;
    };
    const SNAP = 1000 / 15, FRAME = 1000 / 60;
    let k = 0, nextAt = 0;
    const xs: number[] = [];
    for (let now = 0; now < 12000; now += FRAME) {
      while (nextAt <= now) {
        client.state(snap(k), [], k === 0 ? stat : undefined, nextAt);
        k++;
        // views 30-34 are held up 300 ms (a page hiccup) and then arrive together; the rest jitter +-6 ms
        nextAt = k >= 30 && k < 35 ? 30 * SNAP + 300 + (k - 30) * 2 : k * SNAP + (rnd() - 0.5) * 12;
      }
      labels.length = 0;
      client.frame(now);
      const bot = labels.find((l) => l.text === "<b>bot</b> (bot)");
      if (now > 7000 && bot) xs.push(bot.x);
    }
    expect(xs.length).toBeGreaterThan(250);
    let still = 0;
    for (let i = 1; i < xs.length; i++) {
      const back = Math.abs(xs[i] - xs[i - 1]) > 40; // the wrap from the right end back to the left
      if (!back && Math.abs(xs[i] - xs[i - 1]) < 0.05) still++;
    }
    expect(still).toBe(0);
  });
});

describe("frame path budgets (V6)", () => {
  it("the frame and the galaxy fill make no gradient, pattern, canvas, shadowBlur or filter", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("./skimmer.ts", import.meta.url), "utf8") as string;
    const body = src.slice(src.indexOf("    frame(now"), src.indexOf("    destroy("));
    expect(body.length).toBeGreaterThan(1000);
    const noBuild = body.replace(/if \(!galaxy\)[^\n]*\n/, ""); // the one-time build on the first frame
    for (const bad of ["shadowBlur", ".filter =", "createLinearGradient", "createRadialGradient", "createPattern", "createElement"]) {
      expect(noBuild, bad).not.toContain(bad);
    }
    const space = readFileSync(new URL("./skimmerSpace.ts", import.meta.url), "utf8") as string;
    const draw = space.slice(space.indexOf("export function drawGalaxy"));
    for (const bad of ["shadowBlur", "filter", "Gradient", "createPattern", "drawImage", "new "]) expect(draw, bad).not.toContain(bad);
  });
});

describe("no popups (v2 step 6, tech V7)", () => {
  it("no lag notice anywhere (owner 2026-12-13): the ping sits next to the framerate instead", async () => {
    // @ts-ignore: a Node builtin
    const { readFileSync } = await import("node:fs");
    const main = readFileSync(new URL("../main.ts", import.meta.url), "utf8") as string;
    expect(main).not.toMatch(/Lag: no updates|of lag|lagNotice|recoveryNotice|class: "lag/);
    expect(main).toMatch(/setPing\(meter\.ping\)/);
  });
  it("skimmer*.ts has no toast(, showTip(, Loadout, popover, shop or overlay card; text set with textContent", async () => {
    // @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
    const { readFileSync, readdirSync } = await import("node:fs");
    const dir = new URL("./", import.meta.url);
    const files = (readdirSync(dir) as string[]).filter((f) => /^skimmer.*\.ts$/.test(f) && !f.includes(".test."));
    expect(files).toContain("skimmer.ts");
    for (const f of files) {
      const src = readFileSync(new URL(f, dir), "utf8") as string;
      for (const bad of ["toast(", "showTip(", "Loadout", "popover", "new Shop(", "innerHTML", "c.hud.append", "hud.appendChild"]) {
        expect(src.includes(bad), `${f}: ${bad}`).toBe(false);
      }
    }
  });
  it("the bottom panel's height is the same with or without the selector's tiles (the HUD never resizes)", async () => {
    const { barLayout, BAR_H } = await import("./commandBarLogic");
    for (const w of [1024, 1280, 1920, 2560]) for (const n of [0, 2, 4]) expect(barLayout(n, w).height).toBe(BAR_H);
  });
  it("WASD are never hotkeys: Q selects (no camera key: owner rule 22)", async () => {
    const { SELECT_KEY } = await import("./skimmerLogic");
    expect(SELECT_KEY).toBe("q");
    expect("wasd").not.toContain(SELECT_KEY);
  });
});
