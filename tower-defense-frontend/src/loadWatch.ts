// Owner 2026-12-20: "no one starts until everyone has finished loading", every game (a copy of arcade-frontend/src/
// loadWatch.ts). The server (tower/sim.py paused_by_loading) holds a new
// game, clock frozen, until the page says `loaded`. This module decides when that is: the
// game is built and drawing, nothing it asked for is still downloading (three.js loads, fetches, <img>s), and the
// game itself isn't busy, all held for a short quiet spell (a finished model often asks for its textures next).
import { DefaultLoadingManager } from "three";

let pending = 0;
let installed = false;

/** Downloads in flight right now (three.js loader items, fetches, images). */
export function pendingLoads(): number {
  return pending;
}

/** Counts every download from here on. Call once, before the games load anything (main.ts imports this first). */
export function trackLoads(): void {
  if (installed) return;
  installed = true;
  const m = DefaultLoadingManager;
  const start = m.itemStart.bind(m), end = m.itemEnd.bind(m);
  m.itemStart = (u: string) => { pending++; start(u); };
  m.itemEnd = (u: string) => { pending = Math.max(0, pending - 1); end(u); }; // itemError is followed by itemEnd
  if (typeof globalThis.fetch === "function") {
    const f = globalThis.fetch.bind(globalThis);
    globalThis.fetch = (...a: Parameters<typeof fetch>) => {
      pending++;
      return f(...a).finally(() => { pending = Math.max(0, pending - 1); });
    };
  }
  if (typeof HTMLImageElement !== "undefined") {
    const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
    if (d?.set && d.get) {
      const waiting = new WeakSet<HTMLImageElement>();
      Object.defineProperty(HTMLImageElement.prototype, "src", {
        configurable: true, enumerable: d.enumerable, get: d.get,
        set(this: HTMLImageElement, v: string) {
          d.set!.call(this, v);
          if (this.complete || waiting.has(this)) return;
          waiting.add(this);
          pending++;
          const done = () => {
            if (!waiting.delete(this)) return;
            pending = Math.max(0, pending - 1);
            this.removeEventListener("load", done);
            this.removeEventListener("error", done);
          };
          this.addEventListener("load", done);
          this.addEventListener("error", done);
        },
      });
    }
  }
}

export const QUIET_MS = 400; // nothing loading for this long = loaded
export const MIN_FRAMES = 3; // drawn at least this often first, so the first view's art has been asked for

/** When this page has loaded the game: feed it every frame; true once, the moment to send `loaded`. */
export class LoadGate {
  private frames = 0;
  private quietSince: number | null = null;
  private sent = false;

  frame(now: number, pendingNow: number, busy: boolean): boolean {
    if (this.sent) return false;
    this.frames++;
    if (pendingNow > 0 || busy || this.frames < MIN_FRAMES) {
      this.quietSince = null;
      return false;
    }
    this.quietSince ??= now;
    if (now - this.quietSince < QUIET_MS) return false;
    this.sent = true;
    return true;
  }
}
