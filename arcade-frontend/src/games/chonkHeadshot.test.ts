import { describe, expect, it } from "vitest";
import {
  HEADSHOT_COLOR, HEADSHOT_TEXT, HEADSHOT_TIP, HEADSHOT_TIP_ID, HeadshotTip, SERIF, headshotToast,
  headshotTextY, killToast, teammateDragsEnemy, victimToast,
} from "./chonkHeadshotLogic";
import { SHIELD_COLOR } from "./chonkShieldLogic";
import { TipSlot } from "./hudLogic";
import { BASE_R, headAbove, orcHeight } from "./chonkOrcsLogic";

async function source(name: string): Promise<string> {
  // @ts-ignore: @types/node isn't in every frontend; vitest runs in node
  const { readFileSync } = await import("node:fs");
  return readFileSync(new URL(`./${name}`, import.meta.url), "utf8") as string;
}

const EMOJI = /\p{Extended_Pictographic}/u;

function memStore(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: () => null, get length() { return m.size; } } as Storage;
}

describe("Chonk Sticks headshot text (step 7 Done means 4)", () => {
  it("names both throwers when the first hook was a teammate's", () => {
    expect(headshotToast({ by: "Ann", with: "Bo", v: "Cy" })).toBe("Ann + Bo HEADSHOT Cy");
    expect(headshotToast({ by: "Ann", v: "Cy" })).toBe("Ann HEADSHOT Cy");
  });
  it("no emoji in HEADSHOT, in the fx text, the toasts or anywhere in chonk.ts", async () => {
    for (const t of [HEADSHOT_TEXT, headshotToast({ by: "a", v: "b", with: "c" })]) {
      expect(EMOJI.test(t)).toBe(false);
    }
    const src = await source("chonk.ts");
    expect(src).not.toContain("🎯");
    for (const line of src.split("\n").filter((l) => /HEADSHOT|headshot/.test(l))) expect(EMOJI.test(line), line).toBe(false);
  });
  // feedback 2026-12-19 step 15 (owner 9f9e2e5c; CK1): the centre-hit instant kill is gone from the client too
  it("no centre-hit kill anywhere in the Chonk client or the arcade's game info", async () => {
    const word = new RegExp("bull" + "seye", "i");
    for (const f of ["chonk.ts", "chonkHeadshotLogic.ts"]) expect(word.test(await source(f)), f).toBe(false);
    const { GAMES } = await import("../info");
    expect(word.test(JSON.stringify(GAMES.find((g) => g.slug === "chonk-sticks")))).toBe(false);
  });
  it("is system serif in a colour of its own", () => {
    expect(SERIF).toMatch(/serif$/);
    expect(new Set([HEADSHOT_COLOR, "#ffd43b", SHIELD_COLOR, "#69db7c"]).size).toBe(4);
  });
  it("the victim's toast is the server's headshot tip as is", () => {
    const tip = "Headshot by Ann: Stay near a teammate who can save you.";
    expect(victimToast({ by: "Ann", tip })).toBe(tip);
    expect(victimToast({ by: "Ann", tip: "Ann: no upgrades" })).toBe("Ann got you. Ann: no upgrades");
    expect(victimToast({ by: "Ann" })).toBe("Ann got you");
    const bled = "Bled out by Ann's Bloodletter: a save or a Wall cut stops the bleeding."; // (e35ee13e step 5) // Bloodletter (feedback 2026-12-17 D5)
    expect(victimToast({ by: "Ann", tip: bled })).toBe(bled);
    const dbl = "Double-snack catch by Ann: the snack doubles the hook; hook the snacks first"; // fb 2026-12-19 b step 12
    expect(victimToast({ by: "Ann", tip: dbl })).toBe(dbl);
  });
});

describe("kill toasts by how (headshot tuning brief item 5)", () => {
  const base = { kid: "k", vid: "v", by: "Kat", v: "Vic" };
  it("the killer of a headshot sees HEADSHOT, of a chomp the chomp line", () => {
    expect(killToast({ ...base, how: "headshot", aid: "a" }, "k")?.text).toBe("HEADSHOT on Vic! Chonk level up");
    expect(killToast({ ...base, how: "bleed" }, "k")?.text).toBe("Vic bled out! Chonk level up");
    expect(killToast({ ...base, how: "chomp" }, "k")?.text).toBe("You chomped Vic! Chonk level up");
  });
  it("the first-hook teammate sees the assist; others see nothing", () => {
    expect(killToast({ ...base, how: "headshot", aid: "a" }, "a")?.text).toBe("Headshot assist on Vic");
    expect(killToast({ ...base, how: "headshot", aid: "a" }, "x")).toBeNull();
    expect(killToast({ ...base, how: "headshot" }, undefined)).toBeNull();
  });
  it("the victim sees the server's tip", () => {
    const tip = "Headshot by Kat: Stay near a teammate who can save you.";
    expect(killToast({ ...base, how: "headshot", tip }, "v")?.text).toBe(tip);
  });
});

