// Castle Squabble's units as monsters from the art package (owner: "castle fight needs real towers and real
// monsters"). Which character each unit is, and the small sums for the 3D layer (castleUnits.ts), kept free of WebGL.
import type { RosterEntry } from "../td/render/horde";
import { WAGON_FILE, WAGON_HEIGHT } from "./catapultWagonLogic";

/** The troll's "attack" (Smash) clip, seconds (its game LOD). */
export const TROLL_SMASH_S = 2.67;

/** Unit key (the game's) -> character. Heights are in game units (a build cell is 60; drawn big enough
 *  to read on a 2000-unit-wide field). */
export const CASTLE_ROSTER: Record<string, RosterEntry> = {
  footman: { model: "warrok", name: "Orc Grunt", gait: "walk", height: 80, weapon: { kind: "axe", metres: 2 } },
  archer: { model: "centaur", name: "Centaur", gait: "run", height: 88 }, // melee: gallops in and kicks
  knight: { model: "minotaur", name: "Minotaur", gait: "run", height: 92 },
  // the shaman is the Menagerie's Nightshade with his skull staff (owner: the tinted goblins "are pink")
  wizard: { model: "nightshade", name: "Dark Shaman", gait: "walk", height: 84, attack: "attack" },
  // the archers behind the front line (brief "Roster", owner 2026-12-10): the Menagerie's Erika the archer (Mixamo; her
  // game LOD has walk, shoot, hit and die clips); a head shorter than an orc grunt
  bowman: { model: "archer", name: "Archer", gait: "walk", height: 72, attack: "shoot" },
  // the Catapult Wagon (owner 2026-12-10): a vehicle, the Kenney Castle Kit siege-catapult moved in code (catapultWagon.ts)
  catapult: { model: WAGON_FILE, name: "Catapult Wagon", gait: "walk", height: WAGON_HEIGHT },
  // the Troll returns (brief "The Troll returns", owner 2026-12-10: "the troll looks really good"): the Menagerie's troll
  // (game LOD: walk, attack "Smash", hit, die), the biggest on the ground. One smash per hit: the 2.67 s clip plays at
  // the club's 1.6 s cooldown (castle.py), and the sweep through the crowd is drawn as an arc on the ground (castle.ts)
  troll: { model: "troll", name: "Troll", gait: "walk", height: 100, attackRate: TROLL_SMASH_S / 1.6 },
  raider: { model: "goblin", name: "Goblin Raider", gait: "run", height: 62, weapon: { kind: "dagger", metres: 1.3 } },
  // the fliers (Menagerie dragons): fly above the field, wings beating at a steady rate. Owner 2026-12-09: "the dragons
  // are quite big compared to everything else" (were 95 / 85: the wings made them read twice a grunt's size)
  drake: { model: "fire-dragon", name: "Fire Dragon", gait: "fly", height: 60, attack: "fly", rate: 1, altitude: 70 },
  // the Harpy (owner 2026-12-10: "harpy would be my preference"; replaced the Gargoyle that replaced the Frost Dragon):
  // caffeinepainter's Weekly 37 Harpy (CC-BY) rigged on Mixamo: hovers ("fly"), talon rake ("attack", made over the hover), hit, falls dead.
  // Body untinted, the wing feathers take the owner's colour; a little shorter than an orc grunt. One talon rake per
  // attack: the clip (airborne.ts) is the 1.2 s cooldown (castle.py wyrm cd), contact at 0.45 s; castle.py hits as the
  // fight starts and every cd after, so the clip starts 0.3 s in (the strike): contact lands as the 0.15 s fade-in ends
  wyrm: { model: "harpy", name: "Harpy", gait: "fly", height: 76, attack: "attack", rate: 1, altitude: 80, paint: "^paint", attackStart: 0.3 },
};

/** The Troll's club sweep (castle.py emits "swing" with the target x2/y2 and the splash r): an arc round the target, a
 *  half circle on the far side of it swept from one side to the other in the first half of the effect's life `p` (0..1).
 *  Angles in the field's x/y (canvas arc), radius `r` = the splash: everything inside it took the hit. */
export function sweepArc(x: number, y: number, x2: number, y2: number, r: number, p: number): { cx: number; cy: number; r: number; a0: number; a1: number } {
  const dir = Math.hypot(x2 - x, y2 - y) < 1e-6 ? 0 : Math.atan2(y2 - y, x2 - x);
  const a0 = dir - Math.PI / 2;
  return { cx: x2, cy: y2, r, a0, a1: a0 + Math.PI * Math.min(1, Math.max(0, p) * 2) };
}

/** How long a sweep's dust lasts (ms): short, a beat after the club lands. */
export const SWEEP_LIFE = 380;
/** The sweep's one stroke at life `p` (0..1): dark packed-earth dust, thick, so it reads over the grey road in a crowd
 *  (verifier 2026-12-10: the pale tan arc vanished there). One stroke per sweep, no second pass. */
export function sweepStyle(p: number): { color: string; width: number } {
  const q = Math.min(1, Math.max(0, p));
  return { color: `rgba(74,52,30,${(0.95 * (1 - q)).toFixed(3)})`, width: 14 - 4 * q };
}

/** Units that are vehicles (rigid kit models animated in code, not Horde characters). */
export const VEHICLES = new Set(["catapult"]);

/** Game units drawn around the field (a monster at the top edge stands up out of it). */
export const PAD = 80;
/** Units per team the server allows (castle.py UNIT_CAP): a kind's instance cap is twice it (both teams). */
export const UNIT_CAP = 200;
/** How far outside the rendered rect a unit still counts as on screen (its height and flight stand up out of it). */
export const CULL_PAD = PAD * 3;
/** The tilted camera's distance from the field's centre: well past its half-depth. */
export const CAMERA_DIST = 4000;

/** Where a unit faces: the way it moved since last frame; standing still (fighting) it keeps facing the same way.
 *  A new unit faces the enemy castle (team 0 marches east, +x). Radians, 0 = +x, in the field's x/y. */
export function headingFrom(prev: { x: number; y: number; heading: number } | undefined, x: number, y: number, team: number): number {
  if (!prev) return team === 0 ? 0 : Math.PI;
  const dx = x - prev.x, dy = y - prev.y;
  return Math.hypot(dx, dy) < 0.05 ? prev.heading : Math.atan2(dy, dx);
}
