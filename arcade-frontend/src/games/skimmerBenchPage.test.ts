import { describe, expect, it } from "vitest";
import { BENCH_POWER, benchPower } from "./skimmerBenchPage";
import script from "../../scripts/skimmer-bench.mjs?raw";

describe("Skimmer power-ups bench (tech PW26)", () => {
  it("keeps 4 clouds and 4 wells on the screen, and new ones keep opening", () => {
    const ids = new Set<number>();
    for (let k = 0; k < 150; k++) { // 10 s of views
      const { view } = benchPower(k, 1000, 500);
      expect(view.gz).toHaveLength(4);
      expect(view.gw).toHaveLength(4);
      expect(new Set([...view.gz, ...view.gw].map((z) => z[0])).size).toBe(8);
      for (const [id, x, y, , left] of view.gz) { ids.add(id); expect(Math.abs(x - 1000)).toBeLessThan(346); expect(Math.abs(y - 500)).toBeLessThan(195); expect(left).toBeGreaterThan(0); }
      expect(view.em).toHaveLength(4);
      expect(view.cn).toHaveLength(4);
    }
    expect(ids.size).toBeGreaterThanOrEqual(8); // wall-cut shapes are made during the run
    expect(Object.keys(BENCH_POWER.n)).toEqual(BENCH_POWER.ids);
  });
  it("the script fails a run over PW26's limits", () => {
    expect(script).toContain('["PW26", "power-ups ms", (r) => r.ms.power, 1.5, "max"]');
    expect(script).toContain('["PW26", "p95 frame ms", (r) => r.p95, 33, "max"]');
    expect(script).toContain('["B2", "median fps", (r) => r.fpsMedian, 30, "min"]');
  });
});
