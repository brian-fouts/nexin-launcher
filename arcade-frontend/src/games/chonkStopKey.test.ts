// Owner 2026-12-12: "s wont work because s is bound to wasd down". In Chonk S stays move-down (a move ends the spawn
// shield like any move) and Stop is X, on the HUD tile and the key; other games keep S.
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { STOP_KEY, stopKeyOf } from "./hudLogic";

const hudOpts: any[] = [];
vi.mock("../audio", () => ({ play: () => {} }));
vi.mock("./hud", () => ({
  TOP_H: 40, // the kill feed sits under the top bar and the score header (chonk.ts toastTop)
  Hud: class {
    bar = { update: () => {} };
    bottomH = 120;
    tipShowing = false;
    constructor(_c: unknown, opts: unknown) { hudOpts.push(opts); }
    setTiles() {} resources() {} scoreboard() {} select() {} afford() {} fit() {} board() {} hold() {} goal() {} hint() {} message() {} clearMessage() {} hideTip() {} tipLift() {} destroy() {}
  },
}));
vi.mock("./chonkOrcs", () => ({ ChonkOrcs: class { thrown() {} died() {} dispose() {} ready() { return false; } } }));

let dom: MiniDom;
let client: any;
let sent: any[];

beforeEach(async () => {
  dom = miniDom();
  vi.stubGlobal("document", dom.document);
  vi.stubGlobal("window", dom.window);
  vi.useFakeTimers();
  sent = [];
  hudOpts.length = 0;
  const chonk = (await import("./chonk")).default;
  client = chonk({ canvas: dom.canvas, g2: {}, hud: dom.hud, send: (m: any) => sent.push(m), meId: "me", role: "player",
    toast: () => {} } as any);
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Chonk Stop key (owner 2026-12-12)", () => {
  it("the HUD's Stop hotkey is X in Chonk, S everywhere else", () => {
    expect(hudOpts[0].stopKey).toBe("x");
    expect(stopKeyOf(hudOpts[0].stopKey)).toBe("x");
    expect(stopKeyOf(undefined)).toBe(STOP_KEY);
    expect(STOP_KEY).toBe("s");
  });

  it("X is free in Chonk's controls (WASD/arrows, Space hook, U shop, 1-7 buy)", () => {
    expect(["w", "a", "s", "d", " ", "u", "1", "2", "3", "4", "5", "6", "7"]).not.toContain(hudOpts[0].stopKey);
  });

  it("Stop sends act stop; S walks down and never sends stop", () => {
    hudOpts[0].onStop();
    expect(sent.at(-1)).toMatchObject({ act: "stop" });
    sent.length = 0;
    dom.dispatch(dom.canvas, "keydown", { key: "s" });
    vi.advanceTimersByTime(60);
    expect(sent.some((m) => m.act === "stop")).toBe(false);
    expect(sent.at(-1)).toMatchObject({ mx: 0, my: 1 }); // S = WASD down, a real move
  });

  it("the controls text and the panel hint say X stops", () => {
    const info = readFileSync(new URL("../info.ts", import.meta.url), "utf8") as string;
    const line = info.split("\n").find((l) => l.includes("throw hook"))!;
    expect(line).toContain("X stops");
    expect(line).not.toContain("S stops");
    const src = readFileSync(new URL("./chonk.ts", import.meta.url), "utf8") as string;
    expect(src).not.toMatch(/S stops/);
  });
});
