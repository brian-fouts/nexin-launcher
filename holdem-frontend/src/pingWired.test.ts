import { describe, expect, it } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from "node:fs";

describe("Hold'em shows its ping next to the framerate (owner 2026-12-13)", () => {
  it("pings over the game socket with watchPing and stops on unmount", () => {
    const src = readFileSync(new URL("./App.tsx", import.meta.url), "utf8") as string;
    expect(src).toMatch(/const stopPing = watchPing\(sock\)/);
    expect(src).toMatch(/return \(\) => \{ stopPing\(\);/);
  });
});
