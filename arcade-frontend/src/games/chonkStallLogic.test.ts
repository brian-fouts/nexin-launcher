import { describe, expect, it } from "vitest";
import { CUE_PX, STALL_BACK, STALL_FOOT, STALL_FRAME, STALL_OPAQUE, STALL_SCALE, cueX, keepX, labelStack, overlaps, stallFrame, stallPlace, tagBox, toWorldBox, type Box, type Stack, type Tag } from "./chonkStallLogic";

// the baked frames' bytes, through node's fs (the project has no node types, so it's loaded untyped)
const FILES = Object.keys(import.meta.glob("../../public/sprites/chonk-sticks/stall-*.png"));
const bytes = async (f: string): Promise<Uint8Array | null> => {
  if (!FILES.includes(`../../public/sprites/chonk-sticks/${f}`)) return null;
  const fs: any = await import(/* @vite-ignore */ ["node", "fs"].join(":"));
  return new Uint8Array(fs.readFileSync(new URL(`../../public/sprites/chonk-sticks/${f}`, import.meta.url)));
};
const FRAMES = [0, 1].flatMap((tm) => [false, true].map((lit) => stallFrame(tm, lit)));

describe("chonk shop stall sprite (docs/art/chonk-shop.md Part A)", () => {
  it("names a frame per bank and lantern state", () => {
    expect(stallFrame(0, false)).toBe("stall-left-off.png");
    expect(stallFrame(1, true)).toBe("stall-right-on.png");
    expect(new Set(FRAMES).size).toBe(4);
  });
  it("draws the counter at the front of the server's solid rect, and nothing past the map edge (review 3)", () => {
    // the server's rects (arcade/games/chonk.py SHOPS): 36 + STALL_BACK wide, left at x 0, right at x W - that
    const W = 1628, sw = STALL_FOOT.w + STALL_BACK;
    for (const [tm, rect] of [[0, [0, 276, sw, 60]], [1, [W - sw, 276, sw, 60]]] as [number, [number, number, number, number]][]) {
      const [dx, dy, dw, dh] = stallPlace(rect, tm);
      expect(stallPlace(rect)).toEqual([dx, dy, dw, dh]); // the side is known from the rect
      expect([dw, dh]).toEqual([STALL_FRAME.w, STALL_FRAME.h]);
      const foot = dx - STALL_FRAME.x0; // the counter's back-left corner, frame-local (40, 80)
      expect(tm === 0 ? foot + STALL_FOOT.w : foot).toBeCloseTo(tm === 0 ? rect[0] + rect[2] : rect[0]); // counter at the front
      expect(dy - STALL_FRAME.y0).toBe(rect[1]);
      expect(STALL_FOOT.h).toBe(rect[3]);
      const [o0, o1] = tm === 0 ? STALL_OPAQUE.left : STALL_OPAQUE.right; // the sprite's drawn pixels stay on the map
      expect(dx + o0).toBeGreaterThanOrEqual(0);
      expect(dx + o1).toBeLessThanOrEqual(W);
      if (tm === 0) expect(dx + o0).toBeLessThanOrEqual(rect[0] + rect[2] - STALL_FOOT.w); // ...and inside the solid rect's back
      else expect(dx + o1).toBeGreaterThanOrEqual(rect[0] + STALL_FOOT.w);
    }
    expect(STALL_BACK).toBeGreaterThanOrEqual(Math.max(40 - STALL_OPAQUE.left[0], STALL_OPAQUE.right[1] - 76));
  });
  it("ships four baked frames, each <= 512 px a side, <= 250 KB together", async () => {
    let total = 0;
    for (const f of FRAMES) {
      const b = await bytes(f);
      expect(b, f).not.toBeNull();
      const dv = new DataView(b!.buffer, b!.byteOffset);
      const w = dv.getUint32(16), h = dv.getUint32(20); // PNG IHDR
      expect([w, h]).toEqual([Math.round(STALL_FRAME.w * STALL_SCALE), Math.round(STALL_FRAME.h * STALL_SCALE)]);
      expect(Math.max(w, h)).toBeLessThanOrEqual(512);
      total += b!.length;
    }
    expect(total).toBeLessThanOrEqual(250 * 1024);
  });
});

