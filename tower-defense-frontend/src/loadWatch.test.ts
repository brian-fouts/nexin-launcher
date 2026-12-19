import { describe, expect, it } from "vitest";
import { DefaultLoadingManager } from "three";
import { LoadGate, MIN_FRAMES, QUIET_MS, pendingLoads, trackLoads } from "./loadWatch";

// owner 2026-12-20: "no one starts until everyone has finished loading" (tower/sim.py paused_by_loading)
describe("this page has loaded the game", () => {
  it("not before it has drawn a few frames and nothing has loaded for a quiet spell", () => {
    const g = new LoadGate();
    let t = 0;
    for (let i = 1; i < MIN_FRAMES; i++) expect(g.frame((t += 16), 0, false)).toBe(false);
    expect(g.frame((t += 16), 0, false)).toBe(false); // quiet starts now
    expect(g.frame(t + QUIET_MS - 1, 0, false)).toBe(false);
    expect(g.frame(t + QUIET_MS, 0, false)).toBe(true);
    expect(g.frame(t + QUIET_MS + 16, 0, false)).toBe(false); // says so once
  });
  it("a download or a busy game restarts the quiet spell", () => {
    const g = new LoadGate();
    let t = 0;
    for (let i = 0; i < MIN_FRAMES; i++) g.frame((t += 16), 0, false);
    expect(g.frame((t += QUIET_MS - 50), 0, false)).toBe(false);
    expect(g.frame((t += 16), 1, false)).toBe(false); // a model asks for its texture
    expect(g.frame((t += 100), 0, false)).toBe(false);
    expect(g.frame((t += QUIET_MS - 1), 0, true)).toBe(false); // the game builds its board
    expect(g.frame((t += 16), 0, false)).toBe(false);
    expect(g.frame((t += QUIET_MS), 0, false)).toBe(true);
  });
  it("counts three.js loads (models, textures) in flight", () => {
    trackLoads();
    trackLoads(); // once only
    const before = pendingLoads();
    DefaultLoadingManager.itemStart("a.glb");
    DefaultLoadingManager.itemStart("b.jpg");
    expect(pendingLoads()).toBe(before + 2);
    DefaultLoadingManager.itemError("b.jpg");
    DefaultLoadingManager.itemEnd("b.jpg");
    DefaultLoadingManager.itemEnd("a.glb");
    expect(pendingLoads()).toBe(before);
  });
  it("counts fetches until they settle", async () => {
    trackLoads();
    const before = pendingLoads();
    const p = fetch("http://127.0.0.1:1/nothing").catch(() => null);
    expect(pendingLoads()).toBe(before + 1);
    await p;
    expect(pendingLoads()).toBe(before);
  });
});
