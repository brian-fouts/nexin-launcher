// Walking dead (owner 2026-12-16, Skimmer Skirmish): "even if im already dead as far as the server is concerned, i still
// need to see the kill shots complete on my end ... i absolutely cannot just be declared dead while it looks like the
// kill shot hasn't connected yet". Your death is shown when the shot visibly lands; a bolt the server dropped (it hit)
// flies on to the hull it hit instead of vanishing short of it.
import { describe, expect, it } from "vitest";
import {
  BOLT_HULL_R, BOLT_LINGER_MS, BoltTracker, TileGrid, WALKING_DEAD_LINGER_MS, WALKING_DEAD_MAX_MS, WalkingDead, type SkiffDraw,
} from "./skimmerLogic";

const ship = (x: number, y: number, tm = 0): SkiffDraw =>
  ({ id: "me", tm, x, y, vx: 50, vy: 0, hd: 0, a: 0, hp: 12, hl: 0, sh: false, fl: -1, fa: 0, live: true });
const none = () => false;

describe("WalkingDead: your death waits for the shot to land", () => {
  it("holds your last drawn ship (stopped) and the death view's events", () => {
    const w = new WalkingDead();
    const ev = [{ k: "kill", vid: "me" }];
    w.start(1000, 990, 923, ship(200, 100), ev);
    expect(w.on).toBe(true);
    expect([w.ship.x, w.ship.y, w.ship.hp]).toEqual([200, 100, 12]);
    expect([w.ship.vx, w.ship.vy]).toEqual([0, 0]);
    w.hold([{ k: "flag" }]);
    expect(w.end()).toEqual([{ k: "kill", vid: "me" }, { k: "flag" }]); // later views' events after the death's
    expect(w.on).toBe(false);
  });

  it("not due on arrival: the render clock (~100 ms behind) hasn't drawn the shot reaching you", () => {
    const w = new WalkingDead();
    w.start(1000, 990, 923, ship(0, 0), []);
    expect(w.due(1000, 900, false)).toBe(false);
    expect(w.due(1090, 990, false)).toBe(false); // at the death view's own time a dropped bolt still has to land
  });

  it("due when an enemy bolt reaches your hull, once the render clock is past the view before your death", () => {
    const w = new WalkingDead();
    w.start(1000, 990, 923, ship(0, 0), []);
    expect(w.due(1010, 910, true)).toBe(false); // an older bolt (an earlier, non-lethal hit) isn't the one
    expect(w.due(1030, 930, true)).toBe(true);
  });

  it("due once the render clock is the linger past the death view (missiles, grenades: no bolt to wait for)", () => {
    const w = new WalkingDead();
    w.start(1000, 990, 923, ship(0, 0), []);
    expect(w.due(1000, 990 + WALKING_DEAD_LINGER_MS - 1, false)).toBe(false);
    expect(w.due(1000, 990 + WALKING_DEAD_LINGER_MS, false)).toBe(true);
  });

  it("never held longer than the cap, whatever the network does", () => {
    const w = new WalkingDead();
    w.start(1000, 99999, 99999, ship(0, 0), []);
    expect(w.due(1000 + WALKING_DEAD_MAX_MS - 1, 0, false)).toBe(false);
    expect(w.due(1000 + WALKING_DEAD_MAX_MS, 0, false)).toBe(true);
    expect(WALKING_DEAD_MAX_MS).toBeLessThanOrEqual(1000);
  });

  it("not due when off", () => {
    expect(new WalkingDead().due(1e9, 1e9, true)).toBe(false);
  });
});

describe("a bolt the server dropped flies on to what it hit", () => {
  const open = new TileGrid(["..........", "..........", ".........."], 32);
  it("an enemy bolt gone from the rows keeps flying (not cut short a view before the hull) and reaches the ghost", () => {
    const t = new BoltTracker();
    // an enemy (team 1) bolt at x 100 flying right at 800 px/s; your ghost (team 0) at x 160
    t.sync([[7, 100, 48, 800, 0, 1]], 0, 0, none, open, [], ship(160, 48));
    expect(t.list).toHaveLength(1);
    // the next view no longer has it (the server's hit): drawn on, 40 ms later it's at 132, not at the hull yet
    expect(t.sync([], 0, 40, none, open, [], ship(160, 48))).toBe(false);
    expect(t.list).toHaveLength(1);
    expect(t.list[0].x).toBeCloseTo(132, 6);
    // 40 ms more: 164, across the hull: the shot landed, and it ends there (not drawn through the wreck)
    expect(t.sync([], 0, 80, none, open, [], ship(160, 48))).toBe(true);
    expect(t.list[0].spent).toBe(true);
    t.sync([], 0, 90, none, open, [], null);
    expect(t.list).toHaveLength(0);
  });

  it("a bolt still in the server's rows reaching the ghost counts too, and your own team's never does", () => {
    const t = new BoltTracker();
    t.sync([[8, 140, 48, 800, 0, 1], [9, 140, 48, 800, 0, 0]], 0, 0, none, open, [], ship(160, 48));
    const hit = t.sync([[8, 140, 48, 800, 0, 1], [9, 140, 48, 800, 0, 0]], 0.03, 30, none, open, [], ship(160, 48));
    expect(hit).toBe(true);
    expect(t.list.find((b) => b.id === 8)?.spent).toBe(true);
    expect(t.list.find((b) => b.id === 9)?.spent).toBe(false);
  });

  it("a dropped bolt stops at the first enemy hull it crosses (anyone's ship, the hit the server saw)", () => {
    const t = new BoltTracker();
    const other = [{ x: 150, y: 48, tm: 0 }];
    t.sync([[10, 100, 48, 800, 0, 1]], 0, 0, none, open, other);
    t.sync([], 0, 70, none, open, other); // 156: across the hull at 150
    expect(t.list[0].spent).toBe(true);
    expect(t.list[0].x).toBeGreaterThan(150 - BOLT_HULL_R);
  });

  it("a dropped bolt that meets nothing goes after the linger (its range ended)", () => {
    const t = new BoltTracker();
    t.sync([[11, 10, 48, 800, 0, 1]], 0, 0, none, open);
    t.sync([], 0, 10, none, open);
    t.sync([], 0, 10 + BOLT_LINGER_MS, none, open);
    expect(t.list).toHaveLength(1);
    t.sync([], 0, 11 + BOLT_LINGER_MS, none, open);
    expect(t.list).toHaveLength(0);
    expect(BOLT_LINGER_MS).toBeLessThanOrEqual(200); // about one view (67 ms) plus the timeline's slack
  });

  it("a dropped bolt ends at the wall it hit", () => {
    const wall = new TileGrid(["....#.....", "....#.....", "....#....."], 32);
    const t = new BoltTracker();
    t.sync([[12, 100, 48, 800, 0, 1]], 0, 0, none, wall);
    t.sync([], 0, 20, none, wall);
    t.sync([], 0, 60, none, wall); // 148: past the wall's face at x 128+
    expect(t.list[0].spent).toBe(true);
    expect(t.list[0].x).toBeLessThanOrEqual(148);
  });
});
