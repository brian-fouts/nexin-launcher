// Nexin Tanks: your own tank ahead of the server, the others a moment behind it.
// Your page takes 30 steps a second and numbers them; the server uses one per step and says which it used last. So the
// place it sends plus the steps it hasn't used yet is where you are: the page drives those again, and shows what is left
// of a difference sliding away instead of a jump.
import { DT, type Body } from "./tanksDrive";

export type Step = (s: Body, keys: number) => void;
const angle = (d: number) => Math.atan2(Math.sin(d), Math.cos(d));
const SNAP = 3; // tiles: further off than this is a new place, not a correction
const EASE = 0.12; // s in which a correction fades to a third
const KEEP = 90; // steps kept: 3 s

export class Own {
  readonly at: Body = { x: 0, y: 0, a: 0, v: 0 };
  private before: Body = { x: 0, y: 0, a: 0, v: 0 };
  private off = { x: 0, y: 0, a: 0 };
  private log: { n: number; k: number }[] = [];
  private next = 0; private sent = 0; private clock = 0;
  on = false;

  /** Takes the steps that are due and calls `took` for each. */
  run(dt: number, keys: () => number, step: Step, took: (keys: number) => void) {
    if (!this.on) return;
    this.clock = Math.min(this.clock + dt, 6 * DT); // a page that slept doesn't race to catch up
    while (this.clock >= DT) {
      this.clock -= DT;
      const k = keys();
      this.log.push({ n: this.next++, k });
      if (this.log.length > KEEP) this.log.shift();
      Object.assign(this.before, this.at);
      step(this.at, k); took(k);
    }
    const f = Math.exp(-dt / EASE);
    this.off.x *= f; this.off.y *= f; this.off.a *= f;
  }

  /** The steps not sent yet, as the message the server takes; null when there are none. */
  pack(): { n: number; k: number[] } | null {
    const from = Math.max(this.sent, this.next - this.log.length);
    if (from >= this.next) return null;
    this.sent = this.next;
    return { n: from, k: this.log.slice(this.log.length - (this.next - from)).map((e) => e.k) };
  }

  /** The server's word: where you were after your step `ack`. `fresh`: a new body (a new tank, on foot, a page just loaded). */
  view(s: Body, ack: number, step: Step, fresh: boolean) {
    const was = this.draw();
    while (this.log.length && this.log[0].n <= ack) this.log.shift();
    Object.assign(this.at, s);
    Object.assign(this.before, s);
    for (const e of this.log) { Object.assign(this.before, this.at); step(this.at, e.k); }
    if (fresh || !this.on) { this.on = true; this.off.x = this.off.y = this.off.a = 0; Object.assign(this.before, this.at); return; }
    this.off.x = this.off.y = this.off.a = 0;
    const now = this.draw(), dx = was.x - now.x, dy = was.y - now.y;
    if (Math.hypot(dx, dy) < SNAP) { this.off.x = dx; this.off.y = dy; this.off.a = angle(was.a - now.a); }
  }

  /** The keys of the steps the server hasn't used yet, oldest first. */
  *pending() { for (const e of this.log) yield e.k; }

  /** Where to show it, between the last two steps. */
  draw(): Body {
    const f = this.clock / DT, a = this.before, b = this.at;
    return { x: a.x + (b.x - a.x) * f + this.off.x, y: a.y + (b.y - a.y) * f + this.off.y, a: a.a + angle(b.a - a.a) * f + this.off.a, v: b.v };
  }
}

/** The server's clock in steps, shown a little late so there are always two views to go between. */
export class Clock {
  private lead = NaN;
  constructor(readonly late = 4) {}
  view(t: number, now: number) {
    const lead = t - now / (1000 * DT);
    // an early view moves the clock at once; late ones pull it back slowly
    this.lead = Number.isNaN(this.lead) || Math.abs(lead - this.lead) > 30 ? lead : lead > this.lead ? lead : this.lead + (lead - this.lead) * 0.02;
  }
  at(now: number) { return now / (1000 * DT) + this.lead - this.late; }
}

/** Somebody else's tank, or a person on foot: shown between the two views around the clock. */
export class Other {
  private views: (Body & { t: number })[] = [];
  view(t: number, x: number, y: number, a: number, v: number) {
    const last = this.views[this.views.length - 1];
    if (last && (t - last.t > 15 || Math.hypot(x - last.x, y - last.y) > SNAP)) this.views.length = 0; // it was away, or is a new one
    this.views.push({ t, x, y, a, v });
    if (this.views.length > 8) this.views.shift();
  }
  draw(t: number): Body {
    const v = this.views;
    let i = v.length - 1;
    while (i > 0 && v[i].t > t) i--;
    const p = v[i], q = v[i + 1];
    if (!q) { // newer than what is known: carry on for a moment
      const ahead = Math.min(Math.max(0, t - p.t), 5) * DT * p.v;
      return { x: p.x + Math.cos(p.a) * ahead, y: p.y + Math.sin(p.a) * ahead, a: p.a, v: p.v };
    }
    const f = Math.min(1, Math.max(0, (t - p.t) / (q.t - p.t)));
    return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, a: p.a + angle(q.a - p.a) * f, v: p.v + (q.v - p.v) * f };
  }
}
