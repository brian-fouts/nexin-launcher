import { describe, expect, it } from "vitest";
import { LOST_MS, NetMeter, STALL_MS, pingLevel } from "./netMeter";
import { Snapshots } from "./util";

describe("net meter (owner: show ping, and say when the server goes quiet)", () => {
  it("measures the round trip from its own pings, smoothed, and ignores unknown pongs", () => {
    const m = new NetMeter();
    expect(m.look(0, true).badge).toBe("ping …");
    const a = m.nextPing(1000);
    m.pong(a, 1200);
    expect(m.look(1200, false)).toMatchObject({ level: "bad", ping: 200, badge: "200 ms", banner: null });
    const b = m.nextPing(2000);
    m.pong(b, 2050);
    expect(m.ping).toBeCloseTo(200 + 0.3 * (50 - 200));
    m.pong(b, 3000); // a repeat: ignored
    m.pong(999, 3000);
    m.pong("1", 3000);
    expect(m.last).toBe(50);
  });

  it("grades ping", () => {
    expect([pingLevel(30), pingLevel(120), pingLevel(250)]).toEqual(["good", "ok", "bad"]);
  });

  it("shows a lag banner when views stop mid-game, then a lost banner, and reports the stall once it ends", () => {
    const m = new NetMeter();
    m.state(0);
    expect(m.look(STALL_MS - 1, true).banner).toBeNull();
    expect(m.look(1400, true)).toMatchObject({ level: "stalled", banner: "Lag: no updates from the server for 1.4 s" });
    expect(m.look(LOST_MS + 10, true).level).toBe("lost");
    expect(m.look(LOST_MS + 10, false).banner).toBeNull(); // lobby / ended: views don't have to keep coming
    expect(m.takeRecovery()).toBeNull();
    expect(m.state(1400)).toBe(1400);
    expect(m.takeRecovery()).toBe(1400);
    expect(m.takeRecovery()).toBeNull();
    expect(m.state(1466)).toBe(0); // a normal gap
    expect(m.look(1500, true).banner).toBeNull();
  });
});

describe("snapshots after a stall", () => {
  it("drop the stale history so nobody slides across the gap", () => {
    const s = new Snapshots<any>(100);
    s.push({ x: 0 }, 0);
    s.push({ x: 10 }, 66);
    s.push({ x: 500 }, 1200); // after a 1.1 s stall
    expect(s.buf.length).toBe(1);
    const [a, b] = s.pair(1250)!;
    expect(a.x).toBe(500);
    expect(b.x).toBe(500);
  });
});

describe("snapshot timeline", () => {
  /** Views at 15 Hz with seeded random network jitter (+-6 ms), for `secs` seconds: [arrival, stamp] per view. */
  const jittered = (secs: number, seed = 7) => {
    let a = seed;
    const rnd = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const s = new Snapshots<any>(100);
    const out: [number, number][] = [];
    for (let i = 0; i < secs * 15; i++) {
      const now = i * (1000 / 15) + (rnd() - 0.5) * 12;
      s.push({ i }, now);
      out.push([now, s.buf[s.buf.length - 1].t]);
    }
    return out;
  };
  it("the stamps' lag behind arrival doesn't drift away over minutes of jitter (step 6 fix round 2)", () => {
    for (const seed of [1, 7, 42]) {
      const lag = jittered(120, seed).slice(-900).map(([now, t]) => now - t);
      expect(Math.max(...lag), `seed ${seed}`).toBeLessThan(25); // was a random walk that sat at SLACK (80)
    }
  });
  it("a lag (after a burst) comes back within about a second", () => {
    const s = new Snapshots<any>(100);
    for (let i = 0; i < 10; i++) s.push({ i }, i * 66.7);
    s.push({ i: 10 }, 10 * 66.7 + 300); // a 300 ms hiccup...
    for (let i = 11; i < 16; i++) s.push({ i }, 10 * 66.7 + 300 + (i - 10) * 2); // ...then a burst
    for (let i = 16; i < 50; i++) s.push({ i }, 10 * 66.7 + 310 + (i - 15) * 66.7);
    const last = s.buf[s.buf.length - 1];
    expect(10 * 66.7 + 310 + 34 * 66.7 - last.t).toBeLessThan(15);
  });

  it("evens out jittery arrivals but never strays past SLACK from the real arrival", () => {
    const s = new Snapshots<any>(100);
    for (let i = 0; i < 20; i++) s.push({ i }, i * 66); // steady 15 Hz: stamps are the arrivals
    expect(s.buf[s.buf.length - 1].t).toBeCloseTo(19 * 66, 0);
    s.push({ i: 20 }, 20 * 66 + 40); // late by 40
    s.push({ i: 21 }, 20 * 66 + 42); // and the next right behind it
    const [x, y] = s.buf.slice(-2).map((e) => e.t);
    expect(y - x).toBeGreaterThan(30); // spread out, not 2 ms apart (PULL lets 10% of the lateness through)
    expect(y).toBeLessThanOrEqual(20 * 66 + 42);
    expect(y).toBeGreaterThanOrEqual(20 * 66 + 42 - Snapshots.SLACK);
  });
});
