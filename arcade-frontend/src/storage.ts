// The only way to the browser's storage. A browser can block it for a site (cookies blocked, a locked-down frame, private modes):
// then even naming `localStorage` throws, and one unguarded read kept every game's page blank. Reads give null and writes do
// nothing there, so a game starts with its default settings.
export type Store = Pick<Storage, "getItem" | "setItem">;

const safe = (kind: "localStorage" | "sessionStorage"): Store => {
  const real = (): Store | undefined => (typeof window !== "undefined" ? window[kind] : undefined) ?? globalThis[kind];
  return {
    getItem: (k) => { try { return real()?.getItem(k) ?? null; } catch { return null; } },
    setItem: (k, v) => { try { real()?.setItem(k, v); } catch { /* blocked or full: it holds until the page goes */ } },
  };
};
/** Kept on this computer: settings, tips already seen. */
export const stored = safe("localStorage");
/** Kept for this tab. */
export const tabStored = safe("sessionStorage");
