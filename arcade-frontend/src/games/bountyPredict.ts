// Bounty Hunters: your own hunter answers your keys at once (feedback 30c1ef55 step 4, docs/arcade/bounty-hunters.md).
// The client moves you with the same rules as the server's step() (bounty.py: SPEED, cloak x1.15, R, wall push, map
// bounds, the stab root and fire cooldown), from constants generated from bounty.py (bountyRules.fixture.json, BH8).
// Every packet is recorded (seq, move, aim, fire, when sent) in a ring buffer of 64 (BH6). Each view says the last seq
// the server applied and for how long (`me.seq`, `me.sa`): the server's position is where the inputs sent up to
// t_sent(seq) + sa have taken you, so the prediction starts there and replays the inputs by time, as long as each was
// held, in 1/30 s steps (at most 30; a step is split where a new input was sent, so a key answers at once). Errors over 40 u snap; smaller ones blend away over ~100 ms. Nothing is allocated
// per frame (BH9).
import RULES from "./bountyRules.fixture.json";

export const BR = RULES;
export const DT = 1 / RULES.TICK;
const DT_MS = 1000 / RULES.TICK;
export const PREDICT = { history: 64, maxSteps: 30, snap: 40, blendMs: 100 };

/** The part of a hunter the prediction moves. */
export interface Mover { x: number; y: number; root: number; fcd: number; cloak: number; a: number }

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** bounty.py `_move`: inside the map, then out of every wall (base.circle_rect_push, in order). */
export function moveTo(m: Mover, x: number, y: number) {
  const r = RULES.R;
  x = clamp(x, r, RULES.W - r); y = clamp(y, r, RULES.H - r);
  for (const w of RULES.WALLS) {
    const rx = w[0], ry = w[1], rw = w[2], rh = w[3];
    const nx = clamp(x, rx, rx + rw), ny = clamp(y, ry, ry + rh);
    const dx = x - nx, dy = y - ny, d2 = dx * dx + dy * dy;
    if (d2 >= r * r) continue;
    if (d2 === 0) { // centre inside: leave by the nearest side (Python's min() over (dist, sx, sy) tuples)
      // candidates in order (x - rx, -1, 0), (rx + rw - x, 1, 0), (y - ry, 0, -1), (ry + rh - y, 0, 1); on a tie the
      // smaller (sx, sy) wins, as in a tuple compare
      let d = x - rx, sx = -1, sy = 0;
      const e = rx + rw - x, n = y - ry, s = ry + rh - y;
      if (e < d) { d = e; sx = 1; sy = 0; }
      if (n < d || (n === d && sx > 0)) { d = n; sx = 0; sy = -1; }
      if (s < d || (s === d && sx > 0)) { d = s; sx = 0; sy = 1; }
      x += sx * (d + r); y += sy * (d + r);
      continue;
    }
    const d = Math.sqrt(d2);
    x = nx + dx / d * r; y = ny + dy / d * r;
  }
  m.x = x; m.y = y;
}

/** One server tick for one living hunter (bounty.py step(): cooldown, cloak, root, walk, face, then a fire). */
export function stepMover(m: Mover, mx: number, my: number, ax: number, ay: number, fire: boolean, dt: number) {
  m.fcd = Math.max(0, m.fcd - dt);
  if (m.cloak > 0) m.cloak = Math.max(0, m.cloak - dt);
  m.root = Math.max(0, m.root - dt);
  const n = Math.hypot(mx, my);
  if (n > 0 && m.root <= 0) {
    const sp = RULES.SPEED * (m.cloak > 0 ? RULES.CLOAK_SPEED : 1);
    moveTo(m, m.x + mx / n * sp * dt, m.y + my / n * sp * dt);
  }
  if (m.root <= 0) m.a = Math.atan2(ay - m.y, ax - m.x);
  if (fire && m.fcd <= 0) { // _act("fire") + _stab: cooldown, the stab breaks stealth, you stand still facing it
    m.fcd = RULES.FIRE_CD;
    m.cloak = 0;
    m.a = Math.atan2(ay - m.y, ax - m.x);
    m.root = RULES.STAB_ROOT;
  }
}

/** Your own echo in the view's `me` (bounty.py view). */
export interface MeEcho { x: number; y: number; a?: number; seq?: number; sa?: number; root?: number; fcd?: number; cl?: number; alive?: boolean }

export class OwnPredictor {
  // the ring buffer of sent inputs (BH6)
  private readonly seq = new Int32Array(PREDICT.history);
  private readonly ts = new Float64Array(PREDICT.history);
  private readonly mx = new Float64Array(PREDICT.history);
  private readonly my = new Float64Array(PREDICT.history);
  private readonly ax = new Float64Array(PREDICT.history);
  private readonly ay = new Float64Array(PREDICT.history);
  private readonly fire = new Uint8Array(PREDICT.history);
  private n = 0; // inputs recorded so far (the newest is at (n - 1) % history)
  private readonly base: Mover = { x: 0, y: 0, root: 0, fcd: 0, cloak: 0, a: 0 };
  private readonly out: Mover = { x: 0, y: 0, root: 0, fcd: 0, cloak: 0, a: 0 };
  private ack = -1;
  private t0 = 0; // client time the base corresponds to (t_sent(ack) + sa)
  private offX = 0; private offY = 0; private offT = 0;
  /** Off: dead, no echo yet, or a click-to-move order is walking you (server-drawn). */
  active = false;
  /** Last view's correction (u) and how many corrections snapped, for tests and the perf readout. */
  err = 0; snaps = 0;
  /** 1/30 s steps the last predict() ran (a partial last one counts). */
  steps = 0;

