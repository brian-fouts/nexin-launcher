// v2 step 7: the ship seam (no aim, interim 4-quadrant ship), the crosshair cursor, and V4 bolt sync.
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { infoFor } from "../info";
import { BOLT_FADE_MS, BoltTracker, MSG_TEXT, PHYS, TEAM_NAMES, deathText, flagLine } from "./skimmerLogic";
import { CROSSHAIR_COLORS, crosshairCursor, drawShip, interimShip, muzzle, overEnemy, quadrantPlate, setShipArt, type ShipState } from "./skimmerShip";

const near = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-9);
/** a polygon's points as a set (order-free), rounded */
const ptSet = (p: number[]) => new Set(Array.from({ length: p.length / 2 }, (_, i) => `${p[2 * i].toFixed(6)},${p[2 * i + 1].toFixed(6)}`.replace(/-0\.000000/g, "0.000000")));

describe("the interim ship: a circle of 4 quadrants, no turret", () => {
  it("4-fold rotational symmetry: quadrant k is quadrant 0 turned k x 90 degrees", () => {
    const q0 = quadrantPlate(0);
    for (let k = 1; k < 4; k++) {
      const a = (k * Math.PI) / 2, rot: number[] = [];
      for (let i = 0; i < q0.length; i += 2) rot.push(q0[i] * Math.cos(a) - q0[i + 1] * Math.sin(a), q0[i] * Math.sin(a) + q0[i + 1] * Math.cos(a));
      expect(near(rot, quadrantPlate(k))).toBe(true);
    }
  });
  it("mirror symmetry: the whole ship maps onto itself mirrored across x, y and the diagonals", () => {
    const all = [0, 1, 2, 3].flatMap((k) => quadrantPlate(k));
    const set = ptSet(all);
    for (const m of [(x: number, y: number) => [x, -y], (x: number, y: number) => [-x, y], (x: number, y: number) => [y, x], (x: number, y: number) => [-y, -x]]) {
      const mir: number[] = [];
      for (let i = 0; i < all.length; i += 2) mir.push(...m(all[i], all[i + 1]));
      expect(ptSet(mir)).toEqual(set);
    }
  });
  it("nothing sticks out of the circle (no turret, no prow): every drawn point is within the hull radius", () => {
    const pts: number[] = [];
    const g: any = new Proxy({}, { get: (_t, k) => (k === "moveTo" || k === "lineTo" ? (x: number, y: number) => pts.push(Math.hypot(x - 100, y - 100)) :
      k === "arc" ? (x: number, y: number, r: number) => pts.push(Math.hypot(x - 100, y - 100) + r) : () => {}), set: () => true });
    interimShip(g, { x: 100, y: 100, team: 0, level: 4, shield: false, pen: false, carrying: false, moving: true, mine: false, now: 0 });
    // the shadow sits 5 px off; the hull itself is within R
    expect(Math.max(...pts.filter((d) => d <= PHYS.radius + 0.001 || d > PHYS.radius + 4.9))).toBeLessThanOrEqual(PHYS.radius + 5.001);
    expect(pts.filter((d) => d > PHYS.radius + 0.001 && d < PHYS.radius + 4.9).length).toBe(0);
  });
});

describe("the drawShip seam (owner: no aim cues, especially ones other players would see)", () => {
  it("takes no aim: ShipState has no aim field, and the artist's art receives exactly the state", () => {
    const got: ShipState[] = [];
    setShipArt((_g, s) => got.push(s));
    const s: ShipState = { x: 1, y: 2, team: 1, level: 2, shield: false, pen: false, carrying: true, moving: false, mine: true, now: 9 };
    drawShip({} as CanvasRenderingContext2D, s);
    setShipArt(null);
    expect(got).toEqual([s]);
    expect(Object.keys(s)).not.toContain("a");
    expect(Object.keys(s).some((k) => /aim|angle|turret|heading/i.test(k))).toBe(false);
  });
  it("the laser leaves the hull rim toward the mouse", () => {
    const m = muzzle(100, 100, 200, 100);
    expect(m.x).toBeCloseTo(100 + PHYS.radius + 2, 9);
    expect(m.y).toBeCloseTo(100, 9);
  });
});

describe("the crosshair cursor (own screen only)", () => {
  it("is a crosshair that changes colour over an enemy", () => {
    const idle = crosshairCursor(false), hot = crosshairCursor(true);
    expect(idle).toContain(encodeURIComponent(CROSSHAIR_COLORS.idle));
    expect(hot).toContain(encodeURIComponent(CROSSHAIR_COLORS.enemy));
    expect(idle).not.toBe(hot);
    expect(idle).toMatch(/16 16, crosshair$/);
  });
  it("hovers by the drawn positions: enemies only, within the hull", () => {
    const ships = [{ x: 100, y: 100, tm: 0 }, { x: 300, y: 100, tm: 1 }];
    expect(overEnemy(ships, 0, 305, 103)).toBe(true);
    expect(overEnemy(ships, 0, 102, 100)).toBe(false); // a teammate
    expect(overEnemy(ships, 0, 330, 100)).toBe(false); // off the hull
    expect(overEnemy(ships, undefined, 300, 100)).toBe(false); // watching
  });
});

