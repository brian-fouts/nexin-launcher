import type { Legal } from "../net/protocol";

/** Clamp a raise-to amount to what the server says is legal (the client does no other rules math). */
export function clampRaise(amount: number, legal: Legal): number {
  if (legal.min_raise_to == null || legal.max_raise_to == null) return 0;
  const a = Math.round(Number.isFinite(amount) ? amount : legal.min_raise_to);
  return Math.min(legal.max_raise_to, Math.max(legal.min_raise_to, a));
}

/** Preset raise-to amounts: min, half pot, three-quarter pot, pot, all in (pot-sized raise = call + pot after call). */
export function presets(legal: Legal, pot: number, myBet: number): { label: string; to: number }[] {
  if (legal.min_raise_to == null || legal.max_raise_to == null) return [];
  const potAfterCall = pot + legal.call;
  const base = myBet + legal.call;
  const raw: [string, number][] = [
    ["Min", legal.min_raise_to],
    ["½ pot", base + potAfterCall / 2],
    ["¾ pot", base + (potAfterCall * 3) / 4],
    ["Pot", base + potAfterCall],
    ["All in", legal.max_raise_to],
  ];
  const seen = new Set<number>();
  const out: { label: string; to: number }[] = [];
  for (const [label, v] of raw) {
    const to = clampRaise(v, legal);
    if (seen.has(to)) continue;
    seen.add(to);
    out.push({ label, to });
  }
  return out;
}

/** The label on the bet/raise button. */
export function raiseLabel(legal: Legal, to: number): string {
  if (legal.max_raise_to != null && to >= legal.max_raise_to) return `All in ${to}`;
  return `${legal.bet ? "Bet" : "Raise to"} ${to}`;
}
