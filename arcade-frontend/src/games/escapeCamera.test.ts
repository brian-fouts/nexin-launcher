import { describe, expect, it } from "vitest";
import escapeSrc from "./escape.ts?raw";
import { BUFFER_TILES, bufferTiles, cameraFit, cameraScale, clampCenter, follow, halfViewTiles, MIN_TILE, pan, panBound, PAN_SPEEDS, recentreOnRespawn, RespawnRecentre, screenRect, steerKeys, SUPPORTED_VIEWS, visibleRect, VIEW_TILES } from "./escapeCamera";

const T = 32;
describe("escape camera", () => {
  it("shows a small map whole and scrolls a big one", () => {
    expect(cameraScale(1400, 700, 40 * T, 18 * T, T)).toBeCloseTo(Math.min(1400 / (40 * T), 700 / (18 * T)));
    const s = cameraScale(1400, 700, 160 * T, 100 * T, T);
    expect(s * T).toBeGreaterThanOrEqual(MIN_TILE);
    expect(s).toBeGreaterThan(Math.min(1400 / (160 * T), 700 / (100 * T)) * 2); // zoomed in: it scrolls
    expect(Math.min(1400 / (s * T), (700 / (s * T)) / 0.6)).toBeLessThanOrEqual(VIEW_TILES + 0.01);
  });
  it("never shows past the map's edge", () => {
    const s = 1, W = 5000, H = 3000;
    expect(clampCenter(0, 0, 1000, 600, W, H, s)).toEqual([500, 300]);
    expect(clampCenter(9999, 9999, 1000, 600, W, H, s)).toEqual([4500, 2700]);
    expect(clampCenter(2000, 1000, 1000, 600, W, H, s)).toEqual([2000, 1000]);
    expect(clampCenter(0, 0, 1000, 600, 400, 3000, s)[0]).toBe(200); // narrower than the view: centred
  });
  it("puts the centre in the middle of the view and reports what's visible", () => {
    const f = cameraFit(2000, 1000, 1000, 600, 40, 0.5);
    expect(f.ox + 2000 * f.s).toBe(500);
    expect(f.oy + 1000 * f.s).toBe(340);
    const [x0, y0, x1, y1] = visibleRect(f, 1000, 600, 40, 1e5, 1e5);
    expect([x0, y0, x1, y1]).toEqual([1000, 400, 3000, 1600]);
  });
  it("follows smoothly and pans with the arrows; arrows never steer", () => {
    let c = 0;
    for (let i = 0; i < 60; i++) c = follow(c, 100, 1 / 60);
    expect(c).toBeGreaterThan(99);
    expect(pan(new Set(["arrowright", "arrowup"]), 0.5)).toEqual([450, -450]);
    expect([...steerKeys(new Set(["w", "arrowleft", "d"]))]).toEqual(["w", "d"]);
  });
});

describe("big ice mazes scroll (owner: a maze takes up ~20 screens, not one)", () => {
  it("shows about a twentieth of a 142 x 97 maze at common window sizes", () => {
    const T = 32, W = 142 * T, H = 97 * T;
    for (const [vw, vh] of [[1280, 660], [1366, 708], [1920, 1020], [2560, 1380]]) {
      const s = cameraScale(vw, vh, W, H, T);
      const shown = (vw / s) * (vh / s);
      expect(shown).toBeLessThan((W * H) / 15);
      expect(W * s).toBeGreaterThan(vw * 3); // several screens across, so the follow camera scrolls
    }
  });
});

