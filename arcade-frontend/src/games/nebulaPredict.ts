// Nexin Nebula: one timeline for everything on screen (docs/tech/nexin-nebula.md P1-P10). Your ship is drawn where the
// server will have it when your newest key press gets there; every other ship and shot is stepped forward to that same
// moment, so a shot that reaches an enemy on your screen reaches it on the server. Everything here is reused, nothing is
// allocated per frame. Times: `now` in ms (the page's clock), the server's in seconds.
import { diff, hit, norm } from "./nebulaWrap";

export const TICK = 1 / 30;
/** Your ship replays at most this many ticks; the others are stepped at most this far, then hold still (P1, P3). */
export const MAX_REPLAY = 10, MAX_AHEAD = 0.25;
/** A correction up to SNAP px fades away (yours over OWN_FADE s, the others' over FADE s); past it the ship is just there. */
export const SNAP = 160, OWN_FADE = 0.15, FADE = 0.1;

export interface Body { x: number; y: number; vx: number; vy: number }

/** One tick of flight: nebula_math.fly. (mx, my): thrust, a unit vector or shorter; 0 = drifting. */
export function fly(b: Body, mx: number, my: number, thrust: number, top: number, friction: number, dt: number) {
  const keep = Math.exp(-friction * dt);
  if (mx === 0 && my === 0) { b.vx *= keep; b.vy *= keep; return; }
  const nx = b.vx + mx * thrust * dt, ny = b.vy + my * thrust * dt;
  const was = Math.hypot(b.vx, b.vy), v = Math.hypot(nx, ny), most = Math.max(top, was * keep);
  const k = v > most ? most / v : 1;
  b.vx = nx * k; b.vy = ny * k;
}
const move = (b: Body, dt: number) => { b.x = norm(b.x + b.vx * dt); b.y = norm(b.y + b.vy * dt); };

interface Input { seq: number; t: number; mx: number; my: number; aim: number }
const KEPT = 64;

/** Your inputs and the server time they reach it: `at` (ticks an input has been in use) ties the two clocks together. */
export class Clock {
  private ring: Input[] = Array.from({ length: KEPT }, () => ({ seq: -1, t: 0, mx: 0, my: 0, aim: 0 }));
  private head = -1;
  /** Server seconds minus page seconds, at the moment an input sent now would be used. */
  offset = 0;
  synced = false;
  private far = 0; private n = 0;

  input(seq: number, mx: number, my: number, aim: number, now: number) {
    this.head = (this.head + 1) % KEPT;
    const e = this.ring[this.head];
    e.seq = seq; e.t = now / 1000; e.mx = mx; e.my = my; e.aim = aim;
  }
  /** A view made at server time `t` that says your input `seq` has been in use for `at` ticks (nobody's ship: seq -1). */
  view(t: number, seq: number, at: number, now: number) {
    const e = this.of(seq), sample = e ? t - at * TICK - TICK / 2 - e.t : t - now / 1000;
    const gap = sample - this.offset;
    // one odd sample is jitter; the same large gap three times is a new round trip
    if (!this.synced || (Math.abs(gap) > 0.12 && ++this.far > 2)) { this.offset = sample; this.synced = true; this.far = 0; this.n = 1; return; }
    if (Math.abs(gap) <= 0.12) this.far = 0;
    this.offset += gap / Math.min(25, ++this.n); // the average, then a slow follow: a step here moves everything
  }
  /** The server time everything on screen is drawn at. */
  at(now: number) { return now / 1000 + this.offset; }
  private of(seq: number) { for (const e of this.ring) if (e.seq === seq && seq >= 0) return e; return null; }
  /** The input in use at server time `t`; never one older than the server already had (`from`). */
  used(t: number, from: number): Input | null {
    let best: Input | null = null;
    for (const e of this.ring) {
      if (e.seq < 0 || e.seq < from || (best && e.seq < best.seq)) continue;
      if (e.seq === from || e.t + this.offset <= t + 1e-6) best = e;
    }
    return best;
  }
  /** A new page or seat: the old numbers mean nothing. */
  clear() { for (const e of this.ring) e.seq = -1; this.synced = false; this.far = 0; }
}

