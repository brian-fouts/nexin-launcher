// The step-18 sound wiring (docs/art/arcade-sounds.md tables): every Skimmer SFX key and every Ice event kind maps to
// a file audio.ts loads that exists in public/sfx; volumes are the table's (own / others, never louder); tonal clips
// play exact (no random detune off the scale); the silent and unmapped sk_* files are gone.
import { describe, expect, it } from "vitest";
// @ts-ignore: Node builtins (vitest runs in Node; the app has no @types/node)
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { SFX, SFX_VOL, sfxOpts, type SfxKey } from "./skimmerLogic";
import { ICE_SFX, iceSound } from "./escapeRace";

const audioSrc = readFileSync(new URL("../audio.ts", import.meta.url), "utf8");
const filesList = audioSrc.slice(audioSrc.indexOf("export const FILES"), audioSrc.indexOf("];") + 2);
const loaded = (n: string) => filesList.includes(`"${n}"`);
const powerList = audioSrc.slice(audioSrc.indexOf("export const SKIMMER_POWER_CLIPS"), audioSrc.indexOf("] as const;"));
// An Epidemic Sound files are never in git (docs/art/README.md "Epidemic files: private-sfx"): deploy.sh copies them
// into public/sfx and the catalogue check (scripts/tests/test_sounds_catalog.mjs) stops a deploy if one is missing.
const credits = readFileSync(new URL("../../public/sfx/CREDITS.txt", import.meta.url), "utf8") as string;
const epidemic = (n: string) => credits.includes(`\n  ${n}.mp3: Epidemic Sound (subscription)\n`);
const exists = (n: string) => existsSync(new URL(`../../public/sfx/${n}.mp3`, import.meta.url)) || epidemic(n);

