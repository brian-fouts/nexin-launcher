// Of Fire and Fang step 7 (art brief 7.1 / 7.2, cto K1-K4, CL3): edge plaques from the player's own view only, on the
// canvas edge (an on-screen last-known spot on the top edge, pointing down), never over the view; the bell, report and
// missing / back lines are info-slot lines with no position.
import { describe, expect, it } from "vitest";
import { MARKER_STYLE, compassGlyph } from "./fangIcons";
import {
  PLAQUE_GAP, PLAQUE_H, PLAQUE_INSET, PLAQUE_MARGIN, PLAQUE_MAX, PLAQUE_W, PlaqueFades, bellLine, calm, drawPlaque,
  noticeLine, placePlaques, plaqueWants, reportLine, type KnowRow,
} from "./fangKnow";

const W = 1280, H = 720;
// a flat top-down view: 1 m = 10 px, the hero (0, 0) at the centre, +y (north) up
const screen = (x: number, y: number): [number, number] => [W / 2 + x * 10, H / 2 - y * 10];

describe("step 7 edge plaques", () => {
  it("humans: a live vampire on screen gets none, off screen a live plaque on that edge; last-known plaques greyed", () => {
    const live: [number, number, number, number][] = [[7, 1, 10, 0], [8, 1, 200, 0]];
    const known: KnowRow[] = [[9, 1, -300, 0, 12], [10, 2, 5, 5, 3]]; // a villager row is not a human's marker
    const ps = placePlaques(plaqueWants(0, live, known, 0, 0), screen, W, H);
    expect(ps.map((p) => [p.id, p.kind, p.edge])).toEqual([[8, "vampireLive", "right"], [9, "vampireLast", "left"]]);
    expect(ps[0].x).toBe(W - PLAQUE_INSET);
    expect(ps[1].x).toBe(PLAQUE_INSET);
  });

  it("vampires: hero / townsperson last-known only (hood), never a live-human plaque, never a vampire's", () => {
    const known: KnowRow[] = [[3, 0, 100, 0, 1], [4, 2, -100, 0, 1], [5, 1, 0, 100, 1], [6, 3, 0, -100, 1]];
    const ws = plaqueWants(1, [[1, 0, 300, 0]], known, 0, 0);
    expect(ws.map((w) => [w.id, w.kind])).toEqual([[3, "humanLast"], [4, "humanLast"]]);
  });

  it("an on-screen last-known spot puts its plaque on the top edge at its x, pointing down, clear of the view", () => {
    const [p] = placePlaques(plaqueWants(0, [], [[9, 1, 12, -5, 4]], 0, 0), screen, W, H);
    expect(p).toMatchObject({ edge: "top", down: true, x: W / 2 + 120 });
    expect(p.y).toBe(PLAQUE_MARGIN + PLAQUE_H); // the tip; the plaque above it, in the top margin strip
  });

  it("at most 6, the nearest; the same kind within 10 degrees merges into the nearer; stacked 4 px apart", () => {
    const known: KnowRow[] = [];
    for (let i = 0; i < 10; i++) known.push([100 + i, 1, -200 - i * 50, (i - 5) * 60, 5]); // spread along the left
    known.push([200, 1, -2000, 0.5, 5]); // straight behind 100's bearing, farther: merged away
    const ps = placePlaques(plaqueWants(0, [], known, 0, 0), screen, W, H);
    expect(ps.length).toBeLessThanOrEqual(PLAQUE_MAX);
    expect(ps.some((p) => p.id === 200)).toBe(false);
    const ys = ps.filter((p) => p.edge === "left").map((p) => p.y).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) expect(ys[i] - ys[i - 1]).toBeGreaterThanOrEqual(PLAQUE_W + PLAQUE_GAP - 1e-9);
    for (const y of ys) { expect(y).toBeGreaterThanOrEqual(PLAQUE_MARGIN + PLAQUE_W / 2); expect(y).toBeLessThanOrEqual(H - PLAQUE_MARGIN - PLAQUE_W / 2); }
  });

  it("fades in over 0.15 s and out the same; live -> last known swaps over 0.3 s", () => {
    const f = new PlaqueFades();
    const p = { id: 1, kind: "vampireLive" as const, x: 10, y: 10, edge: "left" as const, down: false };
    f.update([p], 0, 0.075);
    expect([...f.items(0)][0].alpha).toBeCloseTo(0.5);
    f.update([p], 0.1, 0.1);
    expect([...f.items(0.1)][0].alpha).toBe(1);
    f.update([{ ...p, kind: "vampireLast" }], 1, 0.016);
    expect([...f.items(1.15)][0].mix).toBeCloseTo(0.5);
    f.update([], 2, 0.1);
    f.update([], 2.1, 0.1);
    expect([...f.items(2.1)].length).toBe(0);
  });

  it("draws with canvas paths only: no gradients, no shadowBlur, the style's iron", () => {
    const calls: string[] = [];
    const g: any = new Proxy({ globalAlpha: 1, fillStyle: "", strokeStyle: "", lineWidth: 1 }, {
      get: (t, k) => (k in t ? (t as any)[k] : (...a: unknown[]) => { calls.push(String(k)); return a; }),
      set: (t, k, v) => { (t as any)[k] = v; if (k === "fillStyle") calls.push(`fill:${v}`); return true; },
    });
    drawPlaque(g, { p: { id: 1, kind: "vampireLast", x: 12, y: 100, edge: "left", down: false }, alpha: 1, kind: "vampireLast", prev: "vampireLast", mix: 1 });
    expect(calls).toContain(`fill:${MARKER_STYLE.vampireLast.iron}`);
    expect(calls.some((c) => /Gradient|shadow/i.test(c))).toBe(false);
  });
});

describe("step 7 info lines", () => {
  it("the bell: a direction word and the compass glyph pointing that way, rust then bone; no place", () => {
    const l = bellLine({ d: 1 });
    expect(l.text).toBe("Bell: vampire seen to the north-east");
    expect(l.look).toEqual({ tone: "danger", svg: compassGlyph("ne") });
    expect(calm(l).look.tone).toBe("bone");
    expect(bellLine({ d: null }).text).toBe("Bell: rung in the village");
  });

  it("reports in bone, missing in rust, back in brass: names only", () => {
    expect(reportLine({ n: "Finn", kind: 1, ago: 40, at: "near the Hollow" })).toEqual({ text: "Finn saw the vampire near the Hollow, 40 s ago", look: { tone: "bone" } });
    expect(noticeLine({ k: "missing", n: "Greta", at: "west of the village" })).toEqual({ text: "Greta is missing (last seen west of the village)", look: { tone: "danger" } });
    expect(noticeLine({ k: "missing", n: "Greta" })).toEqual({ text: "Greta is missing", look: { tone: "danger" } });
    expect(noticeLine({ k: "back", n: "Greta" })).toEqual({ text: "Greta is back", look: { tone: "brass" } });
  });
});
