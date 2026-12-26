// Of Fire and Fang, what a client keeps between messages (docs/tech N1c, N1d). The view's slow fields come on a change
// and on a beat, so the last one stays; a static with `kinds` is complete, one without it only brings what changed.

/** The static to go on with: a complete one replaces the old (what it leaves out is gone), a partial one is laid over it. */
export function mergeStatic<T extends Record<string, any>>(was: T | null, got: T): T {
  return !was || got.kinds ? got : { ...was, ...got };
}
/** A kept list of the view: the new one if this message has it. */
export const keepList = <T>(was: T[], got: unknown): T[] => (Array.isArray(got) ? got as T[] : was);
/** N2: this build's map is not the server's (its hash is in the static). */
export const mapDiffers = (st: { map_hash?: string } | null, mine: string) => !!st?.map_hash && st.map_hash !== mine;
