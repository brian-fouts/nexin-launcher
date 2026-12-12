import { describe, expect, it } from "vitest";
import css from "./hud.css?raw";
import {
  AffordTip, CAMERA_KEY, cameraKeyOf, cameraLabel, fmtAmount, MAX_RESOURCES, nextCameraMode, resourceSlots, selectionHtml, STOP_KEY,
  worldBiggerThanScreen, type Storage, scoreboardHtml,
} from "./hudLogic";

const memStore = (): Storage & { data: Record<string, string> } => {
  const data: Record<string, string> = {};
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
};

describe("the HUD's top resource bar", () => {
  it("puts coins first whatever order a game gives, then its own counters in order", () => {
    const s = resourceSlots([{ key: "grunts", icon: "👥", value: "3/5" }, { key: "coins", icon: "💰", value: 120 }, { key: "time", icon: "⏱", value: "4s" }]);
    expect(s.map((r) => r.key)).toEqual(["coins", "grunts", "time"]);
  });
  it("leaves room for more resource kinds (they slot in after coins, before game counters) and caps the slots", () => {
    const s = resourceSlots([{ key: "score", icon: "★", value: 1 }, { key: "iron", icon: "⛓", value: 2 }, { key: "coins", icon: "💰", value: 3 }]);
    expect(s.map((r) => r.key)).toEqual(["coins", "iron", "score"]);
    const many = Array.from({ length: 10 }, (_, i) => ({ key: `k${i}`, icon: "", value: i }));
    expect(resourceSlots(many)).toHaveLength(MAX_RESOURCES);
  });
  it("short amounts", () => {
    expect(fmtAmount(950)).toBe("950");
    expect(fmtAmount(9999)).toBe("9999");
    expect(fmtAmount(12_500)).toBe("12.5k");
    expect(fmtAmount(250_000)).toBe("250k");
    expect(fmtAmount(3_000_000)).toBe("3M");
    expect(fmtAmount("3/5")).toBe("3/5");
  });
});

describe("the HUD's bottom selection panel", () => {
  it("shows a title, label/value rows and a hint, escaped", () => {
    const h = selectionHtml({ title: "<b>2 grunts</b>", rows: [["Health", "80%"]], hint: "S stops" });
    expect(h).toContain("&lt;b&gt;2 grunts&lt;/b&gt;");
    expect(h).toContain('<div class="hud-sel-row"><span>Health</span><b>80%</b></div>');
    expect(h).toContain("S stops");
    expect(selectionHtml(null)).toBe("");
  });
});

describe("camera mode and hotkeys", () => {
  it("Follow and Manual toggle, with C; S is Stop", () => {
    expect(nextCameraMode("follow")).toBe("manual");
    expect(nextCameraMode("manual")).toBe("follow");
    expect(cameraLabel("follow")).toBe("Camera: Follow");
    expect(cameraLabel("manual")).toBe("Camera: Manual");
    expect(CAMERA_KEY).toBe("c");
    expect(STOP_KEY).toBe("s");
  });
  it("a game can move the camera key off C (Skimmer Skirmish: V, its C is the Loadout)", () => {
    expect(cameraKeyOf()).toBe("c");
    expect(cameraKeyOf("V")).toBe("v");
  });
  it("the toggle only matters when the world is bigger than the screen", () => {
    expect(worldBiggerThanScreen(1280, 720, 1, 1280, 720)).toBe(false);
    expect(worldBiggerThanScreen(4000, 720, 1, 1280, 720)).toBe(true);
    expect(worldBiggerThanScreen(4000, 3000, 0.2, 1280, 720)).toBe(false); // zoomed out to fit
  });
});

describe("the one-time 'you can afford something' tip", () => {
  const items = [{ label: "Tower", cost: 120, how: "press T" }, { label: "Damage", cost: 40, how: "press 1" }];
  it("waits until something is affordable, names the cheapest, then never shows again", () => {
    const st = memStore();
    const tip = new AffordTip("bling-my-grunt", st);
    expect(tip.check(10, items)).toBeNull();
    expect(tip.check(130, items)).toBe("You can afford Damage (40 coins): press 1");
    expect(tip.check(500, items)).toBeNull();
    expect(st.data["nexin.hud.afford.bling-my-grunt"]).toBe("1");
    expect(new AffordTip("bling-my-grunt", st).check(500, items)).toBeNull(); // remembered across games
    expect(new AffordTip("castle-squabble", st).check(500, items)).not.toBeNull(); // per game
  });
  it("works without storage (once per page)", () => {
    const tip = new AffordTip("x", null);
    expect(tip.check(50, items)).not.toBeNull();
    expect(tip.check(50, items)).toBeNull();
  });
});

describe("the afford tip never covers the tiles it points to", () => {
  it("sits above the measured bottom panel (and an open shop), not at a fixed height", () => {
    const rule = css.match(/\.hud-tip \{[^}]*\}/)![0];
    expect(rule).toMatch(/bottom: calc\(var\(--hud-panel-h[^)]*\) \+ var\(--hud-tip-lift[^)]*\) \+ \d+px\)/);
    expect(rule).not.toMatch(/bottom: \d+px/);
  });
});

describe("scoreboard (owner 2026-12-09: compact, name -> colour, collapsible by a triangle)", () => {
  const rows = [{ name: "Ann", color: "#d62828", me: true }, { name: "Bot <2>", color: "#2f6fdf" }];
  it("maps each player's name to a colour swatch, you in bold", () => {
    const h = scoreboardHtml(rows, true);
    expect(h).toContain('<i style="background:#d62828"></i><span>Ann</span>');
    expect(h).toContain('class="hud-sb-row me"');
    expect(h).toContain("Bot &lt;2&gt;");
    expect(h).not.toContain("<b>"); // no score yet
  });
  it("shows a score only when one is given", () => {
    expect(scoreboardHtml([{ name: "Ann", color: "#000", score: 7 }], true)).toContain("<b>7</b>");
  });
  it("collapses to just the triangle: ▲ open, ▼ closed", () => {
    expect(scoreboardHtml(rows, true)).toContain("▲");
    const closed = scoreboardHtml(rows, false);
    expect(closed).toContain("▼");
    expect(closed).not.toContain("Ann");
  });
  it("is styled as a small top-right overlay", () => {
    expect(css).toMatch(/\.hud-sb \{[^}]*right: 8px/);
  });
});
