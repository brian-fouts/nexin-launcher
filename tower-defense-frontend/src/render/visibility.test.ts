import { describe, expect, it } from "vitest";
import { eventsToPlay } from "./visibility";

describe("effects while the tab is hidden (owner: a million explosions at once)", () => {
  it("plays a snapshot's effects only while the page is visible", () => {
    const evs = [["boom", 1], ["kill", 2]];
    expect(eventsToPlay(evs, false)).toEqual(evs);
    expect(eventsToPlay(evs, true)).toEqual([]);
  });
});
