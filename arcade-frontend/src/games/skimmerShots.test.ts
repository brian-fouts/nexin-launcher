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

describe("a predicted laser takes over the right server laser in fast fire (cause 5: checked, no fault found)", () => {
  for (const [name, every, slip] of [["a shot every 4 packets", 4, 0], ["the server a packet late", 4, 1], ["mashed keys: 12 packets a shot", 12, 2]] as const) it(name, () => {
    const t = new BoltTracker();
    const angle = (k: number) => k * 0.9; // the aim swings 50 degrees a shot
    const mine = new Map<number, ReturnType<BoltTracker["fire"]>>();
    for (let k = 0; k < 10; k++) {
      const now = k * 205;
      mine.set(k, t.fire(k * every + 1, 0, 0, Math.cos(angle(k)), Math.sin(angle(k)), 400, 0, now));
      if (k < 1) continue; // the round trip: one shot behind
      const j = k - 1, a = angle(j);
      t.sync([[100 + j, 40 * Math.cos(a), 40 * Math.sin(a), 400 * Math.cos(a), 400 * Math.sin(a), 0, j * every + 1 + slip]], 0, now + 1, () => false);
      expect(mine.get(j)!.id).toBe(100 + j);
      expect(Math.atan2(mine.get(j)!.dy, mine.get(j)!.dx)).toBeCloseTo(Math.atan2(Math.sin(a), Math.cos(a)), 6);
      expect(mine.get(k)!.id).toBe(-1);
    }
  });
});
