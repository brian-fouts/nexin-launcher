// Feedback e35ee13e step 4 (CTO P1): the server can't send a Chonk fx kind the client drops without a decision, and
// two hooks meeting draw nothing over the play view (hooks pass through hooks: no CLANG text, flash or sound).
import { describe, expect, it } from "vitest";
import { CHONK_FX } from "./chonkFxKinds";
import { chonkSounds } from "./chonkSounds";

const serverPy = Object.values(import.meta.glob<string>(["../../../arcade-backend/arcade/games/chonk.py"],
  { query: "?raw", import: "default", eager: true }))[0];
const client = Object.values(import.meta.glob<string>(["./chonk.ts"], { query: "?raw", import: "default", eager: true }))[0];

const serverKinds = (py: string) => [...new Set([...py.matchAll(/\bemit\("([a-z_]+)"/g)].map((m) => m[1]))].sort();

describe("Chonk fx kinds: server and client agree", () => {
  it.skipIf(!serverPy)("every kind the server emits is listed, and every listed kind is still emitted", () => {
    const kinds = serverKinds(serverPy);
    expect(kinds.length).toBeGreaterThan(20);
    expect(kinds).toEqual(Object.keys(CHONK_FX).sort());
  });
  it("every kind not marked silent is handled: drawn or logged in chonk.ts, or a sound", () => {
    for (const [k, how] of Object.entries(CHONK_FX)) {
      if (how.startsWith("silent:")) { expect(how.length, k).toBeGreaterThan(12); continue; }
      const drawn = client.includes(`e.k === "${k}"`);
      const sound = chonkSounds({ k, pid: "me", how: "hook" }, [], "me").length > 0;
      expect(drawn || sound, k).toBe(true);
    }
  });
  it("the guard catches a kind the client would drop", () => {
    expect(serverKinds('self.emit("clang", x=1)\nself.emit("hit")')).toEqual(["clang", "hit"]);
    expect(Object.keys(CHONK_FX)).not.toContain("clang");
  });
});

describe("hooks pass through hooks: nothing drawn over the play view when two meet", () => {
  it("no CLANG text, flash or sound left on the client", () => {
    expect(client).not.toMatch(/clang/i);
    expect(chonkSounds({ k: "clang" }, [], "me")).toEqual([]);
  });
  it.skipIf(!serverPy)("the server has no hook-vs-hook event", () => {
    expect(serverPy).not.toMatch(/emit\("clang"/);
    expect(serverPy).not.toMatch(/# hook vs hook/);
  });
});