export interface Flight { thrust: number; top: number; friction: number }
export interface Pose extends Body { on: boolean }

/** A ship drawn from the server's newest word about it, with corrections that fade. */
abstract class Drawn {
  readonly pos: Pose = { x: 0, y: 0, vx: 0, vy: 0, on: false };
  protected b: Body = { x: 0, y: 0, vx: 0, vy: 0 };
  protected t = 0;
  life = -1;
  private ox = 0; private oy = 0; private since = -1e9;
  protected abstract fade: number;
  /** Where the newest view says it is at server time `s` (into pos, without the fading correction). */
  protected abstract predict(s: number): void;

  /** Takes a new view in: `set` stores it; what is on screen stays put and then slides onto the new path. */
  protected take(life: number, before: number, after: number, set: () => void) {
    const known = this.pos.on && life === this.life;
    let x = 0, y = 0;
    if (known) { this.draw(before); x = this.pos.x; y = this.pos.y; }
    set();
    this.life = life;
    this.predict(after);
    this.ox = this.oy = 0;
    if (known) {
      const dx = diff(this.pos.x, x), dy = diff(this.pos.y, y);
      if (Math.hypot(dx, dy) <= SNAP) { this.ox = dx; this.oy = dy; this.since = after; }
    }
    this.pos.on = true;
    this.draw(after);
  }
  draw(s: number): Pose {
    this.predict(s);
    const k = 1 - (s - this.since) / this.fade;
    if (k > 0) { const j = Math.min(1, k); this.pos.x = norm(this.pos.x + this.ox * j); this.pos.y = norm(this.pos.y + this.oy * j); }
    return this.pos;
  }
  /** How far the last correction moved it (px, still to fade). */
  get gap() { return Math.hypot(this.ox, this.oy); }
  drop() { this.pos.on = false; this.life = -1; }
}

/** Another ship (P1, P5, P6): its last position, velocity and thrust, carried on by the shared flight formula. */
export class Other extends Drawn {
  protected fade = FADE;
  private mx = 0; private my = 0; private f: Flight = { thrust: 0, top: 0, friction: 0 };
  view(x: number, y: number, vx: number, vy: number, thrustDeg: number | null, life: number, t: number, before: number,
    after: number, f: Flight) {
    this.f = f;
    this.take(life, before, after, () => {
      this.b.x = x; this.b.y = y; this.b.vx = vx; this.b.vy = vy; this.t = t;
      const a = thrustDeg === null ? 0 : (thrustDeg * Math.PI) / 180;
      this.mx = thrustDeg === null ? 0 : Math.cos(a); this.my = thrustDeg === null ? 0 : Math.sin(a);
    });
  }
  protected predict(s: number) {
    const p = this.pos; p.x = this.b.x; p.y = this.b.y; p.vx = this.b.vx; p.vy = this.b.vy;
    let left = Math.max(0, Math.min(MAX_AHEAD, s - this.t));
    while (left > 1e-9) { const dt = Math.min(TICK, left); left -= dt; fly(p, this.mx, this.my, this.f.thrust, this.f.top, this.f.friction, dt); move(p, dt); }
  }
}

export interface MeRow { st: string; x: number; y: number; vx: number; vy: number; th: number; top: number; life: number; seq: number; at: number; auto?: number }

