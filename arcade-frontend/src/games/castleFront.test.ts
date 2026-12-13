// Castle Squabble's own-front edge marker (plan "Feedback 2026-12-12" step 4, G5; step 1 brief item 8; art brief
// docs/art/arcade-hud.md "Own-front edge marker"): state, placement, fade, draw calls, nothing allocated per frame.
import { describe, expect, it } from "vitest";
import {
  ALERT_GAP, drawMarker, FRONT_FADE, FRONT_HOLD, FRONT_MOVE, FRONT_TINT, FRONT_WINDOW, FrontTracker, frontX, MARKER_H, MARKER_INSET,
  MARKER_MARGIN, MARKER_W, newPlace, placeMarker, TINT_FADE,
} from "./castleFront";

const flies = (k: string) => k === "wyrm" || k === "drake";
// rows: [id, kind, team, x, y, hp, fight, lvl]
const rows = [
  [1, "footman", 0, 3000, 500, 1, 0, 1], [2, "raider", 0, 4200, 520, 1, 0, 1], [3, "wyrm", 0, 9000, 400, 1, 0, 1],
  [4, "footman", 0, 8000, 500, 0, 0, 1], // fallen
  [5, "footman", 1, 7000, 500, 1, 0, 1], [6, "troll", 1, 6100, 500, 1, 0, 1], [7, "drake", 1, 2000, 500, 1, 0, 1],
];

describe("frontX: your team's frontmost ground unit", () => {
  it("team 0 = largest x, team 1 = smallest x; fliers, the other team and fallen units don't count", () => {
    expect(frontX(rows, 0, flies)).toBe(4200);
    expect(frontX(rows, 1, flies)).toBe(6100);
  });
  it("NaN with no ground unit", () => {
    expect(frontX([], 0, flies)).toBeNaN();
    expect(frontX([[3, "wyrm", 0, 9000, 400, 1, 0, 1]], 0, flies)).toBeNaN();
  });
});

/** Runs a tracker at 60 fps for `secs` with the front at x(t). */
function run(tr: FrontTracker, t0: number, secs: number, x: (t: number) => number, off = true) {
  let t = t0;
  for (let i = 0; i < Math.round(secs * 60); i++) { t += 1 / 60; tr.update(t, x(t), off, 1 / 60); }
  return t;
}

describe("FrontTracker: advancing / holding / falling back from your own units' x over the last 3 s", () => {
  it("holding while the front stands still", () => {
    const tr = new FrontTracker(1);
    run(tr, 0, 5, () => 4000);
    expect(tr.state).toBe("holding");
  });
  it("advancing when it moved >= 150 u toward the enemy in 3 s (team 0: +x), falling back when it lost >= 150 u", () => {
    const tr = new FrontTracker(1);
    let t = run(tr, 0, 4, () => 4000);
    t = run(tr, t, 3, (s) => 4000 + (s - 4) * 80); // 80 u/s: 240 u in 3 s
    expect(tr.state).toBe("advancing");
    t = run(tr, t, 2.5, () => 3500); // the leading units died: the front jumps back
    expect(tr.state).toBe("falling");
    run(tr, t, FRONT_WINDOW + FRONT_HOLD + 0.2, () => 3500);
    expect(tr.state).toBe("holding");
  });
  it("team 1 advances toward -x", () => {
    const tr = new FrontTracker(-1);
    const t = run(tr, 0, 4, () => 8000);
    run(tr, t, 3, (s) => 8000 - (s - 4) * 80);
    expect(tr.state).toBe("advancing");
  });
  it("just under the threshold is holding", () => {
    const tr = new FrontTracker(1);
    const t = run(tr, 0, 4, () => 4000);
    run(tr, t, 3, (s) => 4000 + (s - 4) * (FRONT_MOVE - 10) / 3);
    expect(tr.state).toBe("holding");
  });
  it("a state holds >= FRONT_HOLD s (no flicker)", () => {
    const tr = new FrontTracker(1);
    let t = run(tr, 0, 3.2, () => 4000);
    const changes: number[] = [];
    let last = tr.state;
    // the front saws back and forth by 400 u every 0.5 s: raw state flips constantly
    for (let i = 0; i < 600; i++) {
      t += 1 / 60;
      tr.update(t, 4000 + (Math.floor(t * 2) % 2) * 400, true, 1 / 60);
      if (tr.state !== last) { changes.push(t); last = tr.state; }
    }
    for (let i = 1; i < changes.length; i++) expect(changes[i] - changes[i - 1]).toBeGreaterThanOrEqual(FRONT_HOLD - 1e-9);
  });
  it("the tint cross-fades over TINT_FADE s; the emblem shape swaps at the midpoint", () => {
    const tr = new FrontTracker(1);
    let t = run(tr, 0, 4, () => 4000);
    t = run(tr, t, 3, (s) => 4000 + (s - 4) * 80);
    const at = tr.changedAt;
    expect(tr.prev).toBe("holding");
    expect(tr.mix(at)).toBe(0);
    expect(tr.emblem(at + TINT_FADE * 0.4)).toBe("holding");
    expect(tr.emblem(at + TINT_FADE * 0.6)).toBe("advancing");
    expect(tr.mix(at + TINT_FADE + 1e-9)).toBe(1);
  });
});

