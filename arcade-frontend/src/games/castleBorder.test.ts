// Castle Squabble's camera never clamps and a landscape border fills past the map's ends (follow-up to plan
// docs/feedback-2026-12-13.md step 11; owner: the follow camera keeps the character centred, the world edge never
// shows, no letterbox). Corners and edges at several windows: the border covers the view; Manual stops only where the
// map would leave the screen; border pieces are off the map (unwalkable) and culled like the lane's table.
import { describe, expect, it } from "vitest";
import { cameraAt, fitView, followTarget, halfViewUnits, panBoundX, playViewH, SUPPORTED_WINDOWS, viewRect, visible } from "./castleCamera";
import { grassRect } from "./castleGround";
import { spriteSize } from "./castleLook";
import {
  ALL_LANDMARKS, BORDER, BORDER_GAP, borderLandmarks, footprint, LANDMARKS, MAP_H, MAP_W, MAX_W, SPRITES, visibleRange,
} from "./castleLandmarksLogic";

const W = MAP_W, H = MAP_H, CX = [1005, 11005], CY = 525, CR = 60;
const game = (tm?: number) => ({ w: W, h: H, cx: CX, cyy: CY, cr: CR, me: tm == null ? undefined : { tm } });

function shot(ww: number, wh: number, tm: number, x: number) {
  const { v, s } = fitView(viewRect(ww, playViewH(wh), tm), W, H);
  const at = cameraAt(x, CY, v, s, W, H);
  return { v, s, at, box: visible(at.f, v) };
}
/** The camera spots a player can reach at each end: Follow on either castle, Manual scrolled fully left / right. */
function corners(ww: number, wh: number) {
  const { v, s } = fitView(viewRect(ww, playViewH(wh), 0), W, H);
  return [
    { name: "follow west", tm: 0, x: followTarget(game(0))[0] },
    { name: "follow east", tm: 1, x: followTarget(game(1))[0] },
    { name: "manual left", tm: 0, x: panBoundX(-1e9, v, s, game(0)) },
    { name: "manual right", tm: 0, x: panBoundX(1e9, v, s, game(0)) },
  ];
}

describe("the landscape border covers the view at every corner and edge", () => {
  it("BORDER is at least half the widest supported view", () => {
    const most = Math.max(...SUPPORTED_WINDOWS.map(([ww, wh]) => halfViewUnits(ww, wh, W, H)));
    expect(BORDER).toBeGreaterThanOrEqual(most);
    expect(most).toBeGreaterThan(1500); // sanity: an ultrawide or a phone held sideways shows a lot
  });

  it("at every window, Follow on each castle and Manual at each end show only map + border, the full height, no bars", () => {
    for (const [ww, wh] of SUPPORTED_WINDOWS) {
      for (const c of corners(ww, wh)) {
        const tag = `${ww}x${wh} ${c.name}`;
        const { box, v } = shot(ww, wh, c.tm, c.x);
        expect(v.w, tag).toBe(ww); // edge to edge: no pillarbox
        expect(box.x0, tag).toBeGreaterThanOrEqual(-BORDER);
        expect(box.x1, tag).toBeLessThanOrEqual(W + BORDER);
        expect(box.y0, tag).toBeGreaterThanOrEqual(-1e-6); // the map's full height or less: no edge above or below
        expect(box.y1, tag).toBeLessThanOrEqual(H + 1e-6);
        const g = grassRect(box.x0, box.x1, H); // the ground fill covers the whole view, border included
        expect(g.x, tag).toBeLessThanOrEqual(box.x0);
        expect(g.x + g.w, tag).toBeGreaterThanOrEqual(box.x1);
        expect(g.y <= box.y0 && g.y + g.h >= box.y1, tag).toBe(true);
      }
    }
  });

  it("Follow keeps your castle centred at the map's end (no clamp)", () => {
    for (const [ww, wh] of SUPPORTED_WINDOWS) {
      for (const tm of [0, 1]) {
        const { box } = shot(ww, wh, tm, followTarget(game(tm))[0]);
        expect((box.x0 + box.x1) / 2, `${ww}x${wh} ${tm}`).toBeCloseTo(CX[tm], 6);
      }
    }
  });

  it("Manual stops only where the map would leave the screen (and keeps the end castle whole, owner 2026-12-09)", () => {
    const half = spriteSize(CR) / 2;
    for (const [ww, wh] of SUPPORTED_WINDOWS) {
      const { v, s } = fitView(viewRect(ww, playViewH(wh), 0), W, H);
      const lo = panBoundX(-1e9, v, s, game(0)), hi = panBoundX(1e9, v, s, game(0));
      const tag = `${ww}x${wh}`;
      expect(lo, tag).toBeGreaterThanOrEqual(0); // the centre is over the map: half the screen at least is map
      expect(hi, tag).toBeLessThanOrEqual(W);
      const L = shot(ww, wh, 0, lo).box, R = shot(ww, wh, 0, hi).box;
      const e = 1e-6;
      expect(L.x0 <= CX[0] - half + e && L.x1 >= CX[0] + half - e, tag).toBe(true);
      expect(R.x0 <= CX[1] - half + e && R.x1 >= CX[1] + half - e, tag).toBe(true);
      // where the castle allows it, the pan goes right up to the map's edge at the centre (the border shows)
      if (v.w / s / 2 >= CX[0] + half) { expect(lo, tag).toBe(0); expect(hi, tag).toBe(W); expect(L.x0, tag).toBeLessThan(0); }
      // between the ends nothing stops it
      for (const x of [lo, (lo + hi) / 2, hi]) expect(panBoundX(x, v, s, game(0)), tag).toBe(x);
    }
  });
});

