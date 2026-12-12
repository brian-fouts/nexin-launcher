import { describe, expect, it } from "vitest";
import { CUE_PX, STALL_BACK, STALL_FOOT, STALL_FRAME, STALL_OPAQUE, STALL_SCALE, cueX, stallFrame, stallPlace } from "./chonkStallLogic";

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
