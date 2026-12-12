import { describe, expect, it } from "vitest";
import {
  BULLSEYE_TEXT, HEADSHOT_COLOR, HEADSHOT_TEXT, HEADSHOT_TIP, HeadshotTip, SERIF, bullseyeToast, headshotToast,
  killToast, teammateDragsEnemy, victimToast,
} from "./chonkHeadshotLogic";
import { SHIELD_COLOR } from "./chonkShieldLogic";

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
  it("no emoji in HEADSHOT or BULLSEYE, in the fx text, the toasts or anywhere in chonk.ts", async () => {
    for (const t of [HEADSHOT_TEXT, BULLSEYE_TEXT, headshotToast({ by: "a", v: "b", with: "c" }), bullseyeToast({ by: "a", v: "b" })]) {
      expect(EMOJI.test(t)).toBe(false);
    }
    const src = await source("chonk.ts");
    expect(src).not.toContain("🎯");
    for (const line of src.split("\n").filter((l) => /BULLSEYE|HEADSHOT|bullseye|headshot/.test(l))) expect(EMOJI.test(line), line).toBe(false);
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
  });
});

describe("kill toasts by how (headshot tuning brief item 5)", () => {
  const base = { kid: "k", vid: "v", by: "Kat", v: "Vic" };
  it("the killer of a headshot sees HEADSHOT, of a chomp the chomp line", () => {
    expect(killToast({ ...base, how: "headshot", aid: "a" }, "k")?.text).toBe("HEADSHOT on Vic! Chonk level up");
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
    expect(tip.check(true, true)).toBeNull();
    expect(new HeadshotTip(store).shown).toBe(true);
  });
});
