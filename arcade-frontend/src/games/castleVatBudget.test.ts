import { describe, expect, it } from "vitest";
import * as THREE from "three";
import fixture from "./castleVatBudget.fixture.json";
import { bakeRates, bakeVat, bakeVatSteps } from "./castleVat";
import { GAIT_FPS, VAT_BUDGET, VAT_FPS, layoutClips, vatBytes } from "./castleVatLogic";
import { CASTLE_ROSTER, VEHICLES } from "./castleUnitsLogic";

// OW13a-c (docs/tech/open-work-2026-12-14.md, CTO 2026-12-14): the battle LODs' VAT, total <= 24 MB, a kind <= 6 MB, a
// side <= 4096, with gait and march at 12 fps and attack / die / shriek at 15. The shapes are the live bake's
// (__castleUnits, castle-bench.mjs --probe); the bench asserts the same caps from __castleUnits.vatMB.
type Kind = { model: string; verts: number; march: boolean; clips: { duration: number; loop: boolean; frames: number }[]; bytes: number; size: number[] };
const kinds = fixture.kinds as Record<string, Kind>;
const MB = 1048576;
const rates = (k: Kind) => { const r = bakeRates(k.march); return k.clips.map((c, i) => ({ duration: c.duration, loop: c.loop, fps: r[i] })); };

describe("battle LOD VAT budget (OW13a)", () => {
  it("covers every VAT kind of the roster", () => {
    expect(Object.keys(kinds).sort()).toEqual(Object.keys(CASTLE_ROSTER).filter((k) => !VEHICLES.has(k)).sort());
  });
  it("the bake rates: gait and march at 12 fps, attack, die and shriek at 15", () => {
    expect(bakeRates(true)).toEqual([GAIT_FPS, undefined, undefined, GAIT_FPS]);
    expect(bakeRates(false)).toEqual([GAIT_FPS, undefined, undefined, undefined]);
    expect(VAT_FPS).toBe(15);
  });
  it("the rates give the rows the live bake made (the fixture is that bake)", () => {
    for (const [k, v] of Object.entries(kinds)) {
      expect(layoutClips(rates(v)).map((c) => c.frames), k).toEqual(v.clips.map((c) => c.frames));
      expect(vatBytes(v.verts, rates(v)), k).toBe(v.bytes);
    }
  });
  it("each kind <= 6 MB and its texture side <= 4096; all kinds <= 24 MB", () => {
    let total = 0;
    for (const [k, v] of Object.entries(kinds)) {
      const b = vatBytes(v.verts, rates(v));
      expect(b / MB, k).toBeLessThanOrEqual(VAT_BUDGET.kindMB);
      expect(Math.max(...v.size), k).toBeLessThanOrEqual(VAT_BUDGET.side);
      total += b;
    }
    expect(total / MB).toBeLessThanOrEqual(VAT_BUDGET.totalMB);
  });
  it("with the march at its old 30 fps it would not fit (why the march goes to 12)", () => {
    let total = 0;
    for (const v of Object.values(kinds)) total += vatBytes(v.verts, v.clips.map((c, i) => ({ duration: c.duration, loop: c.loop, fps: i === 3 && v.march ? 30 : undefined })));
    expect(total / MB).toBeGreaterThan(VAT_BUDGET.totalMB);
  });
});

// OW13d: the stepped bake is the same bake, only spread over frames
describe("bakeVatSteps", () => {
  const model = () => {
    const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1, 8, 8, 8), new THREE.MeshStandardMaterial());
    m.name = "body"; g.add(m);
    return g;
  };
  const rise = (d: number) => new THREE.AnimationClip("c", d, [new THREE.VectorKeyframeTrack("body.position", [0, d], [0, 0, 0, 0, 1, 0])]);
  it("yields between rows and ends with the same texture as the one-go bake", () => {
    const clips = [rise(1), rise(0.5), rise(1)], loops = [true, true, false], fps = bakeRates(false);
    const once = bakeVat(model(), clips, 1, loops, 4096, "", fps);
    const it = bakeVatSteps(model(), clips, 1, loops, 4096, "", fps);
    let steps = 0, r = it.next();
    for (; !r.done; r = it.next()) steps++;
    expect(steps).toBeGreaterThan(once.clips.reduce((n, c) => n + c.frames + 1, 0)); // at least a step a row
    expect(Array.from(r.value.pos.image.data as Uint16Array)).toEqual(Array.from(once.pos.image.data as Uint16Array));
    expect(r.value.clips[0].frames).toBe(Math.round(1 * GAIT_FPS));
    expect(r.value.clips[1].frames).toBe(Math.round(0.5 * VAT_FPS));
  });
});
