// CTO review 2026-12-28: with fire held and the mouse flicked, your own laser was drawn one way and turned to the server's
// when its bolt arrived. Here the real client (its own timers and frames) plays against the server's laser rule on another
// clock. The rule below is a copy of skimmer.py's `_laser`; the recorded run in skimmerLasers.fixture.json is replayed on
// the real server by test_skimmer.py (test_held_fire_...), so the copy can't drift.
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync, writeFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { BoltTracker } from "./skimmerLogic";

vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./hud", () => ({
  Hud: class {
    cameraMode = "follow"; bar: any; notice = () => true;
    constructor(c: any) {
      const el = document.createElement("div"), left = document.createElement("div"), status = document.createElement("div");
      left.append(status); el.append(left); c.hud.append(el); (status as any).parentElement = left;
      this.bar = { el, status, update() {} };
    }
    setTiles() {} resources() {} scoreboard() {} select() {} fit() {} board() {} hold() {} goal() {} hint() {} message() {} clearMessage() {} cameraAvailable() {} showTip() {} destroy() {}
  },
}));

const TICK = 1000 / 30, T = 32, COLS = 60, ROWS = 60, X = 960, Y = 960;
const grid = Array.from({ length: ROWS }, (_, y) => (y % (ROWS - 1) ? "#" + ".".repeat(COLS - 2) + "#" : "#".repeat(COLS)));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const deg = (a: number) => (Math.abs(wrap(a)) * 180) / Math.PI;

/** skimmer.py: `command` (fire, aa, marks) and `_tick_skiff` / `_laser`. `old`: the server before the marks. */
class Server {
  tick = 0; cd = 0; mana = 100; fire = false; aa = 0; seq = 0; click: { aa: number; seq: number } | null = null;
  n1: number | null = null; more = false; marks: { aa: number; seq: number; tick: number }[] = []; wait = 0; owed = false;
  bolts: { id: number; x: number; y: number; vx: number; vy: number; q: number; life: number }[] = [];
  shots: [number, number, number][] = [];
  constructor(readonly old: boolean) {}
  command(m: any) {
    const held = this.fire;
    this.fire = !!m.fire; if (m.aa !== undefined) this.aa = m.aa; this.seq = m.seq;
    if (this.old) return;
    const was = this.n1; this.n1 = m.n1 ?? null; this.more = !!m.more;
    const mark = was !== null && this.n1 !== null && this.n1 > was;
    if (!this.fire) { this.click = this.marks.at(-1) ?? this.click; this.marks = []; return; }
    if (!mark) { if (!held) this.click = { aa: this.aa, seq: this.n1 === null ? m.seq : 0 }; return; }
    if (this.owed) this.owed = false;
    else { this.marks.push({ aa: m.aa, seq: m.seq, tick: this.tick }); if (this.marks.length > 2) this.marks.shift(); }
  }
  step() {
    this.tick++;
    this.cd = Math.max(0, this.cd - 1 / 30); this.mana = Math.min(100, this.mana + 25 / 30);
    for (const b of this.bolts) { b.x += b.vx / 30; b.y += b.vy / 30; b.life -= 1 / 30; }
    this.bolts = this.bolts.filter((b) => b.life > 0);
    if (this.cd > 0) return;
    this.owed = false;
    if (!this.fire && !this.click) { this.wait = 0; return; }
    while (this.marks.length && this.tick - this.marks[0].tick > 8) this.marks.shift();
    if (this.mana < 10) { this.click = null; return; }
    const mk = this.marks.shift();
    if (!mk && this.more && this.wait < 3) { this.wait++; return; }
    const at = mk ?? (this.fire ? null : this.click), a = at ? at.aa : this.aa, q = at ? at.seq : this.n1 === null ? this.seq : 0;
    this.click = null;
    this.cd = 0.2 - (mk && this.wait ? this.wait / 30 - 1e-9 : 0); this.mana -= 10;
    this.owed = q === 0 && this.n1 !== null; this.wait = 0;
    this.shots.push([this.tick, Math.round(wrap(a) * 1e4) / 1e4, q]);
    this.bolts.push({ id: 100 + this.shots.length, x: X + 14 * Math.cos(a), y: Y + 14 * Math.sin(a), vx: 400 * Math.cos(a), vy: 400 * Math.sin(a), q, life: 0.88 });
  }
  view() {
    const b = this.bolts.map((o) => [o.id, Math.round(o.x), Math.round(o.y), Math.round(o.vx), Math.round(o.vy), 0, o.q]);
    return { t: 600, score: [0, 0], s: [{ id: "me", tm: 0, x: X, y: Y, vx: 0, vy: 0, hd: 0, hp: 100 }], b, r: [], w: [], g: [], d: [], ob: undefined,
      fl: [0, 1].map((t) => ({ tm: t, st: "home", x: 80, y: 80, w: 0 })), board: [{ id: "me", n: "me", tm: 0, k: 0, d: 0, c: 0 }], ev: [], bv: 1,
      me: { id: "me", tm: 0, alive: true, rs: 0, hp: 100, mana: Math.floor(this.mana), k: 0, d: 0, c: 0, fl: -1, seq: this.seq, vx: 0, vy: 0, x: X, y: Y, base: false, sh: 0, sp: "", ch: [], rf: [] } };
  }
}