describe("manual camera speed and respawn re-centre (plan docs/feedback-2026-12-13.md step 2, SW4)", () => {
  const none = new Set<string>(), right = new Set(["arrowright"]);
  it("pans at the game's own speed: Shroom World half of Ice and Polar", () => {
    expect(PAN_SPEEDS.sugar).toBe(450);
    expect(PAN_SPEEDS.ice).toBe(900);
    expect(PAN_SPEEDS.polar).toBe(900);
    expect(pan(right, 1, PAN_SPEEDS.sugar)).toEqual([450, 0]);
    expect(pan(right, 1, PAN_SPEEDS.ice)).toEqual([900, 0]);
    expect(pan(right, 1)).toEqual([900, 0]); // default unchanged
  });
  it("speed comes from a per-game constant set with the theme, not a branch in the frame loop", () => {
    const src = escapeSrc;
    expect(src).toMatch(/panSpeed = PAN_SPEEDS\[tk\]/);
    expect(src).toMatch(/recentre\.step\(.*panSpeed, s\)/);
    expect(src).not.toMatch(/rules\.sugar\s*\?\s*450/);
  });
  it("is edge-triggered: down -> alive only", () => {
    expect(recentreOnRespawn(false, true)).toBe(true);
    expect(recentreOnRespawn(true, true)).toBe(false);
    expect(recentreOnRespawn(undefined, true)).toBe(false);
    expect(recentreOnRespawn(true, false)).toBe(false);
    expect(recentreOnRespawn(false, undefined)).toBe(false);
  });
  it("staying alive 100 frames in Manual = 0 re-centres; arrows pan freely", () => {
    const rc = new RespawnRecentre();
    let cam: [number, number] = [0, 0];
    for (let i = 0; i < 100; i++) { rc.watch(true, true); cam = rc.step(cam, [5000, 5000], right, 0.1, 450, 1); }
    expect(rc.started).toBe(0);
    expect(cam[0]).toBeCloseTo(4500); // 100 x 0.1 s x 450 u/s
    expect(cam[1]).toBe(0);
  });
  it("one ease per down -> alive change, onto me, and it stays Manual (panning again afterwards)", () => {
    const rc = new RespawnRecentre();
    let cam: [number, number] = [0, 0];
    const me: [number, number] = [3000, 2000];
    rc.watch(true, true); rc.watch(false, true);
    for (let i = 0; i < 10; i++) { rc.watch(false, true); cam = rc.step(cam, me, none, 1 / 60, 450, 1); }
    expect(cam).toEqual([0, 0]); // down: the manual camera stays where it is
    rc.watch(true, true);
    expect(rc.started).toBe(1);
    for (let i = 0; i < 120; i++) { rc.watch(true, true); cam = rc.step(cam, me, none, 1 / 60, 450, 1); }
    expect(rc.started).toBe(1);
    expect(rc.active).toBe(false); // settled
    expect(Math.hypot(cam[0] - me[0], cam[1] - me[1])).toBeLessThan(1);
    const before = cam[0];
    cam = rc.step(cam, me, right, 0.1, 450, 1); // still Manual: the arrows move it again
    expect(cam[0]).toBeCloseTo(before + 45);
    // a second death and respawn eases once more
    rc.watch(false, true); rc.watch(true, true);
    expect(rc.started).toBe(2);
  });
  it("eases rather than jumps, and an arrow key takes the camera back at once", () => {
    const rc = new RespawnRecentre();
    rc.watch(false, true); rc.watch(true, true);
    let cam: [number, number] = rc.step([0, 0], [1000, 0], none, 1 / 60, 450, 1);
    expect(cam[0]).toBeGreaterThan(0);
    expect(cam[0]).toBeLessThan(200);
    cam = rc.step(cam, [1000, 0], new Set(["arrowleft"]), 0.1, 450, 1);
    expect(rc.active).toBe(false);
    expect(cam[0]).toBeLessThan(200);
  });
  it("respawning in Follow does nothing extra; a respawn in Manual next to the map edge centres the hero (step 11)", () => {
    const rc = new RespawnRecentre();
    rc.watch(false, false); rc.watch(true, false);
    expect(rc.started).toBe(0);
    rc.watch(false, true); rc.watch(true, true);
    // the goal is the hero itself, not a position clamped inside the map: no clamp any more
    const W = 5000, H = 3000, vw = 1000, vh = 600, s = 1, me: [number, number] = [10, 10];
    const goal = me;
    let cam: [number, number] = [2500, 1500];
    for (let i = 0; i < 180; i++) cam = panBound(...rc.step(cam, goal, none, 1 / 60, 450, s), W, H);
    expect(rc.active).toBe(false);
    const f = cameraFit(cam[0], cam[1], vw, vh, 0, s);
    expect(Math.abs(me[0] * f.s + f.ox - vw / 2)).toBeLessThan(1); // the hero is in the middle of the screen
    expect(Math.abs(me[1] * f.s + f.oy - vh / 2)).toBeLessThan(1);
  });
  it("watchers (no player of mine) never re-centre", () => {
    const rc = new RespawnRecentre();
    for (let i = 0; i < 5; i++) rc.watch(undefined, true);
    expect(rc.started).toBe(0);
  });
});

