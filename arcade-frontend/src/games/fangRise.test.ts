// AS6 second re-review (art-director 04a0f2bc): in-game, standing still after a drain, kneel -> upright took ~0.2 s; it
// must take >= 0.6 s from the game camera. Reproduced with the bench (&feedUntil, the FSM logged a frame): the route is
// right (feed -> feed~idle -> idle, feed-rise at rate 1, never urgent, no gap), but the bake's feed-rise holds the kneel
// 0.23 s and then stands up (hips 10% -> 90%) in 0.215 s: the ~0.2 s the review saw. Round 3 skipped the hold and
// slowed the clip; since 2026-12-19 the clip itself is re-timed (1.05 s, hips 10% -> 90% in 0.65 s) and plays from 0 at 1x.
// This test runs the scene's per-unit animation path (fangScene draw: trackSpeed,
// clipFor, isUrgent, animStep, clipRate / clipTf x the FSM rate, a once-clip clamped) on the server's real rows
// (arcade-backend, a human feed: state 30 for 4.0 s at one spot, then 0 at the same spot, sent at 10 Hz) and the real
// bake (fangRiseBake.json: the pinned fang-vampire.glb's hips height, -translation z, and clip lengths), and measures kneel -> upright.
import { describe, expect, it } from "vitest";
import { AnimFsm } from "../art/animGraph";
import { animStep, graphOf, isUrgent, playsOnce, viaGaps, wantOf } from "./fangAnim";
import { CLIP_FROM, KIND, clipFor, clipRate, clipTf, trackSpeed } from "./fangLogic";
import BAKE from "./fangRiseBake.json";
// @ts-ignore node:fs (vitest only; the app has no @types/node)
import { readFileSync } from "node:fs";

type Clip = { duration: number; hips: number[][] };
const CLIPS = BAKE.clips as Record<string, Clip>;
const hipsAt = (clip: string, t: number) => {
  const k = CLIPS[clip].hips;
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) if (t <= k[i][0]) { const [t0, y0] = k[i - 1], [t1, y1] = k[i]; return y0 + (y1 - y0) * (t - t0) / (t1 - t0); }
  return k[k.length - 1][1];
};

/** The server's rows for the vampire (feedlog: 30 at (301.5, 300) for 4.0 s, then 0 there), one per 0.1 s view. */
const ROWS = Array.from({ length: 70 }, (_, i) => ({ t: i * 0.1, state: i * 0.1 < 4.0 - 1e-9 ? 30 : 0, x: 301.5, y: 300 }));

/** Frames at 60 Hz through fangScene's per-unit path; returns [seconds since the idle row, hips height] a frame. */
function play(tf: number): [number, number][] {
  const g = graphOf(KIND.vampire), gaps = viaGaps(g, (c) => c in CLIPS || c === "walk" || c === "run");
  const a = { px: NaN, py: NaN, spd: 0 };
  const f = new AnimFsm(g);
  let clip = "", time = 0, rate = 1, once = false, prevClip = "", prevTime = 0, fadeLeft = 0, fadeLen = 0;
  const out: [number, number][] = [];
  const dt = 1 / 60;
  for (let n = 0; n < 7 * 60; n++) {
    const now = n * dt, row = ROWS[Math.min(ROWS.length - 1, Math.floor(now / 0.1))];
    const spd = trackSpeed(a, row.x, row.y, dt);
    const want = clipFor(KIND.vampire, row.state);
    const dur = clip ? CLIPS[clip]?.duration ?? 1 : 0;
    const s = animStep(f, gaps, n, wantOf(g, want), now, tf, isUrgent(want, spd), clip ? time : 0, !clip || time >= dur - 1e-3);
    const name = g.clips[g.clip[s]];
    if (name !== clip || f.changed) { // fangScene.play: reset, cross-fade from the last action
      prevClip = clip; prevTime = time; fadeLen = fadeLeft = clip ? f.fade : 0;
      clip = name; time = CLIP_FROM[`fang-vampire:${name}`] ?? 0; once = playsOnce(g, s);
    }
    rate = clipRate("fang-vampire", clip) / clipTf(clip, tf) * f.rate;
    time += dt * rate;
    const d = CLIPS[clip].duration;
    time = once ? Math.min(time, d) : time % d;
    const w = fadeLen > 0 ? Math.max(0, fadeLeft) / fadeLen : 0;
    fadeLeft -= dt;
    const y = hipsAt(clip, time) * (1 - w) + (prevClip ? hipsAt(prevClip, prevTime) : 0) * w;
    out.push([now - 4.0, y]);
  }
  return out;
}

