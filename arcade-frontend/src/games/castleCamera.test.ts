import { describe, expect, it } from "vitest";
import { barLayout } from "./commandBarLogic";
import { TOP_H } from "./hud";
import { spriteSize } from "./castleLook";
import { ALERT_QUIET, cameraAt, CastleAlert, EDGE, edgeArrow, fitView, followTarget, onScreen, panBoundX, panDir, SIDE, viewRect, visible } from "./castleCamera";

// the server's map (castle.py, plan "Feedback 2026-12-11" step 1: H 1050 = zoomed out 20%, 12 x 13 slots behind each
// castle; plan "Feedback 2026-12-12: a map five screens long" step 2: W 12010, the castle gap 10000): W, H, CASTLE_X,
// CASTLE_Y, CASTLE_R; a castle's paving pad is 170 half-wide
const W = 12010, H = 1050, CX = [1005, 11005], CY = 525, CR = 60, PAD = 170;
const game = (tm?: number) => ({ w: W, h: H, cx: CX, cyy: CY, me: tm == null ? undefined : { tm } });
/** The brief's windows: the canvas is the window less the top bar and the command bar (12 tiles at that width). */
const WINDOWS = [[1280, 720], [1366, 768], [1512, 860], [1920, 1080], [1024, 768], [1600, 1200], [2560, 1080], [1280, 600]];
const canvasH = (ww: number, wh: number) => wh - TOP_H - barLayout(12, ww).height;

function camera(cw: number, ch: number, tm: number | null, x: number, y: number) {
  const { v, s } = fitView(viewRect(cw, ch, tm), W, H);
  const at = cameraAt(x, y, v, s, W, H);
  return { v, s, ...at, box: visible(at.f, v) };
}

