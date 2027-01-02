// Tower Defense HUD bars (owner 2026-12-13: "nothing will obscure the play area unless it can't fit on the hud";
// docs/tech/hud-messages.md T1, T2, S1, S2, V1, H1): the wave banner, the 3-2-1 countdown, toasts, the legend and the
// watch badge live in two fixed bars; the map sits between them.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { renderToStaticMarkup } from "react-dom/server";
// @ts-ignore: a Node builtin (vitest runs in Node)
import { readFileSync } from "node:fs";
import {
  BOTTOM_H, BottomBar, Controls, MessageLine, StatSlots, TOP_H, WaveBox, countdownSecond, messageNow, msgKind, renderCount, safeColor,
  useToasts,
} from "./bars";

const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8") as string;
const sound = { muted: false, blocked: false, unlock() {}, setMuted() {} };
const noop = () => {};
const EVIL = "<img src=x onerror=alert(1)>";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  for (const k of Object.keys(renderCount)) delete renderCount[k];
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** A stand-in for App: a snapshot per `tick` (new gold / clock each time), the bars fed primitive props. */
function Harness({ snaps }: { snaps: { gold: number; countdown: number; t: number; msg: string }[] }) {
  const [i, setI] = useState(0);
  (Harness as any).next = () => setI((n) => n + 1);
  const s = snaps[Math.min(i, snaps.length - 1)];
  return (
    <>
      <div className="topbar">
        <StatSlots lives={20} lowLives={false} gold={s.gold} wave="3" />
        <WaveBox phase="countdown" name="Wave 3" seconds={Math.ceil(s.countdown)} total={10} size={40} title="" remaining={0}
          endless={false} canStart onStartNow={noop} />
        <MessageLine text={s.msg} kind="normal" />
        <Controls time={Math.floor(s.t)} spectators="" speed={1} isPlayer over={false} pausedByPlayer={false} launcherUrl="/"
          sound={sound} onSpeed={noop} onConcede={noop} onPause={noop} />
      </div>
      <BottomBar legend watching="" placeLabel="" placeReason="" spectators="" />
    </>
  );
}

describe("T1: memo'd bar parts with primitive props re-render only when their own props change", () => {
  it("30 snapshots 0.1 s apart: gold changes each time, the countdown and the message line rarely", () => {
    const snaps = Array.from({ length: 30 }, (_, k) => ({ gold: 100 + k, countdown: 9.95 - k * 0.1, t: 40 + k * 0.1, msg: "Wave 2 cleared" }));
    let r!: ReactTestRenderer;
    act(() => { r = create(<Harness snaps={snaps} />); });
    for (let k = 1; k < snaps.length; k++) act(() => (Harness as any).next());
    expect(renderCount.stats).toBe(30); // gold changed every snapshot
    expect(renderCount.msg).toBe(1); // the same message: never again
    expect(renderCount.legend).toBe(1);
    expect(renderCount.bottom).toBe(1);
    // the wave box: once per whole second (10 -> 7 over 3 s: 4 values), not per snapshot (T2)
    expect(renderCount.wave).toBe(new Set(snaps.map((s) => Math.ceil(s.countdown))).size);
    expect(renderCount.wave).toBeLessThanOrEqual(4);
    expect(renderCount.controls).toBe(new Set(snaps.map((s) => Math.floor(s.t))).size); // the clock: once a second
    act(() => r.unmount());
  });
});

describe("T2: the 3-2-1 and the toasts", () => {
  it("the countdown is a whole second, only in the last 3.2 s and not while paused", () => {
    expect(countdownSecond("countdown", false, 2.4)).toBe(3);
    expect(countdownSecond("countdown", false, 0.01)).toBe(1);
    expect(countdownSecond("countdown", false, 5)).toBeNull();
    expect(countdownSecond("countdown", true, 2)).toBeNull();
    expect(countdownSecond("wave", false, 2)).toBeNull();
  });
  it("one setTimeout per toast; they expire; unmount clears every timer", () => {
    let post!: (t: string) => void, shown: string | null = null;
    function T() { const [now, p] = useToasts(2600); post = p; shown = now; return null; }
    let r!: ReactTestRenderer;
    act(() => { r = create(<T />); });
    act(() => { post("a"); post("b"); });
    expect(shown).toBe("b");
    expect(vi.getTimerCount()).toBe(2);
    act(() => { vi.advanceTimersByTime(2700); });
    expect(shown).toBeNull();
    act(() => { post("c"); });
    act(() => r.unmount());
    expect(vi.getTimerCount()).toBe(0);
  });
  it("the message line shows a toast first, then the countdown, then the banner", () => {
    const banner = { title: "Wave 4: Ogres", sub: "They hit hard", boss: true };
    expect(messageNow({ toast: "Couldn't build", count: 2, countWave: "Wave 4", banner })).toEqual({ text: "Couldn't build", kind: "warn" });
    expect(messageNow({ toast: "x", count: 2, countWave: "", banner, idle: "Nobody is playing" })).toEqual({ text: "Nobody is playing", kind: "warn" });
    expect(messageNow({ toast: null, count: 2, countWave: "Wave 4", banner })).toEqual({ text: "Wave 4 in 2…", kind: "normal" });
    expect(messageNow({ toast: null, count: null, countWave: "", banner })).toEqual({ text: "Wave 4: Ogres · They hit hard", kind: "warn" });
    expect(messageNow({ toast: null, count: null, countWave: "", banner: { title: "Wave 3 cleared", sub: "", good: true } }).kind).toBe("good");
  });
});

