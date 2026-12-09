import { describe, expect, it } from "vitest";
import { barLayout } from "./commandBarLogic";
import { TOP_H } from "./hud";
import { spriteSize } from "./castleLook";
import { ALERT_QUIET, cameraAt, CastleAlert, edgeArrow, followTarget, onScreen, SIDE, viewRect, viewScale, visible } from "./castleCamera";

// the server's big map (castle.py): W, H, CASTLE_X, CASTLE_Y, CASTLE_R, CAM_VIEW_W; a castle's paving pad is 170 half-wide
const W = 4000, H = 1600, CX = [480, 3520], CY = 800, CR = 60, VW = 1800, PAD = 170;
const game = (tm?: number) => ({ w: W, h: H, cx: CX, cyy: CY, me: tm == null ? undefined : { tm } });

function camera(cw: number, ch: number, tm: number | null, x: number, y: number) {
  const v = viewRect(cw, ch, tm);
  const s = viewScale(v, VW);
  const at = cameraAt(x, y, v, s, W, H);
  return { v, s, ...at, box: visible(at.f, v) };
}

describe("castle camera (big map)", () => {
  it("shows exactly vw world units across at 1280x720 and 1920x1080", () => {
    for (const [cw, ch] of [[1280, 720], [1920, 1080]]) {
      for (const tm of [0, 1, null]) {
        const { box, s, v } = camera(cw, ch, tm, 2000, 800);
        expect(box.x1 - box.x0).toBeCloseTo(VW, 6);
        expect(v.w).toBe(cw); // no side column (SIDE = 0): the map fills the width
        expect(SIDE).toBe(0);
        expect(s).toBeCloseTo(v.w / VW, 9);
      }
    }
    expect(camera(1280, 720, 0, 0, 0).s).toBeCloseTo(1280 / 1800, 6); // full width now (was 0.567 with the 260 px column)
  });

  it("keeps the view inside the map", () => {
    for (const [x, y] of [[-5000, -5000], [9000, 9000], [0, 800], [4000, 0], [2000, 800]]) {
      const { box } = camera(1280, 720, 0, x, y);
      expect(box.x0).toBeGreaterThanOrEqual(-1e-6);
      expect(box.x1).toBeLessThanOrEqual(W + 1e-6);
      expect(box.y0).toBeGreaterThanOrEqual(-1e-6);
      expect(box.y1).toBeLessThanOrEqual(H + 1e-6);
    }
  });

  it("Follow centres on your own castle, clamped", () => {
    const [wx, wy] = followTarget(game(0));
    expect([wx, wy]).toEqual([CX[0], CY]);
    const west = camera(1280, 720, 0, wx, wy).box;
    expect(west.x0).toBeCloseTo(0, 6); // West shows x 0..1800
    expect(west.x1).toBeCloseTo(VW, 6);
    expect((west.y0 + west.y1) / 2).toBeCloseTo(CY, 6);
    const east = camera(1280, 720, 1, ...followTarget(game(1))).box;
    expect(east.x1).toBeCloseTo(W, 6);
    expect(followTarget(game())).toEqual([W / 2, H / 2]); // a spectator watches the middle
  });

  it("never shows both castles' pads at 1280x720", () => {
    for (let x = 0; x <= W; x += 25) {
      const { box } = camera(1280, 720, 0, x, CY);
      const sees = (cx: number) => box.x1 >= cx - PAD && box.x0 <= cx + PAD;
      expect(sees(CX[0]) && sees(CX[1])).toBe(false);
    }
    const mid = camera(1280, 720, null, W / 2, CY).box; // the middle shows no castle
    expect(mid.x0).toBeGreaterThan(CX[0] + PAD);
    expect(mid.x1).toBeLessThan(CX[1] - PAD);
  });

  it("the off-screen castle-hit arrow appears and clears", () => {
    const { f, v } = camera(1280, 720, 0, 2000, CY); // looking at the middle: home is off-screen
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
  // "extend the buildable area behind the castles a bit. when scrolled all the way to the left, the castle should
  // still be fully visible": the whole drawn castle sprite (towers, banners and smoke room: spriteSize, not the hit
  // radius) inside the play view, which sits below the top resource bar and above the bottom panel (hud.ts lays the
  // canvas out between them; the panel's height is commandBarLogic's for the 12 tiles at this width)
  it("at 1280x720, 1366x768 and 1920x1080, West scrolled fully left and East fully right", () => {
    const half = spriteSize(CR) / 2;
    for (const [ww, wh] of [[1280, 720], [1366, 768], [1920, 1080]]) {
      const ch = wh - TOP_H - barLayout(12, ww).height;
      for (const tm of [0, 1]) {
        const { box, v, f } = camera(ww, ch, tm, tm === 0 ? -1e6 : 1e6, CY);
        expect(box.x0, `${ww} ${tm}`).toBeCloseTo(tm === 0 ? 0 : W - VW, 6); // clamped at the map's edge
        expect(CX[tm] - half, `${ww} ${tm}`).toBeGreaterThanOrEqual(box.x0);
        expect(CX[tm] + half, `${ww} ${tm}`).toBeLessThanOrEqual(box.x1);
        expect(CY - half, `${ww} ${tm}`).toBeGreaterThanOrEqual(box.y0);
        expect(CY + half, `${ww} ${tm}`).toBeLessThanOrEqual(box.y1);
        expect(v.top).toBeGreaterThan(0); // the castle HP strip in the canvas sits above the view, too
        expect(SIDE).toBe(0); // the map fills the width
        // clear of the scoreboard (hud.css .hud-sb: top right, 6 px under the resource bar, at most 220 px + padding
        // wide; 10 rows of 17 px + the 16 px header + padding): canvas px
        const [sbW, sbH] = [8 + 220 + 16, 6 + 16 + 10 * 17 + 10];
        const left = (CX[tm] - half) * f.s + f.ox, top = (CY - half) * f.s + f.oy;
        expect(left + 2 * half * f.s <= ww - sbW || top >= sbH, `${ww} ${tm} under the scoreboard`).toBe(true);
      }
    }
  });
});
