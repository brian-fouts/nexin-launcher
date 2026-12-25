import { describe, expect, it } from "vitest";
import rules from "./nebulaRules.json";
import full from "./nebulaFullRules.json";
import { thrustFor } from "./nebulaOptions";
import { Clock, flight, flown, fly, meetsArm, meetsCircle, Other, Own, Shots, TICK, Trigger, type Flight } from "./nebulaPredict";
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
  constructor(readonly lat: number, readonly jitter = 0, readonly mine: Flight = F) {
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
      else { const f = b === this.me ? this.mine : F; fly(b, b.mx, b.my, f.thrust, f.top, f.friction, TICK); }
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
      me: { st: this.me.st, x: this.me.x, y: this.me.y, vx: this.me.vx, vy: this.me.vy, th: this.mine.thrust, top: this.mine.top, life: 1, seq: this.me.seq, at: this.me.at },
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
      this.shots.view(v.shots, v.t, s, () => G, () => false);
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
  const HULLS: [string, Flight][] = Object.entries(full.classes).flatMap(([id, c]) => [[id, { ...F, thrust: c.thrust, top: c.top }], [`${id} with the best engine`, { ...F, thrust: c.thrust * 1.6, top: c.top * 1.3 }]] as [string, Flight][]);
  for (const [hull, H] of HULLS) for (const [lat, jitter] of [[20, 0], [100, 0], [100, 30]]) it(`steered with the nose, W held and the mouse going round: a ${hull} never jumps at ${2 * lat} ms (jitter ${jitter})`, () => {
    const w = new World(lat, jitter, H), p = new Page(w), push = { x: 0, y: 0 };
    let lx = -1, ly = -1, worst = 0, gap = 0;
    play(w, p, 6, (now) => { // the thrust turns with every aim that is sent (each 50 ms), as in nebula.ts
      p.aim = now / 500; thrustFor("ship", { x: 0, y: -1 }, p.aim, push); p.mx = push.x; p.my = push.y; const o = p.own.pos;
      if (lx >= 0 && now > 1000) { worst = Math.max(worst, Math.hypot(diff(lx, o.x), diff(ly, o.y))); gap = Math.max(gap, p.own.gap); }
      if (o.on) { lx = o.x; ly = o.y; }
    });
    expect(worst).toBeLessThan((H.top / 60) * 1.8); expect(gap).toBeLessThan(12 * Math.max(1, H.thrust / F.thrust)); // the same limits as keys on the screen's axes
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
    const s = new Shots(); s.fire(1, "light", 0, 0, 0, 0, 0, 0, 800, 2000, 1); s.view([], 1.7, 1.8, () => G, () => false); expect(s.list.length).toBe(0);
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

describe("the big hulls' guns", () => {
  const W = full.weapons, open = () => null, none = () => false;
  it("a missile speeds up as on the server, and the time to a distance is the way back", () => {
    const m = W.missile; let v: number = m.speed, d = 0;
    for (let t = TICK; t < 1.3; t += TICK) { const f = Math.min(m.top, v + m.accel * TICK); d += ((v + f) / 2) * TICK; v = f; expect(Math.abs(flown(m.speed, m.accel, m.top, t) - d)).toBeLessThan(1); } // nebula.py _move_shot
    for (const px of [10, 300, 600, 900]) expect(flown(m.speed, m.accel, m.top, flight(m.speed, m.accel, m.top, px))).toBeCloseTo(px, 6);
    expect(flown(400, 700, 1000, -0.05)).toBeCloseTo(-20, 9); expect(flight(800, 0, 0, 400)).toBe(0.5);
  });
  it("your missile becomes the server's without a jump, however fast it is by then", () => {
    const s = new Shots(), m = W.missile; s.fire(1, "missile", 0, 1000, 1000, 1000, 1000, 0, m.speed, m.range, 10, m);
    s.step(10.4, open, () => {}); const at = s.list[0].px, id = s.list[0], t = 10.35, d = flown(m.speed, m.accel, m.top, t - 10.05);
    s.view([[7, "missile", 0, 1000 + d, 1000, 0, Math.round(m.speed + m.accel * 0.3), 0, 1]], t, 10.4, () => m, none);
    expect(s.list).toHaveLength(1); expect(s.list[0]).toBe(id); expect(id.id).toBe(7); expect(Math.abs(id.px - at)).toBeLessThan(2);
    s.step(10.7, open, () => {}); expect(Math.abs(id.px - 1000 - flown(m.speed, m.accel, m.top, 0.65))).toBeLessThan(4);
  });
  it("another gun's shot is never taken for yours", () => {
    const s = new Shots(); s.fire(1, "siege", 0, 0, 0, 0, 0, 0, 360, 300, 10, W.siege);
    s.view([[7, "light", 0, 5, 0, 0, 800, 0, 1]], 10.05, 10.1, () => G, none); expect(s.list).toHaveLength(2);
  });
  it("a shell bursts once, where you aimed; a slug at its range just ends", () => {
    const s = new Shots(), at: number[] = []; s.fire(1, "siege", 0, 1000, 1000, 1000, 1000, 0, W.siege.speed, 200, 10, W.siege); s.fire(2, "cannon", 0, 1000, 1000, 1000, 1000, 1, W.cannon.speed, 200, 10, W.cannon);
    for (let t = 10; t < 11.4; t += 1 / 60) s.step(t, open, () => { throw new Error("met nothing"); }, (o) => at.push(o.px));
    expect(at).toHaveLength(1); expect(at[0]).toBeCloseTo(1200, 6); expect(s.list).toHaveLength(0);
  });
  it("the server's blast ends your shell even when no view ever showed it, and nobody else's", () => {
    const s = new Shots(), a = s.fire(1, "siege", 0, 0, 0, 0, 0, 0, 360, 500, 10, W.siege), b = s.fire(1, "siege", 1, 0, 0, 0, 0, 0, 360, 500, 10, W.siege);
    s.burst("shock", 0, 10, 0, 10.1); expect(a.done).toBe(0); s.burst("siege", 0, 10, 0, 10.1); expect(a.done).toBe(10.1); expect(b.done).toBe(0);
  });
  it("a railgun's shot goes on through a ship and meets the next in the same frame, each once", () => {
    const s = new Shots(), hit: number[] = [], foes = [1060, 1020]; let who = -1;
    s.fire(1, "rail", 0, 1000, 1000, 1000, 1000, 0, W.rail.speed, W.rail.range, 10, W.rail);
    const meets = (o: any, x: number, y: number, dx: number, dy: number) => { let best: number | null = null; foes.forEach((fx, i) => { if (o.past & (1 << i)) return; const k = meetsCircle(x, y, dx, dy, fx, 1000, 20); if (k !== null && (best === null || k < best)) { best = k; who = i; } }); return best; };
    for (let t = 10; t < 10.2; t += 0.05) s.step(t, meets, (o) => { hit.push(who); o.past |= 1 << who; return true; });
    expect(hit).toEqual([1, 0]); expect(s.list[0].done).toBe(0);
  });
  it("a charge grows while you hold and leaves when you let go; a railgun only full", () => {
    const g = new Trigger(); g.press(5); expect(g.release(5, true, true, 1.2, false, 0.8)).toBeNull(); expect(g.charge(5.6, 1.2)).toBeCloseTo(0.5, 5); expect(g.charge(9, 1.2)).toBe(1);
    expect(g.release(5.6, false, true, 1.2, false, 0.8)).toBeCloseTo(0.5, 5); expect(g.charge(5.7, 1.2)).toBe(0);
    expect(g.release(5.8, true, true, 1.2, false, 0.8)).toBeNull(); expect(g.charge(6.2, 1.2)).toBe(0); // it reloads first
    g.release(6.5, true, true, 1.2, false, 0.8); expect(g.charge(7.1, 1.2)).toBeCloseTo(0.5, 5);
    const r = new Trigger(); r.press(1); r.release(1, true, true, 1, true, 0.5); expect(r.release(1.9, false, true, 1, true, 0.5)).toBeNull(); expect(r.charge(1.9, 1)).toBe(0); // let go too early: lost
    r.press(3); r.release(3, true, true, 1, true, 0.5); expect(r.release(4.3, false, true, 1, true, 0.5)).toBe(1); // full waits for you
  });
  it("a click alone fires the smallest charge, and a dock or a swap loses one", () => {
    const g = new Trigger(); g.press(5); expect(g.release(5.01, false, true, 1.2, false, 0.8)).toBe(0); expect(g.release(5.9, false, true, 1.2, false, 0.8)).toBeNull();
    g.release(7, true, true, 1.2, false, 0.8); g.swap(); expect(g.charge(8, 1.2)).toBe(0); g.release(8, true, true, 1.2, false, 0.8); g.release(8.5, true, false, 1.2, false, 0.8); expect(g.charge(8.6, 1.2)).toBe(0);
  });
  it("a beam burns while you hold, a mere click a moment, and never out of a dock", () => {
    const g = new Trigger(); expect(g.burns(1, true, true)).toBe(true); expect(g.burns(1.1, false, true)).toBe(false); g.press(2); expect(g.burns(2.03, false, true)).toBe(true); expect(g.burns(2.1, false, true)).toBe(false);
    expect(g.burns(3, true, false)).toBe(false); g.sync(4); expect(g.burns(3.9, true, true)).toBe(false); // another gun's reload still runs
    g.press(5); expect(g.clicked(5.1)).toBe(true); expect(g.clicked(5.1)).toBe(false);
  });
});
