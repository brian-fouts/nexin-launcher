import { describe, expect, it } from "vitest";
import rules from "./nebulaRules.json";
import { thrustFor } from "./nebulaOptions";
import { Clock, fly, meetsArm, meetsCircle, Other, Own, Shots, TICK, Trigger, type Flight } from "./nebulaPredict";
import { diff, dist, norm } from "./nebulaWrap";

const SC = rules.classes.scout, G = rules.weapons.light;
const F: Flight = { thrust: SC.thrust, top: SC.top, friction: rules.friction };

interface Body { x: number; y: number; vx: number; vy: number; mx: number; my: number; aim: number; st: string; seq: number; at: number }
/** A small server with the real order of a tick, a line with `up` / `down` ms and views at 15 Hz. */
class World {
  t = 0; me: Body; foe: Body; shots: { id: number; x: number; y: number; a: number; seq: number; left: number; mine: boolean }[] = [];
  hits: { t: number; x: number; y: number; fx: number; fy: number }[] = [];
  fire = false; cd = 0; id = 0; foeFires = false;
  up: { at: number; m: any }[] = []; down: { at: number; v: any }[] = [];
  constructor(readonly lat: number, readonly jitter = 0) {
    this.me = { x: 1000, y: 1000, vx: 0, vy: 0, mx: 0, my: 0, aim: 0, st: "flying", seq: 0, at: 0 };
    this.foe = { x: 1300, y: 1000, vx: 0, vy: 0, mx: 0, my: 0, aim: 0, st: "flying", seq: 0, at: 0 };
  }
  private delay(k: number) { return this.lat + this.jitter * (0.5 + 0.5 * Math.sin(k * 12.9898)); }
  send(now: number, m: any) { this.up.push({ at: now + this.delay(now), m }); }
  tick(now: number) {
    while (this.up.length && this.up[0].at <= now) { const m = this.up.shift()!.m; Object.assign(this.me, { mx: m.mx, my: m.my, aim: m.aim, seq: m.seq, at: 0 }); this.fire = m.fire; }
    this.t += TICK; this.me.at++;
    const was = { x: this.foe.x, y: this.foe.y };
    for (const b of [this.me, this.foe]) {
      if (b.st === "docked") { if (!b.mx && !b.my) continue; b.st = "flying"; b.vx = F.top * Math.cos(b.aim); b.vy = F.top * Math.sin(b.aim); }
      else fly(b, b.mx, b.my, F.thrust, F.top, F.friction, TICK);
      b.x = norm(b.x + b.vx * TICK); b.y = norm(b.y + b.vy * TICK);
    }
    this.shots = this.shots.filter((s) => {
      const go = G.speed * TICK, dx = Math.cos(s.a) * go, dy = Math.sin(s.a) * go;
      const mx = diff(was.x, this.foe.x), my = diff(was.y, this.foe.y);
      const k = s.mine ? meetsCircle(s.x, s.y, dx - mx, dy - my, was.x, was.y, SC.r + G.r) : null;
      if (k !== null) { this.hits.push({ t: this.t - TICK + k * TICK, x: norm(s.x + dx * k), y: norm(s.y + dy * k), fx: norm(was.x + mx * k), fy: norm(was.y + my * k) }); return false; }
      s.x = norm(s.x + dx); s.y = norm(s.y + dy); s.left -= go; return s.left > 0;
    });
    this.cd -= TICK;
    if (this.fire && this.cd <= 1e-9) { this.cd = Math.max(this.cd, -TICK) + 1 / G.rate; this.shots.push({ id: ++this.id, x: this.me.x, y: this.me.y, a: this.me.aim, seq: this.me.seq, left: G.range, mine: true }); }
    this.cd = Math.max(this.cd, this.fire ? -TICK : 0);
  }
  view(now: number) {
    const r = (v: number) => Math.round(v * 10) / 10, f = this.foe;
    this.down.push({ at: now + this.delay(now * 1.7), v: { t: Math.round(this.t * 100) / 100,
      me: { st: this.me.st, x: this.me.x, y: this.me.y, vx: this.me.vx, vy: this.me.vy, th: F.thrust, top: F.top, life: 1, seq: this.me.seq, at: this.me.at },
      foe: [r(f.x), r(f.y), Math.round(f.vx), Math.round(f.vy), f.mx || f.my ? Math.round((Math.atan2(f.my, f.mx) * 180) / Math.PI) : null],
      shots: this.shots.map((s) => [s.id, "light", 0, r(s.x), r(s.y), Math.round(s.a * 1000) / 1000, G.speed, 0, s.seq]) } });
  }
}
/** The page: 60 frames a second, inputs every 50 ms. */
class Page {
  clock = new Clock(); own = new Own(this.clock); foe = new Other(); shots = new Shots(); gun = new Trigger();
  seq = 0; mx = 0; my = 0; aim = 0; held = false; hits: { now: number; s: number; x: number; y: number; fx: number; fy: number }[] = [];
  constructor(readonly w: World) {}
  send(now: number) { this.clock.input(++this.seq, this.mx, this.my, this.aim, now); this.w.send(now, { seq: this.seq, mx: this.mx, my: this.my, aim: this.aim, fire: this.held }); }
  /** The most any shot moved because a view came in (not because it flew). */
  jump = 0;
  frame(now: number) {
    const old = this.clock.at(now), was = new Map<number, [number, number]>();
    this.shots.step(old, () => null, () => {}); for (const s of this.shots.list) was.set(s.born, [s.px, s.py]);
    while (this.w.down.length && this.w.down[0].at <= now) {
      const v = this.w.down.shift()!.v, before = this.clock.at(now);
      this.clock.view(v.t, v.me.seq, v.me.at, now);
      const s = this.clock.at(now);
      this.own.view(v.me, null, v.t, before, s, F.friction);
      this.foe.view(v.foe[0], v.foe[1], v.foe[2], v.foe[3], v.foe[4], 1, v.t, before, s, F);
      this.shots.view(v.shots, v.t, s, () => G.range, () => false);
    }
    const s = this.clock.at(now);
    this.shots.step(s, () => null, () => {});
    if (now > 800) for (const o of this.shots.list) { const p = was.get(o.born); if (p && !o.done) this.jump = Math.max(this.jump, Math.hypot(diff(p[0], o.px), diff(p[1], o.py))); }
    const o = this.own.draw(s), f = this.foe.draw(s);
    if (o.on && this.gun.fires(s, this.held, this.own.flying, 1 / G.rate)) this.shots.fire(this.seq, "light", 0, o.x, o.y, norm(o.x + 18), norm(o.y + 5), this.aim, G.speed, G.range, s);
    this.shots.step(s, (_, x, y, dx, dy) => meetsCircle(x, y, dx, dy, f.x, f.y, SC.r + G.r), (_, x, y) => this.hits.push({ now, s, x, y, fx: f.x, fy: f.y }));
  }
}
function play(w: World, p: Page, seconds: number, each: (now: number) => void = () => {}) {
  let tick = 0;
  for (let k = 0; k < seconds * 240; k++) {
    const now = (k * 1000) / 240;
    if (now >= tick * 1000 * TICK) { w.tick(now); if (tick++ % 2 === 0) w.view(now); }
    if (k % 12 === 0) p.send(now);
    if (k % 4 === 0) { p.frame(now); each(now); }
  }
}