/** Your own ship (P3, P5): the server's state plus the inputs it hadn't used yet. */
export class Own extends Drawn {
  protected fade = OWN_FADE;
  private f: Flight = { thrust: 0, top: 0, friction: 0 };
  private st = "docked"; private seq = -1; private auto: number | null = null; private isAuto = false;
  /** What it is doing at the moment drawn: a launch shows at once. */
  flying = false;
  /** Thrust in inputs up to this one doesn't launch it: the key was down when the ship docked. */
  block = -1;
  constructor(private clock: Clock) { super(); }
  /** `auto`: the thrust direction (degrees) while a bot still flies it. */
  view(me: MeRow, auto: number | null, t: number, before: number, after: number, friction: number) {
    this.take(me.life, before, after, () => {
      const b = this.b; b.x = me.x; b.y = me.y; b.vx = me.vx; b.vy = me.vy; this.t = t;
      this.f.thrust = me.th; this.f.top = me.top; this.f.friction = friction;
      this.st = me.st; this.seq = me.seq; this.isAuto = !!me.auto; this.auto = auto;
    });
  }
  protected predict(s: number) {
    const p = this.pos, f = this.f; p.x = this.b.x; p.y = this.b.y; p.vx = this.b.vx; p.vy = this.b.vy;
    this.flying = this.st === "flying";
    if (this.st === "dead") return;
    let left = Math.max(0, Math.min(MAX_REPLAY * TICK, s - this.t));
    for (let k = 0; left > 1e-9; k++) {
      const dt = Math.min(TICK, left); left -= dt;
      let mx = 0, my = 0, aim = 0;
      if (this.isAuto) { if (this.auto !== null) { mx = Math.cos((this.auto * Math.PI) / 180); my = Math.sin((this.auto * Math.PI) / 180); } }
      else { const e = this.clock.used(this.t + k * TICK, this.seq); if (e && (this.flying || e.seq > this.block)) { mx = e.mx; my = e.my; aim = e.aim; } }
      if (!this.flying) {
        if (this.isAuto || (mx === 0 && my === 0)) continue;
        this.flying = true; p.vx = f.top * Math.cos(aim); p.vy = f.top * Math.sin(aim); // the first thrust launches you
      } else fly(p, mx, my, f.thrust, f.top, f.friction, dt);
      move(p, dt);
    }
  }
}

// ------------------------------------------------------------------------------------------------ shots
export interface Shot {
  on: boolean; id: number; w: string; team: number; mine: boolean; seq: number;
  x: number; y: number; a: number; ux: number; uy: number; speed: number; // where it was at server time t0, and its line
  t0: number; until: number; // until: when its range is used up
  ox: number; oy: number; ot: number; // the gap to the muzzle or to a correction, fading from ot
  born: number; done: number; // done: the moment it met something on your screen (0 = still flying)
  px: number; py: number; // where it was drawn last
  seen: boolean;
  accel: number; top: number; // a missile speeds up to `top`; 0 = always the same speed
  r: number; // its own hit radius, where it differs from the gun's (charged plasma); 0 = the gun's
  shell: boolean; // it bursts where its flight ends, not only on what it meets
  past: number; // the ships it has gone through, a bit each
}
/** How a gun's shots fly (stat.weapons): missiles have `accel` and `top`, shells burst where they end. */
export interface Ballistics { speed: number; range: number; kind?: string; accel?: number; top?: number }
/** How far a shot gets in `dt` s from speed `v`, and how long `d` px take it. Before its start (dt < 0) it is drawn at `v`. */
export function flown(v: number, accel: number, top: number, dt: number): number {
  if (!accel || dt <= 0 || v >= top) return v * dt;
  const up = Math.min(dt, (top - v) / accel);
  return v * up + (accel * up * up) / 2 + top * (dt - up);
}
export function flight(v: number, accel: number, top: number, d: number): number {
  if (!accel || d <= 0 || v >= top) return d / v;
  const up = (top - v) / accel, far = v * up + (accel * up * up) / 2;
  return d <= far ? (Math.sqrt(v * v + 2 * accel * d) - v) / accel : up + (d - far) / top;
}
/** What a shot can meet this frame. `hits` returns how far along (0..1) or null; positions are the shot's, on the map. */
export type Meets = (s: Shot, x: number, y: number, dx: number, dy: number) => number | null;
const SHOT_FADE = 0.2;
/** The server fires at the end of the tick after your click arrives: a tick and a half on average. The shot leaves your
 *  muzzle at once and settles onto the server's line, so it meets things where the server's does. `lag` starts there and
 *  follows what the server's own shots say. */
