// F4 server fix: the server puts each wood gather slot at a tree stand from these numbers (arcade-backend
// fang_village.py CHOP_REACH / TRUNK / TREE_SINK / worker_model, pinned to the same values in test_fang_village.py).
// A change here must change the server too, or woodcutters swing at air again.
import { describe, expect, it } from "vitest";
import { CHOP_REACH, CHOP_SEP, KIND, TRUNK, TREE_SINK, modelName, trunkRadius } from "./fangLogic";

const serverPy = Object.values(import.meta.glob<string>(["../../../arcade-backend/arcade/games/fang_village.py"],
  { query: "?raw", import: "default", eager: true }))[0];

describe("chop stands: the client's numbers the server mirrors", () => {
  it("are the pinned values", () => {
    expect(CHOP_REACH).toEqual({ "fang-worker": { ahead: 1.08, up: 0.87 }, "fang-worker-girl": { ahead: 0.9, up: 0.84 } });
    expect(TRUNK).toEqual({
      spruce: { r0: 17 * 0.019, r1: 17 * 0.002, len: 17 * 0.97 + 0.3 }, oak: { r0: 0.5, r1: 0.36, len: 4.3 }, birch: { r0: 0.17, r1: 0.12, len: 5.8 },
    });
    expect(TREE_SINK).toBe(0.2);
    expect(CHOP_SEP).toBe(0.8);
    expect([modelName(KIND.villager, 4), modelName(KIND.villager, 7)]).toEqual(["fang-worker", "fang-worker-girl"]);
    expect(trunkRadius("oak", 1, 0.87)).toBeCloseTo(0.5 + (0.36 - 0.5) * ((0.87 + 0.2 + 0.3) / 4.3), 9);
  });
  it("match the server source on a full checkout", () => {
    if (!serverPy) return; // frontend-only checkout (the Docker test mounts arcade-frontend alone)
    expect(serverPy).toContain('CHOP_REACH = {"fang-worker": (1.08, 0.87), "fang-worker-girl": (0.9, 0.84)}');
    expect(serverPy).toContain('TRUNK = {"spruce": (17 * 0.019, 17 * 0.002, 17 * 0.97 + 0.3), "oak": (0.5, 0.36, 4.3), "birch": (0.17, 0.12, 5.8)}');
    expect(serverPy).toMatch(/TREE_SINK = 0\.2\b/);
  });
});
