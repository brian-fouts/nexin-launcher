import { describe, expect, it } from "vitest";
import { FILES } from "../audio";
import { CHONK_SFX } from "./chonkSounds";

describe("Chonk Sticks sounds (owner 2026-12-19)", () => {
  it("maps throw, hooked, death, bounce and revive to the owner's picks", () => {
    expect(CHONK_SFX).toEqual({
      throw: "chonk_throw", hooked: "chonk_hooked", death: "chonk_death",
      bounce: "chonk_bounce1|chonk_bounce2|chonk_bounce3", revive: "chonk_revive",
    });
  });
  it("every clip is loaded at unlock", () => {
    for (const group of Object.values(CHONK_SFX)) for (const n of group.split("|")) expect(FILES).toContain(n);
  });
});
