// Of Fire and Fang step 8 on the client: species codes, the ritual tile, the C control cycle and its S2-shaped messages,
// the HUD lines (enchant, raid, evidence) and the day 2 hints. The server decides; these only pick and word.
import { describe, expect, it } from "vitest";
import {
  BEAST, RITUAL, SPECIES_KIND, controlLine, dayTwoHint, dirWord, enchantLine, evidenceLine, evidenceRows, isCreature, keepControl, moveMsg,
  nextControl, raidLine, ritualFailPart, ritualOdds, ritualOddsLine, ritualReady, speciesOf, vampireHint,
} from "./fangCreatures";
import { CLIP_FALLBACK, KIND, MODEL, STATE, clipFor, unitRows } from "./fangLogic";

const row = (uid: number, kind: number, x: number, y: number) => ({ uid, kind, x, y, a: 0, state: 0, hp: 100 });

describe("step 8 creatures on the client", () => {
  it("creature rows carry the species (7 bear, 8 boar, 9 wolf) and wear model hooks, nothing drawn until they land", () => {
    expect(SPECIES_KIND).toEqual({ bear: KIND.bear, boar: KIND.boar, wolf: KIND.wolf });
    expect([7, 8, 9].map(speciesOf)).toEqual(["bear", "boar", "wolf"]);
    expect(isCreature(KIND.creature)).toBe(false);
    expect(MODEL[KIND.bear]).toBeUndefined(); // drawn from the .animal bakes (fangBeastView), never a .glb
    expect(MODEL[KIND.wolf]).toBeUndefined();
    expect(unitRows([5, 9, 100, 200, 90, 0, 100])[0].kind).toBe(KIND.wolf);
    expect(clipFor(KIND.vampire, STATE.ritual)).toBe("ritual");
    expect(CLIP_FALLBACK.ritual).toEqual(["feed", "idle"]);
  });

  it("the ritual tile is live at night with an unenchanted creature in reach", () => {
    const me = row(1, KIND.vampire, 0, 0);
    const bear = row(2, KIND.bear, RITUAL.reach - 0.5, 0);
    expect(ritualReady(me, [me, bear], new Set(), true)).toBe(true);
    expect(ritualReady(me, [me, bear], new Set(), false)).toBe(false); // day
    expect(ritualReady(me, [me, bear], new Set([2]), true)).toBe(false); // already enchanted
    expect(ritualReady(me, [me, { ...bear, x: RITUAL.reach + 1 }], new Set(), true)).toBe(false); // out of reach
    expect(ritualReady(me, [me, row(3, KIND.villager, 1, 0)], new Set(), true)).toBe(false);
    expect(RITUAL.cost).toEqual({ bear: 25, boar: 25, wolf: 20 }); // N7
  });

  it("N7: the info slot shows the ritual odds before and while channelling (base + 0.04 per level over 3, max 98%)", () => {
    expect(ritualOdds("bear", 3)).toBeCloseTo(0.9);
    expect(ritualOdds("boar", 5)).toBeCloseTo(0.93);
    expect(ritualOdds("wolf", 3)).toBeCloseTo(0.7);
    expect(ritualOdds("bear", 8)).toBeCloseTo(0.98); // capped
    const me = row(1, KIND.vampire, 0, 0);
    const bear = row(2, KIND.bear, 3, 0), wolf = row(3, KIND.wolf, 1, 0);
    expect(ritualOddsLine(me, 3, undefined, [me, bear], new Set(), true)).toBe("E: enchant the bear for 25 blood, 90% if you stand still 3 s");
    expect(ritualOddsLine(me, 4, undefined, [me, bear, wolf], new Set(), true)).toContain("the wolf for 20 blood, 74%"); // the nearest
    expect(ritualOddsLine(me, 3, "ritual", [me, bear], new Set(), true)).toBe("Enchanting the bear: 90% if you stand still and nobody hits you");
    expect(ritualOddsLine(me, 3, undefined, [me, bear], new Set(), false)).toBeNull(); // day
    expect(ritualOddsLine(me, 3, undefined, [me, bear], new Set([2]), true)).toBeNull(); // already enchanted
    expect(ritualOddsLine(me, 3, undefined, [me, { ...bear, x: 9 }], new Set(), true)).toBeNull(); // out of reach
  });

  it("step 10 A2: before the press the line shows the failed fight (blood spent), 'run' when you fall first or together", () => {
    const vhp = (L: number, kv = 1) => (60 + 15 * L) * kv;
    const fail = (s: "bear" | "boar", L: number, blood = vhp(L)) => ritualFailPart(s, L, blood, vhp(L), 100);
    expect(BEAST.hp).toEqual({ bear: 200, boar: 120, wolf: 60 }); // fang_creatures.SPECIES
    expect(fail("bear", 3)).toBe("; fails: it fights, you fall in 8 s, it in 11 s: run");
    expect(fail("boar", 3)).toBe("; fails: it fights, you fall in 10 s, it in 7 s");
    expect(fail("bear", 4)).toBe("; fails: it fights, you fall in 10 s, it in 10 s: run");
    expect(fail("bear", 5)).toBe("; fails: it fights, you fall in 11 s, it in 8 s");
    expect(fail("bear", 8)).toBe("; fails: it fights, you fall in 16 s, it in 6 s");
    expect(fail("boar", 3, 53)).toBe("; fails: it fights, you fall in 4 s, it in 7 s: run");
    expect(ritualFailPart("wolf", 4, vhp(4), vhp(4), 100)).toBe("; fails: it runs off");
    expect(ritualFailPart("bear", 3, vhp(3, 2), vhp(3, 2), 100)).toBe("; fails: it fights, you fall in 19 s, it in 6 s"); // k_V 2
    expect(ritualFailPart("bear", 3, 20, vhp(3), 100)).toBe(""); // can't pay: the server refuses the press
    const me = row(1, KIND.vampire, 0, 0), bear = row(2, KIND.bear, 3, 0), wolf = row(3, KIND.wolf, 1, 0);
    expect(ritualOddsLine(me, 3, undefined, [me, bear], new Set(), true, 105, 105))
      .toBe("E: enchant the bear for 25 blood, 90% if you stand still 3 s; fails: it fights, you fall in 8 s, it in 11 s: run");
    expect(ritualOddsLine(me, 4, undefined, [me, wolf], new Set(), true, 120, 120))
      .toBe("E: enchant the wolf for 20 blood, 74% if you stand still 3 s; fails: it runs off");
    expect(ritualOddsLine(me, 3, "ritual", [me, bear], new Set(), true, 80, 105)).toBe("Enchanting the bear: 90% if you stand still and nobody hits you");
    // the fixed hint slot at 1280 px: the bottom bar's full width - 2 x 10 px inset - 2 x 8 px padding, 12 px system-ui
    // (~6.6 px a character, castleInfo.textLines): the longest line (L8 bear, two-digit times) fits unclipped
    const longest = ritualOddsLine(me, 8, undefined, [me, bear], new Set(), true, 180, 180)!;
    expect(longest).toContain("you fall in 16 s");
    expect(longest.length * 6.6).toBeLessThanOrEqual(1280 - 20 - 16);
  });

  it("C cycles your vampire and creatures by day; night or a dead creature hands control back", () => {
    expect(nextControl(null, [5, 6], false)).toBe(5);
    expect(nextControl(5, [5, 6], false)).toBe(6);
    expect(nextControl(6, [5, 6], false)).toBe(null);
    expect(nextControl(null, [5, 6], true)).toBe(null); // night: the vampire
    expect(nextControl(null, [], false)).toBe(null);
    expect(keepControl(5, [5, 6], false)).toBe(5);
    expect(keepControl(5, [6], false)).toBe(null); // it died
    expect(keepControl(5, [5], true)).toBe(null); // nightfall
    expect(moveMsg(null, 1, 0)).toEqual({ t: "move", dx: 1, dy: 0 });
    expect(moveMsg(5, 0, -1)).toEqual({ t: "move", u: 5, dx: 0, dy: -1 });
    expect(controlLine(KIND.bear)).toContain("batters the wall");
    expect(controlLine(KIND.wolf)).toContain("hunts villagers who walk alone");
    expect(controlLine(KIND.vampire)).toBe(null);
  });

  it("words the enchant, raid and evidence lines and the day 2 hints", () => {
    expect(enchantLine({ ok: 1, s: "wolf" })).toEqual({ text: "The wolf is yours: by day press C to steer it", look: { tone: "brass" } });
    expect(enchantLine({ ok: 0, s: "bear" }).text).toBe("The ritual failed: the bear turns on you");
    expect(enchantLine({ ok: 0, s: "wolf" }).text).toBe("The ritual failed: the wolf runs off");
    expect(raidLine().look.tone).toBe("danger");
    expect(evidenceLine({ kd: "carcass", w: "north-east", p: "near the Hollow" }).text)
      .toBe("Evidence found: a drained carcass near the Hollow, the trail points north-east");
    expect(evidenceLine({ kd: "body", w: "west", p: "south of the village" }).text).toContain("a body south of the village");
    expect([0, 90, 180, 270, 45].map(dirWord)).toEqual(["east", "north", "west", "south", "north-east"]);
    expect(evidenceRows([[3, 1500, 2000, 1, 90]])).toEqual([{ id: 3, x: 150, y: 200, carcass: true, dir: 90 }]);
    expect(dayTwoHint("humans", 2, "day", [])).toContain("look for bodies");
    expect(dayTwoHint("humans", 2, "day", ["west", "north"])).toContain("points north: raid the nest by day");
    expect(dayTwoHint("humans", 1, "day", [])).toBe(null);
    expect(dayTwoHint("humans", 2, "night", [])).toBe(null);
    expect(dayTwoHint("vampires", 2, "day", [])).toContain("hide them (H)");
    expect(vampireHint(1, "night", 0)).toContain("E by a bear");
    expect(vampireHint(1, "day", 1)).toContain("C steers");
    expect(vampireHint(3, "night", 0)).toBe(null);
  });
});