describe("castle camera: the full map height, always (owner 2026-12-09: no vertical scroll)", () => {
  it("the brief's view sizes and scales", () => {
    const exp: Record<string, [number, number]> = { // view h px, visible width (world units)
      // the command bar is a fixed two tile rows in every window (owner 2026-12-11: the hud never changes size)
      // the view fills the canvas width (owner 2026-12-11: no unused space): visible width = view.w * H / view.h
      // no strips above or below (owner 2026-12-13: castle HP, clock and hint are in the HUD): the view is the canvas
      "1280x720": [486, 2765], "1366x768": [534, 2686], "1512x860": [626, 2536], "1920x1080": [846, 2383],
      "1024x768": [534, 2013], "1600x1200": [966, 1739], "2560x1080": [846, 3177], "1280x600": [366, 3672],
    };
    for (const [ww, wh] of WINDOWS) {
      const { v, box } = camera(ww, canvasH(ww, wh), 0, 0, 0);
      const [vh, vis] = exp[`${ww}x${wh}`];
      expect(v.h, `${ww}x${wh}`).toBe(vh);
      expect(Math.abs(box.x1 - box.x0 - vis), `${ww}x${wh}`).toBeLessThan(1);
    }
  });

  it("(a) visible y0 = 0 and y1 = H at every window and every camera y", () => {
    for (const [ww, wh] of WINDOWS) {
      for (const tm of [0, 1, null]) {
        for (const y of [-1e6, 0, H / 2, 1e6]) {
          const { box, cy } = camera(ww, canvasH(ww, wh), tm, 2000, y);
          expect(box.y0, `${ww}x${wh} y=${y}`).toBeCloseTo(0, 6);
          expect(box.y1, `${ww}x${wh} y=${y}`).toBeCloseTo(H, 6);
          expect(cy).toBe(H / 2);
        }
      }
    }
  });

  it("(b) the view fills the canvas edge to edge at every window: no bars, visible width = view.w * H / view.h", () => {
    for (const [ww, wh] of WINDOWS) {
      const ch = canvasH(ww, wh);
      const base = viewRect(ww, ch, 0);
      const { box, v, s } = camera(ww, ch, 0, 2000, CY);
      expect(v, `${ww}x${wh}`).toEqual(base); // the full canvas, no pillarbox
      expect(v.w).toBe(ww);
      expect(s).toBeCloseTo(base.h / H, 9);
      expect(box.x1 - box.x0, `${ww}x${wh}`).toBeCloseTo(base.w * H / base.h, 6);
      expect(SIDE).toBe(0);
    }
  });

  it("a window wider than the whole map zooms to the map's width: still no bars, cropped top and bottom equally", () => {
    const base = viewRect(6000, 360, 0); // aspect 20:1, wider than W/H
    const { v, s } = fitView(base, W, H);
    expect(v).toEqual(base);
    expect(s).toBeCloseTo(6000 / W, 9);
    const box = visible(cameraAt(W / 2, CY, v, s, W, H).f, v);
    expect(box.x0).toBeCloseTo(0, 6);
    expect(box.x1).toBeCloseTo(W, 6);
    expect(box.y0 + box.y1).toBeCloseTo(H, 6); // centred on H/2
  });

  it("never clamps: the view centres wherever the camera is asked (step 11 follow-up)", () => {
    for (const [ww, wh] of WINDOWS) {
      for (const x of [-5000, 0, 800, W, W / 2, W + 5000]) {
        const { box, cx } = camera(ww, canvasH(ww, wh), 0, x, CY);
        expect(cx).toBe(x);
        expect((box.x0 + box.x1) / 2).toBeCloseTo(x, 6);
      }
    }
  });

  it("Follow centres on your own castle, never clamped (the border shows past the map's end)", () => {
    const [wx, wy] = followTarget(game(0));
    expect([wx, wy]).toEqual([CX[0], CY]);
    for (const [ww, wh] of WINDOWS) {
      const west = camera(ww, canvasH(ww, wh), 0, wx, wy).box;
      expect((west.x0 + west.x1) / 2).toBeCloseTo(CX[0], 6);
      const east = camera(ww, canvasH(ww, wh), 1, ...followTarget(game(1))).box;
      expect((east.x0 + east.x1) / 2).toBeCloseTo(CX[1], 6);
    }
    expect(camera(1280, canvasH(1280, 720), 0, wx, wy).box.x0).toBeLessThan(0); // past the west end: border
    expect(followTarget(game())).toEqual([W / 2, H / 2]); // a spectator watches the middle
  });

  it("(c) no camera x shows any part of both pads; (d) centred on W/2 shows no pad (every window: the map is 5 screens)", () => {
    for (const [ww, wh] of WINDOWS) {
      const ch = canvasH(ww, wh);
      for (let x = 0; x <= W; x += 25) {
        const { box } = camera(ww, ch, 0, x, CY);
        const sees = (cx: number) => box.x1 >= cx - PAD && box.x0 <= cx + PAD;
        expect(sees(CX[0]) && sees(CX[1]), `${ww}x${wh} x=${x}`).toBe(false);
      }
      const mid = camera(ww, ch, null, W / 2, CY).box;
      expect(mid.x0, `${ww}x${wh}`).toBeGreaterThan(CX[0] + PAD);
      expect(mid.x1, `${ww}x${wh}`).toBeLessThan(CX[1] - PAD);
    }
  });

  it("(f) ArrowUp/ArrowDown and the top/bottom edge don't pan; left/right do", () => {
    const ch = canvasH(1512, 860);
    const v = fitView(viewRect(1512, ch, 0), W, H).v;
    const mid = { x: v.left + v.w / 2, y: v.top + v.h / 2 };
    expect(panDir(new Set(["ArrowUp"]), mid, v, false)).toBe(0);
    expect(panDir(new Set(["ArrowDown"]), mid, v, false)).toBe(0);
    expect(panDir(new Set(), { x: mid.x, y: v.top + EDGE / 2 }, v, false)).toBe(0); // top edge
    expect(panDir(new Set(), { x: mid.x, y: v.top + v.h - EDGE / 2 }, v, false)).toBe(0); // bottom edge
    expect(panDir(new Set(["ArrowLeft"]), mid, v, false)).toBe(-1);
    expect(panDir(new Set(["ArrowRight"]), mid, v, false)).toBe(1);
    expect(panDir(new Set(), { x: v.left + v.w - EDGE / 2, y: mid.y }, v, false)).toBe(1);
    expect(panDir(new Set(), { x: v.left + EDGE / 2, y: mid.y }, v, true)).toBe(0); // dragging: no edge pan
    // whatever y the camera is asked for (Up/Down, a vertical drag), it stays at H/2
    const s = v.h / H;
    for (const y of [-500, 0, 100, H, 5000]) expect(cameraAt(2000, y, v, s, W, H).cy).toBe(H / 2);
  });

  it("the off-screen castle-hit arrow appears and clears", () => {
    const { f, v } = camera(1920, canvasH(1920, 1080), 0, W / 2, CY); // looking at the middle: home is off-screen
    expect(onScreen(f, v, CX[0], CY, CR)).toBe(false);
    const ar = edgeArrow(f, v, CX[0], CY);
    expect(ar.x).toBeGreaterThanOrEqual(v.left);
    expect(ar.x).toBeLessThan(v.left + 60); // on the left edge, pointing left
    expect(Math.abs(ar.angle)).toBeCloseTo(Math.PI, 3);

    const a = new CastleAlert();
    a.hit(100, false);
    expect(a.active).toBe(true); // first hit while looking away
    a.update(101, false);
    expect(a.active).toBe(true);
    a.update(102, true); // looked home: cleared
    expect(a.active).toBe(false);
    a.hit(103, false); // the same attack goes on (no 10 s quiet): no new alert
    expect(a.active).toBe(false);
    a.hit(103 + ALERT_QUIET, false); // a new attack after a quiet spell
    expect(a.active).toBe(true);
    a.update(103 + 2 * ALERT_QUIET, false); // nothing more for 10 s: cleared
    expect(a.active).toBe(false);
    const b = new CastleAlert();
    b.hit(5, true); // hits while you watch raise nothing
    expect(b.active).toBe(false);
  });
});