let dom: MiniDom, client: any, sent: any[], onSend: (m: any) => void;
const ctx = (): any => new Proxy({}, {
  get: (t: any, k) => (k in t ? t[k] : k === "createLinearGradient" || k === "createRadialGradient" ? () => ({ addColorStop() {} }) : () => {}),
  set: (t: any, k, v) => { t[k] = v; return true; },
});
let tracker: BoltTracker | null = null;
beforeEach(async () => {
  dom = miniDom();
  dom.document.createElement = ((tag: string) => { const e: any = new (dom.canvas.constructor as any)(tag.toUpperCase()); e.getContext = () => ctx(); return e; }) as any;
  vi.stubGlobal("document", dom.document); vi.stubGlobal("window", dom.window);
  vi.useFakeTimers();
  vi.spyOn(performance, "now").mockImplementation(() => Date.now() - 1.7e12); vi.setSystemTime(1.7e12);
  const sync = BoltTracker.prototype.sync;
  vi.spyOn(BoltTracker.prototype, "sync").mockImplementation(function (this: BoltTracker, ...a: any[]) { tracker = this; return (sync as any).apply(this, a); });
  sent = []; onSend = () => {};
  const skimmer = (await import("./skimmer")).default;
  client = skimmer({ canvas: dom.canvas, g2: ctx(), hud: dom.hud, send: (m: any) => { sent.push(m); onSend(m); }, meId: "me", role: "player", toast: () => {} } as any);
});
afterEach(() => { client.destroy(); vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); });