const SHOT_LAG = 1.5 * TICK;
/** An own shot the server never confirmed goes after this long, s. */
const ORPHAN = 0.6;

export class Shots {
  readonly list: Shot[] = [];
  private pool: Shot[] = [];
  private lag = SHOT_LAG;

  private take(): Shot {
    const s = this.pool.pop() ?? ({} as Shot);
    s.on = true; s.id = -1; s.mine = false; s.seq = -1; s.ox = s.oy = 0; s.ot = -1e9; s.done = 0; s.seen = true; s.accel = s.top = s.r = s.past = 0; s.shell = false;
    this.list.push(s);
    return s;
  }
  private drop(i: number) { const s = this.list[i]; s.on = false; this.list[i] = this.list[this.list.length - 1]; this.list.pop(); this.pool.push(s); }
  clear() { while (this.list.length) this.drop(this.list.length - 1); }
  private line(s: Shot, x: number, y: number, a: number, speed: number, t: number) {
    s.x = x; s.y = y; s.a = a; s.ux = Math.cos(a); s.uy = Math.sin(a); s.speed = speed; s.t0 = t;
  }
  private slide(s: Shot, x: number, y: number, at: number) { s.ox = x; s.oy = y; s.ot = at; }
  /** Its place at server time `t`, into px / py. */
  private put(s: Shot, t: number) {
    const d = flown(s.speed, s.accel, s.top, t - s.t0), k = Math.max(0, Math.min(1, 1 - (t - s.ot) / SHOT_FADE));
    s.px = norm(s.x + s.ux * d + s.ox * k); s.py = norm(s.y + s.uy * d + s.oy * k);
  }

  private gun(s: Shot, g: Ballistics | undefined) { s.accel = g?.accel ?? 0; s.top = g?.top ?? 0; s.shell = g?.kind === "shell"; }
  /** You fired: it leaves the drawn muzzle at once (P9). (x, y): your ship's middle, where the server starts it. `range`: how
   *  far this shot goes (a shell: as far as you aim). */
  fire(seq: number, w: string, team: number, x: number, y: number, mx: number, my: number, a: number, speed: number, range: number, t: number, g?: Ballistics): Shot {
    const s = this.take(); this.gun(s, g);
    s.seq = seq; s.w = w; s.team = team; s.mine = true; s.born = t; s.until = t + this.lag + flight(speed, s.accel, s.top, range);
    this.line(s, x, y, a, speed, t + this.lag);
    this.slide(s, diff(x, mx) + s.ux * speed * this.lag, diff(y, my) + s.uy * speed * this.lag, t);
    s.px = mx; s.py = my;
    return s;
  }

