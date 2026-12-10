// Castle Squabble's command bar: which building tiles, in what order, on which key (DOM-free so it is tested).

/** The 13 buildings of the roster, one tile each (brief "The Troll returns", owner 2026-12-10: the Troll Quarry is a
 *  13th tile, in the melee group after the Minotaur Pen; the Rescue Strike is the 14th). */
export const ORDER = ["barracks", "range", "archery", "kennel", "stable", "quarry", "mage", "workshop", "roost", "aerie", "tower", "shrine", "bank"];

/** Each building's key. Existing keys never move; the Troll Quarry is T (arrows, R, C and Esc are taken). */
export const HOTKEYS: Record<string, string> = {
  barracks: "1", range: "2", archery: "3", kennel: "4", stable: "5", mage: "6", workshop: "7", roost: "8", aerie: "9",
  tower: "0", shrine: "-", bank: "=", quarry: "T",
};

/** The number row's order; any other key (letters) follows it, alphabetically. */
const ROW = "1234567890-=";
/** The hint's key list, built from HOTKEYS: number-row keys in row order, a run of 3+ digits collapsed ("1-9"), then
 *  letters. Shared by the in-game hint and the lobby's How to Play (info.ts), so a new key shows in both. */
export function pickKeys(keys: string[] = Object.values(HOTKEYS)): string {
  const rank = (k: string) => (ROW.includes(k) ? ROW.indexOf(k) : ROW.length + k.charCodeAt(0));
  const sorted = [...new Set(keys)].sort((a, b) => rank(a) - rank(b));
  const digit = (k: string) => k >= "1" && k <= "9";
  const out: string[] = [];
  for (let i = 0; i < sorted.length;) {
    let j = i;
    while (j + 1 < sorted.length && digit(sorted[i]) && digit(sorted[j + 1]) && +sorted[j + 1] === +sorted[j] + 1) j++;
    if (j - i >= 2) out.push(`${sorted[i]}-${sorted[j]}`);
    else out.push(...sorted.slice(i, j + 1));
    i = j + 1;
  }
  return out.join(", ");
}
export const PICK_KEYS = pickKeys();

/** The building a key picks (letters either case), or null. */
export function kindForKey(key: string): string | null {
  const k = key.length === 1 ? key.toUpperCase() : key;
  return ORDER.find((b) => HOTKEYS[b] === k) ?? null;
}
