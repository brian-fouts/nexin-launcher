// Of Fire and Fang step 28a (docs/tech N1c, N1d): a partial static lies over the kept one, a complete one replaces it;
// rarely sent lists are kept; the map's hash is checked from the static.
import { describe, expect, it } from "vitest";
import { FANG_MAP_HASH } from "./fangLogic";
import { keepList, mapDiffers, mergeStatic } from "./fangWire";

const full = (o: object = {}): Record<string, any> => ({ kinds: ["wall"], map_hash: "a", cost: { wall: { wood: 10 } }, buildings: [[1]], lights: [], plan: [1, 3, []], offer: [[0, 0]], ring_n: 24, ...o });

describe("N1d: partial statics", () => {
  it("full plus partials equals the full one", () => {
    let st: Record<string, any> | null = null;
    for (const s of [full(), { buildings: [[1], [2]], lights: [[1, 2, 10, 1]] }, { plan: [2, 4, []], offer: [[2, 0]], ring_n: 30 }]) st = mergeStatic(st, s);
    expect(st).toEqual(full({ buildings: [[1], [2]], lights: [[1, 2, 10, 1]], plan: [2, 4, []], offer: [[2, 0]], ring_n: 30 }));
  });
  it("a complete one replaces everything: what it leaves out is gone", () => {
    const bare = full();
    for (const k of ["plan", "offer", "ring_n"]) delete bare[k];
    expect(mergeStatic(full(), bare)).toEqual(bare);
  });
  it("never changes the one it was laid over", () => {
    const was = full(), copy = structuredClone(was);
    mergeStatic(was, { buildings: [] });
    expect(was).toEqual(copy);
  });
});
describe("N1c: kept lists and the map's hash", () => {
  it("keeps the last list, takes a new one, and an empty one empties it", () => {
    expect(keepList([1], undefined)).toEqual([1]);
    expect(keepList([1], [2, 3])).toEqual([2, 3]);
    expect(keepList([1], [])).toEqual([]);
  });
  it("tells another map from the static, or from an older server's view; none without a hash", () => {
    expect(mapDiffers({ map_hash: "x" }, {}, FANG_MAP_HASH)).toBe(true);
    expect(mapDiffers({}, { map_hash: "x" }, FANG_MAP_HASH)).toBe(true);
    expect(mapDiffers({ map_hash: FANG_MAP_HASH }, { map_hash: FANG_MAP_HASH }, FANG_MAP_HASH)).toBe(false);
    expect(mapDiffers({}, {}, FANG_MAP_HASH) || mapDiffers(null, null, FANG_MAP_HASH)).toBe(false);
  });
});
