// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import cases from "./nebulaWrap.fixture.json";
import { blend, diff, dist, HALF, hit, inView, MAP, near, norm, segCircle } from "./nebulaWrap";

// The fixture is written by arcade/tests/test_nebula_wrap.py (NEBULA_WRITE_FIXTURES=1): Python and TypeScript must give
// the same answers for both seams, the corners, the +-3000 ties, tiny negatives and values many laps out (P7).
const same = (got: number | null, want: number | null) =>
  want === null ? expect(got).toBeNull() : expect(got).toBeCloseTo(want, 7);

describe("the wrapping map (P7)", () => {
  it("has enough cases of every kind", () => {
    for (const k of ["norm", "diff", "dist", "blend", "near", "inView", "segCircle"] as const)
      expect((cases as any)[k].length, k).toBeGreaterThan(5);
  });
  it("norm", () => {
    for (const [v, want] of cases.norm) {
      const got = norm(v);
      expect(got).toBeCloseTo(want, 7);
      expect(got >= 0 && got < MAP && !Object.is(got, -0), String(v)).toBe(true);
    }
  });
  it("diff, with one answer for the exact tie", () => {
    for (const [a, b, want] of cases.diff) {
      same(diff(a, b), want);
      expect(diff(a, b) >= -HALF && diff(a, b) < HALF).toBe(true);
    }
    expect(diff(1500, 4500)).toBe(-3000);
    expect(diff(4500, 1500)).toBe(-3000);
  });
  it("dist", () => { for (const [a, b, c, d, want] of cases.dist) same(dist(a, b, c, d), want); });
  it("blend", () => { for (const [a, b, t, want] of cases.blend) same(blend(a, b, t), want); });
  it("near", () => { for (const [c, p, want] of cases.near) same(near(c, p), want); });
  it("inView", () => {
    for (const c of cases.inView as (number | boolean)[][])
      expect((inView as any)(...c.slice(0, 6)), JSON.stringify(c)).toBe(c[6]);
  });
  it("segCircle", () => {
    for (const c of cases.segCircle as (number | null)[][]) same((segCircle as any)(...c.slice(0, 7)), c[7]);
  });
  it("a point that starts inside hits at once, one that moves away never does", () => {
    expect(hit(1, 0, 5, 0, 2)).toBe(0);
    expect(hit(5, 0, 5, 0, 2)).toBeNull();
    expect(hit(5, 0, 0, 0, 2)).toBeNull();
  });
});

describe("nebula* code keeps to the wrap helper (P7)", () => {
  const dir = new URL(".", import.meta.url).pathname;
  const files = readdirSync(dir).filter((f: string) => /^nebula.*\.ts$/.test(f) && !f.endsWith(".test.ts") && f !== "nebulaWrap.ts");
  it("never imports the plain blending helpers", () => {
    for (const f of files) {
      const src = readFileSync(dir + f, "utf8");
      expect(/\b(lerp|blendById|blendRows|RowBlender)\b/.test(src), f).toBe(false);
    }
  });
});