describe("one timeline (P1, P2)", () => {
  it("at 200 ms round trip a shot reaches a steady ship where the server has them both", () => {
    for (const jitter of [0, 20]) {
      const w = new World(100, jitter), p = new Page(w);
      Object.assign(w.foe, { x: 1250, y: 970, vx: 0, vy: 35 });
      p.held = true; p.aim = 0;
      play(w, p, 2.5);
      expect(w.hits.length).toBeGreaterThan(3);
      expect(Math.abs(p.hits.length - w.hits.length)).toBeLessThanOrEqual(3);
      for (const h of w.hits.slice(1, -1)) { // (the first and the last only graze it)
        const near = p.hits.reduce((a, b) => (Math.abs(b.s - h.t) < Math.abs(a.s - h.t) ? b : a));
        expect(Math.abs(near.s - h.t)).toBeLessThan(0.06);
        const f = { x: h.fx, y: norm(h.fy + w.foe.vy * (near.s - h.t)) };
        expect(dist(near.fx, near.fy, f.x, f.y)).toBeLessThanOrEqual(3);
      }
    }
  });
  it("a ship the server stopped talking about is carried on for 250 ms at most, then holds", () => {
    const o = new Other(); o.view(100, 100, 300, 0, null, 1, 10, 10, 10, F);
    const x = o.draw(10.25).x; expect(x).toBeCloseTo(100 + 74.2, 0); expect(o.draw(12).x).toBeCloseTo(x, 6);
  });
});