interface Opts { rtt: number; phase?: number; old?: boolean; jitter?: number; lose?: number; bursts?: number; burst?: number; rest?: number }
/** Fire held for `burst` ms, `rest` ms between, the mouse flicked 120 degrees in 80 ms every 330 ms. */
function play(o: Opts) {
  const { rtt, phase = 0, old = false, jitter = 0, lose = 0, bursts = 10, burst = 1500, rest = 2500 } = o;
  const srv = new Server(old), up: { at: number; m: any }[] = [], down: { at: number; v: any }[] = [], packets: [number, any][] = [];
  tracker?.clear(); // the lasers of the run before
  let seed = 11, upAt = 0, downAt = 0, n = 0, wild = 0, worst = 0, drawn = 0, held = false, fed = false;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  onSend = (m) => {
    if (lose && ++n % lose === 0) return;
    upAt = Math.max(upAt, performance.now() + rtt / 2 + rnd() * jitter); up.push({ at: upAt, m: JSON.parse(JSON.stringify(m)) });
  };
  const seen = new Map<any, { a: number; turned: boolean }>();
  const mouse = (t: number, type: string, button = -1) => {
    const k = Math.floor(t / 330), f = Math.min(1, (t - k * 330) / 80), a0 = ((k % 2) * 2 * Math.PI) / 3, a1 = (((k + 1) % 2) * 2 * Math.PI) / 3;
    const a = a0 + (a1 - a0) * f + 0.4;
    dom.dispatch(dom.canvas, type, { button, buttons: held ? 1 : 0, clientX: 640 + 200 * Math.cos(a), clientY: 360 + 200 * Math.sin(a) });
  };
  const stat = { arena: "Test", tile: T, grid, w: COLS * T, h: ROWS * T, stands: [[80, 80], [1800, 1800]], base_zone: 6, capture_r: 48, teams: ["Red", "Green"],
    mana_max: 100, bolt_mana: 10, bolt_cd: 0.2, bolt_speed: 400, hp: 100, respawn: 5, causes: {}, special_ids: [], specials: {}, ...(old ? {} : { shot_marks: 1 }) };
  const t0 = performance.now(), end = 600 + bursts * (burst + rest);
  for (let ms = 1; ms <= end; ms++) {
    vi.advanceTimersByTime(1); // the page's own timers
    const now = performance.now(), t = now - t0, in_ = (t - 600) % (burst + rest);
    if (ms % 8 === 0) mouse(t, "pointermove");
    const want = t >= 600 && in_ < burst;
    if (want !== held) { held = want; mouse(t, want ? "pointerdown" : "pointerup", 0); }
    while (srv.tick * TICK + phase <= t) {
      const at = srv.tick * TICK + phase;
      while (up.length && up[0].at - t0 <= at) { const { m } = up.shift()!; srv.command(m); packets.push([srv.tick, m]); }
      srv.step();
      if (srv.tick % 2) { downAt = Math.max(downAt, t0 + at + rtt / 2 + rnd() * jitter); down.push({ at: downAt, v: srv.view() }); }
    }
    while (down.length && down[0].at <= now) { client.state(down.shift()!.v, [], fed ? undefined : stat, now); fed = true; }
    if (ms % 50 !== 0 && ms % 50 !== 17 && ms % 50 !== 33) continue; // 60 frames a second
    client.frame(now);
    const list = tracker?.list.filter((b) => b.mine) ?? [];
    for (const k of seen.keys()) if (!list.includes(k)) seen.delete(k);
    for (const b of list) {
      const a = Math.atan2(b.dy, b.dx), s = seen.get(b);
      if (!s) { seen.set(b, { a, turned: false }); if (t >= 600) drawn++; continue; } // (before: what was still flying from the run before)
      worst = Math.max(worst, deg(a - s.a));
      if (deg(a - s.a) > 20 && !s.turned) { s.turned = true; wild++; }
    }
  }
  return { wild, worst, drawn, shots: srv.shots, packets };
}
/** The most shots a held button gives in one burst: one every 7 ticks. */
const most = (ms: number) => Math.floor(ms / (7 * TICK)) + 1;

describe("a click is a laser, however short (playtest 2026-12-29: 3 to 9 of 24 clicks of 8 ms fired)", () => {
  for (const hold of [2, 8, 18, 33, 80]) it(`${hold} ms: every click fires once and is drawn once`, () => {
    let shots = 0, drawn = 0, clicks = 0;
    for (const rtt of [0, 100, 180]) for (const phase of [0, 13, 26]) {
      const r = play({ rtt, phase, bursts: 24, burst: hold, rest: 413 - hold });
      shots += r.shots.length; drawn += r.drawn; clicks += 24;
      expect.soft(r.wild).toBe(0);
    }
    console.log(`clicks of ${hold} ms: ${shots} shots, ${drawn} drawn of ${clicks}`);
    expect(shots).toBe(clicks);
    expect(drawn).toBe(clicks);
  });
  it("faster than the laser: the click waits for the next one due, one at most, never above the normal rate", () => {
    for (const rtt of [0, 100, 180]) {
      const r = play({ rtt, bursts: 30, burst: 15, rest: 105 }); // 3.6 s of a click every 120 ms: 16 lasers' time
      const gaps = r.shots.slice(1).map((s, i) => s[0] - r.shots[i][0]);
      console.log(`a click every 120 ms, ${rtt} ms: ${r.shots.length} shots, ${r.drawn} drawn`);
      expect.soft(Math.min(...gaps)).toBeGreaterThanOrEqual(6); // (7, or 6 after a mark that was waited for)
      expect.soft((r.shots.at(-1)![0] - r.shots[0][0]) / gaps.length).toBeGreaterThanOrEqual(7);
      expect.soft(r.shots.length).toBeGreaterThanOrEqual(13);
      expect.soft(Math.abs(r.drawn - r.shots.length)).toBeLessThanOrEqual(1);
    }
  });
});

