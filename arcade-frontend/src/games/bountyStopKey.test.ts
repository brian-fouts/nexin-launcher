// Owner 2026-12-12: W/A/S/D are movement only in every game ("s wont work because s is bound to wasd down"). In Bounty
// Hunters S stays move-down and Stop is X, on the HUD tile and the key.
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { miniDom, type MiniDom } from "./miniDom.fixture";
import { stopKeyOf } from "./hudLogic";

const hudOpts: any[] = [];
vi.mock("../audio", () => ({ play: () => {}, loadClips: () => {} }));
vi.mock("./hud", () => ({
  Hud: class {
    bar = { update: () => {} };
    bottomH = 120;
    tipShowing = false;
    constructor(_c: unknown, opts: unknown) { hudOpts.push(opts); }
    setTiles() {} resources() {} scoreboard() {} select() {} afford() {} fit() {} board() {} hold() {} goal() {} hint() {} message() {} clearMessage() {} hideTip() {} tipLift() {} destroy() {}
  },
}));
vi.mock("./modelLayer", () => ({ ModelLayer: class { dispose() {} } }));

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
  const bounty = (await import("./bounty")).default;
  client = bounty({ canvas: dom.canvas, g2: {}, hud: dom.hud, send: (m: any) => sent.push(m), meId: "me", role: "player",
    toast: () => {} } as any);
});
afterEach(() => { client.destroy(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Bounty Stop key (owner 2026-12-12)", () => {
  it("the HUD's Stop hotkey is X in Bounty, never a WASD key", () => {
    expect(hudOpts[0].stopKey).toBe("x");
    expect(stopKeyOf(hudOpts[0].stopKey)).toBe("x");
  });

  it("X is free in Bounty's controls (WASD walk, Space dash, Q cloak, E decoy, C camera)", () => {
    expect(["w", "a", "s", "d", " ", "q", "e", "c"]).not.toContain(hudOpts[0].stopKey);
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
    const line = info.split("\n").find((l) => l.includes("click to stab"))!;
    expect(line).toContain("X stops");
    expect(line).not.toContain("S stops");
    const src = readFileSync(new URL("./bounty.ts", import.meta.url), "utf8") as string;
    expect(src).not.toMatch(/S stops/);
  });
});