// ------------------------------------------------------------------------------- V4: bolt sync
/** Your ship at (sx, 300) moving +x at 240 px/s fires toward +y at t=0 with seq 7 (200 ms RTT). The server bolt leaves
 *  its own muzzle 100 ms later (one-way) and its first view row arrives at 200 ms. */
function ownShot(serverLagPx = 0) {
  const t = new BoltTracker(), sp = 800, R = PHYS.radius + 2;
  const drawn = { x: 400, y: 300 };
  const m = muzzle(drawn.x, drawn.y, drawn.x, drawn.y + 100);
  t.fire(7, m.x, m.y, 0, 1, sp, 0, 0);
  const shooter = () => false;
  const frames: { t: number; xs: number[]; ys: number[] }[] = [];
  // the server's bolt: fired at its ship (drawn - lag) at server time 100 ms; rows every 66 ms from 100 ms on (arrive +100)
  const sx = drawn.x - serverLagPx, sy0 = 300 + R;
  for (let now = 0; now <= 500; now += 1000 / 60) {
    const rows: number[][] = [];
    const snap = Math.floor((now - 200) / 66.7) * 66.7 + 100; // the newest server time seen
    if (now >= 200 && snap >= 100) rows.push([55, sx, sy0 + (sp * (snap - 100)) / 1000, 0, sp, 0, 7]);
    t.sync(rows, (now - 100 - snap) / 1000, now, shooter);
    frames.push({ t: now, xs: t.list.map((b) => b.x), ys: t.list.map((b) => b.y) });
  }
  return { t, frames, m };
}

describe("V4: own bolts are predicted and adopted, others start at their shooter", () => {
  it("one shot draws exactly one bolt, from the drawn muzzle, and never jumps more than 2 px at 200 ms RTT", () => {
    const { frames, m } = ownShot(0);
    expect(frames[0].xs.length).toBe(1);
    expect(Math.hypot(frames[0].xs[0] - m.x, frames[0].ys[0] - m.y)).toBeLessThan(1); // first point at the drawn muzzle
    for (const f of frames) expect(f.xs.length).toBeLessThanOrEqual(1);
    for (let i = 1; i < frames.length; i++) {
      if (!frames[i].xs.length || !frames[i - 1].xs.length) continue;
      const step = Math.hypot(frames[i].xs[0] - frames[i - 1].xs[0], frames[i].ys[0] - frames[i - 1].ys[0]);
      expect(Math.abs(step - 800 / 60)).toBeLessThan(2); // flight speed, plus at most 2 px of correction
    }
  });
  it("a drawn ship ahead of the server (prediction lead 20 px): still one bolt, no jump, onto the server path in 100 ms", () => {
    const { frames } = ownShot(20);
    for (const f of frames) expect(f.xs.length).toBeLessThanOrEqual(1);
    for (let i = 1; i < frames.length; i++) {
      if (!frames[i].xs.length || !frames[i - 1].xs.length) continue;
      const dx = frames[i].xs[0] - frames[i - 1].xs[0], dy = frames[i].ys[0] - frames[i - 1].ys[0];
      expect(Math.abs(Math.hypot(dx, dy) - 800 / 60)).toBeLessThan(2);
    }
    const adopted = frames.find((f) => f.t >= 200)!.t;
    const late = frames.find((f) => f.t >= adopted + BOLT_FADE_MS + 1)!;
    expect(Math.abs(late.xs[0] - 380)).toBeLessThan(0.01); // on the server's line
  });
  it("a remote bolt's first drawn point is its shooter's drawn muzzle, and it converges onto the server path within 100 ms", () => {
    const t = new BoltTracker();
    const ship = { x: 500, y: 200 }; // drawn (interpolated) shooter
    const row = [9, 530, 200, 800, 0, 1]; // the server path already 30 px out (rows are newer than the drawn ships)
    t.sync([row], 0, 0, (r, out) => { const m = muzzle(ship.x, ship.y, ship.x + r[3], ship.y + r[4]); out.x = m.x; out.y = m.y; return true; });
    const m = muzzle(ship.x, ship.y, ship.x + 1, ship.y);
    expect(Math.hypot(t.list[0].x - m.x, t.list[0].y - m.y)).toBeLessThan(1);
    t.sync([row], 0.1, 100, () => false);
    expect(Math.abs(t.list[0].x - (530 + 80))).toBeLessThan(0.01);
    expect(t.list.length).toBe(1);
  });
  it("a shot the server never confirms goes away; the energy estimate holds back unconfirmed shots", () => {
    const t = new BoltTracker();
    expect(t.ready(0, 200, 25, 10)).toBe(true);
    t.fire(1, 0, 0, 1, 0, 800, 0, 0);
    expect(t.ready(100, 200, 25, 10)).toBe(false); // the refire gap
    t.fire(2, 0, 0, 1, 0, 800, 0, 250);
    expect(t.ready(500, 200, 25, 10)).toBe(false); // 25 energy - 2 unconfirmed shots < one more
    t.sync([], 0, 1000, () => false);
    expect(t.list.length).toBe(0);
  });
});