describe("the border pieces", () => {
  it("lie off the map on both sides (unwalkable: no unit, building or click reaches them) and fill out to BORDER", () => {
    for (const side of [-1, 1] as const) {
      const list = borderLandmarks(side);
      expect(list.length).toBeGreaterThan(20);
      for (const l of list) {
        const f = footprint(l);
        if (side < 0) expect(f.x1, l.id).toBeLessThanOrEqual(-BORDER_GAP + 1);
        else expect(f.x0, l.id).toBeGreaterThanOrEqual(W + BORDER_GAP - 1);
        expect(l.y, l.id).toBeGreaterThan(0);
        expect(l.y, l.id).toBeLessThan(H);
        expect(SPRITES[l.id].kind, l.id).not.toBe("banner"); // the middle's markers stay unique
      }
      // no stretch of plain lawn wider than 600 u anywhere in the border (every screen of it reads as land)
      const xs = list.map((l) => Math.abs(side < 0 ? l.x : l.x - W)).sort((a, b) => a - b);
      expect(xs[0]).toBeLessThan(600);
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1]).toBeLessThan(600);
      expect(xs[xs.length - 1]).toBeGreaterThanOrEqual(BORDER);
    }
  });

  it("are the same every load (no rng) and the two sides differ (not a mirror)", () => {
    expect(borderLandmarks(-1)).toEqual(borderLandmarks(-1));
    const west = borderLandmarks(-1).map((l) => l.id), east = borderLandmarks(1).map((l) => l.id);
    expect(west).not.toEqual(east);
  });

  it("ALL_LANDMARKS keeps the lane's table and is in x order (the cull's early exit relies on it)", () => {
    for (const l of LANDMARKS) expect(ALL_LANDMARKS).toContain(l);
    for (let i = 1; i < ALL_LANDMARKS.length; i++) expect(ALL_LANDMARKS[i].x).toBeGreaterThanOrEqual(ALL_LANDMARKS[i - 1].x);
  });

  it("the cull finds exactly the border pieces in view at the corners (brute force), a handful each", () => {
    const rects = new Float32Array(ALL_LANDMARKS.length * 4);
    ALL_LANDMARKS.forEach((l, i) => { const s = SPRITES[l.id]; rects.set([l.x - s.w / 2, l.y - s.h, s.w, s.h + s.d / 2], i * 4); });
    for (const [ww, wh] of SUPPORTED_WINDOWS) {
      for (const c of corners(ww, wh)) {
        const { box } = shot(ww, wh, c.tm, c.x);
        const got = visibleRange(rects, box.x0, box.x1, box.y0, box.y1, [], MAX_W);
        const brute = ALL_LANDMARKS.map((_, i) => i).filter((i) => {
          const [rx, ry, rw, rh] = rects.subarray(i * 4, i * 4 + 4);
          return !(rx + rw < box.x0 || rx > box.x1 || ry > box.y1 || ry + rh < box.y0);
        });
        expect(got, `${ww}x${wh} ${c.name}`).toEqual(brute);
        expect(got.length, `${ww}x${wh} ${c.name}`).toBeLessThan(120); // M7: one drawImage each, culled
      }
    }
  });
});
