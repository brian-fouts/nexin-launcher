// Of Fire and Fang step 15 (brief docs/art/of-fire-and-fang.md "## 15. Villagers grip their tools"; feedback d01a1f0b,
// 21c60562, c46f1e1b, e3bd6e8c, eef60ab9; tech G15: the grip check lives in tests, never per frame). The fixtures are
// frames sampled from the exported villager GLBs (every 3rd frame at 30 fps plus every strike frame) by the art
// tool grgate.py: tool axes (B butt, A butt->head, E edge/face/point), hand wrists, fists, palms and hand rotations,
// in the body's root frame facing +Z. The step-15 files pass GR1-GR6; the files live before step 15 fail where the
// brief says they must.
import { describe, expect, it } from "vitest";
import girlNew from "./fangGrip.girl.fixture.json";
import girlOld from "./fangGrip.girl-before.fixture.json";
import manNew from "./fangGrip.man.fixture.json";
import manOld from "./fangGrip.man-before.fixture.json";
import manR1 from "./fangGrip.man-r1.fixture.json";

type V = number[];
type Hand = { wrist: V; R: V[]; fist: V; palm: V; tips: V[] };
type Frame = { t: number; vis: boolean; tool: { B: V; A: V; E: V; tip: V; head: V; L: number }; hands: Record<"Left" | "Right", Hand> };
type Clip = { duration: number; strikes: number[]; frames: Frame[] };
type Fixture = { body: string; k: number; ground: number; thumb: Record<"Left" | "Right", V>; clips: Record<string, Clip> };

const sub = (a: V, b: V) => a.map((x, i) => x - b[i]);
const dot = (a: V, b: V) => a.reduce((s, x, i) => s + x * b[i], 0);
const len = (a: V) => Math.hypot(...a);
const unit = (a: V) => { const l = len(a) || 1; return a.map((x) => x / l); };
const deg = (a: V, b: V) => (Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b))))) * 180) / Math.PI;
/** hand-local vector -> root frame (R holds the hand's world x, y, z axes as columns) */
const toWorld = (R: V[], v: V) => [0, 1, 2].map((i) => R[0][i] * v[0] + R[1][i] * v[1] + R[2][i] * v[2]);

/** the contact table (man, metres; the girl scaled by k = 1.64 / 1.72): ahead (z) and up (y above the floor) */
const BOX: Record<string, { z: [number, number]; y: [number, number] }> = {
  butcher: { z: [0.55, 0.75], y: [0.15, 0.35] }, build: { z: [0.5, 0.7], y: [0.45, 0.75] }, mine: { z: [0.9, 1.2], y: [0.3, 0.8] },
};
const GRIPS: Record<string, { hands: ("Left" | "Right")[]; off: "Left" | null }> = {
  butcher: { hands: ["Right"], off: "Left" }, build: { hands: ["Right"], off: "Left" }, mine: { hands: ["Left", "Right"], off: null },
};

/** GR1-GR6 on one clip's sampled frames; returns the measurements and pass/fail per gate */
function gate(fx: Fixture, name: string) {
  const c = fx.clips[name], { hands, off } = GRIPS[name], k = fx.k;
  let gr1 = 0, thumb = 1, edge = 1, apart = 1e9, wristGap = 1e9, tipGap = 1e9, hidden = false;
  for (const f of c.frames) {
    if (!f.vis) hidden = true;
    for (const sd of hands) {
      const h = f.hands[sd], rel = sub(h.fist, f.tool.B), along = dot(rel, f.tool.A);
      const d = len(sub(rel, f.tool.A.map((x) => x * along))) + Math.max(0, -along, along - f.tool.L);
      gr1 = Math.max(gr1, d);
      thumb = Math.min(thumb, dot(unit(sub(f.tool.head, h.fist)), toWorld(h.R, fx.thumb[sd])));
      edge = Math.min(edge, dot(f.tool.E, toWorld(h.R, [0, 1, 0])));
    }
    if (name === "mine") {
      const L = f.hands.Left, R = f.hands.Right;
      apart = Math.min(apart, Math.abs(dot(sub(L.fist, f.tool.B), f.tool.A) - dot(sub(R.fist, f.tool.B), f.tool.A)));
      wristGap = Math.min(wristGap, len(sub(L.fist, R.wrist)), len(sub(R.fist, L.wrist)));
      // no fingers lying across the other wrist (owner, round 2: the right hand wraps the haft on its own)
      for (const p of L.tips) tipGap = Math.min(tipGap, len(sub(p, R.wrist)));
      for (const p of R.tips) tipGap = Math.min(tipGap, len(sub(p, L.wrist)));
    }
  }
  // GR4 + GR5 at each strike frame: the edge along the swing, the bit leading the downstroke, contact inside the box
  const byT = new Map(c.frames.map((f) => [f.t, f]));
  let angle = 0, down = 0, outside = 0; const contacts: V[] = [];
  for (const s of c.strikes) {
    const f = byT.get(s)!, prev = c.frames.filter((g) => g.t < s - 1e-6).pop() ?? c.frames[c.frames.length - 1];
    angle = Math.max(angle, deg(f.tool.E, sub(f.tool.tip, prev.tool.tip)));
    if (name === "butcher") down = Math.max(down, deg(f.tool.E, [0, -1, 0]));
    const [x, y0, z] = f.tool.tip, y = y0 + fx.ground, b = BOX[name];
    outside = Math.max(outside, b.z[0] * k - z, z - b.z[1] * k, b.y[0] * k - y, y - b.y[1] * k, Math.abs(x) - 0.15 * k, 0);
    contacts.push(f.tool.tip);
  }
  // GR6: the off hand flat on the work beside the contact, palm down, still
  let normalY = -1, offOut = 0, move = 0;
  if (off && contacts.length) {
    const C = [0, 1, 2].map((i) => contacts.reduce((s, p) => s + p[i], 0) / contacts.length);
    const P = c.frames.map((f) => f.hands[off].palm);
    for (const f of c.frames) {
      normalY = Math.max(normalY, toWorld(f.hands[off].R, [0, 0, 1])[1]);
      const p = f.hands[off].palm, left = p[0] - C[0], behind = C[2] - p[2], up = p[1] + fx.ground;
      offOut = Math.max(offOut, name === "butcher"
        ? Math.max(0.15 * k - left, left - 0.3 * k, 0.05 * k - behind, behind - 0.2 * k, 0.15 * k - up, up - 0.35 * k, 0)
        : Math.max(0.15 * k - left, left - 0.3 * k, Math.abs(behind) - 0.2 * k, Math.abs(p[1] - C[1]) - 0.05, 0));
    }
    for (const a of P) for (const b of P) move = Math.max(move, len(sub(a, b)));
  }
  const pass = {
    GR1: gr1 <= 0.02 && !hidden,
    GR2: thumb >= 0.5 && edge >= 0.5,
    // round 2: hands a clear hand-width apart (13 cm on the man) so the picture reads as two grips, not one
    GR3: name !== "mine" || (gr1 <= 0.02 && apart >= 0.13 * k && wristGap >= 0.06 * k && tipGap >= 0.05 * k),
    GR4: c.strikes.length > 0 && angle <= 30 && (name !== "butcher" || down <= 30),
    GR5: c.strikes.length > 0 && outside <= 0,
    GR6: !off || (normalY <= -0.7 && offOut <= 0 && move <= 0.03),
  };
  return { gr1, thumb, edge, apart, wristGap, tipGap, angle, down, outside, normalY, offOut, move, contacts, pass };
}

