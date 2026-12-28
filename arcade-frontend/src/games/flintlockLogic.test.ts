import { describe, expect, it } from "vitest";
import { Heights, KILL_WORD, GADGET_KEY, Ring, feedKind, flagGood, flagLine, fmtClock, gunState, gadgetKey, keyName, killLine, rayGround, tileBox, tileLevel } from "./flintlockLogic";
import { CliffToast, MoveLatch, PLATE_LIFT, TOO_HIGH, blendJz, overFeet, flintArmoryItems, flintSupplyItems, gunVerb, flagGone, gunnerFeet, jumpVerb, lockLeft, rangeWord, teamBoard, type Static } from "./flintlockLogic";
import { SHOPS, costText, tooltip } from "./shopLogic";
import { blendGunners, bodyLook, moveRel, moveStep } from "./flintlockLogic";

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
  it("the log's kill line (D9): '<killer> killed <victim> with <weapon>', lower-case weapon words", () => {
    expect(killLine({ by: "Ann", v: "Bo", gun: "musket" }, name)).toBe("Ann killed Bo with musket");
    expect(killLine({ by: "Ann (bot)", v: "Bo (bot)", gun: "volley" }, name)).toBe("Ann killed Bo with volley gun");
    expect(killLine({ by: "Ann", v: "Bo", gun: "bomb" }, name)).toBe("Ann killed Bo with powder bomb");
    expect(killLine({ by: "Ann", v: "Bo", gun: "keg" }, name)).toBe("Ann killed Bo with powder keg");
    expect(killLine({ by: "Ann", v: "Bo", gun: "mortar" }, name)).toBe("Ann killed Bo with mortar");
    expect(killLine({ by: "Ann", v: "Bo", gun: "blunderbuss" }, name)).toBe("Ann killed Bo with blunderbuss");
    const s = killLine({ by: "Ann", v: "Bo<b>", gun: "musket" }, name);
    expect(s).not.toMatch(/<span|<b /); // plain text: the HUD writes it with textContent
    expect(killLine({ by: null, v: "Bo", gun: "barrel" }, name)).toBe("Bo was blown up");
  });
  it("names are cut to 12 characters so the weapon always survives", () => {
    const s = killLine({ by: "Maximilian_the_Great", v: "Bartholomew99 (bot)", gun: "powder" }, () => "Powder");
    expect(s).toBe("Maximilian_t… killed Bartholomew9… with powder");
    for (const gun of Object.keys(KILL_WORD)) {
      const l = killLine({ by: "x".repeat(30), v: "y".repeat(30), gun }, name);
      expect(l.endsWith(KILL_WORD[gun]), l).toBe(true);
      expect(l.length).toBeLessThanOrEqual(13 + 8 + 13 + 6 + 13); // the CTF log column holds 46+ characters
    }
  });
  it("words the flag events", () => {
    expect(flagLine({ e: "taken", tm: 1, who: "Ann" })).toContain("took the");
    expect(flagLine({ e: "captured", tm: 1, who: "Ann", by: 0 })).toContain("CAPTURED");
    expect(flagLine({ e: "returned", tm: 0, who: null })).toContain("went home");
    expect(flagLine({ e: "taken", tm: 1, who: "<b>" })).not.toMatch(/style=/);
  });
  it("colours a flag line by whether it is good for you (message kinds)", () => {
    expect(feedKind(flagGood({ e: "captured", tm: 1, by: 0 }, 0))).toBe("good");
    expect(feedKind(flagGood({ e: "taken", tm: 0 }, 0))).toBe("warn");
    expect(feedKind(flagGood({ e: "taken", tm: 0 }, null))).toBe("normal");
  });
  it("formats the clock and the gun state", () => {
    expect(fmtClock(605)).toBe("10:05");
    expect(fmtClock(-3)).toBe("0:00");
    expect(gunState({ cd: 0, lock: 0, burst: 0, gun: "m" }, "Musket")).toBe("Musket: ready");
    expect(gunState({ cd: 2.34, lock: 0, burst: 0, gun: "m" }, "Musket")).toBe("Musket: reloading (2.3 s)");
    expect(gunState({ cd: 0, lock: 4, burst: 0, gun: "m" }, "Musket")).toContain("unpacking");
  });
  it("every gadget has its own key, the letter on it (Q E R F G); none on WASD, B, C or Space", () => {
    expect(GADGET_KEY).toEqual({ bomb: "Q", tonic: "E", tar: "R", mantlet: "F", keg: "G" });
    for (const [g, k] of Object.entries(GADGET_KEY)) {
      expect(gadgetKey({ key: k.toLowerCase(), code: `Key${k}` }), k).toBe(g);
      expect(gadgetKey({ key: k, code: `Key${k}` }), k).toBe(g); // caps lock
      expect(["W", "A", "S", "D", "B", "C", " "]).not.toContain(k);
    }
    for (const code of ["KeyW", "KeyA", "KeyS", "KeyD", "KeyB", "KeyC", "KeyV", "KeyZ", "KeyX", "Space", "Escape", "Digit1", "Digit5", "Numpad1"])
      expect(gadgetKey({ key: code.startsWith("Key") ? code.slice(3).toLowerCase() : "", code }), code).toBeNull();
    expect(gadgetKey({ key: "q", code: "KeyQ", repeat: true })).toBeNull();
    for (const m of ["ctrlKey", "metaKey", "altKey", "shiftKey"]) expect(gadgetKey({ key: "q", code: "KeyQ", [m]: true }), m).toBeNull();
  });
  it("other keyboards: a walking key never uses a gadget; no Latin letters goes by place", () => {
    // AZERTY walks by place (ZQSD): its Q is the left key, so the bomb is on the key left of Z's
    expect(gadgetKey({ key: "q", code: "KeyA" })).toBeNull();
    expect(gadgetKey({ key: "z", code: "KeyW" })).toBeNull();
    expect(gadgetKey({ key: "a", code: "KeyQ" })).toBe("bomb");
    expect(keyName({ key: "z", code: "KeyW" })).toBe("w");
    expect(gadgetKey({ key: "й", code: "KeyQ" })).toBe("bomb"); // Cyrillic
    expect(gadgetKey({ key: "п", code: "KeyG" })).toBe("keg");
    expect(gadgetKey({ key: "g", code: "KeyI" })).toBe("keg"); // Dvorak: the letter on the key
    expect(gadgetKey({ key: "i", code: "KeyG" })).toBeNull();
    // Colemak: every gadget has a key, tar in R's place
    for (const [key, code, g] of [["q", "KeyQ", "bomb"], ["e", "KeyK", "tonic"], ["p", "KeyR", "tar"], ["f", "KeyE", "mantlet"], ["g", "KeyT", "keg"]]) expect(gadgetKey({ key, code }), key).toBe(g);
    expect(gadgetKey({ key: "r", code: "KeyS" })).toBeNull();
  });
  it("Supplies: each gadget's own key and one short line; never \"slots full\"", () => {
    const st = { gadgets: { bomb: { name: "Powder bomb", desc: "Boom.", cost: 15 }, flare: { name: "Flare", desc: "New.", cost: 10 } } } as never;
    const [bomb, flare] = flintSupplyItems(st, { inv: { bomb: 2 } });
    expect(bomb).toMatchObject({ about: "Boom. Use with Q.", line: "Thrown blast", badge: "x2" });
    expect(flare).toMatchObject({ about: "New.", badge: "" }); // a gadget this build doesn't know
    expect(flare.line).toBeUndefined();
    expect([bomb, flare].some((i) => i.full)).toBe(false);
  });
  it("the gun's range word comes from the server's role; none from an older server", () => {
    expect(["Sniper: far", "Shotgun: close", "Rapid fire: mid", "Lobs over walls"].map(rangeWord)).toEqual(["far", "close", "mid", "lob"]);
    expect([rangeWord(undefined), rangeWord("")]).toEqual(["", ""]);
  });
  it("a locked flag is home; only a carried or dropped one is gone; the board's head counts the lock down", () => {
    const fl = (st: string, lk?: number) => [{ tm: 0, st, x: 0, y: 0, ...(lk === undefined ? {} : { lk }) }];
    expect(["home", "carried", "dropped", "away"].map((s) => flagGone(fl(s), 0))).toEqual([false, true, true, false]);
    expect([flagGone(fl("home", 4), 0), flagGone(undefined, 0), flagGone(fl("carried"), 1)]).toEqual([false, false, false]);
    expect([lockLeft(fl("home", 4.2)[0]), lockLeft(fl("home")[0]), lockLeft(undefined)]).toEqual([5, 0, 0]);
    expect(teamBoard([], [0, 0], "me", fl("home", 4.2)).map((c) => c.name)).toEqual(["Red (flag locked 5 s)", "Green"]);
    expect(teamBoard([], [0, 0], "me").map((c) => c.name)).toEqual(["Red", "Green"]);
    expect(flagLine({ e: "new", tm: 0, who: null })).toContain("can be taken again");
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
  it("with no swap cooldown the Armory says a swapped gun fires at once (owner 2026-12-14)", () => {
    const items = flintArmoryItems({ ...st, swap_lock: 0 } as Static, { gun: "musket" });
    for (const i of items) {
      expect(i.about).toBe(st.guns[i.key].desc); // the whole two lines are for what the gun does
      if (!i.held) expect(tooltip(i, 0).lines).toEqual([i.about, "Click to take it: ready to fire as soon as you swap"]);
    }
  });
  it("Supplies and the Armory are separate: disjoint items, keys B and C", () => {
    const sup = SHOPS["capture-the-flag"], arm = SHOPS["capture-the-flag-armory"];
    expect(sup.items.map((i) => i.key).sort()).toEqual(Object.keys(st.gadgets).sort());
    expect(sup.items.map((i) => i.key)).toEqual(Object.keys(GADGET_KEY)); // the shop in the bar's order
    expect(arm.items.map((i) => i.key)).toEqual(Object.keys(st.guns));
    const inBoth = sup.items.filter((i) => arm.items.some((j) => j.key === i.key));
    expect(inBoth).toEqual([]);
    expect([sup.key, arm.key]).toEqual(["b", "c"]);
    expect(arm.items.every((i) => !i.hot)).toBe(true); // a click buys; Supplies' keys use the gadget
  });
});

