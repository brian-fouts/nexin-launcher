// Skimmer Skirmish Switches mode (open-work 2026-12-14 step 7; brief "Step 7 brief: Switches mode", Done 7). Play area
// stays clear (owner 2026-12-13): claim, countdown and stop messages land in the HUD's message line (.hud-msg inside
// .hud-top), nothing is written over the map canvas, and the countdown is one keyed line updated in place once a second.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { MessageQueue } from "./hudLogic";
import { HOLD_KEY, MSG_CHARS, SLIT_NOTE, killLine, holdLine, switchClaimLine, switchScoreText } from "./skimmerLogic";
import { indexArena } from "./skimmerArt/atlas";

vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./modelLayer", () => ({ ModelLayer: class { dispose() {} } }));

const TEAMS = ["Red", "Green"];

const BOT_NAMES = ["Ann", "Bram", "Cora", "Dain", "Edda", "Finn", "Greta", "Hugo", "Ilse", "Joss", "Kira", "Lars"]; // skimmer.py

describe("Switches message lines", () => {
  it("kill feed: short arrow format, no (bot) suffix, long names cut with an ellipsis", () => {
    expect(killLine("Ann (bot)", "Hugo (bot)", "ricochet")).toBe("Ann → Hugo (bounce)");
    expect(killLine(null, "Hugo", "seeker")).toBe("Hugo destroyed (missile)");
    const long = killLine("Maximilian_the_Great", "Bartholomew99", "ricochet");
    expect(long.length).toBeLessThanOrEqual(MSG_CHARS);
    expect(long).toMatch(/^Maxi.*… → Bart.*… \(bounce\)$/);
  });

  it("claims: your team's is good news, theirs a warning; a retake that stops a countdown says so", () => {
    expect(switchClaimLine({ tm: 1, nm: "north" }, TEAMS, 1)).toEqual({ text: "Green took N", kind: "good" });
    expect(switchClaimLine({ tm: 1, nm: "north" }, TEAMS, 0).kind).toBe("warn");
    expect(switchClaimLine({ tm: 1, nm: "south-west", stop: true }, TEAMS, null))
      .toEqual({ text: "Green retook SW: halted", kind: "normal" });
  });

  it("countdown: brass for the holders, rust with what to do for the others; whole seconds rounded up", () => {
    expect(holdLine([0, 22.1], TEAMS, 0, 3)).toEqual({ text: "We hold 3/3: win in 23 s", kind: "good" });
    expect(holdLine([0, 22.1], TEAMS, 1, 3)).toEqual({ text: "Red 3/3: retake, 23 s", kind: "warn" });
    expect(holdLine([1, 23], TEAMS, null, 3).text).toBe("Green 3/3: wins in 23 s");
    expect(holdLine([1, 0], TEAMS, 1, 3).text).toBe("We hold 3/3: win in 0 s");
    expect(switchScoreText([2, 1], TEAMS)).toBe("Red 2  ·  Green 1 switches");
  });

  it("every variant fits the 200 px .hud-msg minimum (a 1280 px window) (char budget; no '...' cut-off)", () => {
    // .hud-msg: clamp(200px, 100vw - 1080px, 380px): never under 200 px; 10 px padding a side, 13 px serif ~7.3 px/char
    expect(Math.floor((200 - 20) / 7.3)).toBeGreaterThanOrEqual(MSG_CHARS);
    const teams = ["Yellow", "Green", "Red"]; // the longest team names first
    const names = ["north", "south", "north-east", "north-west", "south-east", "south-west", "east", "west"];
    const lines: string[] = [SLIT_NOTE];
    for (const by of [null, ...BOT_NAMES.map((n) => `${n} (bot)`)]) for (const v of BOT_NAMES)
      for (const w of ["bolt", "ricochet", "seeker", "grenade"]) lines.push(killLine(by, `${v} (bot)`, w));
    lines.push(killLine("Maximilian_the_Great", "Bartholomew99", "ricochet"));
    for (const tm of [0, 1, 2]) for (const me of [null, tm, (tm + 1) % 3]) {
      for (const nm of [...names, undefined]) for (const stop of [false, true]) lines.push(switchClaimLine({ tm, nm, stop }, teams, me).text);
      for (const t of [30, 23, 9.5, 0]) lines.push(holdLine([tm, t], teams, me, 3).text);
    }
    const longest = lines.reduce((a, b) => (b.length > a.length ? b : a));
    expect(longest.length, longest).toBeLessThanOrEqual(MSG_CHARS);
  });

  it("a top (countdown) line outranks the queue, never ages out, updates in place and leaves only when cleared", () => {
    const q = new MessageQueue();
    q.post("a kill");
    q.post("another kill");
    q.post("We hold 3/3: win in 23 s", "good", HOLD_KEY, true);
    expect(q.current?.text).toBe("We hold 3/3: win in 23 s");
    expect(q.pending.map((m) => m.text)).toEqual(["a kill", "another kill"]);
    let t = 0;
    for (let i = 0; i < 300; i++) q.tick((t += 50)); // 15 s of frames
    expect(q.current?.key).toBe(HOLD_KEY);
    const v = q.version;
    q.post("We hold 3/3: win in 23 s", "good", HOLD_KEY, true);
    expect(q.version).toBe(v); // same text: no change, no DOM write
    q.post("We hold 3/3: win in 22 s", "good", HOLD_KEY, true);
    expect(q.version).toBe(v + 1);
    q.post("Green took N");
    expect(q.current?.key).toBe(HOLD_KEY);
    q.clear(HOLD_KEY);
    expect(q.current?.text).toBe("a kill");
  });
});

