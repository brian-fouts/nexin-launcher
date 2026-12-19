// Of Fire and Fang soldier weapons (N17, plan WP3 for this session's part; cto WC1, WC2): the row's kind code carries
// the weapon (6 bow, 10 sword, 11 axe, 12 pike), F2b's prop bones on the one soldier model, the per-weapon clips, the Arm row in the Build popover
// (click only), and its lines in the HUD's hint slot (never over the view).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom, type MiniEl } from "./miniDom.fixture";
import {
  GUARD_HOLD_S, KIND, MODELS, ONE_SHOT, PROP_BONES, PROP_KIT, STATE, clipFor, guardClip, WEAPONS, WEAPON_CODE, WEAPON_TIMING, isSoldier, modelName, propBones, setWeapon, soldierClip, unitRows, weaponClipChain, weaponOf,
} from "./fangLogic";
import { tooltip } from "./shopLogic";

const serverPy = Object.values(import.meta.glob<string>(["../../../arcade-backend/arcade/games/fang_village.py"],
  { query: "?raw", import: "default", eager: true }))[0];
const serverViewPy = Object.values(import.meta.glob<string>(["../../../arcade-backend/arcade/games/fang_vampire.py"],
  { query: "?raw", import: "default", eager: true }))[0];
/** fang_village.WEAPONS[w]'s literal numbers (sword, axe, pike), read from the server's source (cto C6: the one table). */
function serverWeapon(w: string): Record<string, number> {
  const start = serverPy.indexOf(`    "${w}": {`);
  const ends = [serverPy.indexOf('\n    "', start + 5), serverPy.indexOf("\n}\n", start)].filter((i) => i > 0);
  const body = serverPy.slice(start, Math.min(...ends));
  const out: Record<string, number> = {};
  for (const m of body.matchAll(/"([a-z_]+)": ([0-9.]+)[,}]/g)) out[m[1]] = Number(m[2]);
  return out;
}
import { BUILD_SHOP, ORDER_KEYS, PICK_KEYS, armLine, armOf, armShortfall, article, buildItems, villageOf } from "./fangVillage";
import { FangHud } from "./fangHud";

describe("N17: the weapon rides in the row's kind code (cto WN1)", () => {
  it("weaponOf / isSoldier: 6 bow, 10 sword, 11 axe, 12 pike; the creature codes 7-9 and the rest are no soldier", () => {
    expect(WEAPONS.map((w) => WEAPON_CODE[w])).toEqual([6, 10, 11, 12]);
    expect([6, 10, 11, 12].map(weaponOf)).toEqual(["bow", "sword", "axe", "pike"]);
    for (const c of [0, 1, 2, 3, 4, 5, 7, 8, 9, 13]) { expect(weaponOf(c)).toBe(null); expect(isSoldier(c)).toBe(false); }
    expect([6, 10, 11, 12].every(isSoldier)).toBe(true);
  });

  it("unitRows: a soldier row is KIND.soldier whatever it carries, with its code and weapon; other rows unchanged", () => {
    const flat = [1, 12, 100, 200, 90, 0, 100, 2, 6, 0, 0, 0, 0, 50, 3, 7, 10, 10, 0, 0, 80, 4, 2, 5, 5, 0, 0, 100];
    const u = unitRows(flat);
    expect(u.map((r) => [r.kind, r.code, r.w])).toEqual([[KIND.soldier, 12, "pike"], [KIND.soldier, 6, "bow"],
      [KIND.bear, undefined, undefined], [KIND.villager, undefined, undefined]]);
    expect(u[0].x).toBe(10);
  });

  it("Done means 1: the client's blow timing equals the server's table (fang_village.WEAPONS, N17)", () => {
    // the numbers test_fang_balance.test_n17_weapon_constants_equal_the_table pins on the server
    expect(WEAPON_TIMING).toEqual({
      bow: { every: 2.0, first: 1.43, reach: 25.0, window: 2.07 },
      sword: { every: 1.0, first: 1.0, reach: 2.0, window: 0.6 },
      axe: { every: 2.0, first: 2.0, reach: 2.0, window: 1.2 },
      pike: { every: 1.0, first: 1.0, reach: 3.0, window: 0.6, swing_every: 1.0, arc: 120.0, swing_contact: 0.45 },
    });
  });

  it("C6: the melee timing (and the pike's swing) equals fang_village.py's WEAPONS, read from the server's source", () => {
    const keys = ["every", "first", "reach", "window", "swing_every", "arc", "swing_contact"] as const;
    for (const w of ["sword", "axe", "pike"] as const) {
      const sv = serverWeapon(w), mine = WEAPON_TIMING[w] as Record<string, number | undefined>;
      for (const k of keys) expect([w, k, mine[k]]).toEqual([w, k, sv[k]]);
    }
    expect(serverWeapon("pike").swing_blow).toBe(4);
    expect(/^SWINGING = (\d+)/m.exec(serverViewPy)?.[1]).toBe(String(STATE.swinging));
  });

  it("N17b: the row's state picks the clip: 5 the pike's swing, 9 its thrust; no allocation (cached chains)", () => {
    expect(STATE.swinging).toBe(5);
    expect(clipFor(KIND.soldier, STATE.swinging)).toBe("attack_swing");
    expect(clipFor(KIND.soldier, STATE.attacking)).toBe("attack");
    expect(ONE_SHOT.has("attack_swing")).toBe(true);
    const has = (n: string) => ["idle_pike", "attack_pike", "attack_pike_swing", "attack_sword", "attack_bow"].includes(n);
    expect(soldierClip(has, clipFor(KIND.soldier, STATE.swinging), "pike")).toBe("attack_pike_swing");
    expect(soldierClip(has, clipFor(KIND.soldier, STATE.attacking), "pike")).toBe("attack_pike");
    const old = (n: string) => ["idle_pike", "attack_pike"].includes(n); // a soldier file without the swing yet
    expect(soldierClip(old, "attack_swing", "pike")).toBe("attack_pike");
    expect(weaponClipChain("attack_swing", "pike")).toBe(weaponClipChain("attack_swing", "pike"));
  });
});

