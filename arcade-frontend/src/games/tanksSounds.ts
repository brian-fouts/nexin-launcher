// Nexin Tanks' sounds: recordings this repo already has (public/sfx/CREDITS.txt). They load only for this game. One moment
// plays one file. No engine yet: nothing stands in for a recording of one.
export const TANKS_SOUNDS = {
  cannon: { clip: "neb_cannon", vol: 0.5, gap: 0.06 },
  hit: { clip: "neb_hit1|neb_hit2", vol: 0.5, gap: 0.06 },
  stone: { clip: "neb_blast_missile", vol: 0.26, gap: 0.08 },
  ground: { clip: "neb_blast_missile", vol: 0.18, gap: 0.08 },
  laser: { clip: "neb_rail", vol: 0.4, gap: 0.06 },
  turret: { clip: "turret", vol: 0.4, gap: 0.06 },
  built: { clip: "ff_build", vol: 0.6, gap: 0.2 },
  placed: { clip: "ff_build", vol: 0.35, gap: 0.1 },
  rocket: { clip: "neb_launch", vol: 0.45, gap: 0.06 },
  city: { clip: "neb_big_down", vol: 0.8, gap: 1 },
  explosion: { clip: "neb_blast_remote", vol: 0.8, gap: 0.1 },
} as const;
export const TANKS_CLIPS: readonly string[] = [...new Set(Object.values(TANKS_SOUNDS).flatMap((s) => s.clip.split("|")))].filter((k) => k !== "turret"); // that one is loaded for every game
