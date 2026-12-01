/** Seat positions around the oval table, in % of the table box. You sit at the bottom; others go clockwise. */
export function seatPositions(maxSeats: number, mySeat: number | null): Record<number, { x: number; y: number }> {
  const out: Record<number, { x: number; y: number }> = {};
  const shift = mySeat ?? 0;
  for (let s = 0; s < maxSeats; s++) {
    const i = (s - shift + maxSeats) % maxSeats;
    const a = Math.PI / 2 + (i * 2 * Math.PI) / maxSeats;
    out[s] = { x: 50 + 46 * Math.cos(a), y: 50 + 43 * Math.sin(a) };
  }
  return out;
}

/** Card file for "Ah" etc. (Kenney Boardgame Pack faces; null = our card back). */
export function cardUrl(card: string | null | undefined): string {
  return card && /^[2-9TJQKA][cdhs]$/.test(card) ? `/cards/${card}.png` : "";
}

export function formatChips(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(n % 1_000_000 ? 2 : 0)}M`;
  if (n >= 10_000) return `${+(n / 1000).toFixed(n % 1000 ? 1 : 0)}k`;
  return String(n);
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Which chip images make up a bet (brand-ish denominations). */
export function chipStack(amount: number): string[] {
  const denoms: [number, string][] = [[1000, "chipBlackWhite"], [100, "chipRedWhite"], [25, "chipGreenWhite"],
    [5, "chipBlueWhite"], [1, "chipWhite"]];
  const out: string[] = [];
  let left = amount;
  for (const [v, img] of denoms) {
    while (left >= v && out.length < 8) {
      out.push(img);
      left -= v;
    }
  }
  return out;
}