describe("the \"U: shop\" cue over the stall (CTO step 1 review)", () => {
  const W = 480, tw = 52;
  it("is 16 px", () => expect(CUE_PX).toBe(16));
  it("stays fully on the field over both stalls", () => {
    for (const rect of [[0, 420, 52, 60], [W - 52, 420, 52, 60]] as [number, number, number, number][]) {
      const [sx, , sw] = stallPlace(rect);
      const x = cueX(sx + sw / 2, tw, W);
      expect(x - tw / 2).toBeGreaterThanOrEqual(4);
      expect(x + tw / 2).toBeLessThanOrEqual(W - 4);
    }
  });
  it("keeps the stall's center when that already fits, and centers a label wider than the field", () => {
    expect(cueX(200, tw, W)).toBe(200);
    expect(cueX(18, tw, W)).toBe(tw / 2 + 4);
    expect(cueX(W - 18, tw, W)).toBe(W - tw / 2 - 4);
    expect(cueX(0, 600, W)).toBe(W / 2);
  });
});

describe("label stack over my chonk at the stall (owner: name, U: shop and +100g team overlapped)", () => {
  // 1280x720: the field (W 1628, H 612) fits at s ~0.786; the left team list is ~150 x 120 screen px at the top-left
  const s = 1280 / 1628, ox = 0, oy = 40;
  const view = { x0: 0, y0: -oy / s, x1: 1628, y1: (720 - 110 - oy) / s }; // above the bottom panel
  const list = toWorldBox({ x0: 0, y0: 0, x1: 170, y1: 30 + 5 * 18 }, s, ox, oy);
  const name: Tag = { w: 52, px: 12 }, cue: Tag = { w: 62, px: CUE_PX }, gold: Tag = { w: 86, px: 14 }, bounty: Tag = { w: 92, px: 16 };
  const tags = [name, cue, gold, bounty];
  const boxes = (st: Stack, t: Tag[]) => st.at.map((p, i) => tagBox(t[i], p.x, p.y));
  const noOverlap = (b: Box[]) => b.every((x, i) => b.every((y, j) => i === j || !overlaps(x, y)));
  const inside = (b: Box[], v: Box) => b.every((x) => x.x0 >= v.x0 && x.x1 <= v.x1 && x.y0 >= v.y0 - 1e-9 && x.y1 <= v.y1 + 1e-9);

  it("keeps one order from the body out: name, cue, floats, none overlapping", () => {
    const st = labelStack(74, 230, 330, tags, view, [list]);
    expect(st.up).toBe(true);
    const ys = st.at.map((p) => p.y);
    expect(ys).toEqual([...ys].sort((a, b) => b - a)); // each one higher than the one before
    expect(ys[0]).toBe(230); // the name stays at its place over the head
    expect(noOverlap(boxes(st, tags))).toBe(true);
  });

  it("keeps every label inside the view at the field's edge (the stall hugs it)", () => {
    for (const cx of [0, 10, 30, 1600, 1628]) {
      const st = labelStack(cx, 230, 330, tags, view, [list]);
      expect(inside(boxes(st, tags), view)).toBe(true);
    }
  });

  it("goes under the feet when above would run into the team list, and stays off it", () => {
    const st = labelStack(60, list.y1 + 14, list.y1 + 120, tags, view, [list]);
    expect(st.up).toBe(false);
    const b = boxes(st, tags);
    expect(b.some((x) => overlaps(x, list))).toBe(false);
    expect(noOverlap(b)).toBe(true);
    expect(inside(b, view)).toBe(true);
  });

  it("every spawn slot height at the left stall, 1280x720 and 1920x1080: no label on the team list or off the view", () => {
    for (const [cw, ch] of [[1280, 720], [1920, 1080]]) {
      const sc = Math.min(cw / 1628, (ch - 110) / 612), oyy = (ch - 110 - 612 * sc) / 2;
      const v = { x0: 0, y0: -oyy / sc, x1: 1628, y1: (ch - 110 - oyy) / sc };
      const lst = toWorldBox({ x0: 0, y0: 0, x1: 170, y1: 30 + 5 * 18 }, sc, 0, oyy);
      for (let y = 0; y <= 612; y += 8) {
        const st = labelStack(40, y - 60, y + 40, tags, v, [lst]);
        const b = boxes(st, tags);
        expect(noOverlap(b)).toBe(true);
        expect(inside(b, v)).toBe(true);
        if (y >= 120) expect(b.some((x) => overlaps(x, lst))).toBe(false); // room above or below: never on the list
      }
    }
  });

  it("keepX clamps to the view and toWorldBox inverts the fit", () => {
    expect(keepX(0, 40, { x0: 0, y0: 0, x1: 100, y1: 100 })).toBe(24);
    expect(keepX(100, 40, { x0: 0, y0: 0, x1: 100, y1: 100 })).toBe(76);
    expect(keepX(50, 400, { x0: 0, y0: 0, x1: 100, y1: 100 })).toBe(50);
    expect(toWorldBox({ x0: 10, y0: 20, x1: 30, y1: 40 }, 2, 10, 20)).toEqual({ x0: 0, y0: 0, x1: 10, y1: 10 });
  });
});
