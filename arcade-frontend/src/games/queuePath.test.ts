import { describe, expect, it } from "vitest";
import { queueLegs } from "./queuePath";

describe("the queued path", () => {
  it("runs from the character through every waypoint in order", () => {
    expect(queueLegs(0, 0, [[10, 0], [10, 10]])).toEqual([[0, 0, 10, 0], [10, 0, 10, 10]]);
    expect(queueLegs(5, 5, [])).toEqual([]);
    expect(queueLegs(5, 5, undefined)).toEqual([]);
  });
});
