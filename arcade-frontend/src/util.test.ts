import { describe, expect, it } from "vitest";
import { blendById, blendRows, RowBlender, color, COLORS, fit, fmtTime, lerpAngle, moveVector, parseLaunch, Snapshots, toWorld, wsUrl } from "./util";
import { launcherUrl } from "./roomState";
import { GAMES, guideFor, infoFor } from "./info";
import { DIG_S } from "./games/siegeHunt";

describe("launch + urls", () => {
  it("parses the slug and ticket", () => {
    const l = parseLaunch("/chonk-sticks", "?ticket=abc&session_id=s1");
    expect(l).toEqual({ slug: "chonk-sticks", ticket: "abc", sessionId: "s1", release: "" });
    expect(wsUrl({ protocol: "https:", host: "arcade.x.com" }, l)).toBe("wss://arcade.x.com/ws/arcade/chonk-sticks/?ticket=abc&session_id=s1");
  });
  it("routes the socket to the release that holds the session (?r=<tag>, step 16)", () => {
    const l = parseLaunch("/castle-squabble", "?ticket=abc&session_id=s1&r=0123456789ab");
    expect(l.release).toBe("0123456789ab");
    expect(wsUrl({ protocol: "https:", host: "arcade.x.com" }, l))
      .toBe("wss://arcade.x.com/r/0123456789ab/ws/arcade/castle-squabble/?ticket=abc&session_id=s1");
  });
  it("ignores a release that isn't an image tag", () => {
    for (const r of ["../internal", "ABC123DEF456", "12", "0123456789ab/x"]) {
      const l = parseLaunch("/chonk-sticks", `?ticket=t&session_id=s&r=${encodeURIComponent(r)}`);
      expect(l.release).toBe("");
      expect(wsUrl({ protocol: "http:", host: "h" }, l)).toBe("ws://h/ws/arcade/chonk-sticks/?ticket=t&session_id=s");
    }
    expect(wsUrl({ protocol: "http:", host: "h" }, { slug: "x", ticket: "t", sessionId: "s", release: "../x" }))
      .toBe("ws://h/ws/arcade/x/?ticket=t&session_id=s");
  });
  it("finds the launcher", () => {
    expect(launcherUrl("arcade.loki-console.com")).toBe("https://matchmaker.loki-console.com/");
    expect(launcherUrl("localhost:5300")).toBe("https://matchmaker.loki-console.com/");
  });
  it("tells how to play the kind of match that loads: Nexin Siege's Bug Hunt has no flags, and promises nothing", () => {
    const siege = infoFor("nexin-siege")!, hunt = guideFor(siege, { mode: "hunt" }); expect(guideFor(siege, { mode: "flags" })).toBe(siege); expect(guideFor(siege, null)).toBe(siege); expect(hunt).not.toBe(siege);
    expect(hunt.controls.length).toBeGreaterThan(8); for (const l of [...hunt.controls, hunt.fun]) { expect(l.length).toBeGreaterThan(20); expect(l).not.toMatch(/flag|soon|later|boss/i); }
    expect(hunt.controls.join()).toContain(`${DIG_S} seconds to get back`);
  });
  it("every game has fun text", () => {
    expect(GAMES).toHaveLength(14); // + Nexin Siege (2027-01-02)
    for (const g of GAMES) expect(g.fun.length).toBeGreaterThan(40);
  });
});

describe("player palette (docs/art/castle-buildings.md, owner 2026-12-09)", () => {
  /** sRGB hex -> CIELAB (D65). */
  const lab = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    const xyz = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883];
    const f = xyz.map((t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116));
    return [116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])];
  };
  it("is the brief's 10 colours in seat order", () => {
    expect(COLORS).toEqual(["#d62828", "#2f6fdf", "#1f8a3c", "#f2c230", "#f07a1a", "#7b3fc4", "#22b8cf", "#e0469b", "#efe9da", "#a4d11f"]);
    expect(color(10)).toBe(COLORS[0]);
  });
  it("10 distinct colours: every pair at least 25 apart (CIE76 dE), none near black or the stone grey", () => {
    let min = Infinity;
    for (let i = 0; i < COLORS.length; i++) for (let j = i + 1; j < COLORS.length; j++) {
      const a = lab(COLORS[i]), b = lab(COLORS[j]);
      min = Math.min(min, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
    }
    expect(min).toBeGreaterThanOrEqual(25);
    const stone = lab("#7a7a7a"); // the stone shader's mid grey
    for (const c of COLORS) {
      const l = lab(c);
      expect(l[0], c).toBeGreaterThan(30); // not near black
      expect(Math.hypot(l[0] - stone[0], l[1] - stone[1], l[2] - stone[2]), c).toBeGreaterThan(25);
    }
  });
});

