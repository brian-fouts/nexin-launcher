import { describe, expect, it } from "vitest";
import { Heights, Ring, GADGET_CODES, GADGET_HOT, gadgetOrder, flagLine, fmtClock, gunState, keyAction, keyName, killLine, rayGround, tileBox, tileLevel } from "./flintlockLogic";
import { CliffToast, MoveLatch, PLATE_LIFT, TOO_HIGH, blendJz, overFeet, flintArmoryItems, flintSupplyItems, gunVerb, gunnerFeet, jumpVerb, type Static } from "./flintlockLogic";
import { SHOPS, costText, tooltip } from "./shopLogic";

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
  it("uses gadgets on the keys around WASD by e.code: Q bomb, E tonic, R tar, F mantlet, G keg (F5, G5)", () => {
    const order = { gadgets: ["bomb", "tar", "keg", "mantlet", "tonic"] };
    const want: Record<string, string> = { KeyQ: "bomb", KeyE: "tonic", KeyR: "tar", KeyF: "mantlet", KeyG: "keg" };
    for (const [code, g] of Object.entries(want)) {
      expect(keyAction({ key: code.slice(3).toLowerCase(), code }, order), code).toEqual({ act: "use", item: g });
    }
    // AZERTY: physical Q types "a", physical W types "z": the gadget follows the position, not the letter
    expect(keyAction({ key: "a", code: "KeyQ" }, order)).toEqual({ act: "use", item: "bomb" });
    expect(keyAction({ key: "q", code: "KeyA" }, order)).toBeNull();
    expect(keyName({ key: "z", code: "KeyW" })).toBe("w");
    expect(keyName({ key: "q", code: "KeyA" })).toBe("a");
    expect(keyName({ key: "a", code: "KeyQ" })).toBe("q");
    // 1-0 and z x v (and every old buy/gun key) use nothing
    for (const code of ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0",
      "KeyZ", "KeyX", "KeyV", "Numpad1"]) expect(keyAction({ key: "", code }, order), code).toBeNull();
    // no gadget on WASD, B (Supplies), C (Armory), Space, Escape
    for (const code of ["KeyW", "KeyA", "KeyS", "KeyD", "KeyB", "KeyC", "Space", "Escape"]) {
      expect(GADGET_CODES[code], code).toBeUndefined();
      expect(keyAction({ key: "", code }, order), code).toBeNull();
    }
    // a held key uses one: auto-repeat ignored; modifier combos ignored
    expect(keyAction({ key: "q", code: "KeyQ", repeat: true }, order)).toBeNull();
    for (const m of ["ctrlKey", "metaKey", "altKey", "shiftKey"]) expect(keyAction({ key: "q", code: "KeyQ", [m]: true }, order), m).toBeNull();
    // a gadget the arena doesn't sell uses nothing
    expect(keyAction({ key: "q", code: "KeyQ" }, { gadgets: ["tar"] })).toBeNull();
  });
  it("labels each gadget with its key (bar tile, Supplies tooltip); keys are distinct", () => {
    expect(GADGET_HOT).toEqual({ bomb: "Q", tonic: "E", tar: "R", mantlet: "F", keg: "G" });
    expect(new Set(Object.values(GADGET_HOT)).size).toBe(5);
    const st = { gadgets: { bomb: { name: "Powder bomb", desc: "Boom.", cost: 15 } } } as never;
    expect(flintSupplyItems(st, { inv: {} })[0].about).toBe("Boom. Use with Q.");
  });
  it("orders the bar's gadget tiles by key, Q E R F G (bomb, tonic, tar, mantlet, keg), whatever the server's order", () => {
    expect(gadgetOrder(["bomb", "tar", "keg", "mantlet", "tonic"])).toEqual(["bomb", "tonic", "tar", "mantlet", "keg"]);
    expect(gadgetOrder(["keg", "flare", "tar"])).toEqual(["tar", "keg", "flare"]); // unknown last
    expect(gadgetOrder(["bomb", "tar", "keg", "mantlet", "tonic"]).map((g) => GADGET_HOT[g]).join("")).toBe("QERFG");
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
  const me = { cd: 0, lock: 0, burst: 0, rl: 4.5, alive: true, jump: 0 };
  it("gun: ready, reloading with the part left, unpacking after a swap, firing a burst, dead", () => {
    expect(gunVerb(me, 1.5)).toEqual({ ready: true, cool: 0, left: "" });
    expect(gunVerb({ ...me, cd: 2.25 }, 1.5)).toEqual({ ready: false, cool: 0.5, left: "2.3s" });
    expect(gunVerb({ ...me, lock: 1.5 }, 1.5)).toMatchObject({ ready: false, cool: 1 });
    expect(gunVerb({ ...me, burst: 3, cd: 0 }, 1.5).ready).toBe(true);
    expect(gunVerb({ ...me, alive: false }, 1.5).ready).toBe(false);
  });
  it("jump: the 2 s cooldown from the server's jump_cd (full while in the air), not ready when dead", () => {
    expect(jumpVerb(me, 2)).toMatchObject({ ready: true });
    expect(jumpVerb({ ...me, jump: 2 }, 2)).toEqual({ ready: false, cool: 1, left: "2.0s" });
    expect(jumpVerb({ ...me, jump: 0.5 }, 2)).toEqual({ ready: false, cool: 0.25, left: "0.5s" });
    expect(jumpVerb({ alive: true }, 2).ready).toBe(true); // an older backend sends no jump: ready
    expect(jumpVerb({ ...me, alive: false }, 2).ready).toBe(false);
  });
});

