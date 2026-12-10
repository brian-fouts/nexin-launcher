// Castle Squabble's command bar: which building tiles, in what order, on which key (DOM-free so it is tested).

/** The 13 buildings of the roster, one tile each (brief "The Troll returns", owner 2026-12-10: the Troll Quarry is a
 *  13th tile, in the melee group after the Minotaur Pen; the Rescue Strike is the 14th). */
export const ORDER = ["barracks", "range", "archery", "kennel", "stable", "quarry", "mage", "workshop", "roost", "aerie", "tower", "shrine", "bank"];

/** Each building's key. Existing keys never move; the Troll Quarry is T (arrows, R, C and Esc are taken). */
export const HOTKEYS: Record<string, string> = {
  barracks: "1", range: "2", archery: "3", kennel: "4", stable: "5", mage: "6", workshop: "7", roost: "8", aerie: "9",
  tower: "0", shrine: "-", bank: "=", quarry: "T",
};

/** The hint's key list. */
export const PICK_KEYS = "1-9, 0, -, =, T";

/** The building a key picks (letters either case), or null. */
export function kindForKey(key: string): string | null {
  const k = key.length === 1 ? key.toUpperCase() : key;
  return ORDER.find((b) => HOTKEYS[b] === k) ?? null;
}