describe("one-time headshot tip", () => {
  const team = (id: string) => ({ me: 0, mate: 0, foe: 1, foe2: 1 } as Record<string, number>)[id];
  const foe = { id: "foe", tm: 1, x: 100, y: 100, dr: true };
  it("fires when a teammate drags an enemy, not my own drag or an enemy saving one", () => {
    expect(teammateDragsEnemy([foe], [{ o: "mate", x: 100, y: 100 }], "me", 0, team)).toBe(true);
    expect(teammateDragsEnemy([foe], [{ o: "me", x: 100, y: 100 }], "me", 0, team)).toBe(false);
    expect(teammateDragsEnemy([foe], [{ o: "foe2", x: 100, y: 100 }], "me", 0, team)).toBe(false);
    expect(teammateDragsEnemy([{ ...foe, dr: undefined }], [{ o: "mate", x: 100, y: 100 }], "me", 0, team)).toBe(false);
  });
  it("shows once, only while my hook is ready, and is remembered", () => {
    const store = memStore();
    const tip = new HeadshotTip(store);
    expect(tip.check(false, true)).toBeNull();
    expect(tip.check(true, false)).toBeNull();
    expect(tip.check(true, true)).toBe(HEADSHOT_TIP);
    expect(HEADSHOT_TIP).toBe("Hook the dragged enemy for a HEADSHOT");
    expect(tip.check(true, true)).toBeNull(); // on screen: not shown twice
    expect(new HeadshotTip(store).shown).toBe(false); // not seen until it stayed up
    tip.seen();
    expect(tip.check(true, true)).toBeNull();
    expect(new HeadshotTip(store).shown).toBe(true);
  });
});

describe("headshot tip at the stall (live-verify fix: the stall's hideTip cut it after 49 ms and it never came back)", () => {
  it("stays its full time while the stall hides only its own tip, and is marked seen only then", () => {
    const store = memStore();
    const tip = new HeadshotTip(store);
    const slot = new TipSlot();
    const text = tip.check(true, true); // a teammate drags an enemy, my hook is ready, I'm at my stall
    expect(text).toBe(HEADSHOT_TIP);
    slot.show(HEADSHOT_TIP_ID, () => tip.seen(), () => tip.cut());
    for (let i = 0; i < 20; i++) expect(slot.hide("afford")).toBe(false); // every state message at the stall (chonk.ts)
    expect(slot.owner).toBe(HEADSHOT_TIP_ID);
    expect(store.getItem(HeadshotTip.KEY)).toBeNull();
    slot.expire(); // TIP_MS later
    expect(tip.shown).toBe(true);
    expect(store.getItem(HeadshotTip.KEY)).toBe("1");
  });
  it("cut short (replaced by another tip) it is not marked and shows on the next eligible drag", () => {
    const store = memStore();
    const tip = new HeadshotTip(store);
    const slot = new TipSlot();
    tip.check(true, true);
    slot.show(HEADSHOT_TIP_ID, () => tip.seen(), () => tip.cut());
    slot.show("afford"); // the afford tip takes the slot
    expect(tip.shown).toBe(false);
    expect(tip.check(true, true)).toBe(HEADSHOT_TIP);
  });
  it("the stall still hides the afford tip, as before", () => {
    const slot = new TipSlot();
    slot.show("afford");
    expect(slot.hide("afford")).toBe(true);
    expect(slot.owner).toBeNull();
  });
  it("chonk.ts hides only the afford tip", async () => {
    const src = await source("chonk.ts");
    expect(src).toContain('shell.hideTip("afford")');
    expect(src).not.toMatch(/hideTip\(\)/);
  });
});

describe("HEADSHOT text sits over the victim's head (fix round 2: centred, it hid the body)", () => {
  it("is one on-screen orc-height above the victim and drifts up from there", () => {
    for (const r of [BASE_R, 37, 61]) {
      const y = headshotTextY(300, r);
      expect(300 - y).toBeCloseTo(headAbove(r), 6);
      expect(300 - y).toBeGreaterThanOrEqual(orcHeight(r) * 0.6); // the orc's on-screen height (tilted camera)
    }
    expect(headshotTextY(300, undefined)).toBe(300 - headAbove(BASE_R));
  });
  it("chonk.ts places the HEADSHOT fx with it", async () => {
    expect(await source("chonk.ts")).toContain("y: headshotTextY(e.y, radiusOf.get(e.v))");
  });
});