// ------------------------------------------------------------------------------- owner 2026-12-13: space, not fantasy
const FANTASY = ["arcane", "rune", "wisp", "flask", "rampart", "banner", "obelisk", "skiff", "mana", "spell", "ward", "ember",
  "verdigris", "ley", "magic", "sorcer", "wizard", "sail", "crystal", "prow", "sank", "sunk"];
const fantasyIn = (t: string) => FANTASY.filter((w) => new RegExp(`\\b${w}`, "i").test(t));
/** The sentences a source file can show: string literals with a space, comments and `${...}` code removed. */
function shownStrings(file: string): string[] {
  const src = readFileSync(new URL(file, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
  const out: string[] = [];
  for (const m of src.matchAll(/"([^"\n]*)"|`([^`]*)`|'([^'\n]*)'/g)) {
    const t = (m[1] ?? m[2] ?? m[3] ?? "").replace(/\$\{[^}]*\}/g, "");
    if (t.includes(" ")) out.push(t);
  }
  return out;
}

describe("no fantasy words in anything Skimmer shows", () => {
  it("team names, messages, death and flag lines, the info card", () => {
    const info = infoFor("skimmer-skirmish")!;
    const texts = [...TEAM_NAMES, ...Object.values(MSG_TEXT), info.tagline, info.fun, ...info.controls,
      deathText(null, {}).title, deathText({ by: "A", bt: 1, w: "bolt" }, { bolt: { name: "laser", counter: "" } }).title,
      ...["back", "taken", "dropped", "returned", "captured"].flatMap((e) => [0, 1, 2].map((tm) => flagLine({ e, tm, who: "A" })))];
    for (const t of texts) expect(fantasyIn(t), t).toEqual([]);
  });
  it("every sentence in the game's client source", () => {
    for (const f of ["./skimmer.ts", "./skimmerLogic.ts", "./skimmerShip.ts", "./skimmerSpace.ts"])
      for (const t of shownStrings(f)) expect(fantasyIn(t), `${f}: ${t}`).toEqual([]);
  });
});

describe("verify fix 2: your bolt ends at the enemy's drawn hull", () => {
  it("stops being drawn the frame it crosses an enemy hull, never flies on past it; friends and the wreck don't stop it", async () => {
    const { BoltTracker: BT, segCircle } = await import("./skimmerLogic");
    expect(segCircle(0, 0, 100, 0, 50, 10, 12)).toBe(true);
    expect(segCircle(0, 0, 100, 0, 50, 20, 12)).toBe(false);
    const t = new BT();
    t.fire(3, 100, 100, 1, 0, 800, 0, 0);
    const hulls = [{ x: 140, y: 100, tm: 0 }, { x: 200, y: 100, tm: 1, fa: 1 }, { x: 260, y: 104, tm: 1 }];
    let spentAt = -1;
    for (let now = 0; now <= 400; now += 1000 / 60) {
      t.sync([], 0, now, () => false, null, hulls);
      const b = t.list[0];
      if (!b) break;
      if (b.spent && spentAt < 0) spentAt = now;
      if (!b.spent) expect(b.x).toBeLessThan(260 + 12 + 800 / 60);
    }
    expect(spentAt).toBeGreaterThan(0);
    expect(100 + (800 * spentAt) / 1000).toBeLessThan(260 + 12 + 800 / 60 + 1); // within a frame of the hull
    // the server's row (seq 3) keeps being matched to the spent bolt: no second bolt is drawn
    const t2 = new BT();
    t2.fire(3, 100, 100, 1, 0, 800, 0, 0);
    t2.sync([], 0, 200, () => false, null, hulls);
    expect(t2.list[0].spent).toBe(true);
    t2.sync([[5, 250, 100, 800, 0, 0, 3]], 0, 216, () => true, null, hulls);
    expect(t2.list.length).toBe(1);
    expect(t2.list[0].spent).toBe(true);
  });
});
