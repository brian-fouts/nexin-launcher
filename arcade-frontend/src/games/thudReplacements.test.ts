import { beforeAll, describe, expect, it } from "vitest";
import { FILES } from "../audio";
import { BOUNTY_CLIPS } from "./bounty";
import { FLINTLOCK_CLIPS } from "./flintlock";

// Owner 9826b80d: the old death thuds are gone from every game. Each event that played them has its own sound now
// (docs/art/sounds.md "thud1 and thud2 deleted everywhere"); every clip it plays is loaded by that game and on disk.
let fs: any;
beforeAll(async () => {
  // @ts-ignore: @types/node isn't in every frontend; vitest runs in node
  fs = await import("node:fs");
});
const read = (f: string): string => fs.readFileSync(new URL(f, import.meta.url), "utf8");

describe("what plays instead of the old thuds", () => {
  it.each([
    ["bling", /"rubble"\) \{ play\("boom3"/, "a building falls"],
    ["bounty", /"hit"\) \{\s+play\("ff_claw"/, "a stab lands"],
    ["castle", /play\("whoosh2", \{ vol: 0\.25, gap: 0\.2, rate: 0\.75 \}\); \/\/ a Catapult/, "a catapult's boulder"],
    ["castle", /"siege"\) play\("whoosh2"/, "a siege shot"],
    ["castle", /gunShotFx\([^\n]+\n\s+play\("turret"/, "the castle gun"],
    ["flintlock", /volley: \["turret"/, "the volley gun"],
    ["flintlock", /GUN_SOUND\[e\.gun\] \?\? GUN_SOUND\.musket/, "an unknown gun"],
    ["flintlock", /"hit"\) \{ play\("ff_arrow_body"/, "a shot hits"],
    ["flintlock", /"land"\) play\("ff_arrow_ground"/, "landing from a jump"],
  ] as const)("%s: %s (%s)", (game, re, _event) => {
    expect(read(`./${game}.ts`)).toMatch(re);
  });

  it("every replacement is loaded (shared set, or the game's own list, fetched while it runs) and committed", () => {
    for (const c of ["boom3", "whoosh2", "turret", "boom2", "groan1", "groan2"]) expect(FILES, c).toContain(c);
    expect([...BOUNTY_CLIPS]).toEqual(["ff_claw"]);
    expect([...FLINTLOCK_CLIPS]).toEqual(["ff_arrow_body", "ff_arrow_ground"]);
    expect(read("./bounty.ts")).toContain("void loadClips(BOUNTY_CLIPS)");
    expect(read("./flintlock.ts")).toContain("void loadClips(FLINTLOCK_CLIPS)");
    for (const c of ["boom3", "whoosh2", "turret", "boom2", "groan1", "groan2", ...BOUNTY_CLIPS, ...FLINTLOCK_CLIPS])
      expect(fs.existsSync(new URL(`../../public/sfx/${c}.mp3`, import.meta.url)), c).toBe(true);
  });
});