/** Kneel -> upright: from the hips leaving the kneel (10% of the way up) to upright (90%), seconds. */
function riseSeconds(frames: [number, number][]) {
  const kneel = CLIPS.feed.hips[0][1], up = CLIPS.idle.hips[0][1], lo = kneel + 0.1 * (up - kneel), hi = kneel + 0.9 * (up - kneel);
  const after = frames.filter(([t]) => t >= 0);
  const start = after.find(([, y]) => y > lo)![0], end = after.find(([, y]) => y >= hi)![0];
  return { start, end, len: end - start };
}

describe("AS6 round 3: the in-game rise after a drain, standing still (real rows, real bake)", () => {
  it("the bake: the re-timed feed-rise (1.05 s) goes kneel -> upright (2% -> 98%) in >= 0.6 s at rate 1", () => {
    const r = CLIPS["feed-rise"].hips, kneel = r[0][1], up = r[r.length - 1][1];
    const at = (p: number) => r.find(([, y]) => y >= kneel + p * (up - kneel))![0];
    expect(CLIPS["feed-rise"].duration).toBeCloseTo(1.05, 2);
    expect(at(0.98) - at(0.02)).toBeGreaterThanOrEqual(0.6);
    expect(at(0.9) - at(0.1)).toBeGreaterThan(0.5); // was 0.215 s (the snap); keys only: the in-game check below interpolates
  });

  for (const [speed, tf] of [["normal", 1], ["fast", 0.6], ["slow", 1.5]] as const) {
    it(`kneel -> upright takes >= 0.6 s, from about +0.3 s, upright by +1.2 s (${speed} match)`, () => {
      const fr = play(tf), r = riseSeconds(fr);
      console.log(`fang rise (${speed}): leaves the kneel at +${r.start.toFixed(2)} s, upright at +${r.end.toFixed(2)} s, kneel -> upright ${r.len.toFixed(2)} s (>= 0.6)`);
      expect(r.len).toBeGreaterThanOrEqual(0.6);
      expect(r.start).toBeGreaterThan(0.15); // the cross-fade from the drink, then the stand-up
      expect(r.end).toBeLessThan(1.2);
    });
  }

  it("the rise plays from 0 at 1x (no workaround), never scaled by the time factor", () => {
    expect(clipRate("fang-vampire", "feed-rise")).toBe(1);
    expect(CLIP_FROM["fang-vampire:feed-rise"]).toBeUndefined();
    expect(clipTf("feed-rise", 0.6)).toBe(1);
    expect(clipTf("feed", 0.6)).toBe(0.6);
  });

  it("the scene starts a clip at CLIP_FROM, and the bench can replay this feed with the FSM logged a frame", () => {
    const src = (f: string) => readFileSync(new URL(f, import.meta.url), "utf8") as string;
    expect(src("./fangScene.ts")).toContain("else act.time = Math.min(clip.duration, CLIP_FROM[`${a.model}:${have}`] ?? 0);");
    expect(src("./fangScene.ts")).toContain("clipRate(a.model, clip) / clipTf(clip, tf) * fsmRate");
    expect(src("./fangBenchPage.ts")).toContain("u.push(70, feedCode, Math.round((mx + 2.5) * 10), Math.round((my + 3) * 10), 90, fed ? 0 : 30, 100);");
    expect(src("./fang.ts")).toContain("scene.logAnim(uid)");
  });
});
