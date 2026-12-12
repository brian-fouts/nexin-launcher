// The generated rune skiff (docs/art/skimmer-skirmish.md step 4): exact mirror symmetry of every symmetric layer, the
// atlas fits 2048^2 with every frame the draw code needs and none overlapping, the pose maths (bob phase per skiff,
// bank follows the turn, hull follows thrust while the crystal follows aim, the 0.6 s fall, the shield's last-0.5 s
// flicker, seamless loops), and drawing uses only setTransform / drawImage / globalAlpha.
import { describe, expect, it } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import {
  ATLAS_MAX, FANTASY, LOOP, SKIFF_LOOK, SkiffMotion, emblemDist, frameKeys, halfOutline, hashId, hullDist, hullField,
  moveLoop, newPose, newState, packAtlas, renderSkiffLayers, sailPhaseAt, skiffPose, wreckPiece, type Layer, type SkiffTextures,
} from "./skiffGenLogic";
import { drawSkiffSprite, drawSkiffWreck, type SkiffAtlas } from "./skiffGen";
import { DYES, TEAM_NAMES } from "./skimmerLogic";

/** Made-up material textures: deterministic noise with streaks (so grain, mirroring and contrast all matter). */
function fakeTex(seed: number): SkiffTextures["wood"] {
  const w = 64, h = 64, d = new Uint8Array(w * h * 3);
  let s = seed * 9301 + 49297;
  for (let i = 0; i < w * h; i++) {
    s = (s * 9301 + 49297) % 233280;
    const n = s / 233280, streak = Math.sin((i % w) * 0.7 + seed) * 30;
    for (let c = 0; c < 3; c++) d[i * 3 + c] = Math.max(0, Math.min(255, 90 + n * 90 + streak + c * 10));
  }
  return { w, h, data: d };
}
const TEX: SkiffTextures = { wood: fakeTex(1), bronze: fakeTex(2), canvas: fakeTex(3) };
const t0 = performance.now();
const layers = renderSkiffLayers(SKIFF_LOOK, DYES, TEX);
const buildMs = performance.now() - t0;

/** Largest per-channel difference between a layer and its mirror across the hull axis (row j <-> h-1-j). */
function mirrorDiff(l: Layer): number {
  let worst = 0;
  for (let j = 0; j < l.h; j++) for (let i = 0; i < l.w; i++) for (let c = 0; c < 4; c++) {
    const a = l.data[(j * l.w + i) * 4 + c], b = l.data[((l.h - 1 - j) * l.w + i) * 4 + c];
    worst = Math.max(worst, Math.abs(a - b));
  }
  return worst;
}

describe("generated skiff: symmetry", () => {
  const symmetric = ["hull", "shadow", "flash", "dark", "glow", "crystal", "shield"];
  for (const k of symmetric) it(`${k} is exactly mirror-symmetric about the hull axis`, () => {
    const l = layers.get(k)!;
    expect(l.ay).toBe(l.h / 2);
    expect(mirrorDiff(l)).toBeLessThanOrEqual(1);
  });
  it("every team's sail and trim frames are mirror-symmetric", () => {
    for (let t = 0; t < 4; t++) for (let f = 0; f < SKIFF_LOOK.sail.flutter.length; f++) {
      expect(mirrorDiff(layers.get(`sail${t}_${f}`)!)).toBeLessThanOrEqual(1);
      expect(mirrorDiff(layers.get(`trim${t}_${f}`)!)).toBeLessThanOrEqual(1);
    }
  });
  it("the hull isn't empty and isn't flat: real shading over the planks", () => {
    const l = layers.get("hull")!;
    const lum: number[] = [];
    for (let i = 0; i < l.w * l.h; i++) if (l.data[i * 4 + 3] === 255) lum.push(l.data[i * 4] + l.data[i * 4 + 1] + l.data[i * 4 + 2]);
    expect(lum.length).toBeGreaterThan(3000);
    const mean = lum.reduce((a, b) => a + b, 0) / lum.length;
    const sd = Math.sqrt(lum.reduce((a, b) => a + (b - mean) ** 2, 0) / lum.length);
    expect(sd).toBeGreaterThan(20); // grain, seams, lit rim and AO: not a flat fill
  });
  it("the four emblems are different shapes, each symmetric about the axis", () => {
    const masks = SKIFF_LOOK.emblems.map((id) => {
      let m = "";
      for (let y = -4; y <= 4; y += 0.5) for (let x = -4; x <= 4; x += 0.5) {
        const a = emblemDist(SKIFF_LOOK, id, x, y) > 0, b = emblemDist(SKIFF_LOOK, id, x, -y) > 0;
        expect(a).toBe(b);
        m += a ? "1" : "0";
      }
      return m;
    });
    expect(new Set(masks).size).toBe(4);
    for (const m of masks) expect(m.includes("1")).toBe(true);
  });
  it("the fast distance field matches hullDist near the edges", () => {
    const S = SKIFF_LOOK.scale, w = 172, rows = 40, ax = 100, out = halfOutline(SKIFF_LOOK);
    const f = hullField(SKIFF_LOOK, w, rows, ax);
    let worst = 0;
    for (let r = 0; r < rows; r++) for (let i = 0; i < w; i++) {
      const d = hullDist(SKIFF_LOOK, out, (i + 0.5 - ax) / S, (r + 0.5) / S);
      if (Math.abs(d) < 1.5 && (i + 0.5 - ax) / S < SKIFF_LOOK.hull.length / 2 - 2) worst = Math.max(worst, Math.abs(f[r * w + i] - d));
    }
    expect(worst).toBeLessThan(0.15);
  });
});