describe("S1/S2: untrusted text stays text, colours stay in the palette", () => {
  it("a player name and a server message with HTML render as text in the bars", () => {
    const html = renderToStaticMarkup(<>
      <MessageLine text={EVIL} kind="warn" />
      <BottomBar legend={false} watching={EVIL} placeLabel="" placeReason="" spectators={`${EVIL}\nBo`} />
    </>);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });
  it("message kinds are three class names; anything else is normal; style colours only from plain hex", () => {
    expect(renderToStaticMarkup(<MessageLine text="x" kind={"red;background:url(x)" as any} />)).toContain('class="td-msg normal"');
    expect(msgKind("good")).toBe("good");
    expect(msgKind("#ff0000")).toBe("normal");
    expect(safeColor("#a8443a")).toBe("#a8443a");
    expect(safeColor("red;background:url(x)")).toBeNull();
    expect(safeColor("url(javascript:1)")).toBeNull();
  });
  it("the bars' CSS uses the stone/iron palette: no navy, no cyan, no pills", () => {
    const css = read("../index.css");
    const part = css.slice(css.indexOf("/* ----"), css.indexOf(".leak-flash"));
    expect(part).toContain(".topbar {");
    expect(part).not.toMatch(/#7aa2ff|#7fd4ff|rgba\(111, 151, 255|border-radius: 999px|backdrop-filter/);
  });
});

describe("V1/H1: every message lands in a bar; the bars and the view never move", () => {
  const app = read("../App.tsx");
  const css = read("../index.css");
  it("App puts the message line, stats, wave box and controls in .topbar; legend, watch badge and place hint in the bottom bar", () => {
    const top = app.slice(app.indexOf('<div className="topbar"'), app.indexOf("<BottomBar"));
    for (const part of ["<StatSlots", "<WaveBox", "<MessageLine", "<Controls"]) expect(top).toContain(part);
    const bottom = renderToStaticMarkup(<BottomBar legend watching="Ann" placeLabel="" placeReason="" spectators="" />);
    expect(bottom).toMatch(/^<div class="bottombar"><div class="help">.*<div class="watch-badge">/);
    const placing = renderToStaticMarkup(<BottomBar legend watching="" placeLabel="Cannon" placeReason="Not enough gold." spectators="" />);
    expect(placing).toMatch(/^<div class="bottombar"><div class="place-hint bad"><b>Cannon<\/b><span>Not enough gold\.<\/span>/);
  });
  it("nothing of the old floating HUD is left over the map", () => {
    expect(app).not.toMatch(/className="banner|big-count|className="toasts|className="help"|watch-badge|className=\{`place-hint|hud-left|hud-center/);
    expect(css).not.toMatch(/\.big-count|\.banner-title|\.toasts \{|\.hud-left/);
    expect(app).not.toMatch(/setTimeout\(\(\) => setToasts/); // T2: the hook owns the timers
  });
  it("the bars have fixed heights (TOP_H / BOTTOM_H) and the view sits exactly between them", () => {
    expect(css).toContain(`--td-top-h: ${TOP_H}px; --td-bottom-h: ${BOTTOM_H}px;`);
    expect(css).toMatch(/\.topbar \{[^}]*height: var\(--td-top-h\)/);
    expect(css).toMatch(/\.bottombar \{[^}]*height: var\(--td-bottom-h\)/);
    expect(css).toMatch(/\.viewport, \.overlay \{ position: absolute; left: 0; right: 0; top: var\(--td-top-h\); bottom: var\(--td-bottom-h\); \}/);
    expect(css).toMatch(/\.td-msg \{[^}]*height: 32px/);
    expect(css).toMatch(/\.wave-pill \{ flex: 0 100 300px; min-width: 140px; height: 40px/); // fixed height; width gives way at 1280
    expect(css).toMatch(/\.td-msg span \{[^}]*text-overflow: ellipsis/); // long text ellipsizes, never wraps
  });
  it("the camera frames the play area symmetrically in the view (no band kept free for floating HUD)", () => {
    const world = read("../render/world.ts");
    expect(world).toMatch(/export const FIT_X = 0\.95, FIT_Y = 0\.92;/);
    expect(world).not.toMatch(/0\.84 && v\.y >= -0\.86/);
  });
});

describe("one framerate readout (the bottom bar's), none over the map", () => {
  it("world.ts adds no .fps element to the overlay and the CSS has no .fps rule", () => {
    const world = read("../render/world.ts");
    const css = read("../index.css");
    expect(world).not.toMatch(/className = "fps"|fpsEl/);
    expect(css).not.toMatch(/^\.fps\s*\{/m);
  });
});

describe("top bar at 1280, wave 40 (verifier 2026-12-14: sound read 'Click for', pause and Quit off screen)", () => {
  it("the wave text gives way first, then the message; stats and controls never shrink and fit", () => {
    const css = read("../index.css");
    const rule = (sel: string) => css.match(new RegExp(`(^|\\n)${sel.replace(/\./g, "\\.")} \\{[^}]*\\}`))![0];
    const pill = rule(".wave-pill"), msg = rule(".td-msg");
    expect(pill).toMatch(/flex: 0 100 300px; min-width: 140px/);
    expect(msg).toMatch(/flex: 1 1 380px; min-width: 140px/);
    expect(rule(".wave-pill-text")).toMatch(/text-overflow: ellipsis/);
    expect(css).toMatch(/\.td-stats, \.td-controls \{[^}]*flex: none/);
    // widths measured in the live wave-40 shot: stats 396 px, controls with "Click for sound" + pause + Quit 490 px
    const stats = 396, controls = 490, pad = 2 * 12, gaps = 3 * 10;
    const min = (r: string) => Number(r.match(/min-width: (\d+)px/)![1]);
    expect(pad + stats + min(pill) + min(msg) + controls + gaps).toBeLessThanOrEqual(1280);
  });
});
