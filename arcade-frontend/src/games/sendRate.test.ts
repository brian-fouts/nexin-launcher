import { describe, expect, it } from "vitest";
import { RESEND_GAP_MS, SERVER_RATE, TARGET_GAP_MS, targetDue } from "./sendRate";

describe("continuous input stays under the server's 30 msg/s cap (tech X1)", () => {
  it("a held, moving mouse sends at most 25 a second, even at 144 frames a second", () => {
    let sent = 0, last = -1e9;
    for (let t = 0; t < 1000; t += 1000 / 144) if (targetDue(true, t - last)) { sent++; last = t; }
    expect(sent).toBeLessThanOrEqual(1000 / TARGET_GAP_MS + 1);
    expect(sent).toBeLessThan(SERVER_RATE);
  });
  it("an unchanged held target is re-sent 20 times a second", () => {
    expect(targetDue(false, RESEND_GAP_MS - 1)).toBe(false);
    expect(targetDue(false, RESEND_GAP_MS)).toBe(true);
    expect(1000 / RESEND_GAP_MS).toBeLessThan(SERVER_RATE);
  });
});