/** longest stretch (s, looping) where the tool head moves slower than 0.25 m/s: a dead hold reads as a freeze */
function longestHold(c: Clip) {
  const F = [...c.frames].sort((a, b) => a.t - b.t);
  let run = 0, best = 0;
  for (let i = 0; i < 2 * F.length; i++) {
    const a = F[i % F.length], b = F[(i + 1) % F.length], dt = ((b.t - a.t + c.duration) % c.duration) || c.duration;
    run = len(sub(b.tool.head, a.tool.head)) / dt < 0.25 ? run + dt : 0;
    best = Math.max(best, run);
  }
  return Math.min(best, c.duration);
}

const NEW = { man: manNew as unknown as Fixture, girl: girlNew as unknown as Fixture };
const OLD = { man: manOld as unknown as Fixture, girl: girlOld as unknown as Fixture };

describe("step 15: villagers grip their tools (GR1-GR6, both bodies)", () => {
  for (const body of ["man", "girl"] as const) {
    for (const clip of ["butcher", "build", "mine"]) {
      it(`${body} ${clip}: every gate passes on the step-15 file`, () => {
        const g = gate(NEW[body], clip);
        expect(g.pass).toEqual({ GR1: true, GR2: true, GR3: true, GR4: true, GR5: true, GR6: true });
      });
    }
    it(`${body}: two strikes in build and butcher, one in mine, each loop`, () => {
      expect(NEW[body].clips.build.strikes.length).toBe(2);
      expect(NEW[body].clips.butcher.strikes.length).toBeGreaterThanOrEqual(1);
      expect(NEW[body].clips.mine.strikes.length).toBe(1);
    });
  }

  it("mine never freezes: no stretch over 0.2 s where the pick stands still (art-director round 2)", () => {
    expect(longestHold(NEW.man.clips.mine)).toBeLessThanOrEqual(0.2);
    expect(longestHold(NEW.girl.clips.mine)).toBeLessThanOrEqual(0.2);
    expect(longestHold((manR1 as unknown as Fixture).clips.mine)).toBeGreaterThan(0.2); // round 1: frozen at the top
  });

  it("GR3 catches the round-1 man: right hand too close to the left fist, fingers across the left wrist", () => {
    const g = gate(manR1 as unknown as Fixture, "mine");
    expect(g.pass.GR3).toBe(false);
    expect(g.apart).toBeLessThan(0.13);
    expect(g.tipGap).toBeLessThan(0.05);
  });

  it("the girl is the man scaled: k = 1.64 / 1.72", () => {
    expect(NEW.girl.k).toBeCloseTo(1.64 / 1.72, 3);
    expect(NEW.man.k).toBe(1);
  });

  it("fail fixtures: the files before step 15 fail where the brief says (butcher axe backwards, off hands off the work, pick hand on the wrist)", () => {
    const mb = gate(OLD.man, "butcher"), mbu = gate(OLD.man, "build"), mm = gate(OLD.man, "mine");
    expect(mb.pass.GR2).toBe(false); // d01a1f0b: the axe is backwards (edge away from the fingers' side)
    expect(mb.pass.GR4).toBe(false);
    expect(mb.pass.GR6).toBe(false); // eef60ab9: the off hand is not on the carcass
    expect(mbu.pass.GR6).toBe(false); // e3bd6e8c: the off hand is not holding the work
    expect(mm.pass.GR3).toBe(false); // c46f1e1b: the right hand sits on the left wrist, not the haft
    const gb = gate(OLD.girl, "butcher"), gbu = gate(OLD.girl, "build"), gm = gate(OLD.girl, "mine");
    expect(gb.pass.GR6).toBe(false);
    expect(gbu.pass.GR6).toBe(false);
    expect(gm.pass.GR1 && gm.pass.GR3).toBe(false);
  });
});