describe("held fire and a flicking mouse: your laser keeps the way it was drawn", () => {
  for (const rtt of [40, 100, 180]) for (const [name, o] of [["", {}], [", 0-30 ms jitter", { jitter: 30 }]] as const) it(`${rtt} ms${name}: none of 60+ turns`, () => {
    for (const phase of [0, 13, 26]) {
      const r = play({ rtt, phase, ...o });
      console.log(`held fire ${rtt} ms${name}, phase ${phase}: ${r.wild} of ${r.shots.length} turned over 20 degrees, worst ${r.worst.toFixed(0)}; drawn ${r.drawn}`);
      expect.soft(r.wild).toBe(0);
      expect.soft(r.shots.length).toBeGreaterThanOrEqual(10 * (most(1500) - 1)); // the rate as before ...
      expect.soft(r.shots.length).toBeLessThanOrEqual(10 * most(1500)); // ... and never more
      expect.soft(Math.abs(r.drawn - r.shots.length)).toBeLessThanOrEqual(2); // one drawn laser a shot
    }
  });
  it("held until the energy is gone and on: no turns, and as many shots as the energy pays for", () => {
    for (const rtt of [40, 100, 180]) {
      const r = play({ rtt, bursts: 1, burst: 20000, rest: 500 });
      console.log(`20 s held, ${rtt} ms: ${r.wild} of ${r.shots.length} turned, drawn ${r.drawn}`);
      expect.soft(r.wild).toBe(0);
      expect.soft(r.shots.length).toBeGreaterThanOrEqual(57); // 100 + 20 s x 25 = 600 energy
      expect.soft(r.shots.length).toBeLessThanOrEqual(60);
    }
  });
  it("every 9th packet lost: no turns, never more shots", () => {
    for (const rtt of [40, 100, 180]) {
      const r = play({ rtt, lose: 9 });
      console.log(`lossy, ${rtt} ms: ${r.wild} of ${r.shots.length} turned, drawn ${r.drawn}`);
      expect.soft(r.wild).toBe(0);
      expect.soft(r.shots.length).toBeGreaterThanOrEqual(55);
      expect.soft(r.shots.length).toBeLessThanOrEqual(70);
    }
  });
  it("this page on a server without marks: it still fires, one laser a shot", () => {
    const r = play({ rtt: 100, old: true });
    console.log(`old server: ${r.wild} of ${r.shots.length} turned, drawn ${r.drawn}`);
    expect(r.shots.length).toBeGreaterThanOrEqual(60);
    expect(Math.abs(r.drawn - r.shots.length)).toBeLessThanOrEqual(3);
  });
  for (const [key, o] of [["held", { bursts: 3, lose: 9 }], ["clicks", { bursts: 30, burst: 15, rest: 185 }]] as const) it(`the recorded run (${key}) is what the page sends and the rule fires (skimmerLasers.fixture.json, replayed on the real server)`, () => {
    const r = play({ rtt: 100, phase: 13, jitter: 30, ...o });
    const f = { packets: r.packets.map(([k, m]) => [k, { fire: m.fire, seq: m.seq, n1: m.n1, more: m.more, ...(m.aa !== undefined && { aa: Math.round(m.aa * 1e4) / 1e4 }) }]), shots: r.shots };
    const path = "src/games/skimmerLasers.fixture.json", env = (globalThis as any).process.env;
    const all = JSON.parse(readFileSync(path, "utf8"));
    if (env.WRITE_FIXTURE) { delete all.packets; delete all.shots; all[key] = f; writeFileSync(path, JSON.stringify(all) + "\n"); }
    expect(f).toEqual(all[key]);
  });
});