describe("Skimmer Skirmish: the brief's table", () => {
  const TABLE: Record<SfxKey, [string, number, number, boolean]> = { // clip(s), vol own, vol others, tonal
    shot: ["sk2_laser1|sk2_laser2|sk2_laser3", 0.13, 0.06, true], ric: ["sk2_ric1|sk2_ric2", 0.25, 0.13, false],
    wisp: ["sk2_seeker", 0.32, 0.16, false], blast: ["sk2_seeker_hit", 0.32, 0.16, false], toss: ["sk2_toss", 0.25, 0.13, true],
    burst: ["sk2_burst", 0.4, 0.2, false], hit: ["sk2_hit", 0.2, 0.1, false], kill: ["sk2_kill", 0.4, 0.2, true],
    captured: ["sk2_capture", 0.63, 0.63, true], taken: ["sk2_taken", 0.4, 0.4, true], returned: ["sk2_return", 0.32, 0.32, true],
    portal: ["sk2_portal", 0.25, 0.13, true], pen: ["sk2_pen", 0.25, 0.25, true], belt: ["sk2_belt", 0.13, 0.13, true],
    obelisk: ["sk2_obelisk", 0.4, 0.4, true],
    // the owner's own recordings (2026-12-25), heard only by the player they are about, never detuned
    pickRicochet: ["skimmer_bouncy", 0.35, 0, true], pickSeeker: ["skimmer_missile", 0.35, 0, true],
    pickGrenade: ["skimmer_grenade", 0.35, 0, true], armor: ["skimmer_armor_critical", 0.5, 0, true],
    // power-ups mode (docs/art/skimmer-skirmish.md "Power-ups", 9. Sounds)
    power: ["sk2_power", 0.35, 0.16, true], emp: ["sk2_emp", 0.25, 0.13, false], empHit: ["sk2_emp_hit", 0.4, 0.2, false],
    gas: ["sk2_gas", 0.32, 0.25, false], well: ["sk2_well", 0.4, 0.3, true],
  };
  const POWER = ["power", "emp", "empHit", "gas", "well"];
  it("every event key: its clip(s), loaded and on disk; vol own/others <= the table; tonal clips exact", () => {
    expect(Object.keys(SFX).sort()).toEqual(Object.keys(TABLE).sort());
    for (const [k, [clip, own, other, tonal]] of Object.entries(TABLE) as [SfxKey, [string, number, number, boolean]][]) {
      expect(SFX[k], k).toBe(clip);
      for (const n of clip.split("|")) {
        const mode = POWER.includes(k); // the mode's clips load only in a room with the option on, never at the start
        expect(loaded(n), n).toBe(!mode); expect(powerList.includes(`"${n}"`), n).toBe(mode);
        expect(exists(n), n).toBe(true);
      }
      expect(sfxOpts(k, true).vol, k).toBeLessThanOrEqual(own);
      expect(sfxOpts(k, false).vol, k).toBeLessThanOrEqual(other);
      expect(sfxOpts(k, true).exact, k).toBe(tonal);
      expect(SFX_VOL[k][1], k).toBeLessThanOrEqual(SFX_VOL[k][0]);
    }
  });
  it("the 3 specials each have a fire sound; the missile and grenade an impact; ricochet hits use hit", () => {
    for (const k of ["ric", "wisp", "toss", "blast", "burst", "hit"] as SfxKey[]) expect(exists(SFX[k].split("|")[0])).toBe(true);
    const src = readFileSync(new URL("./skimmer.ts", import.meta.url), "utf8");
    for (const k of ["ric", "wisp", "toss", "blast", "burst", "hit"]) expect(src, k).toContain(`sfx("${k}"`);
    expect(src).not.toMatch(/play\(SFX\./); // every event goes through the table's vol
  });
  it("the silent and unmapped sk_* files are gone from FILES, public/sfx and CREDITS", () => {
    const dir = readdirSync(new URL("../../public/sfx/", import.meta.url)) as string[];
    expect(dir.filter((f) => f.startsWith("sk_"))).toEqual([]);
    expect(filesList).not.toMatch(/"sk_/);
    expect(readFileSync(new URL("../../public/sfx/CREDITS.txt", import.meta.url), "utf8")).not.toMatch(/\bsk_(laser1|kill|pen|portal)\b/);
  });
});

describe("Ice Shenanigans: the brief's table (Ice only)", () => {
  const TABLE: Record<string, [string, number, number, boolean]> = {
    die: ["ice_die", 0.32, 0.16, false], revive: ["ice_revive", 0.32, 0.16, true], checkpoint: ["ice_checkpoint", 0.32, 0.32, true],
    milestone: ["ice_milestone", 0.4, 0.4, true], teleport: ["ice_teleport", 0.25, 0.13, true], boost: ["ice_boost", 0.2, 0.1, false],
    skates: ["ice_pickup", 0.32, 0.16, true], boots: ["ice_pickup", 0.32, 0.16, true], finish: ["ice_finish", 0.5, 0.5, true],
    level: ["ice_level", 0.63, 0.63, true], team_out: ["ice_out", 0.32, 0.32, true], eliminated: ["ice_out", 0.32, 0.32, true],
    continue: ["ice_out", 0.32, 0.32, true], gameover: ["ice_gameover", 0.5, 0.5, true],
  };
  it("every event kind: its clip, loaded and on disk; vol <= the table; tonal clips exact; other kinds have none", () => {
    expect(Object.keys(ICE_SFX).sort()).toEqual(Object.keys(TABLE).sort());
    for (const [k, [clip, own, other, tonal]] of Object.entries(TABLE)) {
      expect(loaded(clip), clip).toBe(true);
      expect(exists(clip), clip).toBe(true);
      expect(iceSound(k, true), k).toEqual({ name: clip, opts: { vol: own, exact: tonal } });
      expect(iceSound(k, false)!.opts.vol, k).toBeLessThanOrEqual(other);
    }
    expect(iceSound("boom", true)).toBeNull();
    expect(iceSound("candy", true)).toBeNull();
  });
  it("escape.ts plays Ice's clips only on Ice; the shared e_*/turn/zap/whoosh/wrench/thud clips are muted there", () => {
    const src = readFileSync(new URL("./escape.ts", import.meta.url), "utf8");
    expect(src).toMatch(/const ice = tk === "ice" \? iceSound\(/);
    expect(src).toMatch(/const play = ice \? noSfx : sound;/);
  });
});

describe("the bell is gone: each game's own sound (docs/art/sounds-level-anvil.md, owner 2026-12-19)", () => {
  it("Bounty heal plays the potion, CtF flag-returned the flag and drum; nothing plays or loads level.mp3", () => {
    const bounty = readFileSync(new URL("./bounty.ts", import.meta.url), "utf8");
    const flintlock = readFileSync(new URL("./flintlock.ts", import.meta.url), "utf8");
    expect(bounty).toMatch(/e\.k === "heal"\) \{ play\("heal"/);
    expect(flintlock).toMatch(/e\.e === "returned"\) play\("flag_return"/);
    for (const n of ["heal", "flag_return", "anvil"]) { expect(loaded(n), n).toBe(true); expect(exists(n), n).toBe(true); }
    expect(loaded("level")).toBe(false);
    expect(exists("level")).toBe(false);
    for (const src of [bounty, flintlock]) expect(src).not.toMatch(/play\("level"/);
  });
});

describe("low and full: the clapper and the cork are gone (docs/art/sounds-game-start.md, owner 2026-12-19)", () => {
  const gameSrc = (readdirSync(new URL("./", import.meta.url)) as string[])
    .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
    .map((f) => [f, readFileSync(new URL(`./${f}`, import.meta.url), "utf8") as string] as const)
    .concat([["main.ts", readFileSync(new URL("../main.ts", import.meta.url), "utf8")]]);

  it("CtF power-ups play the powder flare", () => {
    const flintlock = readFileSync(new URL("./flintlock.ts", import.meta.url), "utf8");
    expect(flintlock).toMatch(/e\.k === "power"\) \{ play\("powder_flare"/);
    for (const n of ["powder_flare", "magic", "flag_return", "heal", "anvil"]) {
      expect(loaded(n), n).toBe(true);
      expect(exists(n), n).toBe(true);
    }
  });

  it("owner 2026-12-20: no game loads or plays the rejected wrench or start drum", () => {
    for (const n of ["wrench", "start_drum"]) {
      expect(loaded(n), n).toBe(false);
      for (const [f, src] of gameSrc) expect(src, `${f} plays ${n}`).not.toMatch(new RegExp(`play\\("${n}"`));
    }
  });

  it("nothing loads, ships or plays clapper or cork", () => {
    for (const n of ["clapper", "cork"]) {
      expect(loaded(n), n).toBe(false);
      expect(exists(n), n).toBe(false);
      for (const [f, src] of gameSrc) expect(src, `${f} plays ${n}`).not.toMatch(new RegExp(`play(Sfx)?\\(["'\`]${n}["'\`]`));
    }
    expect(gameSrc.length).toBeGreaterThan(10);
  });
});
