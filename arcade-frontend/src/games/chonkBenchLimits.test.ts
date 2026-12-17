import { describe, expect, it } from "vitest";
import bench from "../../scripts/chonk-bench.mjs?raw";

// CTO K8 (feedback 2026-12-17 step 14): the 5v5 bench gates the frame time too, not just the median fps.
describe("chonk-bench limits", () => {
  it("checks fog p95, median fps >= 30 and frame p95 <= 33 ms", () => {
    expect(bench).toContain('["C44", "fog p95 ms", (r) => r.fog.p95, 1, "max"]');
    expect(bench).toContain('["C46", "fps (median)", (r) => r.fps, 30, "min"]');
    expect(bench).toContain('["K8", "frame p95 ms", (r) => r.frame.p95, 33, "max"]');
    expect(bench).toContain('frame: stat("dt")');
  });
});
