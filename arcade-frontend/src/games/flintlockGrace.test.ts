// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ARC_SEGMENTS, GRACE_S, GraceRings, MARK_MS, MARK_SLOTS, ProtectedMarks, arcCount, graceFrac, graceLeft, graceOf,
  protectedText } from "./flintlockGrace";

describe("spawn grace: reading sh (F7)", () => {
  it("reads int tenths, 0 as off, and an old server's true as on with no arc", () => {
    expect(graceOf(50)).toEqual({ on: true, left: 5, frac: 1, n: 5 });
    expect(graceOf(31)).toMatchObject({ on: true, n: 4 });
    expect(graceOf(1)).toMatchObject({ on: true, n: 1 });
    expect(graceOf(0).on).toBe(false);
    expect(graceOf(false).on).toBe(false);
    expect(graceOf(undefined).on).toBe(false);
    expect(graceOf(true)).toEqual({ on: true, left: GRACE_S, frac: null, n: 0 });
    expect([graceLeft(25), graceLeft(true), graceLeft(0), graceLeft(false)]).toEqual([2.5, GRACE_S, 0, 0]);
    expect([graceFrac(25), graceFrac(true), graceFrac(0)]).toEqual([0.5, null, null]);
  });
  it("banner says Protected n, or just Protected from an old server", () => {
    expect(protectedText(41)).toBe("Protected 5");
    expect(protectedText(40)).toBe("Protected 4");
    expect(protectedText(true)).toBe("Protected");
    expect(protectedText(0)).toBe("");
  });
  it("cuts the arc by segments", () => {
    expect(arcCount(1)).toBe(ARC_SEGMENTS * 6);
    expect(arcCount(0.5)).toBe(ARC_SEGMENTS * 3);
    expect(arcCount(null)).toBe(0);
    expect(arcCount(2)).toBe(ARC_SEGMENTS * 6);
  });
});

describe("spawn grace rings (F8)", () => {
  it("pools one ring per protected Gunner: no new meshes or geometry after the first frame", () => {
    const r = new GraceRings();
    const frame = (n: number, frac: number | null) => { r.begin(); for (let i = 0; i < n; i++) r.put(i * 50, 0, 0, frac); r.end(); };
    frame(12, 1);
    const kids = [...r.group.children];
    for (let f = 0; f < 200; f++) frame(12, 1 - f / 200);
    expect(r.size).toBe(12);
    expect(r.group.children).toEqual(kids);
    frame(3, 0.5);
    expect(r.group.children.filter((c) => c.visible).length).toBe(3 * 2);
    frame(2, null); // an old server: the ring, no arc
    expect(r.group.children.filter((c) => c.visible).length).toBe(2);
    r.dispose();
  });
  it("12 Gunners cost well under 0.2 ms a frame", () => {
    const r = new GraceRings();
    const frame = (k: number) => { r.begin(); for (let i = 0; i < 12; i++) r.put(i * 50, 10, 20, (k % 50) / 50); r.end(); };
    for (let k = 0; k < 200; k++) frame(k); // warm
    const t0 = performance.now();
    const N = 2000;
    for (let k = 0; k < N; k++) frame(k);
    const perMs = (performance.now() - t0) / N;
    if ((perMs) > 0.2) console.warn(`WARNING: grace frame ms ${(perMs).toFixed(3)} over its 0.2 budget (cto I2b)`);
    expect(perMs).toBeLessThan(0.4); // cto I2b: budget 0.2, CI ceiling 2x (a loaded Mac never blocks a deploy)
    r.dispose();
  });
  it("Protected markers reuse a fixed pool and fade out", () => {
    const m = new ProtectedMarks();
    for (let i = 0; i < MARK_SLOTS + 3; i++) m.add(i, i, 1000);
    expect(m.x.length).toBe(MARK_SLOTS);
    expect(m.age(0, 1000)).toBe(0);
    expect(m.age(0, 1000 + MARK_MS)).toBe(-1);
  });
});

describe("spawn grace wiring", () => {
  const src = readFileSync(new URL("./flintlock.ts", import.meta.url), "utf8") as string;
  const scene = readFileSync(new URL("./flintlockScene.ts", import.meta.url), "utf8") as string;
  it("a blocked event draws the spark and the Protected marker", () => {
    expect(src).toMatch(/e\.k === "blocked"\) \{ scene\.blocked\(e\.x, e\.y\); marks\.add\(e\.x, e\.y, now\)/);
  });
  it("Protected n goes in the HUD's status box (written only on change by hud.select), never over the arena", () => {
    expect(src).toMatch(/banner: !me\.alive \? undefined : carrying !== null \? \(flagGone\(g\.fl, me\.tm\) \? FLAG_GONE : "You have the flag: bring it home!"\) : protectedText\(sh\)/);
    expect(src).not.toMatch(/ff-banner|c\.hud\.append/);
  });
  it("the scene feeds the rings the server's sh, never building geometry per frame", () => {
    expect(scene).toMatch(/this\.grace\.put\(p\.x, gunnerFeet\(gz, p\.jz\), p\.y, graceFrac\(p\.shield\)\)/); // at the drawn feet (rides a jump)
    const draw = scene.slice(scene.indexOf("  draw(now"), scene.indexOf("  destroy()"));
    expect(draw).not.toMatch(/new THREE\./);
  });
});