describe("F2b / cto WC1: one soldier model, the weapon a prop bone, clips per weapon", () => {
  const mk = () => { const b = { s: -1, scale: { setScalar: (n: number) => { b.s = n; } } }; return b; };
  const glb = (names: string[]) => { const bones = new Map(names.map((n) => [n, mk()])); return { bones, getObjectByName: (n: string) => bones.get(n) }; };

  it("every weapon wears fang-soldier, loaded once at the load gate", () => {
    expect(MODELS.filter((m) => m.startsWith("fang-soldier"))).toEqual(["fang-soldier"]);
    expect(modelName(KIND.soldier, 7)).toBe("fang-soldier");
    expect(modelName(KIND.villager, 7)).toBe("fang-worker-girl");
  });

  it("spawn and each code change (6 -> 12 -> 10 -> 11) show only that weapon's prop bone; lookup once, no clone", () => {
    const m = glb([...Object.values(PROP_BONES), "prop_quiver", "prop_scabbard"]);
    let lookups = 0;
    const root = { getObjectByName: (n: string) => { lookups++; return m.getObjectByName(n); } };
    const props = propBones(root)!;
    expect(lookups).toBe(6);
    const scales = () => WEAPONS.map((w) => m.bones.get(PROP_BONES[w])!.s);
    setWeapon(props, "bow");
    expect(scales()).toEqual([1, 0, 0, 0]);
    for (const [code, want] of [[12, [0, 0, 0, 1]], [10, [0, 1, 0, 0]], [11, [0, 0, 1, 0]]] as const) {
      setWeapon(props, weaponOf(code)!);
      expect(scales()).toEqual(want);
    }
    expect(lookups).toBe(6); // cached on the actor: never looked up again
    setWeapon(props, undefined); // a row without a weapon (should not happen): the bow, like the server's default
    expect(scales()).toEqual([1, 0, 0, 0]);
  });

  it("the kit rides with its weapon: quiver with the bow, empty scabbard with the sword, neither with axe or pike", () => {
    expect(PROP_KIT).toEqual({ bow: "prop_quiver", sword: "prop_scabbard" });
    const m = glb([...Object.values(PROP_BONES), "prop_quiver", "prop_scabbard"]), props = propBones(m)!;
    const kit = () => [m.bones.get("prop_quiver")!.s, m.bones.get("prop_scabbard")!.s];
    for (const [w, want] of [["bow", [1, 0]], ["sword", [0, 1]], ["axe", [0, 0]], ["pike", [0, 0]]] as const) {
      setWeapon(props, w);
      expect(kit()).toEqual(want);
    }
    // a model without the kit bones still toggles its weapons
    const bare = glb(Object.values(PROP_BONES)), bp = propBones(bare)!;
    setWeapon(bp, "sword");
    expect(WEAPONS.map((w) => bare.bones.get(PROP_BONES[w])!.s)).toEqual([0, 1, 0, 0]);
  });

  it("the current GLB (no prop bones): propBones is null and setWeapon a no-op", () => {
    expect(propBones(glb(["hand_r", "spine"]))).toBe(null);
    // the soldier GLB served before F2b (prop_bow, quiver, spear; no sword/axe/pike): untouched, keeps its own look
    expect(propBones(glb(["prop_bow", "prop_quiver", "prop_spear", "prop_arrow"]))).toBe(null);
    expect(() => setWeapon(null, "pike")).not.toThrow();
  });

  it("clip chain: <clip>_<w>, then <clip>_melee for sword / axe, then <clip>_bow, then the plain clip and its fallback", () => {
    expect(weaponClipChain("walk", "axe")).toEqual(["walk_axe", "walk_melee", "walk_bow"]);
    expect(weaponClipChain("walk", "pike")).toEqual(["walk_pike", "walk_bow"]);
    expect(weaponClipChain("shoot", "bow")).toEqual(["attack_bow", "attack_bow"]);
    expect(weaponClipChain("walk", "axe")).toBe(weaponClipChain("walk", "axe")); // cached: no allocation on a re-pick
    const has = (set: string[]) => (n: string) => set.includes(n);
    const f2b = has(["idle_bow", "walk_bow", "run_bow", "attack_bow", "idle_sword", "attack_sword", "guard_sword", "walk_melee",
      "run_melee", "run_axe", "idle_axe", "attack_axe", "idle_pike", "walk_pike", "run_pike", "attack_pike", "attack_pike_swing", "hit", "die"]);
    expect(soldierClip(f2b, "attack_swing", "pike")).toBe("attack_pike_swing"); // F10/N17b: the pike's swing over the front
    expect(soldierClip(f2b, "attack_swing", "axe")).toBe("attack_axe"); // no swing of its own: its attack
    expect(soldierClip(f2b, "attack", "pike")).toBe("attack_pike");
    expect(soldierClip(f2b, "walk", "axe")).toBe("walk_melee");
    expect(soldierClip(f2b, "run", "sword")).toBe("run_melee");
    expect(soldierClip(f2b, "run", "axe")).toBe("run_axe"); // AD round 3: the axe has its own carried run
    expect(soldierClip(f2b, "walk", "pike")).toBe("walk_pike");
    expect(soldierClip(f2b, "attack", "axe")).toBe("attack_axe");
    expect(soldierClip(f2b, "shoot", "bow")).toBe("attack_bow"); // 2.07 s, loosed at 1.43 s (WEAPON_TIMING)
    expect(soldierClip(f2b, "die", "pike")).toBe("die");
    expect(soldierClip(f2b, "hit", "sword")).toBe("hit");
    expect(soldierClip(has(["idle_bow", "walk_bow", "idle"]), "walk", "sword")).toBe("walk_bow"); // no melee walk: the bow's
    const today = has(["idle", "walk", "run", "shoot", "attack"]); // the GLB before F2b: plain names, as before
    expect(soldierClip(today, "run", "axe")).toBe("run");
    expect(soldierClip(today, "shoot", "bow")).toBe("shoot");
  });

  it("guard_sword: an idle sword soldier within the beat of his last blow holds his guard; fallback guard_sword -> idle_sword -> idle", () => {
    expect(GUARD_HOLD_S).toBeCloseTo(0.65); // sword: 1 s a blow, 0.6 s of it ATTACKING, + 0.25 s jitter
    expect(guardClip("idle", "sword", 0.3)).toBe("guard"); // between slashes
    expect(guardClip("idle", "sword", 1.0)).toBe("idle"); // the fight is over
    expect(guardClip("idle", "sword", 1.0, 2)).toBe("guard"); // half speed: the beat is 2 s
    expect(guardClip("attack", "sword", 0)).toBe("attack"); // the slash itself
    expect(guardClip("run", "sword", 0.1)).toBe("run"); // closing in
    for (const w of ["bow", "axe", "pike"] as const) expect(guardClip("idle", w, 0.1)).toBe("idle");
    expect(weaponClipChain("guard", "sword")).toEqual(["guard_sword", "idle_sword"]);
    expect(weaponClipChain("guard", "sword")).toBe(weaponClipChain("guard", "sword")); // cached
    const has = (set: string[]) => (n: string) => set.includes(n);
    expect(soldierClip(has(["guard_sword", "idle_sword", "idle"]), "guard", "sword")).toBe("guard_sword");
    expect(soldierClip(has(["idle_sword", "idle"]), "guard", "sword")).toBe("idle_sword");
    expect(soldierClip(has(["idle", "walk"]), "guard", "sword")).toBe("idle");
  });
});

