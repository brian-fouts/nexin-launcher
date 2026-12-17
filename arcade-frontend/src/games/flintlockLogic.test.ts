import { describe, expect, it } from "vitest";
import { Heights, KILL_WORD, Ring, PREFS_KEY, PREFS_V1, SLOT_HOT, emptySlots, loadPrefs, reconcile, savePrefs, swap, type Slots, feedKind, flagGood, flagLine, fmtClock, gunState, keyAction, keyName, killLine, rayGround, tileBox, tileLevel } from "./flintlockLogic";
import { CliffToast, MoveLatch, PLATE_LIFT, TOO_HIGH, blendJz, overFeet, flintArmoryItems, flintSupplyItems, gunVerb, gunnerFeet, jumpVerb, type Static } from "./flintlockLogic";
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
  it("uses the gadget in each key's slot by e.code (Q E R F G), AZERTY by position, nothing elsewhere", () => {
    const slots: Slots = ["tar", "bomb", null, "keg", "tonic"];
    const want: Record<string, string> = { KeyQ: "tar", KeyE: "bomb", KeyF: "keg", KeyG: "tonic" };
    for (const [code, g] of Object.entries(want)) {
      expect(keyAction({ key: code.slice(3).toLowerCase(), code }, slots), code).toEqual({ act: "use", item: g });
    }
    expect(keyAction({ key: "r", code: "KeyR" }, slots)).toBeNull(); // an empty slot uses nothing
    // AZERTY: physical Q types "a", physical W types "z": the slot follows the position, not the letter
    expect(keyAction({ key: "a", code: "KeyQ" }, slots)).toEqual({ act: "use", item: "tar" });
    expect(keyAction({ key: "q", code: "KeyA" }, slots)).toBeNull();
    expect(keyName({ key: "z", code: "KeyW" })).toBe("w");
    expect(keyName({ key: "q", code: "KeyA" })).toBe("a");
    expect(keyName({ key: "a", code: "KeyQ" })).toBe("q");
    const full: Slots = ["bomb", "tonic", "tar", "mantlet", "keg"];
    for (const code of ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0",
      "KeyZ", "KeyX", "Numpad1"]) expect(keyAction({ key: "", code }, full), code).toBeNull();
    // F2: V is the 6th slot (C is the Armory); an empty 6th slot uses nothing
    expect(keyAction({ key: "v", code: "KeyV" }, full)).toBeNull();
    expect(keyAction({ key: "v", code: "KeyV" }, [...full, "flare"])).toEqual({ act: "use", item: "flare" });
    // WASD stays movement only; B (Supplies), C (Armory), Space, Escape use nothing
    for (const code of ["KeyW", "KeyA", "KeyS", "KeyD", "KeyB", "KeyC", "Space", "Escape"]) {
      expect(keyAction({ key: "", code }, full), code).toBeNull();
    }
    expect(keyAction({ key: "q", code: "KeyQ", repeat: true }, full)).toBeNull();
    for (const m of ["ctrlKey", "metaKey", "altKey", "shiftKey"]) expect(keyAction({ key: "q", code: "KeyQ", [m]: true }, full), m).toBeNull();
    expect(SLOT_HOT.join("")).toBe("QERFGV"); // grid order: Q E R over F G V
  });
  it("keys follow a swap", () => {
    const s = swap(["bomb", null, "tar", null, null], {}, 2, 0);
    expect(keyAction({ key: "q", code: "KeyQ" }, s.slots)).toEqual({ act: "use", item: "tar" });
    expect(keyAction({ key: "r", code: "KeyR" }, s.slots)).toEqual({ act: "use", item: "bomb" });
  });
  it("Supplies tooltips name the key a gadget is on, or where a buy goes", () => {
    const st = { gadgets: { bomb: { name: "Powder bomb", desc: "Boom.", cost: 15 }, tar: { name: "Tar", desc: "Sticky.", cost: 10 } } } as never;
    const items = flintSupplyItems(st, { inv: { bomb: 1 } }, [null, "bomb", null, null, null], { tar: 3 });
    expect(items[0].about).toBe("Boom. Use with E.");
    expect(items[1].about).toBe("Sticky. Goes in slot F.");
    expect(flintSupplyItems(st, { inv: {} })[1].about).toBe("Sticky. Goes in the next free slot.");
    expect(items.some((i) => i.full)).toBe(false);
  });
  it("greys out gadgets you don't hold when all 5 slots are full; held ones stay buyable", () => {
    const st = { gadgets: Object.fromEntries(["bomb", "tonic", "tar", "mantlet", "keg", "flare"].map((k) => [k, { name: k, desc: "d.", cost: 5 }])) } as never;
    const inv = { bomb: 1, tonic: 1, tar: 2, mantlet: 1, keg: 1 };
    const items = flintSupplyItems(st, { inv }, ["bomb", "tonic", "tar", "mantlet", "keg"], {});
    expect(items.filter((i) => i.full).map((i) => i.key)).toEqual(["flare"]);
    const flare = items.find((i) => i.key === "flare")!;
    expect(tooltip(flare, 100)).toMatchObject({ can: false });
    expect(tooltip(flare, 100).lines.at(-1)).toContain("slots are full");
    expect(tooltip(items[0], 100).can).toBe(true);
  });
  it("keeps the newest scorch marks", () => {
    const r = new Ring<number>(2);
    expect(r.push(1)).toBeUndefined();
    r.push(2);
    expect(r.push(3)).toBe(1);
    expect(r.items).toEqual([2, 3]);
  });
});

