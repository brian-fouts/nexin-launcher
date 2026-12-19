// Hook length build (CTO HL5/HL6): the chain batch clips to the screen, caps links, strokes twice, allocates nothing
// per frame; the aim line's end is clamped to the screen.
import { describe, expect, it } from "vitest";
import { CHAIN_MAX_LINKS, CHAIN_PAD, ChainBatch, aimEnd, clipSeg, type ChainCtx, type Rect } from "./chonkChain";

class Count implements ChainCtx {
  strokes = 0; moves = 0; lines = 0; maxX = -Infinity; minX = Infinity; strokeStyle: any = ""; lineWidth = 1; lineCap: CanvasLineCap = "butt"; globalAlpha = 1;
  beginPath() {}
  moveTo(x: number) { this.moves++; this.maxX = Math.max(this.maxX, x); this.minX = Math.min(this.minX, x); }
  lineTo(x: number) { this.lines++; this.maxX = Math.max(this.maxX, x); this.minX = Math.min(this.minX, x); }
  stroke() { this.strokes++; }
}

const VIEW: Rect = [0, 0, 1280, 612];

/** 10 level-20 Bouncy hooks: each a thrower, 32 bounce points zig-zagging top/bottom across the map, the hook. */
function tenL20(b: ChainBatch) {
  b.reset();
  for (let k = 0; k < 10; k++) {
    b.start(100 + 40 * k, 300);
    for (let i = 0; i < 32; i++) b.add(150 + 45 * i + 3 * k, i % 2 ? 612 : 0);
    b.add(1600, 300);
  }
}

describe("chonk chain batch (HL5)", () => {
  it("clips a segment to the rect, and misses one fully outside", () => {
    const out = new Float64Array(2);
    expect(clipSeg(-100, 50, 100, 50, [0, 0, 1000, 100], out)).toBe(true);
    expect(out[0]).toBeCloseTo(0.5); expect(out[1]).toBeCloseTo(1);
    expect(clipSeg(-100, 500, 100, 500, [0, 0, 1000, 100], out)).toBe(false);
  });
  it("draws all chains with 2 strokes and keeps every link inside the screen + pad", () => {
    const b = new ChainBatch(), g = new Count();
    b.reset(); b.start(-5000, 50); b.add(5000, 50); // a long chain, mostly off screen
    b.start(10, 10); b.add(100, 10);
    b.draw(g, [0, 0, 1000, 600]);
    expect(g.strokes).toBe(2);
    expect(g.minX).toBeGreaterThanOrEqual(-CHAIN_PAD - 7); expect(g.maxX).toBeLessThanOrEqual(1000 + CHAIN_PAD + 7);
    expect(b.links).toBeGreaterThan(100); expect(b.links).toBeLessThan(150); // (1048 + 90) / 9
  });
  it("draws nothing for a chain fully off screen", () => {
    const b = new ChainBatch(), g = new Count();
    b.reset(); b.start(-900, -900); b.add(-500, -800);
    b.draw(g, VIEW);
    expect(g.strokes).toBe(0); expect(b.links).toBe(0);
  });
  it("caps the links at 1500: past it the pitch grows over a plain iron line", () => {
    const b = new ChainBatch(), g = new Count();
    tenL20(b);
    b.draw(g, VIEW);
    expect(b.links).toBeLessThanOrEqual(CHAIN_MAX_LINKS);
    expect(b.links).toBeGreaterThan(CHAIN_MAX_LINKS * 0.9);
    expect(b.lines).toBeGreaterThan(250); // every visible segment (10 x 27 on screen) as a plain line under the links
    expect(g.strokes).toBe(2);
  });
  it("allocates nothing per frame (heap stays flat over 2000 frames of 10 L20 chains)", () => {
    const b = new ChainBatch(), g = new Count();
    for (let i = 0; i < 50; i++) { tenL20(b); b.draw(g, VIEW); } // warm up (JIT, the buffers' one growth)
    const buf = b.pts;
    const gc = (globalThis as any).gc;
    gc?.();
    let grew = Infinity; // best of 3 (no --expose-gc: a run can carry other tests' garbage; 1 in 3 runs read ~7 MB)
    for (let r = 0; r < 3; r++) {
      const before = (globalThis as any).process.memoryUsage().heapUsed;
      for (let i = 0; i < 2000; i++) { tenL20(b); b.draw(g, VIEW); }
      grew = Math.min(grew, (globalThis as any).process.memoryUsage().heapUsed - before);
    }
    expect(b.pts).toBe(buf); // the same buffer
    // the old chainLinks made ~1500 objects a frame: ~3M objects (>100 MB) over 2000 frames
    expect(grew).toBeLessThan(4 * 1024 * 1024);
  });
  it("frame budget: 10 L20 Bouncy chains well under 2 ms a frame (x4 for a 4x CPU throttle)", () => {
    const b = new ChainBatch(), g = new Count();
    for (const view of [[0, 0, 1280, 612], [0, 0, 1628, 612]] as Rect[]) {
      for (let i = 0; i < 50; i++) { tenL20(b); b.draw(g, view); }
      let ms = Infinity; // best of 10 batches: the suite runs files in parallel on a shared machine
      for (let r = 0; r < 10; r++) {
        const t0 = performance.now();
        for (let i = 0; i < 20; i++) { tenL20(b); b.draw(g, view); }
        ms = Math.min(ms, (performance.now() - t0) / 20);
      }
      console.log(`chain batch, view ${view[2]}: ${ms.toFixed(3)} ms/frame (x4 = ${(4 * ms).toFixed(2)} ms), ${b.links} links`);
      if ((4 * ms) > 2) console.warn(`WARNING: chain batch x4 ms ${(4 * ms).toFixed(3)} over its 2 budget (cto I2b)`);
      expect(4 * ms).toBeLessThan(4); // cto I2b: budget 2, CI ceiling 2x (a loaded Mac never blocks a deploy)
    }
  });
});

describe("aim end (HL6)", () => {
  const out = new Float64Array(3);
  it("ends at the reach with a tick when the mouse is beyond it", () => {
    aimEnd(100, 100, 600, 100, 300, VIEW, out);
    expect([out[0], out[1], out[2]]).toEqual([400, 100, 1]);
  });
  it("ends at the mouse, no tick, inside the reach", () => {
    aimEnd(100, 100, 200, 100, 23020, VIEW, out);
    expect([out[0], out[1], out[2]]).toEqual([200, 100, 0]);
  });
  it("never runs off the screen: clamped to its edge along the line, no tick", () => {
    aimEnd(100, 100, 3000, 100, 23020, VIEW, out);
    expect(out[0]).toBe(1280); expect(out[1]).toBe(100); expect(out[2]).toBe(0);
    aimEnd(100, 100, 100 + 2000, 100 + 1000, 23020, VIEW, out);
    expect(out[0]).toBeLessThanOrEqual(1280); expect(out[1]).toBeLessThanOrEqual(612); expect(out[2]).toBe(0);
  });
});
