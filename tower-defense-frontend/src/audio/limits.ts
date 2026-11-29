// Pure rules for when sounds may play (kept apart from Web Audio so they can be tested).

/** Per-sound limits so dozens of towers firing at once stay readable instead of becoming noise. */
export const SOUND_LIMITS: Record<string, { gap: number; voices: number }> = {
  gun: { gap: 0.07, voices: 3 },
  cannon: { gap: 0.12, voices: 3 },
  boom: { gap: 0.1, voices: 3 },
  rocket: { gap: 0.15, voices: 3 },
  ice: { gap: 0.12, voices: 3 },
  frost: { gap: 0.15, voices: 2 },
  shatter: { gap: 0.08, voices: 3 },
  slime: { gap: 0.12, voices: 3 },
  plague: { gap: 0.18, voices: 2 },
  oil: { gap: 0.25, voices: 2 },
  zap: { gap: 0.12, voices: 2 },
  scream: { gap: 0.22, voices: 3 },
  die: { gap: 0.06, voices: 3 },
  build: { gap: 0.3, voices: 2 },
  blaze: { gap: 0.4, voices: 2 },
  tick: { gap: 0.5, voices: 1 },
  trumpet: { gap: 2, voices: 1 },
};

export class Limiter {
  private last = new Map<string, number>();
  private playing = new Map<string, number[]>();

  /** May `kind` start now (seconds)? `length` is how long it will sound. Records it if so. */
  allow(kind: string, now: number, length: number): boolean {
    const lim = SOUND_LIMITS[kind] ?? { gap: 0.1, voices: 2 };
    if (now - (this.last.get(kind) ?? -Infinity) < lim.gap) return false;
    const ends = (this.playing.get(kind) ?? []).filter((t) => t > now);
    if (ends.length >= lim.voices) return false;
    ends.push(now + length);
    this.playing.set(kind, ends);
    this.last.set(kind, now);
    return true;
  }
}

/** Countdown ticks: the second (3, 2 or 1) whose tick is due between two countdown readings, else null. */
export function tickDue(prev: number | null, now: number | null): number | null {
  if (prev === null || now === null || now >= prev) return null;
  const s = Math.ceil(now);
  return s >= 1 && s <= 3 && Math.ceil(prev) !== s ? s : null;
}

/** Which sound a tower's projectile launch makes. */
export const LAUNCH_SOUND: Record<string, string> = {
  cannon: "cannon",
  rocket: "rocket",
  ice: "ice",
  slime: "slime",
  plague: "plague",
  oil: "oil",
};

/** Continuous sounds grow only a little with more towers: 1 tower = 1, 4 towers ≈ 1.6, capped at 2. */
export function loopLevel(count: number): number {
  return count <= 0 ? 0 : Math.min(2, 1 + Math.log2(count) * 0.3);
}

// ------------------------------------------------------------------------------------------- key
/** Every tonal sound is tuned to C major (owner) so a busy wave sounds like it belongs together. */
const SEMI: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Frequency of a C-major note such as "C4" or "G2" (A4 = 440). Sharps/flats aren't in the key, so not accepted. */
export function note(name: string): number {
  const m = /^([A-G])(-?\d)$/.exec(name);
  if (!m) throw new Error(`Not a C-major note: ${name}`);
  const midi = 12 * (Number(m[2]) + 1) + SEMI[m[1]];
  return 440 * 2 ** ((midi - 69) / 12);
}

/** C-major pentatonic (C D E G A): any of these sound fine together, used for sounds that vary in pitch. */
export const PENTATONIC = ["C", "D", "E", "G", "A"];

/** A random pentatonic note between two octaves (inclusive of `lo`, exclusive of `hi`). */
export function randomNote(lo: number, hi: number, rand = Math.random): number {
  const names: string[] = [];
  for (let o = lo; o < hi; o++) for (const n of PENTATONIC) names.push(`${n}${o}`);
  return note(names[Math.floor(rand() * names.length)]);
}

/** Is f (Hz) a note of C major (within a few cents)? */
export function inCMajor(f: number): boolean {
  const midi = 69 + 12 * Math.log2(f / 440);
  const r = Math.round(midi);
  return Math.abs(midi - r) < 0.05 && [0, 2, 4, 5, 7, 9, 11].includes(((r % 12) + 12) % 12);
}