describe("generated skiff: atlas", () => {
  const packed = packAtlas(layers);
  it("fits in 2048 x 2048", () => {
    expect(packed.w).toBeLessThanOrEqual(ATLAS_MAX);
    expect(packed.h).toBeLessThanOrEqual(ATLAS_MAX);
  });
  it("holds every frame key the draw code uses, for all four teams", () => {
    for (const k of frameKeys(SKIFF_LOOK, 4)) expect(packed.frames[k], k).toBeTruthy();
  });
  it("frames don't overlap", () => {
    const fs = Object.values(packed.frames);
    for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) {
      const a = fs[i], b = fs[j];
      const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      expect(apart).toBe(true);
    }
  });
  it("builds in reasonable time (the real budget, 150 ms at 4x throttle, is measured in Chrome)", () => {
    expect(buildMs).toBeLessThan(5000);
  });
});

describe("generated skiff: pose", () => {
  const L = SKIFF_LOOK;
  it("bob phase differs between skiffs", () => {
    expect(hashId("ann")).not.toBe(hashId("bob"));
    const a = newState(), b = newState();
    a.phase = hashId("ann"); b.phase = hashId("bob");
    expect(skiffPose(L, a, 0.3).scale).not.toBeCloseTo(skiffPose(L, b, 0.3).scale, 4);
    const m1 = new SkiffMotion("ann"), m2 = new SkiffMotion("bob");
    expect(m1.st.phase).not.toBe(m2.st.phase);
  });
  it("bob is +-2% on a 1.4 s cycle", () => {
    const s = newState();
    let lo = 9, hi = 0;
    for (let t = 0; t < 1.4; t += 0.01) { const p = skiffPose(L, s, t); lo = Math.min(lo, p.scale); hi = Math.max(hi, p.scale); }
    expect(hi).toBeCloseTo(1.02, 3);
    expect(lo).toBeCloseTo(0.98, 3);
    expect(skiffPose(L, s, 0.2).scale).toBeCloseTo(skiffPose(L, s, 1.6).scale, 6);
  });
  it("bank sign follows the turn; the beam narrows up to 15% and the shadow shifts out", () => {
    const s = newState();
    s.turnRate = 2;
    const r = skiffPose(L, s, 0);
    expect(r.bank).toBeGreaterThan(0);
    s.turnRate = -2;
    const l = skiffPose(L, s, 0);
    expect(l.bank).toBeLessThan(0);
    s.turnRate = 50;
    const hard = skiffPose(L, s, 0);
    expect(hard.sy / hard.scale).toBeCloseTo(0.85, 5);
    expect(r.shadowDy).not.toBeCloseTo(l.shadowDy, 3); // heading 0: the shadow moves across the hull
    expect(r.sailDy).toBeGreaterThan(0); // the sail leans into the turn
  });
  it("the hull follows thrust while the crystal follows aim", () => {
    const s = newState();
    s.heading = 1; s.aim = -2;
    const p = skiffPose(L, s, 0);
    expect(p.rot).toBeCloseTo(1, 6);
    expect(p.crystalRot).toBeCloseTo(-2, 6);
  });
  it("the thrust kick shortens the hull for 0.1 s and flares the glow", () => {
    const s = newState();
    s.thrusting = true; s.thrustAge = 0.05;
    const k = skiffPose(L, s, 0);
    expect(k.sx / k.scale).toBeCloseTo(0.97, 5);
    s.thrustAge = 0.5;
    const after = skiffPose(L, s, 0);
    expect(after.sx / after.scale).toBeCloseTo(1, 6);
    expect(k.glow).toBeGreaterThan(after.glow);
    s.thrusting = false;
    expect(skiffPose(L, s, 0).glow).toBeLessThan(after.glow);
    s.carry = true; s.thrusting = true;
    expect(skiffPose(L, s, 0).glow).toBeLessThan(after.glow); // a carrier's keel glow dims
  });
  it("the fall reaches scale 0.4, tilt 30 degrees and full dark at 0.6 s, shadow gone first", () => {
    const s = newState();
    s.fallT = 0.6;
    const p = skiffPose(L, s, 0);
    expect(p.scale).toBeCloseTo(0.4, 6);
    expect(p.tilt).toBeCloseTo(Math.PI / 6, 6);
    expect(p.dark).toBe(1);
    s.fallT = 0.3;
    expect(skiffPose(L, s, 0).shadowAlpha).toBe(0);
    s.fallT = 0.15;
    const mid = skiffPose(L, s, 0);
    expect(mid.alpha).toBe(1); // nothing vanishes early
    expect(mid.scale).toBeLessThan(1);
  });
  it("the shield flickers only in its last 0.5 s", () => {
    const s = newState();
    s.shield = 2;
    const steady = new Set<number>();
    for (let t = 0; t < 1; t += 0.05) steady.add(Math.round(skiffPose(L, s, t).shieldAlpha * 1000));
    expect(steady.size).toBe(1);
    const late = new Set<number>();
    for (let left = 0.49; left > 0; left -= 0.03) { s.shield = left; late.add(Math.round(skiffPose(L, s, 0).shieldAlpha * 1000)); }
    expect(late.size).toBeGreaterThan(3);
    s.shield = 0;
    expect(skiffPose(L, s, 0).shieldAlpha).toBe(0);
  });
  it("a hit jolts 2 px along the hit and recovers in 0.15 s, with a short flash", () => {
    const s = newState();
    s.hitAge = 0; s.hitDir = 0;
    const p = skiffPose(L, s, 0);
    expect(p.dx).toBeCloseTo(2, 6);
    expect(p.flash).toBeGreaterThan(0);
    s.hitAge = 0.16;
    const q = skiffPose(L, s, 0);
    expect(q.dx).toBe(0);
    expect(q.flash).toBe(0);
  });
  it("the move loop is seamless: the pose at t = LOOP equals t = 0", () => {
    const pa = { x: 0, y: 0 }, pb = { x: 0, y: 0 };
    const a = moveLoop(L, 0, newState(), pa), b = moveLoop(L, LOOP, newState(), pb);
    const A = skiffPose(L, a, 0), B = skiffPose(L, b, LOOP);
    for (const k of Object.keys(A) as (keyof typeof A)[]) expect(B[k] as number, k).toBeCloseTo(A[k] as number, 4);
    expect(pb.x).toBeCloseTo(pa.x, 6);
    expect(pb.y).toBeCloseTo(pa.y, 6);
    expect(sailPhaseAt(L, LOOP) % L.sail.flutter.length).toBeCloseTo(0, 6);
  });
  it("the move loop drifts: the hull points into turns while the velocity slides, and it banks both ways", () => {
    let maxSlip = 0, left = false, right = false, kicks = 0;
    for (let t = 0; t < LOOP; t += 0.05) {
      const s = moveLoop(L, t, newState(), { x: 0, y: 0 });
      const slip = Math.abs(Math.atan2(Math.sin(s.heading - Math.atan2(s.vy, s.vx)), Math.cos(s.heading - Math.atan2(s.vy, s.vx))));
      maxSlip = Math.max(maxSlip, slip);
      const p = skiffPose(L, s, t);
      if (p.bank > 0.2) right = true;
      if (p.bank < -0.2) left = true;
      if (s.thrusting && s.thrustAge < 0.06) kicks++;
    }
    expect(maxSlip).toBeGreaterThan(0.3);
    expect(left && right).toBe(true);
    expect(kicks).toBeGreaterThan(0);
  });
  it("the sail flutters faster when the skiff is fast", () => {
    const slow = new SkiffMotion("a"), fast = new SkiffMotion("b");
    slow.update(0.016, 0, 0, 0, 0, 100, false, false, 0, false);
    fast.update(0.016, 0, 0, 240, 0, 100, false, false, 0, true);
    for (let i = 0; i < 60; i++) { slow.update(0.016, 0, 0, 0, 0, 100, false, false, 0, false); fast.update(0.016, 0, 0, 240, 0, 100, false, false, 0, true); }
    expect(fast.st.sailPhase).toBeGreaterThan(slow.st.sailPhase * 2);
  });
  it("the motion tracker reads others' thrust from their acceleration, hits from hp, and times the shield", () => {
    const m = new SkiffMotion("x");
    m.update(0.016, 0, 0, 0, 0, 100, true, false, 0, null);
    let st = m.st;
    for (let i = 0; i < 20; i++) st = m.update(0.016, 0, 0, 8 * (i + 1), 0, 100, true, false, 0, null);
    expect(st.thrusting).toBe(true);
    expect(st.shield).toBeGreaterThan(2.5);
    st = m.update(0.016, 0, 0, 160, 0, 80, true, false, 0, null);
    expect(st.hitAge).toBe(0);
    let v = 160;
    for (let i = 0; i < 60; i++) { v *= Math.exp(-2 * 0.016); st = m.update(0.016, 0, 0, v, 0, 80, false, false, 0, null); }
    expect(st.thrusting).toBe(false); // slowing at the drag rate: coasting, no thrust
    expect(st.shield).toBe(0);
  });
  it("the wreck's three pieces drift apart and fade", () => {
    const o = { x: 0, y: 0, rot: 0, alpha: 1, scale: 1 };
    const ends = [0, 1, 2].map((i) => { wreckPiece(L, i, L.wreck.time, o); return { ...o }; });
    expect(Math.hypot(ends[0].x - ends[1].x, ends[0].y - ends[1].y)).toBeGreaterThan(L.wreck.spread);
    for (const e of ends) expect(e.alpha).toBeCloseTo(0, 6);
    wreckPiece(L, 0, 0.2, o);
    expect(o.alpha).toBe(1);
  });
});