describe("N17 / cto WC2: the Arm row in the Build popover, click only", () => {
  const st = { cost: { wall: { wood: 10 } }, arms: { bow: { wood: 20 }, sword: { wood: 10, stone: 5 }, axe: { wood: 10, stone: 5 }, pike: { wood: 20 } } };

  it("a second row Arm with Bow / Sword / Axe / Pike, no hot key; the keys 1-9, the orders and WASD are unchanged", () => {
    const arm = BUILD_SHOP.groups!.find((g) => g.title.startsWith("Arm"))!;
    expect(arm.items.map((i) => armOf(i.key))).toEqual(["bow", "sword", "axe", "pike"]);
    expect(arm.items.every((i) => !("hot" in i))).toBe(true);
    expect(Object.keys(PICK_KEYS).sort()).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9"]);
    expect(Object.values(PICK_KEYS).some((k) => k.startsWith("arm-"))).toBe(false);
    expect(Object.keys(ORDER_KEYS).some((k) => "wasdb".includes(k))).toBe(false);
    const glyph = /\p{Extended_Pictographic}/u;
    expect(arm.items.some((i) => glyph.test(i.placeholder))).toBe(false); // DM14: no emoji
  });

  it("price strips and tooltips; a tile the stock can't pay is greyed with the shortfall", () => {
    const v = villageOf([20, 20, 15, 2, 10, 20, 0, 0, 11])!;
    const items = buildItems(st, v).filter((i) => i.key.startsWith("arm-"));
    expect(items.map((i) => [i.key, i.price, i.poor])).toEqual([["arm-bow", "20 wood", true], ["arm-sword", "10 wood + 5 stone", true],
      ["arm-axe", "10 wood + 5 stone", true], ["arm-pike", "20 wood", true]]);
    expect(items[1].parts).toEqual([{ n: -3, key: "fang-stone" }]);
    expect(items.map((i) => i.about)).toEqual(["Bow: shoots 25 m, mans towers, weak up close", "Sword: all-round, takes less from claws",
      "Axe: big slow blows, best in long fights", "Pike: reach 3 m, double damage to beasts; sweeps when 2+ foes are in front"]);
    // N17b: the swing line rides in the pike tile's tooltip, the Build popover's tip strip (never over the play view)
    const pike = items.find((i) => i.key === "arm-pike")!;
    expect(tooltip(pike, 0).lines).toContain("Pike: reach 3 m, double damage to beasts; sweeps when 2+ foes are in front");
    const rich = buildItems(st, villageOf([20, 20, 100, 50, 10, 20, 0, 0, 11])!).filter((i) => i.key.startsWith("arm-"));
    expect(rich.every((i) => !i.poor)).toBe(true);
    expect(rich[0].parts).toEqual([{ n: 20, key: "fang-wood" }]);
  });

  it("the info lines: the order with its price, then the weapon", () => {
    expect(armLine({ n: "Ada", w: "pike", s: 0 }, st.arms)).toBe("Ada walks to the storehouse for a pike (20 wood)");
    expect(armLine({ n: "Ada", w: "pike", s: 1 }, st.arms)).toBe("Ada: pike");
    expect(armLine({ n: "Ada", w: "sword", s: 0 }, st.arms)).toBe("Ada walks to the storehouse for a sword (10 wood + 5 stone)");
    expect(armLine({}, st.arms)).toBe(null);
  });

  it("the article: an axe, a pike, a sword, a bow", () => {
    expect(["axe", "pike", "sword", "bow", "arrow", ""].map(article)).toEqual(["an", "a", "a", "a", "an", "a"]);
    expect(armLine({ n: "Ada", w: "axe", s: 0 }, st.arms)).toBe("Ada walks to the storehouse for an axe (10 wood + 5 stone)");
  });

  // The server's arm_act rule, case by case: test_fang_weapons.test_arm_shortfall_mirrors_the_client holds the same table.
  const ARM_CASES: [wood: number, stone: number, pending: string | null, w: string, short: [string, number][]][] = [
    [20, 0, "sword", "axe", []], // verifier s10: stone 0, a sword pending, Axe: the sword's 5 stone comes back
    [0, 0, null, "pike", [["wood", 20]]],
    [5, 0, "bow", "sword", [["stone", 5]]],
    [10, 5, null, "axe", []],
    [3, 2, "sword", "pike", [["wood", 7]]],
    [0, 0, "pike", "bow", []],
  ];
  it("armShortfall counts the pending order's refund (the server's rule, mirrored)", () => {
    for (const [wood, stone, pending, w, short] of ARM_CASES) {
      const s = { food: 0, water: 0, wood, stone };
      expect(armShortfall(st.arms[w as keyof typeof st.arms], s, pending ? st.arms[pending as keyof typeof st.arms] : null), `${wood}/${stone} ${pending}->${w}`).toEqual(short);
    }
  });

  it("verifier s10: stone 0 with a Sword order pending, the Axe tile is not greyed; with no order it is, with the shortfall", () => {
    const v = villageOf([20, 20, 20, 0, 10, 20, 0, 0, 11])!;
    const axe = (p: string | null) => buildItems(st, v, p).find((i) => i.key === "arm-axe")!;
    expect(axe("sword").poor).toBe(false);
    expect(axe("sword").parts).toEqual([{ n: 10, key: "fang-wood" }, { n: 5, key: "fang-stone" }]);
    expect(axe(null).poor).toBe(true);
    expect(axe(null).parts).toEqual([{ n: -5, key: "fang-stone" }]);
  });
});