describe("jump (owner: players jump off a ledge to another platform, not roll)", () => {
  it("G4: the 'too high' toast shows once per life", () => {
    const t = new CliffToast();
    t.alive(true);
    expect(t.cliff()).toBe(TOO_HIGH);
    expect(TOO_HIGH).toBe("Too high to jump up: take a ramp");
    expect(t.cliff()).toBeNull();
    t.alive(true);
    expect(t.cliff()).toBeNull();
    t.alive(false); // died: the next life may be told again
    t.alive(true);
    expect(t.cliff()).toBe(TOO_HIGH);
  });
  it("J8/J9: jz blends like x/y between two views and a missing jz is 0; the feet sit at ground + jz", () => {
    expect(blendJz(0, 40, 0.5)).toBe(20);
    expect(blendJz(undefined, 40, 0.25)).toBe(10);
    expect(blendJz(undefined, undefined, 0.7)).toBe(0);
    // overlays ride the same feet: over flat ground, a one- and a two-level drop, the plate stays 92 above the feet
    for (const ground of [0, 64, 128]) for (const jz of [0, 20, 48, 130, undefined])
      expect(ground + overFeet(jz, PLATE_LIFT) - gunnerFeet(ground, jz)).toBe(PLATE_LIFT);
    expect(gunnerFeet(64, 30)).toBe(94);
    expect(gunnerFeet(128, undefined)).toBe(128);
    expect(gunnerFeet(0, 0)).toBe(0);
  });
});

describe("the base shop popover (owner: never buy from the bar where you use things)", () => {
  const st = {
    gadgets: { bomb: { name: "Powder bomb", desc: "Boom.", cost: 15 }, tar: { name: "Tar pot", desc: "Sticky.", cost: 10 },
      keg: { name: "Powder keg", desc: "Big boom.", cost: 30 }, mantlet: { name: "Mantlet", desc: "Cover.", cost: 20 },
      tonic: { name: "Tonic", desc: "Heals.", cost: 12 } },
    guns: { musket: { name: "Long musket", desc: "Far." }, blunderbuss: { name: "Blunderbuss", desc: "Near." },
      volley: { name: "Volley gun", desc: "Many." }, mortar: { name: "Mortar gun", desc: "Lobs." } },
    swap_lock: 1.5,
  } as unknown as Static;
  it("Supplies list every gadget (with how many you carry), matching the Supplies cells", () => {
    const items = flintSupplyItems(st, { inv: { bomb: 2 } });
    expect(items.map((i) => i.key)).toEqual(SHOPS["capture-the-flag"].items.map((i) => i.key));
    const bomb = items.find((i) => i.key === "bomb")!;
    expect(bomb.badge).toBe("x2");
    expect(costText(bomb)).toBe("15 coins");
    expect(tooltip(bomb, 10)).toMatchObject({ title: "Powder bomb · x2", can: false });
    expect(tooltip(bomb, 10).lines[0]).toBe("Cost: 15 coins (need 5 more)");
    expect(items.every((i) => !i.hot)).toBe(true);
  });
  it("the Armory lists every gun (the one in hand held), matching the Armory cells", () => {
    const items = flintArmoryItems(st, { gun: "musket" });
    expect(items.map((i) => i.key)).toEqual(SHOPS["capture-the-flag-armory"].items.map((i) => i.key));
    const musket = items.find((i) => i.key === "musket")!, mortar = items.find((i) => i.key === "mortar")!;
    expect(costText(musket)).toBe("held");
    expect(tooltip(musket, 0)).toMatchObject({ can: false, lines: ["In your hands", expect.stringContaining("Far.")] });
    expect(costText(mortar)).toBe("free");
    expect(tooltip(mortar, 0).can).toBe(true);
    expect(items.filter((i) => i.held).map((i) => i.key)).toEqual(["musket"]);
  });
  it("Supplies and the Armory are separate: disjoint items, keys B and C", () => {
    const sup = SHOPS["capture-the-flag"], arm = SHOPS["capture-the-flag-armory"];
    expect(sup.items.map((i) => i.key)).toEqual(Object.keys(st.gadgets));
    expect(arm.items.map((i) => i.key)).toEqual(Object.keys(st.guns));
    const inBoth = sup.items.filter((i) => arm.items.some((j) => j.key === i.key));
    expect(inBoth).toEqual([]);
    expect([sup.key, arm.key]).toEqual(["b", "c"]);
    expect([...sup.items, ...arm.items].every((i) => !i.hot)).toBe(true); // a click buys; no buy/gun hotkeys
  });
});