describe("generated skiff: drawing", () => {
  const packed = packAtlas(layers);
  const atlas: SkiffAtlas = { canvas: {} as HTMLCanvasElement, frames: packed.frames, look: SKIFF_LOOK, teams: 4, ms: 0 };
  /** A context that records every method call and property write. */
  function spyCtx() {
    const calls: string[] = [];
    const g = new Proxy({} as Record<string, unknown>, {
      get: (_t, k) => (...args: unknown[]) => { calls.push(String(k)); expect(args.every((a) => typeof a !== "string" || k === "drawImage")).toBe(true); },
      set: (_t, k) => { calls.push("set:" + String(k)); return true; },
    });
    return { g: g as unknown as CanvasRenderingContext2D, calls };
  }
  it("drawSkiffSprite only sets transforms, alpha and draws images (every state on)", () => {
    const { g, calls } = spyCtx();
    const s = newState();
    s.thrusting = true; s.thrustAge = 0.05; s.shield = 0.3; s.hitAge = 0.02; s.fallT = 0.3; s.turnRate = 1;
    const p = skiffPose(SKIFF_LOOK, s, 1.23, newPose());
    drawSkiffSprite(g, atlas, 1, p, 100, 50, { k: 2, ox: -10, oy: -20 });
    drawSkiffWreck(g, atlas, 2, 0.4, 100, 50, 0.5, { k: 2, ox: -10, oy: -20 });
    expect(new Set(calls)).toEqual(new Set(["setTransform", "drawImage", "set:globalAlpha"]));
    expect(calls.filter((c) => c === "drawImage").length).toBeGreaterThan(8);
    expect(calls[calls.length - 1]).toBe("setTransform"); // ends back on the camera
  });
  it("every look number lives in SKIFF_LOOK: skiffGen.ts has no colours or fractional sizes of its own", () => {
    const src = readFileSync(new URL("./skiffGen.ts", import.meta.url), "utf8") as string;
    const code = src.split("\n").filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*")).join("\n");
    expect(code).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
    expect(code).not.toMatch(/[^\w.]\d+\.\d+/);
  });
  it("the look's team dyes are the game's (README order: Ember, Verdigris, Indigo, Ochre)", () => {
    expect(SKIFF_LOOK.dyes).toEqual(DYES);
    expect(SKIFF_LOOK.dyeNames).toEqual(TEAM_NAMES);
  });
  it("the fantasy preset is the default look, and a second preset could swap it", () => {
    expect(SKIFF_LOOK).toBe(FANTASY);
    const other = { ...FANTASY, name: "other", hull: { ...FANTASY.hull, strakes: 4 } };
    const l2 = renderSkiffLayers(other, DYES.slice(0, 2), TEX);
    expect(mirrorDiff(l2.get("hull")!)).toBeLessThanOrEqual(1);
  });
});