  /** The newest view's shots. `muzzle(row, out)`: a shot seen for the first time: the drawn muzzle it left (out.x, out.y)
   *  and how far it has flown since (out.d), or false. `s`: the moment being drawn. */
  view(rows: readonly any[], t: number, s: number, gun: (w: string) => Ballistics | undefined, muzzle: (r: any, out: { x: number; y: number; d: number }) => boolean) {
    for (const o of this.list) o.seen = o.id < 0;
    for (const r of rows) {
      const id = r[0], x = r[3], y = r[4], a = r[5], speed = r[6], mine = r.length > 8;
      let o: Shot | undefined;
      for (const q of this.list) if (q.id === id) { o = q; break; }
      if (!o && mine) o = this.adopt(r[8], r[1], x, y, a, t);
      if (o) {
        if (r[7]) o.r = r[7];
        this.put(o, s);
        const wx = o.px, wy = o.py;
        o.id = id; o.seen = true;
        this.line(o, x, y, a, speed, t);
        o.ot = -1e9; this.put(o, s);
        this.slide(o, diff(o.px, wx), diff(o.py, wy), s); this.put(o, s);
        // on the server it flew on past what it met here: it is alive after all
        if (o.done && t > o.done + 0.1) o.done = 0;
        continue;
      }
      o = this.take(); o.id = id; o.w = r[1]; o.team = r[2]; o.mine = mine; o.born = s; o.r = r[7] || 0;
      const g = gun(o.w); this.gun(o, g);
      this.line(o, x, y, a, speed, t);
      const m = SCRATCH; m.d = speed * TICK;
      const from = muzzle(r, m);
      o.until = t + flight(speed, o.accel, o.top, Math.max(0, (g?.range ?? 420) - m.d));
      if (from) { this.put(o, s); this.slide(o, diff(o.px, m.x), diff(o.py, m.y), s); }
      // what it may have met between the view and the moment drawn is checked from where the server saw it
      o.px = x; o.py = y; o.ot = from ? o.ot : -1e9;
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const o = this.list[i];
      if (!o.seen || (o.id < 0 && s - o.born > ORPHAN)) this.drop(i);
    }
  }
  /** Which of your predicted shots is this one? The same input's first, then the nearest on the line. */
  private adopt(seq: number, w: string, x: number, y: number, a: number, t: number): Shot | undefined {
    let best: Shot | undefined, bd = 1e9;
    for (const q of this.list) {
      if (q.id >= 0 || !q.mine || q.w !== w) continue;
      const d = flown(q.speed, q.accel, q.top, t - q.t0), gap = Math.hypot(diff(x, q.x + q.ux * d), diff(y, q.y + q.uy * d));
      const off = Math.abs(Math.atan2(Math.sin(a - q.a), Math.cos(a - q.a)));
      if (gap > Math.max(110, q.speed * 0.12) || off > 0.5) continue;
      const v = gap + (q.seq === seq ? 0 : 60);
      if (v < bd) { bd = v; best = q; }
    }
    if (best) {
      const late = t - best.t0 - flight(best.speed, best.accel, best.top, diff(best.x, x) * best.ux + diff(best.y, y) * best.uy);
      this.lag = Math.max(0, Math.min(3 * TICK, this.lag + 0.15 * late));
    }
    return best;
  }

  /** The server says a shot of this kind burst here: one of yours that it never got to show is over too. */
  burst(w: string, team: number, x: number, y: number, s: number) {
    let best: Shot | null = null, bd = 150;
    for (const o of this.list) { if (o.done || o.id >= 0 || !o.mine || o.w !== w || o.team !== team) continue; const d = Math.hypot(diff(x, o.px), diff(y, o.py)); if (d < bd) { bd = d; best = o; } }
    if (best) best.done = s;
  }
  /** Moves every shot to moment `s`. `met(shot, x, y)`: it reached something on your screen, there; true = it flies on
   *  through it. `spent(shot)`: a shell got to the end of its flight and bursts. */
  step(s: number, meets: Meets, met: (o: Shot, x: number, y: number) => unknown, spent?: (o: Shot) => void) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const o = this.list[i], x = o.px, y = o.py;
      if (o.done) { this.put(o, s); if (s - o.done > ORPHAN) this.drop(i); continue; }
      const over = s >= o.until; this.put(o, o.shell && over ? o.until : s); // a shell stops where it bursts
      const dx = diff(x, o.px), dy = diff(y, o.py);
      for (let n = 0; n < 12; n++) {
        const k = meets(o, x, y, dx, dy); if (k === null) break;
        const hx = norm(x + dx * k), hy = norm(y + dy * k);
        if (met(o, hx, hy) === true) continue; // `past` says what it went through, so the next is another
        o.done = s; o.px = hx; o.py = hy; break;
      }
      if (o.done || !over) continue;
      if (o.shell) { o.done = s; spent?.(o); } else if (o.id < 0) this.drop(i); else o.done = s;
    }
  }
}
const SCRATCH = { x: 0, y: 0, d: 0 };

