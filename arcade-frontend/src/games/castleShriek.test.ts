import { describe, expect, it, vi } from "vitest";
import { decodeUnits } from "./castleSnap";
import {
  RING_ALPHA, RING_GAP, RING_LIFE, RING_R0, RIPPLE_CAP, RIPPLE_LIFE, SHRIEK_CLIP_MS, ShriekClips, ShriekRipples,
  rings, slowedRows,
} from "./castleShriek";

const KINDS = ["footman", "raider", "knight", "archer", "bowman", "wizard", "catapult", "drake", "wyrm", "troll"];

describe("shriek ripple (art brief step 6)", () => {
  it("two thin rings 0.12 s apart, 10 units -> the radius in 0.4 s, alpha 0.30 -> 0, gone after 0.52 s", () => {
    expect(rings(0, 180)).toEqual([[RING_R0, RING_ALPHA]]);
    const mid = rings(RING_GAP + 100, 180);
    expect(mid).toHaveLength(2);
    expect(mid[0][0]).toBeGreaterThan(mid[1][0]); // the first ring is ahead
    expect(rings(RING_LIFE - 1, 180)[0][0]).toBeCloseTo(180, 0);
    expect(rings(RING_LIFE - 1, 180)[0][1]).toBeLessThan(0.01);
    for (let t = 0; t < RIPPLE_LIFE; t += 10) for (const [, a] of rings(t, 180)) expect(a).toBeLessThanOrEqual(0.3);
    expect(rings(RIPPLE_LIFE, 180)).toEqual([]);
    expect(RIPPLE_LIFE).toBe(520);
  });

  it("the pool never holds more than 32 ripples; past the cap the oldest is reused", () => {
    const p = new ShriekRipples();
    for (let i = 0; i < 100; i++) p.add(i, 0, 180, 1000 + i);
    expect(p.pool.length).toBe(RIPPLE_CAP);
    expect(p.live(1100)).toBe(RIPPLE_CAP);
    expect(Math.min(...p.pool.map((q) => q.x))).toBe(100 - RIPPLE_CAP); // the newest 32 kept
    const objs = [...p.pool];
    p.add(5, 5, 180, 5000); // all expired: a slot is reused, no new object
    expect(p.pool.length).toBe(RIPPLE_CAP);
    expect(p.pool.every((q, i) => q === objs[i])).toBe(true);
    expect(p.live(5000)).toBe(1);
  });
});

describe("Harpy shriek clip (attack clip until step 9)", () => {
  it("plays for SHRIEK_CLIP_MS after the shriek, per Harpy", () => {
    const c = new ShriekClips();
    c.start(7, 1000);
    expect(c.active(7, 1000 + SHRIEK_CLIP_MS - 1)).toBe(true);
    expect(c.active(7, 1000 + SHRIEK_CLIP_MS)).toBe(false);
    expect(c.active(8, 1000)).toBe(false);
    for (let i = 0; i < 200; i++) c.start(i, 2000 + i * 1000); // old ones are dropped: the map stays small
    expect(c.size).toBeLessThanOrEqual(66);
  });
});

describe("slowed cue", () => {
  it("shown iff the snapshot's slowed flag is set", () => {
    const code = (k: number, f: number, sl: number) => ((k * 2) * 2 + f) * 2 + sl; // level 1, West
    const flat = [1, code(0, 1, 1), 10, 10, 100, 1, code(9, 0, 0), 20, 20, 50, 1, code(1, 0, 1), 30, 30, 70];
    const rows = decodeUnits(flat, KINDS);
    const out: any[][] = [];
    expect(slowedRows(rows, out).map((r) => r[0])).toEqual([1, 3]);
    expect(slowedRows(rows.slice(1, 2), out)).toEqual([]);
  });
});

describe("the shriek clip in game (art step 9)", () => {
  it("the shriek window and the ripple's start match the clip (airborne.ts SHRIEK_S / SHRIEK_AT)", async () => {
    const { SHRIEK_S, SHRIEK_AT } = await import("../td/render/airborne");
    const { SHRIEK_SCREAM_MS } = await import("./castleShriek");
    expect(SHRIEK_CLIP_MS).toBe(SHRIEK_S * 1000);
    expect(SHRIEK_SCREAM_MS).toBe(SHRIEK_AT * 1000);
  });

  it("a ripple added for the scream frame shows nothing before it", () => {
    const r = new ShriekRipples();
    r.add(0, 0, 180, 1400); // shriek at t=1000, scream frame 400 ms later
    const g2 = { save() {}, restore() {}, beginPath() {}, ellipse: vi.fn(), stroke() {}, lineWidth: 0, strokeStyle: "" } as any;
    r.draw(g2, 1200, 1);
    expect(g2.ellipse).not.toHaveBeenCalled();
    r.draw(g2, 1400, 1);
    expect(g2.ellipse).toHaveBeenCalled();
  });
});