describe("geometry", () => {
  it("fits and inverts", () => {
    const f = fit(1000, 500, 2000, 800, 0);
    expect(f.s).toBeCloseTo(0.5);
    const p = toWorld(f, f.ox + 100, f.oy + 50);
    expect(p.x).toBeCloseTo(200);
    expect(p.y).toBeCloseTo(100);
  });
  it("lerps angles the short way", () => {
    expect(lerpAngle(3, -3, 0.5)).toBeCloseTo(Math.PI, 1);
  });
  it("move vector", () => {
    expect(moveVector(new Set(["w", "d"]))).toEqual([1, -1]);
    expect(moveVector(new Set())).toEqual([0, 0]);
  });
  it("formats time", () => expect(fmtTime(125)).toBe("2:05"));
});

describe("interpolation", () => {
  it("blends snapshots by id", () => {
    const s = new Snapshots<any>(100);
    s.push({ e: [{ id: 1, x: 0, y: 0 }] }, 0);
    s.push({ e: [{ id: 1, x: 10, y: 20 }, { id: 2, x: 5, y: 5 }] }, 100);
    const [a, b, t] = s.pair(150)!;
    expect(t).toBeCloseTo(0.5);
    const out = blendById(a.e, b.e, t, (e: any) => e.id);
    expect(out[0]).toMatchObject({ x: 5, y: 10 });
    expect(out[1]).toMatchObject({ x: 5, y: 5 });
  });
  it("pairInto gives what pair gives, written into one reused object", () => {
    const s = new Snapshots<any>(100);
    const out = { a: undefined as any, b: undefined as any, t: 0, bt: 0 };
    expect(s.pairInto(0, out)).toBe(false);
    s.push("x", 0);
    s.push("y", 100);
    s.push("z", 200);
    for (const now of [50, 150, 250, 400]) {
      expect(s.pairInto(now, out)).toBe(true);
      const [a, b, t] = s.pair(now)!;
      expect([out.a, out.b]).toEqual([a, b]);
      expect(out.t).toBeCloseTo(t);
      expect(out.bt).toBe(s.buf.find((e) => e.v === b)!.t);
    }
  });
  it("blends rows", () => {
    expect(blendRows([[1, "k", 0, 0]], [[1, "k", 10, 10]], 0.5, 2, 3)[0]).toEqual([1, "k", 5, 5]);
  });
  it("RowBlender blends like blendRows and reuses its rows and list (no per-frame garbage)", () => {
    const a = [[1, "k", 0, 0], [2, "k", 4, 4]], b = [[1, "k", 10, 10], [3, "k", 7, 7], [2, "k", 8, 0]];
    const r = new RowBlender();
    const one = r.blend(a, b, 0.5, 2, 3);
    expect(one).toEqual(blendRows(a, b, 0.5, 2, 3));
    const rows = [...one];
    const two = r.blend(a, b, 0.25, 2, 3);
    expect(two).toBe(one); // the same list
    expect(two[0]).toBe(rows[0]); // the same row objects
    expect(two).toEqual(blendRows(a, b, 0.25, 2, 3));
    expect(b[0]).toEqual([1, "k", 10, 10]); // the snapshot is never changed
    expect(two[1]).not.toBe(b[1]); // a row new in b is a copy too: moving it (Castle's PaceLimiter) leaves b alone
    two[1][2] = 99;
    expect(b[1]).toEqual([3, "k", 7, 7]);
    const c = [[1, "k", 20, 20]];
    expect(r.blend(b, c, 0.5, 2, 3)).toEqual([[1, "k", 15, 15]]); // a new snapshot pair
  });
});

describe("blendById nums (Chonk e35ee13e step 5: the HP bar drains smoothly)", () => {
  it("blends hp with the x/y factor, keeps the new value when one side lacks it, never past either snapshot", () => {
    const a = [{ id: "v", x: 0, y: 0, hp: 50 }, { id: "w", x: 0, y: 0 }];
    const b = [{ id: "v", x: 10, y: 0, hp: 40 }, { id: "w", x: 0, y: 0, hp: 90 }];
    for (const f of [0, 0.25, 0.5, 1]) {
      const [v, w] = blendById(a, b, f, (e) => e.id, undefined, undefined, ["hp"]);
      expect(v.hp).toBeCloseTo(50 - 10 * f, 9);
      expect(v.x).toBeCloseTo(10 * f, 9);
      expect(w.hp).toBe(90);
      expect(v.hp).toBeGreaterThanOrEqual(40);
      expect(v.hp).toBeLessThanOrEqual(50);
    }
    // the drag ends: two equal snapshots, the bar stands still
    const still = [{ id: "v", x: 10, y: 0, hp: 40 }];
    expect(blendById(still, still, 0.6, (e) => e.id, undefined, undefined, ["hp"])[0].hp).toBe(40);
    expect(blendById(a, b, 0.5, (e) => e.id)[0].hp).toBe(40); // (without nums: hp is the new snapshot's, as before)
  });
});
