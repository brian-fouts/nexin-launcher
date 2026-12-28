// Identical in every frontend (test_shared_art.sh). Runs without a DOM: fake targets, events and windows.
import { describe, expect, it } from "vitest";
import { blockRightButton, guardRightButton, isOpera, isTextField, RIGHT_BUTTON_EVENTS } from "./gestures";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)";
const brands = (...names: string[]) => ({ brands: names.map((brand) => ({ brand })) });

describe("isOpera", () => {
  it.each([
    ["Opera by its brand", { userAgent: `${UA} Chrome/130.0.0.0 Safari/537.36`, userAgentData: brands("Chromium", "Opera", "Not?A_Brand") }],
    ["Opera by OPR/ (no brands)", { userAgent: `${UA} Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0` }],
    ["Opera GX", { userAgent: `${UA} Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0`, userAgentData: brands("Chromium", "Opera GX") }],
    ["Opera GX by its brand", { userAgent: `${UA} Chrome/130.0.0.0 Safari/537.36`, userAgentData: brands("Opera GX") }],
  ])("%s: yes", (_n, nav) => expect(isOpera(nav)).toBe(true));
  it.each([
    ["Chrome", { userAgent: `${UA} Chrome/130.0.0.0 Safari/537.36`, userAgentData: brands("Chromium", "Google Chrome", "Not?A_Brand") }],
    ["Edge", { userAgent: `${UA} Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0`, userAgentData: brands("Chromium", "Microsoft Edge") }],
    ["Safari", { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15" }],
    ["Firefox", { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0" }],
    ["no navigator", undefined],
    ["an empty navigator", {}],
  ])("%s: no", (_n, nav) => expect(isOpera(nav)).toBe(false));
});

function event(type: string, button: number, buttons = 0, target: unknown = null): Event {
  const e = new Event(type, { cancelable: true });
  Object.defineProperties(e, { button: { value: button }, buttons: { value: buttons }, target: { value: target } });
  return e;
}
const stopped = (e: Event) => { blockRightButton(e); return e.defaultPrevented; };

describe("the right button's defaults", () => {
  it.each(RIGHT_BUTTON_EVENTS)("%s of the right button is prevented", (t) => expect(stopped(event(t, 2))).toBe(true));
  it("so is a left press or release while the right button is held (right + left click)", () => {
    expect(stopped(event("mousedown", 0, 3))).toBe(true);
    expect(stopped(event("mouseup", 0, 2))).toBe(true);
    expect(stopped(event("mousedown", 2, 3))).toBe(true); // left first
  });
  it("the left and middle button alone are left alone; the menu key's context menu isn't", () => {
    expect(stopped(event("mousedown", 0, 1))).toBe(false);
    expect(stopped(event("mouseup", 0, 0))).toBe(false);
    expect(stopped(event("auxclick", 1, 0))).toBe(false);
    expect(stopped(event("contextmenu", 0))).toBe(true);
  });
  it("text fields keep theirs", () => {
    const field = { closest: (sel: string) => (sel.includes("textarea") ? field : null) };
    expect(isTextField(field as unknown as EventTarget)).toBe(true);
    for (const t of RIGHT_BUTTON_EVENTS) expect(stopped(event(t, 2, 2, field)), t).toBe(false);
    expect(stopped(event("mousedown", 2, 2, { closest: () => null }))).toBe(true);
  });
  it("sliders, checkboxes and buttons are no text fields", () => {
    let asked = "";
    isTextField({ closest: (sel: string) => { asked = sel; return null; } } as unknown as EventTarget);
    for (const t of ["range", "checkbox", "button", "radio"]) expect(asked).toContain(`:not([type="${t}"])`);
  });
  it("pointerdown is left out: preventing it would eat the mousedowns that Checkers and Tower Defense play by", () => {
    expect(RIGHT_BUTTON_EVENTS).not.toContain("pointerdown");
  });
});

describe("guardRightButton", () => {
  it("covers the page in the capture phase, only while on, never stops an event, and comes off", () => {
    const win = new EventTarget(), captured: unknown[] = [], seen: string[] = [];
    let on = true;
    const add = win.addEventListener.bind(win);
    const off = guardRightButton({ addEventListener: (t, fn, c) => { captured.push(c?.capture); add(t, fn, c); }, removeEventListener: win.removeEventListener.bind(win) }, () => on);
    expect(captured).toEqual(RIGHT_BUTTON_EVENTS.map(() => true));
    for (const t of RIGHT_BUTTON_EVENTS) win.addEventListener(t, () => seen.push(t)); // a game's own handlers
    const send = () => RIGHT_BUTTON_EVENTS.map((t) => { const e = event(t, 2); win.dispatchEvent(e); return e.defaultPrevented; });
    expect(send().every(Boolean)).toBe(true);
    expect(seen).toEqual([...RIGHT_BUTTON_EVENTS]);
    on = false;
    expect(send().some(Boolean)).toBe(false);
    on = true; off();
    expect(send().some(Boolean)).toBe(false);
  });
});
