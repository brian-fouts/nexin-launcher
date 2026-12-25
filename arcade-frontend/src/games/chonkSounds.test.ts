import { beforeAll, describe, expect, it } from "vitest";
import { FILES, MAX_VOICES } from "../audio";
import { CHONK_CLIPS, CHONK_SFX, chonkSounds } from "./chonkSounds";

let fs: any;
beforeAll(async () => {
  // @ts-ignore: @types/node isn't in every frontend; vitest runs in node
  fs = await import("node:fs");
});
const read = (rel: string) => fs.readFileSync(new URL(rel, import.meta.url), "utf8") as string;

/** Every Chonk event in docs/art/chonk-sounds.md's table, with the clip group (or nothing) it must play. */
const TABLE: [any, string[]][] = [
  [{ k: "throw" }, [CHONK_SFX.throw]],
  [{ k: "chomp", x: 10, y: 10 }, [CHONK_SFX.catch]],
  [{ k: "hit", x: 500, y: 500 }, [CHONK_SFX.hooked]],
  [{ k: "kill", how: "deny" }, [CHONK_SFX.catch, CHONK_SFX.death]],
  [{ k: "kill", how: "hook" }, [CHONK_SFX.death]],
  [{ k: "headshot" }, [CHONK_SFX.headshot]], // the announcer (owner's file, 2026-12-25)
  [{ k: "boing" }, [CHONK_SFX.bounce]],
  [{ k: "thunk" }, [CHONK_SFX.bounce]],
  [{ k: "spark" }, ["anvil"]],
  [{ k: "block" }, ["anvil"]],
  [{ k: "bite" }, [CHONK_SFX.bite]],
  [{ k: "snag" }, [CHONK_SFX.snag]],
  [{ k: "snack" }, [CHONK_SFX.snack]],
  [{ k: "buy", pid: "me" }, [CHONK_SFX.buy]],
  [{ k: "save" }, [CHONK_SFX.save]],
  [{ k: "spawn" }, [CHONK_SFX.revive]],
];

describe("Chonk Sticks sounds (docs/art/chonk-sounds.md, step 10)", () => {
  it("keeps the owner's picks and adds the step 10 set", () => {
    expect(CHONK_SFX).toEqual({
      throw: "chonk_throw", hooked: "chonk_hooked", catch: "chonk_catch2", death: "chonk_death",
      bounce: "chonk_bounce1", revive: "chonk_revive",
      bite: "chonk_bite", snag: "chonk_snag", snack: "chonk_snack", buy: "chonk_buy", save: "chonk_save",
      headshot: "chonk_headshot",
    });
  });

  it("every clip is loaded (and so decoded) once at unlock", () => {
    for (const n of CHONK_CLIPS) expect(FILES).toContain(n);
    expect(new Set(FILES).size).toBe(FILES.length);
  });

  it("maps every event in the brief's table", () => {
    const batch = TABLE.map(([e]) => e);
    for (const [e, want] of TABLE) expect(chonkSounds(e, batch, "me").map((p) => p.name)).toEqual(want);
  });

  it("a catch is one clip: the hit beside a chomp of the same batch is silent, a hit alone squelches", () => {
    const hit = { k: "hit", x: 100, y: 200 }, chomp = { k: "chomp", x: 100.4, y: 199.6, n: 65 };
    expect(chonkSounds(hit, [hit, chomp])).toEqual([]);
    expect(chonkSounds(chomp, [hit, chomp]).map((p) => p.name)).toEqual([CHONK_SFX.catch]);
    expect(chonkSounds(hit, [hit, { k: "chomp", x: 400, y: 200 }]).map((p) => p.name)).toEqual([CHONK_SFX.hooked]);
  });

  it("a deny plays the catch, then the death 0.15 s later", () => {
    const [c, d] = chonkSounds({ k: "kill", how: "deny" }, []);
    expect([c.name, c.delay ?? 0, d.name, d.delay]).toEqual([CHONK_SFX.catch, 0, CHONK_SFX.death, 0.15]);
  });

  it("only my own purchase sounds; silent events stay silent", () => {
    expect(chonkSounds({ k: "buy", pid: "them" }, [], "me")).toEqual([]);
    for (const k of ["arm", "grapple", "wall_down", "mine", "totem_down", "disarm", "nouse", "flare", "hooktip"])
      expect(chonkSounds({ k }, [], "me")).toEqual([]);
  });

  it("volumes follow the brief", () => {
    const vol = (e: any) => chonkSounds(e, [], "me").map((p) => p.vol);
    expect(vol({ k: "chomp" })).toEqual([0.8]);
    expect(vol({ k: "thunk" })).toEqual([0.3]);
    expect(vol({ k: "bite" })).toEqual([0.35]);
    expect(vol({ k: "save" })).toEqual([0.55]);
    expect(vol({ k: "headshot" })).toEqual([0.8]);
  });

  it("HEADSHOT is the announcer's voice at its own pitch, never the old rifle clip", () => {
    const [p] = chonkSounds({ k: "headshot" }, []);
    expect([p.name, p.exact]).toEqual(["chonk_headshot", true]);
    expect(FILES).not.toContain("headshot");
  });

  it("never plays the old shared clips, the old headshot or a banned sound", () => {
    const names = TABLE.flatMap(([e]) => chonkSounds(e, [], "me")).flatMap((p) => p.name.split("|"));
    for (const n of ["slime1", "ratchet", "chips1", "chips2", "e_boing"]) // banned ones: bannedSounds.test.ts
      expect(names).not.toContain(n);
    for (const n of names) expect(CHONK_CLIPS).toContain(n);
  });

  it("chonk.ts plays sounds only through chonkSounds (no literal clip names)", () => {
    const src = read("./chonk.ts");
    const calls = src.match(/\bplay\([^)]*\)/g) ?? [];
    expect(calls).toEqual(["play(s.name, s)"]);
  });

  it("at most 8 voices at once (audio.ts cap)", () => {
    expect(MAX_VOICES).toBe(8);
  });
});