  /** A packet went out at `t` (ms). An unknown seq (no `seq` field) is ignored. */
  sent(m: { seq?: number; mx?: number; my?: number; ax?: number; ay?: number; act?: string; gx?: number }, t: number) {
    if (typeof m.seq !== "number") return;
    const k = this.n % PREDICT.history;
    const stop = m.act === "stop";
    this.seq[k] = m.seq; this.ts[k] = t;
    this.mx[k] = stop ? 0 : m.mx ?? 0; this.my[k] = stop ? 0 : m.my ?? 0;
    this.ax[k] = m.ax ?? 0; this.ay[k] = m.ay ?? 0;
    this.fire[k] = m.act === "fire" ? 1 : 0;
    this.n++;
  }

  /** A view arrived at `now` with your `me` echo. Returns false when the server's position is what to draw. */
  view(me: MeEcho | undefined, now: number, routing: boolean): boolean {
    const ok = !!me && me.alive !== false && typeof me.seq === "number" && !routing;
    const was = this.active;
    let dx = 0, dy = 0;
    if (ok && was) { const p = this.display(now); dx = p.x; dy = p.y; }
    this.active = false;
    if (!ok) { this.offX = this.offY = 0; return false; }
    const e = me!;
    const k = this.find(e.seq!);
    if (k < 0) { this.offX = this.offY = 0; return false; } // older than the ring (a long stall): draw the server
    const b = this.base;
    b.x = e.x; b.y = e.y; b.root = e.root ?? 0; b.fcd = e.fcd ?? 0; b.cloak = e.cl ?? 0; b.a = e.a ?? 0;
    this.ack = e.seq!;
    this.t0 = this.ts[k] + (e.sa ?? 0) * 1000;
    this.active = true;
    if (!was) { this.offX = this.offY = 0; this.err = 0; return true; }
    this.offX = this.offY = 0;
    const p = this.predict(now);
    const ex = dx - p.x, ey = dy - p.y;
    this.err = Math.hypot(ex, ey);
    if (this.err > PREDICT.snap) { this.snaps++; this.offX = this.offY = 0; }
    else { this.offX = ex; this.offY = ey; this.offT = now; }
    return true;
  }

  /** The ring slot of `seq`, or -1. */
  private find(seq: number): number {
    const lo = Math.max(0, this.n - PREDICT.history);
    for (let i = this.n - 1; i >= lo; i--) { const k = i % PREDICT.history; if (this.seq[k] === seq) return k; }
    return -1;
  }

  /** Where you are at `now` by the rules: the base replayed through the inputs sent since, by time (BH6). */
  predict(now: number): Mover {
    const o = this.out, b = this.base;
    o.x = b.x; o.y = b.y; o.root = b.root; o.fcd = b.fcd; o.cloak = b.cloak; o.a = b.a;
    this.steps = 0;
    if (!this.n) return o;
    const lo = Math.max(0, this.n - PREDICT.history), H = PREDICT.history;
    // the input in force at t0: the newest sent at or before it (else the oldest kept)
    let i = this.n - 1;
    while (i > lo && this.ts[i % H] > this.t0) i--;
    // a fire the server hasn't applied yet that was sent before t0 (a slow uplink) goes on the first step
    // a fire the server hasn't applied yet that was sent before t0 (a slow uplink) goes at once
    for (let j = i; j >= lo && this.seq[j % H] > this.ack; j--) if (this.fire[j % H]) { this.stab(o, j % H); break; }
    let t = this.t0, tick = 0;
    const end = Math.min(now, this.t0 + PREDICT.maxSteps * DT_MS);
    while (t < end) {
      // an input is in force from the moment it was sent (a step is split there), so your key answers at once; the
      // server starts it on its next tick, a difference of under one tick that the next view's blend absorbs
      while (i + 1 < this.n && this.ts[(i + 1) % H] <= t) { i++; if (this.fire[i % H] && this.seq[i % H] > this.ack) this.stab(o, i % H); }
      const tickEnd = this.t0 + (tick + 1) * DT_MS;
      const next = i + 1 < this.n ? this.ts[(i + 1) % H] : Infinity;
      const to = Math.min(tickEnd, next, end), k = i % H;
      stepMover(o, this.mx[k], this.my[k], this.ax[k], this.ay[k], false, (to - t) / 1000);
      t = to;
      if (t >= tickEnd) tick++;
    }
    this.steps = tick + (t > this.t0 + tick * DT_MS ? 1 : 0);
    return o;
  }

  /** A fire you sent: the stab starts now if the cooldown allows (the server's me.root/fcd win on the next view). */
  private stab(o: Mover, k: number) {
    stepMover(o, this.mx[k], this.my[k], this.ax[k], this.ay[k], true, 0);
  }

  /** What to draw at `now`: the prediction plus what is left of the last correction's blend. Reuses one object. */
  display(now: number): Mover {
    const o = this.predict(now);
    const f = 1 - Math.min(1, Math.max(0, (now - this.offT) / PREDICT.blendMs));
    o.x += this.offX * f; o.y += this.offY * f;
    return o;
  }

  /** Has a seq been sent that the server hasn't applied yet with a move key held? (click-to-move vs WASD) */
  keysSince(): boolean {
    const lo = Math.max(0, this.n - PREDICT.history);
    for (let i = this.n - 1; i >= lo; i--) {
      const k = i % PREDICT.history;
      if (this.seq[k] <= this.ack) break;
      if (this.mx[k] || this.my[k]) return true;
    }
    return false;
  }
}