describe("castle fully visible scrolled to the map's edge (owner 2026-12-09)", () => {
  // "when scrolled all the way to the left, the castle should still be fully visible": the whole drawn castle sprite
  // (towers, banners and smoke room: spriteSize, not the hit radius) inside the play view, which sits below the top
  // resource bar and above the bottom panel (hud.ts lays the canvas out between them; the panel's height is
  // commandBarLogic's for the 12 tiles at this width)
  it("(e) at every window, West scrolled fully left and East fully right, nothing over it", () => {
    const half = spriteSize(CR) / 2;
    for (const [ww, wh] of WINDOWS) {
      const ch = canvasH(ww, wh);
      for (const tm of [0, 1]) {
        const base = fitView(viewRect(ww, ch, tm), W, H);
        const x = panBoundX(tm === 0 ? -1e6 : 1e6, base.v, base.s, game(tm)); // Manual scrolled fully to that end
        const { box, v, f } = camera(ww, ch, tm, x, CY);
        // the pan stops at the map's edge in mid-view (half the screen still map), or sooner if the castle would leave
        if (tm === 0) expect(box.x0 + box.x1, `${ww} ${tm}`).toBeGreaterThanOrEqual(-1e-6);
        else expect(box.x0 + box.x1, `${ww} ${tm}`).toBeLessThanOrEqual(2 * W + 1e-6);
        expect(CX[tm] - half, `${ww} ${tm}`).toBeGreaterThanOrEqual(box.x0);
        expect(CX[tm] + half, `${ww} ${tm}`).toBeLessThanOrEqual(box.x1);
        expect(CY - half, `${ww} ${tm}`).toBeGreaterThanOrEqual(box.y0);
        expect(CY + half, `${ww} ${tm}`).toBeLessThanOrEqual(box.y1);
        expect(v.top).toBe(0); // no strip: castle HP and the scoreboard are in the HUD, never over the field
        expect(f.s).toBeGreaterThan(0);
      }
    }
  });
});
