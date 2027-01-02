// A game whose code is a download of its own, so players of the others never fetch it: until it is here this stands in for it, and the
// page waits under its loading card.
import type { GameClient, GameFactory, NoticeOpts } from "./types";

const RETRY_MS = [1000, 3000, 8000];

export function lazyGame(load: () => Promise<{ default: GameFactory }>, wait: (f: () => void, ms: number) => void = (f, ms) => { setTimeout(f, ms); }): GameFactory {
  return (c) => {
    let real: GameClient | null = null, gone = false, misses = 0;
    const early: Parameters<GameClient["state"]>[] = [], notes: [string, NoticeOpts | undefined][] = [];
    const fetchIt = (): void => {
      load().then((m) => {
        if (gone) return;
        real = m.default(c);
        for (const s of early.splice(0)) real.state(...s);
        for (const [t, o] of notes.splice(0)) real.notice?.(t, o);
      }).catch((e) => { console.error("the game's code won't load", e); if (!gone) wait(fetchIt, RETRY_MS[Math.min(misses++, RETRY_MS.length - 1)]); });
    };
    fetchIt();
    return {
      state: (...s) => { if (real) real.state(...s); else { early.push(s); if (early.length > 200) early.splice(1, 1); } }, // the first has the whole picture
      frame: (now) => real?.frame(now),
      destroy: () => { gone = true; real?.destroy(); },
      busy: () => !real || !!real.busy?.(),
      guide: () => real?.guide?.() ?? null,
      loadNote: () => (real ? real.loadNote?.() ?? null : ""),
      notice: (t, o) => { if (real) return real.notice?.(t, o) ?? false; notes.push([t, o]); return true; },
    };
  };
}
