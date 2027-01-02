// Small pure helpers (tested in util.test.ts).

/** One colour per seat, in seat order (docs/art/castle-buildings.md "Palette", owner 2026-12-09: "every player should be
 *  assigned a unique color (green, blue, red, yellow, orange, etc)"): red, blue, green, yellow, orange, purple, cyan,
 *  magenta, ivory, lime. Mid values, none near black or the stone grey; used on roofs/flags/doors and the HUD alike. */
export const COLORS = ["#d62828", "#2f6fdf", "#1f8a3c", "#f2c230", "#f07a1a", "#7b3fc4", "#22b8cf", "#e0469b",
  "#efe9da", "#a4d11f"];
export const color = (i: number) => COLORS[((i % COLORS.length) + COLORS.length) % COLORS.length];

/** `server` = the server of this match, from the launcher's `?p=` (its address, docs/game-servers.md): the socket goes to
 *  /p/<address>/ws/.... `release` (until the last match started before 2027-01-02 is over) = the backend release (image tag) holding this session, from the launcher's `?r=` (release-based
 *  deploys, feedback 2026-12-08 step 16): the socket goes to /r/<tag>/ws/... so a reconnect reaches the same pod even
 *  after a newer release took over. Empty (old links, bad value) = /ws/..., the newest release. */
export interface Launch { slug: string; ticket: string; sessionId: string; release?: string; server?: string }

const RELEASE = /^[0-9a-f]{7,40}$/;
const SERVER = /^\d{1,3}(-\d{1,3}){3}$/;

export function parseLaunch(pathname: string, search: string): Launch {
  const slug = (pathname.split("/").filter(Boolean)[0] || "").toLowerCase();
  const q = new URLSearchParams(search);
  const r = q.get("r") || "", p = q.get("p") || "";
  return { slug, ticket: q.get("ticket") || "", sessionId: q.get("session_id") || "", release: RELEASE.test(r) ? r : "", server: SERVER.test(p) ? p : "" };
}

export function wsUrl(loc: { protocol: string; host: string }, l: Launch): string {
  const proto = loc.protocol === "https:" ? "wss:" : "ws:";
  const q = new URLSearchParams({ ticket: l.ticket, session_id: l.sessionId });
  const base = l.server && SERVER.test(l.server) ? `/p/${l.server}/ws`
    : l.release && RELEASE.test(l.release) ? `/r/${l.release}/ws` : "/ws";
  return `${proto}//${loc.host}${base}/arcade/${encodeURIComponent(l.slug)}/?${q}`;
}

/** Fit a world of size ww x wh into a canvas of size cw x ch, centered. */
export interface Fit { s: number; ox: number; oy: number }
export function fit(cw: number, ch: number, ww: number, wh: number, margin = 8): Fit {
  const s = Math.max(0.01, Math.min((cw - 2 * margin) / ww, (ch - 2 * margin) / wh));
  return { s, ox: (cw - ww * s) / 2, oy: (ch - wh * s) / 2 };
}
export const toWorld = (f: Fit, x: number, y: number) => ({ x: (x - f.ox) / f.s, y: (y - f.oy) / f.s });

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export function lerpAngle(a: number, b: number, t: number) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
}

/** Snapshot buffer: render slightly in the past and blend the two snapshots around that moment. */
export class Snapshots<T> {
  buf: { t: number; v: T }[] = [];
  constructor(public delay = 110) {}
  /** Views further apart than this (ms) are a stall: the old ones are dropped, so the draw
   *  jumps to the new state at once instead of sliding everyone across the gap. */
  gap = 500;
  /** Views are stamped on a smoothed timeline, not their raw arrival (owner: movement "chittered"): one average
   *  interval after the previous stamp, pulled a little toward the real arrival (PULL) and kept within SLACK ms of it,
   *  so network jitter doesn't speed
   *  up and slow down everyone drawn. */
  static SLACK = 80;
  /** Each stamp moves this share of the way from "one interval after the last" to the real arrival. Without it the
   *  stamps' lag behind arrival is a random walk (each step adds that view's jitter) that never comes back: it drifts
   *  to SLACK and stays, leaving a delay-100 draw only ~20 ms of blend per 66 ms view, so everyone moved in steps and
   *  stood still between them (Skimmer Skirmish step 6 fix round 2). 0.1: a lag halves in ~7 views; jitter is still
   *  90% smoothed out. */
  static PULL = 0.1;
  private interval = 0;
  private lastArrival: number | null = null;
  push(v: T, now: number) {
    const lastT = this.buf[this.buf.length - 1]?.t;
    if (lastT !== undefined && now - lastT >= this.gap) { this.buf.length = 0; this.lastArrival = null; }
    let t = now;
    const prev = this.buf[this.buf.length - 1]?.t;
    if (this.lastArrival !== null && prev !== undefined) {
      const raw = now - this.lastArrival;
      this.interval = this.interval ? this.interval + 0.1 * (raw - this.interval) : raw;
      const even = prev + this.interval;
      t = Math.min(now, Math.max(now - Snapshots.SLACK, even + (now - even) * Snapshots.PULL));
    }
    this.lastArrival = now;
    this.buf.push({ t, v });
    if (this.buf.length > 30) this.buf.shift();
  }
  latest(): T | undefined { return this.buf[this.buf.length - 1]?.v; }
  /** [older, newer, blend 0..1] for render time now - delay. */
  pair(now: number): [T, T, number] | undefined {
    if (!this.buf.length) return undefined;
    const rt = now - this.delay;
    for (let i = this.buf.length - 1; i > 0; i--) {
      const a = this.buf[i - 1], b = this.buf[i];
      if (a.t <= rt) {
        const f = b.t > a.t ? Math.min(1, (rt - a.t) / (b.t - a.t)) : 1;
        return [a.v, b.v, f];
      }
    }
    const first = this.buf[0].v;
    return [first, first, 1];
  }
  /** pair() written into `out` (no tuple per frame, for draw loops with a zero-allocation budget); false if empty. */
  pairInto(now: number, out: { a: T | undefined; b: T | undefined; t: number; bt: number }): boolean {
    if (!this.buf.length) return false;
    const rt = now - this.delay;
    for (let i = this.buf.length - 1; i > 0; i--) {
      const a = this.buf[i - 1], b = this.buf[i];
      if (a.t <= rt) {
        out.a = a.v; out.b = b.v; out.bt = b.t;
        out.t = b.t > a.t ? Math.min(1, (rt - a.t) / (b.t - a.t)) : 1;
        return true;
      }
    }
    out.a = out.b = this.buf[0].v; out.bt = this.buf[0].t; out.t = 1;
    return true;
  }
}