describe("Switches beacons: one per server switch", () => {
  it("a `**` pair on the mirror line is ONE switch between its tiles, in the server's order", () => {
    const grid = ["~~~~~~~~", "~..**..~", "~*....*~", "~~~~~~~~"];
    const ix = indexArena({ grid, tile: 32, stands: [], neutral: null, capture_r: 48 } as any);
    // half-tile units: (4, 1.5) tiles, then (1.5, 2.5) and (6.5, 2.5)
    expect(Array.from(ix.switches)).toEqual([8, 3, 3, 5, 13, 5]);
  });
});

describe("Switches in the HUD, not over the map (real Hud)", () => {
  let dom: MiniDom, client: any, fillTexts: string[], clock = 1000;
  const ctx = (): any => new Proxy({}, {
    get: (t: any, k) => (k in t ? t[k] : k === "fillText" || k === "strokeText" ? (s: string) => fillTexts.push(String(s))
      : k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} })
        : k === "measureText" ? () => ({ width: 10 }) : () => {}),
    set: (t: any, k, v) => { t[k] = v; return true; },
  });
  const grid = ["##########", "#s..*...t#", "#1......2#", "##########"];
  const stat = { arena: "Test", tile: 32, grid, w: 320, h: 128, stands: [[48, 80], [272, 80]], base_zone: 6, capture_r: 48,
    teams: TEAMS, mana_max: 100, bolt_mana: 10, hp: 100, respawn: 5, mode: "switches", hold_t: 23,
    obelisks: [[144, 48], [48, 48], [272, 48]], causes: { bolt: { name: "laser", counter: "Strafe" } }, special_ids: [], specials: {} };
  const me = { id: "me", tm: 1, alive: true, rs: 0, hp: 80, mana: 60, k: 0, d: 0, c: 0, fl: -1, seq: 1, vx: 0, vy: 0, x: 60,
    y: 60, base: false, sh: 0, sp: "ricochet", ch: [], rf: [] };
  const view = (extra: any = {}, ev: any[] = []) => ({ t: 590, score: [0, 0], s: [{ id: "me", tm: 1, x: 60, y: 60, vx: 0, vy: 0, hd: 0, a: 0, hp: 80 }],
    b: [], fl: [], d: [], ob: [[-1, -1, 0], [-1, -1, 0], [-1, -1, 0]], board: [{ id: "me", n: "Me", tm: 1, k: 0, d: 0, c: 0, bot: false }], ev, bv: 1, me, ...extra });
  const shown = () => dom.hud.all("hud-msg-line").filter((d: any) => d.classList.contains("on")).map((d: any) => d.title);
  const top = () => dom.hud.all("hud-top")[0];

  beforeEach(async () => {
    dom = miniDom();
    fillTexts = [];
    const mk = dom.document.createElement;
    dom.document.createElement = ((tag: string) => { const e: any = mk(tag); e.getContext = () => ctx(); return e; }) as any;
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined }));
    clock = 1000;
    vi.stubGlobal("performance", { now: () => clock });
    (dom.hud.style as any).removeProperty = function (this: any, k: string) { delete this[k]; };
    const skimmer = (await import("./skimmer")).default;
    client = skimmer({ canvas: dom.canvas, g2: ctx(), hud: dom.hud, send: () => {}, meId: "me", role: "player", toast: () => {} } as any);
  });
  afterEach(() => { client.destroy(); vi.unstubAllGlobals(); });

  it("claim, countdown and stop land in .hud-msg inside .hud-top; nothing over the map; one DOM write a second", () => {
    const stageKids = dom.stage.children.length;
    client.state(view({}, [{ k: "obelisk", tm: 1, nm: "north", stop: false }]), [], stat, 1000);
    client.frame(1000);
    expect(shown()).toEqual(["Green took N"]);
    const msg = dom.hud.all("hud-msg")[0];
    let inTop = false; for (let p: any = msg; p; p = p.parent) if (p === top()) inTop = true;
    expect(inTop).toBe(true);
    // the goal plaque names the rule
    expect(dom.hud.all("hud-goal")[0].title).toBe("Hold all 3 switches for 23 s");
    // the countdown: 3 s of views at 15 Hz, the text changes once a second -> one line write per second
    const lines = dom.hud.all("hud-msg-line");
    let writes = 0;
    for (const l of lines) { const rc = l.replaceChildren.bind(l); l.replaceChildren = (...els: any[]) => { writes++; rc(...els); }; }
    for (let i = 0; i < 45; i++) {
      client.state(view({ ht: [0, 23 - i / 15], score: [1, 0] }), [], undefined, 1000 + i * 66);
      client.frame(1000 + i * 66);
    }
    expect(shown()).toEqual(["Red 3/3: retake, 21 s"]);
    expect(writes).toBe(3); // 23 s, 22 s, 21 s
    // the retake: the countdown goes, the stop line shows
    client.state(view({}, [{ k: "obelisk", tm: 1, nm: "north", stop: true }]), [], undefined, 5000);
    client.frame(5000);
    expect(shown()).not.toContain("Red 3/3: retake, 21 s"); // the countdown left the line at once
    const seen = new Set<string>();
    for (let f = 0; f < 200; f++) { clock += 50; client.frame(clock); shown().forEach((t: string) => seen.add(t)); }
    expect(seen.has("Green retook N: halted")).toBe(true); // queued lines read in turn
    expect(dom.stage.children.length).toBe(stageKids); // no overlay added to the stage
    expect(fillTexts.filter((t) => /switch|hold|Countdown/i.test(t))).toEqual([]); // nothing written over the map
  });

  it("step 8: your death through a firing slit says so on .hud-msg, never over the map", () => {
    const stageKids = dom.stage.children.length;
    client.state(view({}, [{ k: "kill", v: "Me", vt: 1, vid: "me", by: "Ann", bt: 0, kid: "a", w: "bolt", sl: 1 }]), [], stat, 1000);
    const seen = new Set<string>();
    for (let f = 0; f < 200; f++) { clock += 50; client.frame(clock); shown().forEach((t: string) => seen.add(t)); }
    expect(seen.has(SLIT_NOTE)).toBe(true);
    expect(dom.stage.children.length).toBe(stageKids);
    expect(fillTexts.filter((t) => /slit|grenade/i.test(t))).toEqual([]);
  });

  // verifier fix round 1: claim all 3 -> countdown -> enemy retakes one. The HUD replayed claim lines from 19 s earlier
  // and showed "Countdown stopped" 5.4 s late. Now: claim lines are dropped when the countdown starts or stops, and the
  // stop line shows at once.
  it("retake: the stop line shows at once; no stale claim lines come back before or after it", () => {
    let first = true;
    const step = (v: any) => { client.state(v, [], first ? stat : undefined, clock); first = false; clock += 66; client.frame(clock); };
    const seen: string[] = [];
    const note = () => { for (const t of shown()) if (seen[seen.length - 1] !== t) seen.push(t); };
    // me: Green. Red takes south-west, south-east, then north (all 3): the countdown starts that same view
    step(view({}, [{ k: "obelisk", tm: 0, nm: "south-west", stop: false }])); note();
    step(view({}, [{ k: "obelisk", tm: 0, nm: "south-east", stop: false }])); note();
    step(view({ ht: [0, 23], score: [3, 0] }, [{ k: "obelisk", tm: 0, nm: "north", stop: false }])); note();
    expect(shown()).toEqual(["Red 3/3: retake, 23 s"]);
    for (let i = 1; i < 19 * 15; i++) { step(view({ ht: [0, 23 - i / 15], score: [3, 0] })); note(); }
    // Green retakes the south-east switch: the countdown goes and the stop line is on the line in the same view
    step(view({ score: [2, 1] }, [{ k: "obelisk", tm: 1, nm: "south-east", stop: true }]));
    expect(shown()).toEqual(["Green retook SE: halted"]);
    for (let i = 0; i < 15 * 15; i++) { step(view({ score: [2, 1] })); note(); }
    const stale = seen.filter((t) => /^Red took/.test(t));
    expect(stale.filter((t) => seen.indexOf(t) > seen.findIndex((x) => x.startsWith("Red 3/3")))).toEqual([]);
    expect(seen.filter((t) => t.endsWith(": halted"))).toEqual(["Green retook SE: halted"]);
    expect(seen[seen.length - 1]).not.toMatch(/^Red took|3\/3/);
  });
});

describe("MessageQueue: a 'now' line", () => {
  it("goes on the line at once, drops older lines with its key, then ages out like any other", () => {
    const q = new MessageQueue();
    q.post("Red took SW", "warn", "sw-claim");
    q.post("We hold 3/3: win in 5 s", "good", HOLD_KEY, true);
    q.post("a kill");
    q.post("Green retook N: halted", "warn", "sw-claim", "now");
    expect(q.current?.text).toBe("Green retook N: halted");
    q.clear(HOLD_KEY);
    expect(q.pending.map((m) => m.text)).toEqual(["a kill"]);
    let t = 0;
    for (let i = 0; i < 100; i++) q.tick((t += 50));
    expect(q.current?.text).toBe("a kill");
  });
});
