// Owner feedback 8872185d: "there was a graphic glitch where lasers fired the wrong direction. they were not bouncies".
// One test per cause in what is drawn (the click's own aim and angle: skimmerClient.test.ts).
import { describe, expect, it } from "vitest";
import { BoltTracker, TileGrid, clipShot } from "./skimmerLogic";

const VIEW = 1000 / 15, FRAME = 1000 / 60, DELAY = 100;
// a wall at x 141..147 (tile column 4), y 0..160: bright (bounce) or plain
const room = (w: string) => new TileGrid(Array.from({ length: 5 }, () => `....${w}.....`), 32);
/** A shot flying right from (20, y0), 400 px/s, `slope` px down per px, reflected at the wall's face: true place and way. */
function truth(ms: number, slope = 0) {
  const n = Math.hypot(1, slope), vx = 400 / n, vy = (400 * slope) / n, x = 20 + (vx * ms) / 1000, y = 40 + (vy * ms) / 1000;
  return x <= 141 ? { x, y, vx, vy } : { x: 282 - x, y, vx: -vx, vy };
}
/** The newest row that has arrived when the page draws the moment `t` (it draws DELAY behind), and how far off it is. */
function row(t: number, slope: number, id = 5) {
  const at = Math.floor((t + DELAY - 10) / VIEW) * VIEW, p = truth(at, slope);
  return { row: [id, Math.round(p.x), Math.round(p.y), Math.round(p.vx), Math.round(p.vy), 1], since: (t - at) / 1000 };
}

describe("a laser near a bright bounce wall (cause 3)", () => {
  for (const slope of [0, 0.4]) it(`is drawn where it flies and points the way it flies, before and after the bounce (slope ${slope})`, () => {
    const g = room("%"), t = new BoltTracker();
    let checked = 0;
    for (let ms = 60; ms < 500; ms += FRAME) {
      const { row: r, since } = row(ms, slope);
      t.sync([r], since, ms, () => false, g);
      const b = t.list[0], p = truth(ms, slope);
      if (Math.abs(p.x - 141) < 4) continue; // the turn itself
      checked++;
      expect(Math.hypot(b.x - p.x, b.y - p.y), `${ms} ms`).toBeLessThan(4);
      expect((b.dx * p.vx + b.dy * p.vy) / 400, `${ms} ms: the way it points`).toBeGreaterThan(0.98);
    }
    expect(checked).toBeGreaterThan(15);
  });

  it("your own laser (drawn ahead of the server) never flies backwards through the bounce", () => {
    const g = room("%"), t = new BoltTracker(), RTT = 100;
    t.fire(7, 20, 40, 1, 0, 400, 0, 0);
    let x = 20, y = 40;
    for (let now = FRAME; now < 700; now += FRAME) {
      const heard = now - RTT / 2, at = Math.floor((heard - RTT / 2) / VIEW) * VIEW; // flight time of the newest row
      const p = truth(at), rows = at >= 0 ? [[5, Math.round(p.x), 40, p.vx, 0, 0, 7]] : [];
      t.sync(rows, (now - DELAY - (at + RTT)) / 1000, now, () => false, g);
      const b = t.list[0];
      expect((b.x - x) * b.dx + (b.y - y) * b.dy, `${now.toFixed(0)} ms`).toBeGreaterThan(-0.5);
      expect(Math.hypot(b.x - x, b.y - y)).toBeLessThan((400 * FRAME) / 1000 + 2);
      x = b.x; y = b.y;
      if (x < 30 && b.dx < 0) break;
    }
  });
});

describe("a bouncing laser (cause 4)", () => {
  for (const w of ["%", "#"]) it(`points the way it flies between views and at a ${w} wall`, () => {
    const g = room(w), out = { x: 0, y: 0, dx: 1, dy: 0, hit: 0 };
    for (let ms = 60; ms < 500; ms += FRAME) {
      const { row: r, since } = row(ms, 0.4), p = truth(ms, 0.4);
      clipShot(g, r[1], r[2], r[1] + r[3] * since, r[2] + r[4] * since, out, { vx: r[3], vy: r[4], bank: true });
      if (Math.abs(p.x - 141) < 4) continue;
      expect((out.dx * p.vx + out.dy * p.vy) / 400, `${ms} ms`).toBeGreaterThan(0.98);
      expect(Math.hypot(out.x - p.x, out.y - p.y), `${ms} ms`).toBeLessThan(4);
    }
  });
  it("one that just came through a firing slit is drawn on its way through, not turned at it", () => {
    const g = new TileGrid(Array.from({ length: 3 }, () => "....E....."), 32);
    const o = clipShot(g, 160, 48, 120, 48, undefined, { vx: 400, vy: 0, bank: true });
    expect([o.x, o.dx, o.hit]).toEqual([120, 1, 0]);
    expect(clipShot(g, 160, 48, 120, 48, undefined, { vx: -400, vy: 0 }).hit).toBe(1); // really flying back: stopped
  });
});

describe("the server's laser takes over the one you were shown (cause 5; the whole loop with its own clock: skimmerHeldFire.test.ts)", () => {
  const A = (k: number) => k * 0.9; // the aim swings 50 degrees a shot
  const row = (id: number, a: number, q: number) => [id, 40 * Math.cos(a), 40 * Math.sin(a), 400 * Math.cos(a), 400 * Math.sin(a), 0, q];
  const way = (b: { dx: number; dy: number }) => Math.atan2(b.dy, b.dx);
  it("only the one whose mark it carries: a laser the server aimed later by itself never turns yours", () => {
    const t = new BoltTracker();
    t.marks = true;
    const b0 = t.fire(1, 0, 0, Math.cos(A(0)), Math.sin(A(0)), 400, 0, 0), b1 = t.fire(6, 0, 0, Math.cos(A(1)), Math.sin(A(1)), 400, 0, 234);
    t.sync([row(100, A(2), 0)], 0, 240, () => false); // without a mark, another way: a laser of its own
    expect([b0.id, b1.id]).toEqual([-1, -1]);
    expect(t.list.length).toBe(3);
    t.sync([row(100, A(2), 0), row(101, A(1), 6)], 0, 250, () => false); // the second one's mark, not the nearest or oldest
    expect([b0.id, b1.id]).toEqual([-1, 101]);
    expect(way(b1)).toBeCloseTo(A(1), 6);
    t.sync([row(101, A(1), 6), row(102, A(0) + 0.05, 0)], 0, 260, () => false); // without a mark, the same way: that's it
    expect(b0.id).toBe(102);
  });
  it("an ally at your muzzle takes back that laser only", () => {
    const t = new BoltTracker();
    t.marks = true;
    t.fire(3, 0, 0, 1, 0, 400, 0, 0); t.fire(8, 0, 0, 1, 0, 400, 0, 234);
    t.blocked(0); t.blocked(5);
    expect(t.list.map((b) => b.seq)).toEqual([3, 8]);
    t.blocked(8);
    expect(t.list.map((b) => b.seq)).toEqual([3]);
  });
  it("a server without marks (old): the nearest input, as before", () => {
    const t = new BoltTracker(), b = t.fire(5, 0, 0, 1, 0, 400, 0, 0);
    t.sync([row(100, 0, 7)], 0, 10, () => false);
    expect(b.id).toBe(100);
  });
});