describe("your own ship (P3, P5)", () => {
  for (const [lat, jitter] of [[20, 0], [100, 0], [100, 30]]) it(`flies with your keys at ${2 * lat} ms (jitter ${jitter}), never jumping`, () => {
    const w = new World(lat, jitter), p = new Page(w);
    let lx = -1, ly = -1, worst = 0, gap = 0;
    play(w, p, 6, (now) => {
      const was = `${p.mx},${p.my}`, a = Math.floor(now / 700) % 4;
      [p.mx, p.my] = [[1, 0], [0, 1], [-1, 0], [0, 0]][a]; if (was !== `${p.mx},${p.my}`) p.send(now);
      const o = p.own.pos;
      if (lx >= 0 && now > 1000) { worst = Math.max(worst, Math.hypot(diff(lx, o.x), diff(ly, o.y))); gap = Math.max(gap, p.own.gap); }
      if (o.on) { lx = o.x; ly = o.y; }
    });
    expect(worst).toBeLessThan((F.top / 60) * 1.8); // about one frame of flight, corrections included
    expect(gap).toBeLessThan(12);
  });
  for (const [lat, jitter] of [[20, 0], [100, 0], [100, 30]]) it(`steered with the nose, W held and the mouse going round: never jumps at ${2 * lat} ms (jitter ${jitter})`, () => {
    const w = new World(lat, jitter), p = new Page(w), push = { x: 0, y: 0 };
    let lx = -1, ly = -1, worst = 0, gap = 0;
    play(w, p, 6, (now) => { // the thrust turns with every aim that is sent (each 50 ms), as in nebula.ts
      p.aim = now / 500; thrustFor("ship", { x: 0, y: -1 }, p.aim, push); p.mx = push.x; p.my = push.y; const o = p.own.pos;
      if (lx >= 0 && now > 1000) { worst = Math.max(worst, Math.hypot(diff(lx, o.x), diff(ly, o.y))); gap = Math.max(gap, p.own.gap); }
      if (o.on) { lx = o.x; ly = o.y; }
    });
    expect(worst).toBeLessThan((F.top / 60) * 1.8); expect(gap).toBeLessThan(12); // the same limits as keys on the screen's axes
  });
  it("answers a key at once, before any view says so", () => {
    const w = new World(150), p = new Page(w); play(w, p, 1.5);
    const x = p.own.pos.x, now = 1500; p.mx = 1; p.send(now);
    for (let k = 1; k < 7; k++) p.frame(now + k * 16.7);
    expect(diff(x, p.own.pos.x)).toBeGreaterThan(0.8);
  });
  it("shows the launch at once, at full speed where you aim", () => {
    const w = new World(100), p = new Page(w); w.me.st = "docked"; play(w, p, 1);
    const x = p.own.pos.x; expect(p.own.flying).toBe(false);
    p.mx = 1; p.aim = 0; p.send(1000); for (let k = 0; k < 7; k++) p.frame(1000 + k * 16.7);
    expect(p.own.flying).toBe(true); expect(p.own.pos.vx).toBeCloseTo(F.top, -1);
    expect(diff(x, p.own.pos.x)).toBeGreaterThan(15);
  });
});

