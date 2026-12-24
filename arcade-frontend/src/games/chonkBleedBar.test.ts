// Feedback e35ee13e step 5 (art brief section 2, CTO B3): the Bloodletter's drain shows only as the HP bar shrinking
// smoothly: `hp` is blended with x/y in the one blendById pass (no new allocation, no new DOM), and nothing else is drawn.
import { describe, expect, it } from "vitest";

const client = Object.values(import.meta.glob<string>(["./chonk.ts"], { query: "?raw", import: "default", eager: true }))[0];

describe("Bloodletter drain on the client", () => {
  it("hp is blended in the same pass as the positions, from a constant key list", () => {
    expect(client).toMatch(/const CHONK_BLEND = \["hp"\] as const;/);
    expect(client).toMatch(/const chonks = blendById\(a\.chonks, b\.chonks, t, [^;]*CHONK_BLEND\);/);
  });
  it("the bars draw the blended hp; no bleed number, tint, particle or text is drawn", () => {
    expect((client.match(/bar\(g2, [^;]*ch\.hp \/ \(ch\.mhp \|\| 100\)/g) ?? []).length).toBe(2);
    expect(client).not.toMatch(/e\.k === "bleed"|kind: "bleed"|bleedFx|bleed\w*\.push/);
  });
});