describe("the Arm row's DOM and its lines (miniDom)", () => {
  let dom: MiniDom;
  beforeEach(() => {
    dom = miniDom();
    vi.stubGlobal("document", dom.document);
    vi.stubGlobal("window", Object.assign(dom.window, { localStorage: undefined, innerWidth: 1280, setTimeout: () => 1 }));
    vi.stubGlobal("fetch", () => Promise.reject(new Error("no network in tests")));
    vi.stubGlobal("performance", { now: () => 1000 });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  it("cto WC2: the cells are built once; updates touch no structure; a click on an Arm tile buys it, nothing leaks", async () => {
    const { Shop } = await import("./shop");
    const bought: string[] = [];
    const shop = new Shop(dom.hud as any, BUILD_SHOP, "of-fire-and-fang-build", (k) => bought.push(k));
    shop.open();
    const cells = dom.hud.all("shop-cell");
    expect(cells.length).toBe(BUILD_SHOP.items.length + 4);
    const st = { arms: { bow: { wood: 20 }, sword: { wood: 10, stone: 5 }, axe: { wood: 10, stone: 5 }, pike: { wood: 20 } } };
    for (const wood of [100, 5, 100]) shop.update(buildItems(st, villageOf([20, 20, wood, 50, 10, 20, 0, 0, 11])), 0);
    const after = dom.hud.all("shop-cell");
    expect(after.length).toBe(cells.length);
    expect(after.every((c, i) => c === cells[i])).toBe(true);
    const reached: string[] = [];
    for (const t of ["pointerdown", "click"]) {
      dom.window.addEventListener(t, () => reached.push(t));
      dom.document.addEventListener(t, () => reached.push(t));
    }
    const pike = cells[BUILD_SHOP.items.length + 3];
    dom.dispatch(pike, "pointerdown", { button: 0 });
    expect(bought).toEqual(["arm-pike"]);
    expect(reached).toEqual([]);
  });

  it("the arm lines and refusals land in the bottom panel's hint slot, never over the view", async () => {
    (dom.document as any).querySelector = () => null;
    (dom.canvas as any).parentElement = dom.stage;
    const { Hud } = await import("./hud");
    const hud = new Hud({ canvas: dom.canvas, g2: {} as any, hud: dom.hud, send: () => {}, meId: "p1", role: "player", toast: () => {} } as any, { game: "of-fire-and-fang" });
    hud.fit();
    const ui = new FangHud(hud);
    const within = (el: MiniEl, cls: string) => { for (let n: MiniEl | null = el; n; n = n.parent) if (n.classList.contains(cls)) return true; return false; };
    for (const t of ["Ada walks to the storehouse for a pike (20 wood)", "Ada: pike", "Only a bowman can man a tower",
      "No one is following you: F near a villager", "Ada already carries a pike"]) {
      ui.hint(t);
      const hint = dom.hud.all("hud-hint")[0];
      expect(hint.textContent).toBe(t);
      expect(within(hint, "hud-bottom")).toBe(true);
    }
    expect(dom.stage.children.filter((c: MiniEl) => c !== dom.canvas && /pike|bowman|following/i.test(c.textContent ?? "")).length).toBe(0);
    hud.destroy();
  });
});