/** `hit` against a circle, both ends given as map places. */
export const meetsCircle = (x: number, y: number, dx: number, dy: number, cx: number, cy: number, r: number) => hit(diff(cx, x), diff(cy, y), dx, dy, r);

/** A shot against one arm: a capsule from `from` to `to` along `a`, half width `half` (the station's middle at 0, 0). */
export function meetsArm(rx: number, ry: number, dx: number, dy: number, a: number, from: number, to: number, half: number): number | null {
  const ax = Math.cos(a), ay = Math.sin(a), n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 4));
  for (let i = 0; i <= n; i++) {
    const x = rx + (dx * i) / n, y = ry + (dy * i) / n, u = Math.max(from, Math.min(to, x * ax + y * ay));
    if ((x - ax * u) ** 2 + (y - ay * u) ** 2 <= half * half) return i / n;
  }
  return null;
}

/** A beam on screen: from the muzzle of ship `i` (-1: its ship is off the view) to where it ends. `hit`: the ship it burns, or
 *  -1; `stopped`: something stands in its way, so it ends in light there, else it thins out at its range. */
export interface Beam { on: boolean; i: number; x: number; y: number; x2: number; y2: number; w: string; team: number; stopped: boolean; hit: number }

/** How long a click still counts while the gun isn't ready (nebula_data.PRESS_BUFFER). */
const PRESS = 0.25;
/** When your gun goes off, as the server will: at once when it is ready, then at its rate while you hold the button. */
export class Trigger {
  private next = 0;
  private click = -1e9;
  private from = -1; // since when it charges; -1: it doesn't
  press(s: number) { this.click = s; }
  /** The server's word on the reload, used when no shot of yours is under way. */
  sync(ready: number) { this.next = ready; }
  /** Another gun: a charge is lost, the reload goes on. */
  swap() { this.from = -1; }
  private get idle() { this.click = -1e9; this.from = -1; return false; }
  /** A click nothing has answered yet: taken, it does nothing else (a warhead under way goes off by it). */
  clicked(s: number): boolean { if (s - this.click > PRESS) return false; this.click = -1e9; return true; }
  /** True when a shot leaves at moment `s`. */
  fires(s: number, held: boolean, can: boolean, reload: number): boolean {
    if (!can) return this.idle;
    if (s < this.next || !(held || s - this.click <= PRESS)) return false;
    this.click = -1e9;
    this.next = Math.max(this.next, s - TICK) + reload;
    return true;
  }
  /** A gun that charges for `full` s while you hold and fires when you let go: how full it is (0..1) when a shot leaves, else
   *  null. `whole`: only a full charge fires, less is lost. `reload`: from the shot until it can charge again. */
  release(s: number, held: boolean, can: boolean, full: number, whole: boolean, reload: number): number | null {
    if (!can) { this.idle; return null; }
    if (s < this.next) return null;
    if (held) { if (this.from < 0) this.from = Math.max(this.next, this.click <= s && s - this.click <= PRESS ? this.click : s); this.click = -1e9; return null; }
    const share = this.charge(s, full), go = (this.from >= 0 || s - this.click <= PRESS) && (!whole || share >= 1);
    this.from = -1;
    if (!go) return null;
    this.click = -1e9; this.next = Math.max(this.next, s - TICK) + reload;
    return share;
  }
  /** How far it is charged, 0..1. */
  charge(s: number, full: number): number { return this.from < 0 ? 0 : Math.max(0, Math.min(1, (s - this.from) / full + 1e-9)); }
  /** A beam burns while you hold the button; a mere click is one tick of it, shown long enough to see. */
  burns(s: number, held: boolean, can: boolean): boolean {
    if (!can) return this.idle;
    return s >= this.next && (held || s - this.click <= 2 * TICK);
  }
}