describe("the camera never stops at the map's edge; a landscape buffer fills the view (plan step 11)", () => {
  const T = 32;
  // Ice L2-ish, Shroom L2-ish and Polar L5-ish maps (tiles), at common window sizes (CSS px of the play view)
  // plus Polar L1-L3-sized maps, small enough to fit the screen whole (the camera still follows the hero)
  const maps: [string, number, number][] = [["ice", 145, 97], ["shroom", 185, 89], ["polar", 96, 70],
    ["polar L1", 50, 25], ["polar L2", 56, 31], ["polar L3", 64, 44]];
  const views: [number, number][] = [[1280, 660], [1366, 708], [1440, 820], [1920, 1020], [1920, 1080], [2560, 1380], [2560, 1080], [3440, 1440],
    [1024, 700], [810, 1000], [390, 760], [760, 390]];
  const corners = (W: number, H: number, inset: number): [number, number][] => [
    [inset, inset], [W - inset, inset], [inset, H - inset], [W - inset, H - inset], // corners
    [W / 2, inset], [W / 2, H - inset], [inset, H / 2], [W - inset, H / 2], // edges
  ];

  it("with the hero at each corner and edge, Follow settles with the camera centre on the hero", () => {
    for (const [, c, r] of maps) {
      const W = c * T, H = r * T;
      for (const hero of corners(W, H, T * 1.5)) {
        const goal = hero;
        let cam: [number, number] = [W / 2, H / 2];
        for (let i = 0; i < 240; i++) cam = [follow(cam[0], goal[0], 1 / 60), follow(cam[1], goal[1], 1 / 60)];
        expect(Math.hypot(cam[0] - hero[0], cam[1] - hero[1])).toBeLessThan(1);
      }
    }
  });

  it("on a map that fits the screen whole, the camera still follows the hero (owner: character always centred)", () => {
    const W = 50 * T, H = 25 * T;
    for (const [vw, vh] of views) {
      const s = cameraScale(vw, vh, W, H, T), hero: [number, number] = [T, T];
      let cam: [number, number] = [W / 2, H / 2];
      for (let i = 0; i < 240; i++) cam = panBound(follow(cam[0], hero[0], 1 / 60), follow(cam[1], hero[1], 1 / 60), W, H);
      const f = cameraFit(cam[0], cam[1], vw, vh, 0, s);
      expect(Math.abs(hero[0] * f.s + f.ox - vw / 2), `${vw}x${vh}`).toBeLessThan(1);
      expect(Math.abs(hero[1] * f.s + f.oy - vh / 2), `${vw}x${vh}`).toBeLessThan(1);
    }
    expect(escapeSrc).not.toMatch(/cameraGoal|W \/ 2, H \/ 2\] : \[W \/ 2/);
  });

  it("bufferTiles is BUFFER_TILES for big maps and grows for small ones to half the widest view", () => {
    expect(bufferTiles(145, 97)).toBe(BUFFER_TILES);
    expect(bufferTiles(185, 89)).toBe(BUFFER_TILES);
    expect(bufferTiles(50, 25)).toBeGreaterThan(BUFFER_TILES); // Polar L1 at 3440x1440 shows ~60 tiles across
  });

  it("manual pan goes past the edge until the map would leave the screen, never into empty space", () => {
    const W = 145 * T, H = 97 * T;
    expect(panBound(-500, -500, W, H)).toEqual([0, 0]);
    expect(panBound(W + 9999, H + 9999, W, H)).toEqual([W, H]);
    expect(panBound(100, 200, W, H)).toEqual([100, 200]); // inside: free
    // pinned against the corner, a quarter of the screen is still map and the rest is buffer
    for (const [vw, vh] of views) {
      const s = cameraScale(vw, vh, W, H, T), [hx, hy] = halfViewTiles(vw, vh, s, T);
      expect(hx).toBeLessThanOrEqual(BUFFER_TILES);
      expect(hy).toBeLessThanOrEqual(BUFFER_TILES);
    }
  });

  it("the buffer is at least half a view wide at every supported window size", () => {
    expect(SUPPORTED_VIEWS).toEqual(views);
    for (const [name, c, r] of maps) for (const [vw, vh] of views) {
      const W = c * T, H = r * T, s = cameraScale(vw, vh, W, H, T);
      const [hx, hy] = halfViewTiles(vw, vh, s, T);
      expect(hx, `${name} ${vw}x${vh}`).toBeLessThanOrEqual(bufferTiles(c, r));
      expect(hy, `${name} ${vw}x${vh}`).toBeLessThanOrEqual(bufferTiles(c, r));
    }
  });

  it("with the hero at a corner, the whole view lies inside map + buffer (nothing past the landscape)", () => {
    for (const [, c, r] of maps) for (const [vw, vh] of views) {
      const W = c * T, H = r * T, s = cameraScale(vw, vh, W, H, T), B = bufferTiles(c, r) * T;
      for (const hero of [...corners(W, H, 0), ...corners(W, H, T)]) {
        const [cx, cy] = hero;
        const r4 = screenRect(cameraFit(cx, cy, vw, vh, 0, s), vw, vh, 0);
        expect(r4[0]).toBeGreaterThanOrEqual(-B - 1e-6); expect(r4[1]).toBeGreaterThanOrEqual(-B - 1e-6);
        expect(r4[2]).toBeLessThanOrEqual(W + B + 1e-6); expect(r4[3]).toBeLessThanOrEqual(H + B + 1e-6);
      }
    }
  });

  it("screenRect is the whole view, not cut to the map (visibleRect is)", () => {
    const f = cameraFit(0, 0, 1000, 600, 0, 0.5);
    expect(screenRect(f, 1000, 600, 0)).toEqual([-1000, -600, 1000, 600]);
    expect(screenRect(f, 1000, 600, 0, 10)).toEqual([-1010, -610, 1010, 610]);
    expect(visibleRect(f, 1000, 600, 0, 5000, 3000).slice(0, 2)).toEqual([0, 0]);
  });

  it("escape.ts never clamps the camera (Shroom World, Ice Shenanigans, Polar Pickup)", () => {
    expect(escapeSrc).not.toMatch(/clampCenter/);
    expect(escapeSrc).toMatch(/const target: \[number, number\] = lead \? \[lead\.x, lead\.y\]/);
    expect(escapeSrc).toMatch(/panBound\(/);
    expect(escapeSrc).toMatch(/recentre\.step\(cam, target,/); // the re-centre aims at the hero, not a clamped spot
  });
});