describe("bodies and respawns (d09785f7, CTO FD4)", () => {
  type P = { id: string; n: string; tm: number; x: number; y: number; a: number; hp?: number; fl?: number; dead?: number };
  const alive = (x: number, y: number): P => ({ id: "b", n: "B", tm: 1, x, y, a: 0, hp: 100, fl: -1 });
  const body = (x: number, y: number): P => ({ id: "b", n: "B", tm: 1, x, y, a: 0, dead: 1 });

  it("a dead -> alive change of the same id snaps to the spawn: no blend across the map", () => {
    const [p] = blendGunners([body(100, 100)], [alive(2000, 900)], 0.3);
    expect([p.x, p.y]).toEqual([2000, 900]);
    const [d] = blendGunners([alive(100, 100)], [body(100, 100)], 0.5); // the fall: where it died
    expect([d.x, d.y, d.dead]).toEqual([100, 100, 1]);
    const [m] = blendGunners([alive(0, 0)], [alive(100, 0)], 0.25); // the living still blend
    expect(m.x).toBe(25);
  });

  it("no run clip from the jump to the spawn: the step across a death or a respawn is 0", () => {
    expect(moveStep(body(100, 100), alive(2000, 900))).toBe(0);
    expect(moveStep(alive(100, 100), body(100, 100))).toBe(0);
    expect(moveStep(body(100, 100), body(100, 100))).toBe(0);
    expect(moveStep(alive(0, 0), alive(3, 4))).toBe(5);
    expect(new MoveLatch().moving("b", moveStep(body(100, 100), alive(2000, 900)), 0)).toBe(false);
  });

  it("a body has no name plate, health bar or flag on its back; the living keep theirs", () => {
    expect(bodyLook(body(0, 0))).toEqual({ plate: false, carry: -1 });
    expect(bodyLook({ ...alive(0, 0), fl: 1 })).toEqual({ plate: true, carry: 1 });
    expect(bodyLook({ fl: undefined })).toEqual({ plate: true, carry: -1 });
  });

  it("moveRel: the move direction against the aim (+90 deg = the Gunner's right), none while standing", () => {
    expect(moveRel({ x: 0, y: 0 }, { x: 10, y: 0 }, 0)).toBeCloseTo(0);
    expect(moveRel({ x: 0, y: 0 }, { x: 0, y: 10 }, 0)).toBeCloseTo(Math.PI / 2);
    expect(Math.abs(moveRel({ x: 0, y: 0 }, { x: -10, y: 0 }, 0)!)).toBeCloseTo(Math.PI);
    expect(moveRel({ x: 0, y: 0 }, { x: 10, y: 10 }, Math.PI / 2)).toBeCloseTo(-Math.PI / 4);
    expect(moveRel({ x: 0, y: 0 }, { x: 0.5, y: 0 }, 0)).toBeUndefined();
  });
});
