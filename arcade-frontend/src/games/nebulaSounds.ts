// Nexin Nebula's sounds (docs/art/nexin-nebula.md "Sounds"; built by tools/sfx/nebula_set.py). They load only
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
  needle: { clip: "neb_needle1|neb_needle2", vol: 0.3, gap: 0.06 },
  buy: { clip: "neb_buy", vol: 0.55, gap: 0.2 },
  dock: { clip: "neb_dock", vol: 0.5, gap: 1 },
  gold: { clip: "neb_gold", vol: 0.5, gap: 0.3 },
  // the Dreadnought: its two guns, their blasts (one file a moment: the blast covers the hit), and its own end.
  // Named by the server's ids: a gun, blast_<gun>, down_<hull>
  siege: { clip: "neb_siege", vol: 0.6, gap: 0.1 },
  shock: { clip: "neb_shock", vol: 0.62, gap: 0.1 },
  blast_siege: { clip: "neb_blast_siege", vol: 0.6, gap: 0.1 },
  blast_shock: { clip: "neb_blast_shock", vol: 0.66, gap: 0.1 },
  down_dreadnought: { clip: "neb_big_down", vol: 0.78, gap: 0.15 },
  // the Gunship: its plasma cannon, the charge swelling in the other gun (it lasts the 1.2 s a charge takes: stop it if the
  // shot goes early) and that shot, and their splashes. It ends like the Dreadnought does
  plasma: { clip: "neb_plasma", vol: 0.5, gap: 0.1 },
  charge: { clip: "neb_charge", vol: 0.42, gap: 0.3 },
  charged: { clip: "neb_charged", vol: 0.6, gap: 0.1 },
  blast_plasma: { clip: "neb_blast_plasma", vol: 0.5, gap: 0.1 },
  blast_charged: { clip: "neb_blast_charged", vol: 0.62, gap: 0.1 },
  down_gunship: { clip: "neb_big_down", vol: 0.68, gap: 0.15 },
  // the Fighter: its cannon; the railgun's hum swelling for the 1 s a charge takes (stop it if the shot goes early), its shot.
  // It ends as the Scout does. The Missile frigate: both launches and both blasts; it ends as the big hulls do
  cannon: { clip: "neb_cannon", vol: 0.45, gap: 0.08 },
  charge_rail: { clip: "neb_rail_charge", vol: 0.42, gap: 0.3 },
  rail: { clip: "neb_rail", vol: 0.6, gap: 0.1 },
  missile: { clip: "neb_missile", vol: 0.48, gap: 0.1 },
  remote: { clip: "neb_remote", vol: 0.54, gap: 0.1 },
  blast_missile: { clip: "neb_blast_missile", vol: 0.56, gap: 0.1 },
  blast_remote: { clip: "neb_blast_remote", vol: 0.66, gap: 0.1 },
  down_frigate: { clip: "neb_big_down", vol: 0.7, gap: 0.15 },
  start: { clip: "neb_start", vol: 0.6, gap: 1 },
} as const;

/** Sounds that run on while something lasts: your repair bot welding, your engine far below everything else, and a beam while
 *  it burns, by its gun's id (the focusing one: from half its volume cold to all of it hot). */
export const NEBULA_LOOPS = { laser: { clip: "neb_laser", vol: 0.26 }, focus: { clip: "neb_focus", vol: 0.34 }, weld: { clip: "neb_weld", vol: 0.16 }, engine: { clip: "neb_engine", vol: 0.07 } } as const;

export const NEBULA_CLIPS: readonly string[] = [...new Set([...Object.values(NEBULA_LOOPS).map((s) => s.clip), ...Object.values(NEBULA_SOUNDS).flatMap((s) => s.clip.split("|"))])];
