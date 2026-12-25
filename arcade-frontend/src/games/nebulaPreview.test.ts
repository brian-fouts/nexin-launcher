import { describe, expect, it } from "vitest";
import { LIVE } from "./nebulaPreview";

describe("Nexin Nebula in the Menagerie", () => {
  it("every button of every piece leads to a state that can be drawn, and names are short", () => {
    for (const [kind, make] of Object.entries(LIVE)) {
      const l = make(); expect(l.buttons.length, kind).toBeGreaterThan(2); expect(l.buttons.length).toBeLessThanOrEqual(40);
      for (const b of l.buttons) {
        l.press(b.id, 10); expect(b.label.length).toBeLessThanOrEqual(30);
        for (const t of [10, 10.7, 12, 16]) {
          for (const o of l.view.actors) for (const v of Object.values(o.at(t))) expect(Number.isFinite(v), `${kind} ${b.id}`).toBe(true);
          if (l.view.story) expect(l.view.story(t).arms).toHaveLength(4);
        }
      }
    }
  });
  it("the Scout carries what its button says, and is whole again after", () => {
    const l = LIVE.scout(), [o] = l.view.actors;
    l.press("full", 0); expect(o.fit).toEqual({ engine: 3, shield: 3, bot: 3, gun: "needle" }); expect(Math.abs(o.at(0).px)).toBeGreaterThan(0.1);
    l.press("idle", 0); expect(o.at(0).px).toBe(0); l.press("torn", 0); expect(o.hurt).toBe(2);
    l.press("down", 5); expect(o.at(5).x).toBe(3000); expect(l.view.wrecks![0].at).toBe(5);
    l.press("bare", 9); expect(o.hurt).toBe(0); expect(Math.abs(o.at(9).x)).toBeLessThan(200); expect(l.view.wrecks![0].at).toBeLessThan(0);
  });
  it("the station burns out after its orb goes, and a capture brings it back scarred", () => {
    const l = LIVE.station(); l.press("blast", 3); expect(l.view.story!(3.1).orb).toBe("hurt"); expect(l.view.story!(4).burnt).toBe(1);
    l.press("taken", 8); expect(l.view.story!(8.1).burnt).toBe(1); expect(l.view.story!(9)).toMatchObject({ burnt: 0, orb: "worn", team: 1 }); expect(l.view.story!(15).arms).toEqual(["worn", "worn", "worn", "worn"]);
    l.press("team", 16); expect(l.view.story!(16).team).toBe(2);
  });
});