describe("the marker shows only while the front is off screen, and fades (no pop)", () => {
  it("fades in over FRONT_FADE when off screen, out when on screen or gone", () => {
    const tr = new FrontTracker(1);
    tr.update(0, 4000, false, 1 / 60);
    expect(tr.alpha).toBe(0);
    tr.update(1 / 60, 4000, true, 1 / 60);
    expect(tr.alpha).toBeGreaterThan(0);
    expect(tr.alpha).toBeLessThan(1); // fades, not pops
    run(tr, 1 / 60, FRONT_FADE + 0.02, () => 4000, true);
    expect(tr.alpha).toBe(1);
    tr.update(1, 4000, false, 1 / 60);
    expect(tr.alpha).toBeGreaterThan(0);
    run(tr, 1, FRONT_FADE + 0.02, () => 4000, false);
    expect(tr.alpha).toBe(0);
    run(tr, 2, 0.5, () => 4000, true);
    run(tr, 3, FRONT_FADE + 0.02, () => NaN, true); // all your ground units died: it fades out where it was
    expect(tr.alpha).toBe(0);
    expect(tr.x).toBe(4000);
  });
});

describe("placement (px, the same at every window size)", () => {
  const v = { left: 0, top: 60, w: 1512, h: 556 }, f = { s: 556 / 1050, ox: -1000, oy: 60 }, ch = 626, laneY = 525;
  const laneSy = laneY * f.s + f.oy;
  it("right edge for a front beyond the view's right, tip 12 px in, at the lane's y", () => {
    const p = placeMarker(newPlace(), 9000, laneY, f, v, ch, null);
    expect(p).toMatchObject({ side: 1, x: v.left + v.w - MARKER_INSET });
    expect(p.y).toBeCloseTo(laneSy, 6);
  });
  it("left edge for a front to the left", () => {
    const p = placeMarker(newPlace(), 100, laneY, f, v, ch, null);
    expect(p).toMatchObject({ side: -1, x: v.left + MARKER_INSET });
  });
  it("ALERT_GAP below the castle-alert arrow on the same edge (never overlapping it); ignores an alert on the other edge", () => {
    const alertAt = { x: v.left + 40, y: laneSy };
    const p = placeMarker(newPlace(), 100, laneY, f, v, ch, alertAt);
    expect(p.y).toBeCloseTo(laneSy + ALERT_GAP, 6);
    expect(p.y - MARKER_H / 2).toBeGreaterThan(alertAt.y + 18); // the arrow is 36 px tall
    expect(placeMarker(newPlace(), 9000, laneY, f, v, ch, alertAt).y).toBeCloseTo(laneSy, 6);
  });
  it("clamped clear of the top bar and the bottom panel", () => {
    expect(placeMarker(newPlace(), 9000, -1e5, f, v, ch, null).y - MARKER_H / 2).toBe(MARKER_MARGIN);
    expect(placeMarker(newPlace(), 9000, 1e5, f, v, ch, null).y + MARKER_H / 2).toBe(ch - MARKER_MARGIN);
  });
  it("writes into the object it is given (no allocation per frame)", () => {
    const out = newPlace();
    expect(placeMarker(out, 9000, laneY, f, v, ch, null)).toBe(out);
  });
  it("the brief's size: 30 x 36", () => {
    expect([MARKER_W, MARKER_H, MARKER_INSET, MARKER_MARGIN, ALERT_GAP]).toEqual([30, 36, 12, 12, 56]);
  });
});

/** A recording 2D context. */
function rec() {
  const calls: string[] = [], fills: string[] = [];
  let fillStyle = "";
  const g: any = new Proxy({ globalAlpha: 1, lineWidth: 1, strokeStyle: "" }, {
    get(o: any, k: string) {
      if (k in o) return o[k];
      if (k === "fillStyle") return fillStyle;
      return (..._a: any[]) => { calls.push(k); if (k === "fill" || k === "fillRect") fills.push(fillStyle); };
    },
    set(o: any, k: string, val: any) { if (k === "fillStyle") fillStyle = val; else o[k] = val; calls.push(`set ${k}`); return true; },
  });
  return { g, calls, fills };
}

describe("drawMarker: an iron plaque with a tinted emblem; path calls only", () => {
  it("draws nothing at alpha 0", () => {
    const { g, calls } = rec();
    drawMarker(g, newPlace(), new FrontTracker(1), 0, 1);
    expect(calls).toEqual([]);
  });
  it("iron plaque + the state's tint; no gradients, no shadowBlur; not the alert's red", () => {
    for (const st of ["advancing", "holding", "falling"] as const) {
      const tr = new FrontTracker(1);
      tr.update(0, 9000, true, 1);
      tr.force(st);
      const { g, calls, fills } = rec();
      drawMarker(g, { x: 1500, y: 300, side: 1 }, tr, 10, 1);
      expect(fills).toContain("#3d3f42");
      expect(fills[fills.length - 1]).toBe(FRONT_TINT[st]);
      expect(calls.some((c) => /Gradient|shadow/i.test(c))).toBe(false);
      expect(fills).not.toContain("#ff6b6b");
      expect(calls.filter((c) => c === "save").length).toBe(calls.filter((c) => c === "restore").length);
    }
  });
  it("tints are muted (no channel near neon), distinct, and none is a team colour", () => {
    const sat = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      return mx === 0 ? 0 : (mx - mn) / mx;
    };
    const tints = Object.values(FRONT_TINT);
    expect(new Set(tints).size).toBe(3);
    const lum = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
    for (const t of tints) { expect(sat(t)).toBeLessThan(0.7); expect(lum(t)).toBeLessThan(lum("#e0b553")); } // never brighter than the HUD gold
  });
});