/** Blend objects with an id: positions from a toward b; things only in b appear as-is. */
const NO_KEYS: readonly string[] = [];

/** `nums`: more numeric fields blended with the same factor as x/y, in the same copy (Chonk e35ee13e step 5: `hp`, so
 *  a bar drains smoothly between 15 Hz views; a field missing on either side keeps the new value). */
export function blendById<E extends { x: number; y: number }>(a: E[], b: E[], f: number, id: (e: E) => string | number,
  angle?: (e: E) => number, setAngle?: (e: E, v: number) => void, nums: readonly string[] = NO_KEYS): E[] {
  const prev = new Map(a.map((e) => [id(e), e]));
  return b.map((e) => {
    const p = prev.get(id(e));
    if (!p) return e;
    const out = { ...e, x: lerp(p.x, e.x, f), y: lerp(p.y, e.y, f) };
    if (angle && setAngle) setAngle(out, lerpAngle(angle(p), angle(e), f));
    for (let i = 0; i < nums.length; i++) {
      const k = nums[i], pv = (p as any)[k], ev = (e as any)[k];
      if (typeof pv === "number" && typeof ev === "number") (out as any)[k] = lerp(pv, ev, f);
    }
    return out;
  });
}

/** Same for compact rows [id, ..., x at xi, y at yi, ...]. */
export function blendRows(a: any[][], b: any[][], f: number, xi: number, yi: number): any[][] {
  const prev = new Map(a.map((r) => [r[0], r]));
  return b.map((r) => {
    const p = prev.get(r[0]);
    if (!p) return r;
    const o = r.slice();
    o[xi] = lerp(p[xi], r[xi], f);
    o[yi] = lerp(p[yi], r[yi], f);
    return o;
  });
}

/** blendRows without per-frame garbage (Castle Squabble's 400 units a frame, P8 heap): the id lookup is rebuilt only
 *  when snapshot `a` changes, and the blended rows and the list are reused frame to frame. Every row is a copy (a row
 *  new in `b` too), so the caller may move it (Castle's PaceLimiter) without touching the snapshot. The result is only
 *  valid until the next `blend` call. */
export class RowBlender {
  private prevOf = new Map<unknown, any[]>();
  private forA: any[][] | null = null;
  private out: any[][] = [];
  private rows: any[][] = [];

  blend(a: any[][], b: any[][], f: number, xi: number, yi: number): any[][] {
    if (this.forA !== a) {
      this.forA = a;
      this.prevOf.clear();
      for (let i = 0; i < a.length; i++) this.prevOf.set(a[i][0], a[i]);
    }
    const out = this.out;
    out.length = 0;
    for (let i = 0; i < b.length; i++) {
      const r = b[i], p = this.prevOf.get(r[0]);
      let o = this.rows[i];
      if (!o) this.rows[i] = o = [];
      o.length = r.length;
      for (let k = 0; k < r.length; k++) o[k] = r[k];
      if (p) {
        o[xi] = lerp(p[xi], r[xi], f);
        o[yi] = lerp(p[yi], r[yi], f);
      }
      out.push(o);
    }
    return out;
  }
}

export function fmtTime(sec: number) {
  sec = Math.max(0, Math.floor(sec));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

/** Held keys -> a movement vector (WASD or arrows). */
export function moveVector(keys: Set<string>): [number, number] {
  let x = 0, y = 0;
  if (keys.has("a") || keys.has("arrowleft")) x -= 1;
  if (keys.has("d") || keys.has("arrowright")) x += 1;
  if (keys.has("w") || keys.has("arrowup")) y -= 1;
  if (keys.has("s") || keys.has("arrowdown")) y += 1;
  return [x, y];
}