describe("gadget slots (feedback d0cc4645)", () => {
  const known = ["bomb", "tonic", "tar", "mantlet", "keg"];
  it("shows only owned gadgets: a buy lands in the first empty slot, copies stack, a used-up one empties its slot", () => {
    let r = reconcile(emptySlots(), { bomb: 0, tar: 0 }, {});
    expect(r.slots).toEqual([null, null, null, null, null, null]);
    r = reconcile(r.slots, { bomb: 1, tar: 0 }, r.prefs);
    expect(r.slots).toEqual(["bomb", null, null, null, null, null]);
    r = reconcile(r.slots, { bomb: 2, tar: 0 }, r.prefs);
    expect(r.slots).toEqual(["bomb", null, null, null, null, null]); // x2, same slot
    r = reconcile(r.slots, { bomb: 2, tar: 1 }, r.prefs);
    expect(r.slots).toEqual(["bomb", "tar", null, null, null, null]);
    r = reconcile(r.slots, { bomb: 0, tar: 1 }, r.prefs);
    expect(r.slots).toEqual([null, "tar", null, null, null, null]);
  });
  it("a gadget's first slot becomes its saved preference without a drag [GD5]", () => {
    const r = reconcile(emptySlots(), { tar: 1 }, {});
    expect(r).toMatchObject({ prefs: { tar: 0 }, changed: true });
    // next match tar goes back to Q; if a bomb took Q first, tar goes to the next free slot and keeps Q as its choice
    const n = reconcile(emptySlots(), { tar: 1 }, { tar: 0 });
    expect(n).toMatchObject({ slots: ["tar", null, null, null, null, null], changed: false });
    const m = reconcile(["bomb", null, null, null, null], { bomb: 1, tar: 1 }, { tar: 0, bomb: 0 });
    expect(m.slots).toEqual(["bomb", "tar", null, null, null, null]);
    expect(m.prefs.tar).toBe(0); // a detour keeps the saved slot
  });
  it("a new buy goes to its saved slot when that is empty", () => {
    const r = reconcile(["bomb", null, null, null, null], { bomb: 1, keg: 1 }, { keg: 3 });
    expect(r.slots).toEqual(["bomb", null, null, "keg", null, null]);
  });
  it("swap moves the tiles and their saved slots (onto an empty slot too)", () => {
    const s = swap(["bomb", "tar", null, null, null], { bomb: 0, tar: 1 }, 0, 1);
    expect(s).toEqual({ slots: ["tar", "bomb", null, null, null], prefs: { bomb: 1, tar: 0 } });
    expect(swap(s.slots, s.prefs, 0, 4)).toEqual({ slots: [null, "bomb", null, null, "tar"], prefs: { bomb: 1, tar: 4 } });
    expect(swap(s.slots, s.prefs, 0, 0).slots).toBe(s.slots);
    expect(swap(s.slots, s.prefs, 0, 7).slots).toBe(s.slots);
  });
  it("saves and loads the layout under one versioned key (FS2), ignoring junk", () => {
    const mem: Record<string, string> = {};
    const store = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } };
    savePrefs(store, { tar: 0, bomb: 4 });
    expect(Object.keys(mem)).toEqual([PREFS_KEY]);
    expect(PREFS_KEY).toBe("flintlock.slots.v2");
    expect(loadPrefs(store, known)).toEqual({ tar: 0, bomb: 4 });
    const bad = (v: string) => { mem[PREFS_KEY] = v; return loadPrefs(store, known); };
    expect(bad("{nope")).toEqual({});
    expect(bad("[1,2]")).toEqual({});
    expect(bad("null")).toEqual({});
    expect(bad('"bomb"')).toEqual({});
    expect(bad(JSON.stringify({ bomb: 6, tar: -1, keg: 1.5, tonic: "2", "<img src=x>": 0, mantlet: 2 }))).toEqual({ mantlet: 2 });
    expect(bad(JSON.stringify({ bomb: 1, tar: 1 }))).toEqual({ bomb: 1 }); // one gadget per slot
    expect(bad(JSON.stringify({ __proto__: 1, bomb: 0 }))).toEqual({ bomb: 0 });
    expect(bad(JSON.stringify({ bomb: 0, pad: "x".repeat(1100) }))).toEqual({}); // over 1 KB
    const broken = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("quota"); } };
    expect(loadPrefs(broken, known)).toEqual({});
    expect(() => savePrefs(broken, { bomb: 0 })).not.toThrow();
    expect(loadPrefs(undefined, known)).toEqual({});
  });
  it("F2: a saved 5-slot (v1) layout migrates to 6 slots on the same keys; v2 wins once saved; junk in v1 is dropped", () => {
    const mem: Record<string, string> = {};
    const store = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } };
    mem[PREFS_V1] = JSON.stringify({ bomb: 0, tar: 4, keg: 5, nope: 1 }); // 5 was never a v1 slot; unknown ids go
    const p = loadPrefs(store, known);
    expect(p).toEqual({ bomb: 0, tar: 4 });
    const r = reconcile(emptySlots(), { bomb: 1, tar: 1, keg: 1 }, p);
    expect(r.slots).toEqual(["bomb", "keg", null, null, "tar", null]); // Q and G as before, keg in the first free slot
    savePrefs(store, { ...r.prefs, mantlet: 5 });
    expect(JSON.parse(mem[PREFS_KEY])).toEqual({ bomb: 0, tar: 4, keg: 1, mantlet: 5 });
    expect(loadPrefs(store, known)).toEqual({ bomb: 0, tar: 4, keg: 1, mantlet: 5 }); // v2 read, slot 5 (V) kept
    mem[PREFS_V1] = "{junk";
    delete mem[PREFS_KEY];
    expect(loadPrefs(store, known)).toEqual({});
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
    expect(items.every((i) => (i.about ?? "").includes("Ready to fire as soon as you swap") && !(i.about ?? "").includes("unpack"))).toBe(true);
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
