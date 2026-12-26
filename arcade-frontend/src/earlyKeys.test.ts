import { describe, expect, it } from "vitest";
import { EarlyKeys } from "./earlyKeys";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readFileSync } from "node:fs";

function win() {
  const on: Record<string, Set<any>> = {}, got: string[] = [];
  const w = { addEventListener: (k: string, f: any) => { (on[k] ??= new Set()).add(f); }, removeEventListener: (k: string, f: any) => { on[k]?.delete(f); },
    dispatchEvent: (e: any) => { got.push(`${e.type} ${e.code}`); return true; } };
  const say = (type: string, code = "", o = {}) => on[type]?.forEach((f) => f({ type, code, ...o }));
  return { w: w as any, got, say, left: () => Object.values(on).reduce((n, s) => n + s.size, 0) };
}
const make = (type: string, code: string) => ({ type, code }) as any;

describe("keys pressed before the game listens", () => {
  it("a key still down goes down, a tap goes down and up, others and repeats don't count", () => {
    const { w, got, say, left } = win(), early = new EarlyKeys(w, /^Key[WASD]$/, make);
    say("keydown", "KeyA"); say("keyup", "KeyA"); say("keydown", "KeyW"); say("keydown", "KeyB"); say("keydown", "KeyD", { repeat: true }); say("keydown", "KeyS", { ctrlKey: true });
    early.play(); expect(got).toEqual(["keydown KeyA", "keyup KeyA", "keydown KeyW"]); expect(left()).toBe(0);
    early.play(); expect(got).toHaveLength(3); // once
  });
  it("a key down when the window lost the keyboard counts as a tap", () => {
    const { w, got, say } = win(), early = new EarlyKeys(w, /^Key[WASD]$/, make);
    say("keydown", "KeyW"); say("blur"); early.play(); expect(got).toEqual(["keydown KeyW", "keyup KeyW"]);
  });
  it("only Nexin Nebula's page does it, after its first view", () => {
    const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8") as string;
    expect(main).toMatch(/gi\.slug === "nexin-nebula" \? new EarlyKeys\(window, \/\^Key\[WASD\]\$\/\) : null/); expect(main).toMatch(/client\.state\(m\.g, m\.fx \|\| \[\], m\.static, now\);[^\n]*\n\s*if \(client && m\.g\) early\?\.play\(\);/);
  });
});
