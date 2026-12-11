import { describe, expect, it } from "vitest";
import { Heights, Ring, flagLine, fmtClock, gunState, keyAction, killLine, rayGround, tileBox, tileLevel } from "./flintlockLogic";
import { MoveLatch, gunVerb, rollVerb } from "./flintlockLogic";

const grid = ["####", "#01#", "#ab#", "####"];
const hs = new Heights(grid, 64, 64, 256);

describe("heights", () => {
  it("reads levels, ramps and walls like the server", () => {
    expect([tileLevel("0"), tileLevel("2"), tileLevel("a"), tileLevel("b"), tileLevel("#")]).toEqual([0, 2, 0.5, 1.5, null]);
    expect(hs.ground(64 + 10, 64 + 10)).toBe(0);
    expect(hs.ground(128 + 10, 64 + 10)).toBe(64);
    expect(hs.ground(64 + 10, 128 + 10)).toBe(32);
    expect(hs.ground(5, 5)).toBe(256);
    expect(hs.ground(-50, 5)).toBe(256);
  });
  it("puts every floor's top at its ground height, level 0 included", () => {
    for (const lv of [0, 0.5, 1, 1.5, 2]) {
      const { top, h } = tileBox(lv, 64, 110);
      expect(top).toBe(hs.lh * lv);
      expect(h).toBeGreaterThan(0);
    }
    expect(tileBox(null, 64, 110).top).toBe(110);
  });
  it("puts railings on cliff edges, not on ramps", () => {
    const q = new Heights(["0110", "0a10"], 64, 64, 256);
    expect(q.cliff(1, 0, -1, 0)).toBe(true); // level 1 next to level 0
    expect(q.cliff(2, 1, -1, 0)).toBe(false); // level 1 next to a ramp
    expect(q.cliff(0, 0, 1, 0)).toBe(false); // going up is not an edge
  });
});

describe("aiming at the ground", () => {
  it("finds the floor straight below", () => {
    const p = rayGround({ x: 96, y: 900, z: 96 }, { x: 0, y: -1, z: 0 }, hs, 110);
    expect(p!.x).toBeCloseTo(96);
    expect(p!.y).toBeCloseTo(96);
  });
  it("stops on a raised tile before reaching the floor behind it", () => {
    // a slanted ray that passes over the level-1 tile (128..192) on its way down
    const d = { x: 0.3, y: -1, z: 0 };
    const n = Math.hypot(d.x, d.y);
    const p = rayGround({ x: 140 - 0.3 * 300, y: 300, z: 96 }, { x: d.x / n, y: d.y / n, z: 0 }, hs, 110);
    expect(p!.x).toBeGreaterThan(128);
    expect(p!.x).toBeLessThan(160);
  });
  it("misses when looking up", () => {
    expect(rayGround({ x: 0, y: 10, z: 0 }, { x: 0, y: 1, z: 0 }, hs, 110)).toBeNull();
  });
});

describe("feed and HUD", () => {
  const name = (g: string) => ({ musket: "Long musket" } as Record<string, string>)[g] ?? g;
  it("shows the killer, gun, victim and the bounty in brackets", () => {
    const s = killLine({ by: "Ann", kt: 0, v: "Bo<b>", vt: 1, b: 2, pay: 15, gun: "musket" }, name);
    expect(s).toContain("Ann");
    expect(s).toContain("Long musket");
    expect(s).toContain("[2] +15");
    expect(s).not.toContain("<b>Bo<b>"); // names are escaped
    expect(killLine({ by: null, kt: -1, v: "Bo", vt: 1, b: 0, pay: 0, gun: "gadgets" }, name)).toContain("blown up");
  });
  it("words the flag events", () => {
    expect(flagLine({ e: "taken", tm: 1, who: "Ann" })).toContain("took the");
    expect(flagLine({ e: "captured", tm: 1, who: "Ann", by: 0 })).toContain("CAPTURED");
    expect(flagLine({ e: "returned", tm: 0, who: null })).toContain("went home");
  });
  it("formats the clock and the gun state", () => {
    expect(fmtClock(605)).toBe("10:05");
    expect(fmtClock(-3)).toBe("0:00");
    expect(gunState({ cd: 0, lock: 0, burst: 0, gun: "m" }, "Musket")).toBe("Musket: ready");
    expect(gunState({ cd: 2.34, lock: 0, burst: 0, gun: "m" }, "Musket")).toBe("Musket: reloading (2.3 s)");
    expect(gunState({ cd: 0, lock: 4, burst: 0, gun: "m" }, "Musket")).toContain("unpacking");
  });
  it("maps keys to use, buy and swap", () => {
    const order = { gadgets: ["bomb", "tar", "keg", "mantlet", "tonic"], guns: ["musket", "blunderbuss", "volley", "mortar"] };
    expect(keyAction("1", order)).toEqual({ act: "use", item: "bomb" });
    expect(keyAction("0", order)).toEqual({ act: "buy", item: "tonic" });
    expect(keyAction("v", order)).toEqual({ act: "gun", gun: "mortar" });
    expect(keyAction("q", order)).toBeNull();
  });
  it("keeps the newest scorch marks", () => {
    const r = new Ring<number>(2);
    expect(r.push(1)).toBeUndefined();
    r.push(2);
    expect(r.push(3)).toBe(1);
    expect(r.items).toEqual([2, 3]);
  });
});

describe("run/stand latch (owner: the character vibrated while moving)", () => {
  it("stays running between views and through a short pause, stands after HOLD_MS still", () => {
    const l = new MoveLatch();
    expect(l.moving(1, 0, 0)).toBe(false);
    expect(l.moving(1, 16, 0)).toBe(true);
    expect(l.moving(1, 0, 60)).toBe(true); // next frame, same views: still running, no clip restart
    expect(l.moving(1, 16, 66)).toBe(true);
    expect(l.moving(1, 0, 66 + MoveLatch.HOLD_MS - 1)).toBe(true);
    expect(l.moving(1, 0, 66 + MoveLatch.HOLD_MS + 1)).toBe(false);
    expect(l.moving(2, 0.5, 0)).toBe(false); // a tiny nudge is not a run
  });
});

describe("verb buttons (owner: the main gun is a big icon, green when ready, grey on cooldown)", () => {
  const me = { cd: 0, lock: 0, burst: 0, rl: 4.5, alive: true, roll: 0 };
  it("gun: ready, reloading with the part left, unpacking after a swap, firing a burst, dead", () => {
    expect(gunVerb(me, 1.5)).toEqual({ ready: true, cool: 0, left: "" });
    expect(gunVerb({ ...me, cd: 2.25 }, 1.5)).toEqual({ ready: false, cool: 0.5, left: "2.3s" });
    expect(gunVerb({ ...me, lock: 1.5 }, 1.5)).toMatchObject({ ready: false, cool: 1 });
    expect(gunVerb({ ...me, burst: 3, cd: 0 }, 1.5).ready).toBe(true);
    expect(gunVerb({ ...me, alive: false }, 1.5).ready).toBe(false);
  });
  it("roll: recharge from the server's roll_cd", () => {
    expect(rollVerb(me, 3)).toMatchObject({ ready: true });
    expect(rollVerb({ ...me, roll: 1.5 }, 3)).toEqual({ ready: false, cool: 0.5, left: "1.5s" });
  });
});