describe("corrections (P5, P6)", () => {
  const at = (o: Other, x: number, life: number, t: number) => o.view(x, 0, 0, 0, null, life, t, t, t, F);
  it("fades a small gap, shows a big one or a new life where it is", () => {
    const o = new Other(); at(o, 100, 1, 1); at(o, 200, 1, 2);
    expect(o.pos.x).toBeCloseTo(100, 6); expect(o.draw(2.05).x).toBeCloseTo(150, 0); expect(o.draw(2.11).x).toBe(200);
    at(o, 400, 1, 3); expect(o.pos.x).toBe(400);
    at(o, 420, 2, 4); expect(o.pos.x).toBe(420);
    o.drop(); at(o, 430, 2, 5); expect(o.pos.x).toBe(430); // it left the view: nothing to slide from
  });
});

describe("the seam (P8)", () => {
  it("nothing moves more than a frame of flight when it is crossed", () => {
    const w = new World(60), p = new Page(w); Object.assign(w.me, { x: 5700, y: 5800 }); Object.assign(w.foe, { x: 5900, y: 5990, vx: 200, vy: 60 });
    p.mx = Math.SQRT1_2; p.my = Math.SQRT1_2; p.held = true; p.aim = 0.4;
    const last = new Map<object, [number, number]>(); let crossed = false, worst = 0;
    play(w, p, 4, () => {
      for (const o of [p.own.pos, p.foe.pos, ...p.shots.list.filter((s) => !s.done)] as any[]) {
        const x = o.px ?? o.x, y = o.py ?? o.y, was = last.get(o);
        if (was && (o.px === undefined || o.born < p.clock.at(0) + 1e9)) { if (Math.abs(was[0] - x) > 3000) crossed = true; if (o.px === undefined) worst = Math.max(worst, Math.hypot(diff(was[0], x), diff(was[1], y))); }
        if (o.on !== false) last.set(o, [x, y]);
      }
    });
    expect(crossed).toBe(true); expect(worst).toBeLessThan((F.top / 60) * 1.8);
  });
});

describe("your shots (P9)", () => {
  it("leave the drawn muzzle at once and become the server's without a jump", () => {
    const w = new World(100, 20), p = new Page(w); w.foe.x = 4000;
    p.mx = 1; p.aim = 0.7; p.held = true;
    let adopted = 0, doubles = 0;
    play(w, p, 4, (now) => {
      if (now < 800) return;
      for (const s of p.shots.list) if (!s.done && s.id >= 0) adopted++;
      if (p.shots.list.filter((s) => !s.done).length > Math.ceil((G.range / G.speed) * G.rate) + 1) doubles++;
    });
    const jump = p.jump;
    expect(adopted).toBeGreaterThan(50); expect(jump).toBeLessThanOrEqual(4); expect(doubles).toBe(0);
  });
  it("one the server never fired goes away", () => {
    const s = new Shots(); s.fire(1, "light", 0, 0, 0, 0, 0, 0, 800, 2000, 1); s.view([], 1.7, 1.8, () => 420, () => false); expect(s.list.length).toBe(0);
  });
  it("the gun fires at its rate, and a click while it reloads still counts", () => {
    const g = new Trigger(); let n = 0; for (let s = 0; s < 2; s += 1 / 60) if (g.fires(s, true, true, 0.125)) n++;
    expect(n).toBeGreaterThanOrEqual(15); expect(n).toBeLessThanOrEqual(17);
    g.press(2.01); expect(g.fires(2.01, false, true, 0.125) || g.fires(2.13, false, true, 0.125)).toBe(true); expect(g.fires(2.4, false, true, 0.125)).toBe(false);
    g.press(3); expect(g.fires(3, false, false, 0.125)).toBe(false); // docked: nothing leaves the ring
  });
});

it("an arm stops a shot at its edge", () => {
  const a = Math.PI / 4, at = (u: number) => [Math.cos(a) * u, Math.sin(a) * u];
  const [x, y] = at(300); expect(meetsArm(x, y, -Math.cos(a) * 80, -Math.sin(a) * 80, a, 160, 217, 26)).toBeGreaterThan(0.6);
  expect(meetsArm(0, 300, 10, 0, a, 160, 217, 26)).toBeNull();
});
