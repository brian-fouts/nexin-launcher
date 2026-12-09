// Castle Squabble's units as monsters from the art package (owner: "castle fight needs real towers and real
// monsters"). Which character each unit is, and the small sums for the 3D layer (castleUnits.ts), kept free of WebGL.
import type { RosterEntry } from "../td/render/horde";
import { WAGON_FILE, WAGON_HEIGHT } from "./catapultWagonLogic";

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
  raider: { model: "goblin", name: "Goblin Raider", gait: "run", height: 62, weapon: { kind: "dagger", metres: 1.3 } },
  // the fliers (Menagerie dragons): fly above the field, wings beating at a steady rate. Owner 2026-12-09: "the dragons
  // are quite big compared to everything else" (were 95 / 85: the wings made them read twice a grunt's size)
  drake: { model: "fire-dragon", name: "Fire Dragon", gait: "fly", height: 60, attack: "fly", rate: 1, altitude: 70 },
  // the Harpy (owner 2026-12-10: "harpy would be my preference"; replaced the Gargoyle that replaced the Frost Dragon):
  // caffeinepainter's Weekly 37 Harpy (CC-BY) rigged on Mixamo: hovers ("fly"), claw swipe ("attack"), hit, falls dead.
  // Body untinted, the wing feathers take the owner's colour; a little shorter than an orc grunt
  wyrm: { model: "harpy", name: "Harpy", gait: "fly", height: 76, attack: "attack", rate: 1, altitude: 80, paint: "^paint" },
};

/** Units that are vehicles (rigid kit models animated in code, not Horde characters). */
export const VEHICLES = new Set(["catapult"]);

/** Game units drawn around the field (a monster at the top edge stands up out of it). */
export const PAD = 80;
/** The tilted camera's distance from the field's centre: well past its half-depth. */
export const CAMERA_DIST = 4000;

/** Where a unit faces: the way it moved since last frame; standing still (fighting) it keeps facing the same way.
 *  A new unit faces the enemy castle (team 0 marches east, +x). Radians, 0 = +x, in the field's x/y. */
export function headingFrom(prev: { x: number; y: number; heading: number } | undefined, x: number, y: number, team: number): number {
  if (!prev) return team === 0 ? 0 : Math.PI;
  const dx = x - prev.x, dy = y - prev.y;
  return Math.hypot(dx, dy) < 0.05 ? prev.heading : Math.atan2(dy, dx);
}
