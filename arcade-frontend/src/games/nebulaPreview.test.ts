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
  it("the Dreadnought carries what its button says, fires one ship at a time and breaks up", () => {
    const l = LIVE.dreadnought(), on = () => l.view.actors.filter((o) => Math.abs(o.at(20).x) < 400).map((o) => o.team);
    l.press("full", 0); for (const o of l.view.actors) expect(o.fit).toEqual({ cls: "dreadnought", engine: 3, shield: 3, bot: 3, gun: "shock" });
    l.press("fire", 20); expect(on()).toEqual([0]); expect(l.view.actors[0].fires!.from).toBeCloseTo(20.4); expect(l.view.actors[0].fit!.gun).toBe("base");
    l.press("team", 21); expect(on()).toEqual([1]); l.press("fireBig", 22); expect(l.view.actors[1].fit!.gun).toBe("shock");
    l.press("down", 30); expect(l.view.wrecks!.map((w) => w.cls)).toEqual(Array(4).fill("dreadnought")); expect(l.view.wrecks![0].at).toBe(30); expect(on()).toEqual([]);
    l.press("bare", 40); expect(l.view.actors[0].fires).toBeUndefined(); expect(on()).toEqual([0, 1, 2, 3]);
  });
  it("the Interceptor's beam burns to its gun's reach and the focusing one heats up; the Gunship's charge swells, then goes", () => {
    const i = LIVE.interceptor(), g = LIVE.gunship(), [a] = i.view.actors, [b] = g.view.actors;
    i.press("fire", 5); expect(a.fires).toBeUndefined(); expect(a.beam!(6)).toEqual({ len: 260, stopped: false, heat: 0 }); expect(a.beam!(5.1)).toBeNull();
    i.press("fireBig", 5); expect(a.beam!(6)!.len).toBe(300); expect(a.beam!(6)!.heat).toBeLessThan(a.beam!(8)!.heat); expect(a.beam!(10)!.heat).toBe(1);
    i.press("bare", 9); expect(a.beam).toBeUndefined();
    g.press("fire", 5); expect(b.charge).toBeUndefined(); expect(b.fires!.from).toBeCloseTo(5.4);
    g.press("fireBig", 5); expect(b.fires!.from).toBeCloseTo(6.6); expect(b.charge!(6.5)).toBeGreaterThan(0.85); expect(b.charge!(6.7)).toBe(0); expect(b.charge!(7.5)).toBeGreaterThan(0);
  });
  it("the Fighter's railgun charges, then fires; the frigate empties a tube at a time, with nothing to charge", () => {
    const f = LIVE.fighter(), m = LIVE.frigate(), [a] = f.view.actors, [b] = m.view.actors;
    f.press("fireBig", 5); expect(a.fit!.gun).toBe("rail"); expect(a.fires!.from).toBeCloseTo(6.4); expect(a.charge!(6.3)).toBeGreaterThan(0.85); expect(a.charge!(6.5)).toBe(0);
    f.press("fire", 5); expect(a.charge).toBeUndefined(); m.press("fireBig", 5); expect(b.fit).toMatchObject({ cls: "frigate", gun: "remote" }); expect(b.charge).toBeUndefined(); expect(b.fires!.every).toBeCloseTo(1 / 0.6);
  });
  it("the station burns out after its orb goes, and a capture brings it back scarred", () => {
    const l = LIVE.station(); l.press("blast", 3); expect(l.view.story!(3.1).orb).toBe("hurt"); expect(l.view.story!(4).burnt).toBe(1);
    l.press("taken", 8); expect(l.view.story!(8.1).burnt).toBe(1); expect(l.view.story!(9)).toMatchObject({ burnt: 0, orb: "worn", team: 1 }); expect(l.view.story!(15).arms).toEqual(["worn", "worn", "worn", "worn"]);
    l.press("team", 16); expect(l.view.story!(16).team).toBe(2);
  });
});
