// Nexin Nebula's Release 1 sounds (docs/art/nexin-nebula.md "Sounds"; built by tools/sfx/nebula_set.py). They load only
// for this game: loadClips(NEBULA_CLIPS) once the page is unlocked. One moment plays one file.

/** What the game plays: `clip` goes to play() ("a|b" picks a take), at volume `vol`, never twice within `gap` s. */
export const NEBULA_SOUNDS = {
  shot: { clip: "neb_shot1|neb_shot2|neb_shot3", vol: 0.32, gap: 0.06 },
  armGun: { clip: "neb_gun", vol: 0.45, gap: 0.08 },
  hit: { clip: "neb_hit1|neb_hit2", vol: 0.35, gap: 0.08 },
  shipDown: { clip: "neb_ship_down", vol: 0.7, gap: 0.12 },
  armBreak: { clip: "neb_arm_break", vol: 0.75, gap: 0.2 },
  orbDown: { clip: "neb_orb_down", vol: 0.9, gap: 1 },
  capture: { clip: "neb_capture", vol: 0.7, gap: 1 },
  launch: { clip: "neb_launch", vol: 0.55, gap: 0.5 },
  start: { clip: "neb_start", vol: 0.6, gap: 1 },
} as const;

export const NEBULA_CLIPS: readonly string[] = Object.values(NEBULA_SOUNDS).flatMap((s) => s.clip.split("|"));
