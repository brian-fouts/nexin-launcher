import { afterEach, describe, expect, it, vi } from "vitest";
// @ts-ignore: a Node builtin (vitest runs in Node; the app has no @types/node)
import { readdirSync, readFileSync } from "node:fs";

/** A browser that blocks storage: naming it throws. */
const blocked = () => { const d = { configurable: true, get() { throw new DOMException("Access is denied for this document.", "SecurityError"); } }; return Object.defineProperties({}, { localStorage: d, sessionStorage: d }) as any; };
/** One that hands it out and refuses each use (a full or private one). */
const refusing = () => { const no = () => { throw new Error("no"); }, s = { getItem: no, setItem: no }; return { localStorage: s, sessionStorage: s } as any; };

describe("storage a browser may block", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  for (const [how, win] of [["blocked", blocked], ["refusing", refusing]] as const) it(`${how}: every read is empty, writes do nothing, sound starts on and can be muted`, async () => {
    vi.stubGlobal("window", win());
    const { stored, tabStored } = await import("./storage"), audio = await import("./audio");
    for (const s of [stored, tabStored]) { expect(s.getItem("a")).toBeNull(); expect(() => s.setItem("a", "1")).not.toThrow(); expect(s.getItem("a")).toBeNull(); }
    expect(audio.isMuted()).toBe(false); audio.setMuted(true); expect(audio.isMuted()).toBe(true);
  });
  it("otherwise it keeps things, so a muted game stays muted", async () => {
    const m = new Map<string, string>(), s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
    vi.stubGlobal("window", { localStorage: s, sessionStorage: s });
    (await import("./audio")).setMuted(true); expect(m.get("arcade-muted")).toBe("1");
    vi.resetModules(); expect((await import("./audio")).isMuted()).toBe(true);
  });
  it("no other file touches storage itself", () => {
    const at = new URL("./", import.meta.url), files = (readdirSync(at, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f) && !/\.test\.ts$|^storage\.ts$/.test(f));
    expect(files.length).toBeGreaterThan(50);
    expect(files.filter((f) => /\b(localStorage|sessionStorage|indexedDB)\b|document\.cookie/.test(readFileSync(new URL(f, at), "utf8")))).toEqual([]);
  });
});
