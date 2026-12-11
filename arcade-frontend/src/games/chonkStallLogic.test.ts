import { describe, expect, it } from "vitest";
import { CUE_PX, STALL_FOOT, STALL_FRAME, STALL_SCALE, cueX, stallFrame, stallPlace } from "./chonkStallLogic";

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
  it("draws the model's footprint on the server's solid rect (36 x 60, within 6 px)", () => {
    // the server's rects (arcade/games/chonk.py SHOPS): left at x 0, right at x W - 36
    for (const rect of [[0, 420, 36, 60], [1544, 420, 36, 60]] as [number, number, number, number][]) {
      const [dx, dy, dw, dh] = stallPlace(rect);
      expect(dw).toBe(STALL_FRAME.w);
      expect(dh).toBe(STALL_FRAME.h);
      // the footprint sits at frame-local (0, 0) .. (36, 60): back on the rect
      expect(Math.abs(dx - STALL_FRAME.x0 - rect[0])).toBeLessThanOrEqual(6);
      expect(Math.abs(dy - STALL_FRAME.y0 - rect[1])).toBeLessThanOrEqual(6);
      expect(Math.abs(STALL_FOOT.w - rect[2])).toBeLessThanOrEqual(6);
      expect(Math.abs(STALL_FOOT.h - rect[3])).toBeLessThanOrEqual(6);
    }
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
    for (const rect of [[0, 420, 36, 60], [W - 36, 420, 36, 60]] as [number, number, number, number][]) {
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
