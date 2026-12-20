// Feedback f086372b (2026-12-19 b step 12): all of a catch's damage lands at the catch. The server sends one `chomp`
// event per catch with the total HP taken (`n`): the client draws CHOMP and one floating number there, nothing at the drop.

export interface CatchText { text: string; dy: number; life: number; color: string }

export const CATCH_NUMBER_COLOR = "#ff6b6b";

/** The texts drawn at a catch: CHOMP, then the total as "-N" just above it (none when nothing was taken). */
export function catchTexts(e: { n?: number }): CatchText[] {
  const out: CatchText[] = [{ text: "CHOMP", dy: 0, life: 800, color: "#ffa94d" }];
  const n = Math.round(Number(e.n ?? 0));
  if (n > 0) out.push({ text: `-${n}`, dy: -18, life: 1000, color: CATCH_NUMBER_COLOR });
  return out;
}
