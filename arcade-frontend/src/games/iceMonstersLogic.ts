// The ice games' monsters as real beasts (owner: no placeholder monsters; ice monsters first): which creature each
// server enemy kind becomes, and where it stands on the 3D board. Pure (tested); iceMonsters.ts builds them.
import { toMetres } from "./iceBoardLogic";
import type { RosterEntry } from "../td/render/horde";

/** Goblins, trolls and centaurs are the art package's characters (owner: real monsters; and "nothing invisible should
 *  kill a person"): heights in metres before the board's BEAST_SCALE. */
export const ICE_ROSTER: Record<string, RosterEntry> = {
  pack: { model: "goblin", name: "Goblin", gait: "run", height: 1.25, weapon: { kind: "dagger", metres: 1.3 } },
  guard: { model: "troll", name: "Troll", gait: "walk", height: 2.1 },
  charge: { model: "centaur", name: "Centaur", gait: "run", height: 1.8 },
  // the players (owner: "ice shenanigans doesn't have a character model for the player. its just a circle"): the same
  // four Menagerie heroes as Shroom World, by colour slot
  hero0: { model: "swordsman", name: "Paladin", gait: "run", height: 2.1 },
  hero1: { model: "knight", name: "Knight", gait: "run", height: 2.15 },
  hero2: { model: "pirate", name: "Gunslinger", gait: "run", height: 2.1 },
  hero3: { model: "ganfaul", name: "Wizard", gait: "run", height: 2.2 },
};

/** The hero kind (an ICE_ROSTER key) a player in colour slot `c` is drawn as. */
export const heroKind = (c: number): string => `hero${((c % 4) + 4) % 4}`;

/** Every living player as their hero, in metres, facing their server heading `a` (radians in the x/y plane). */
export function placeHeroes(pl: { id: string | number; al: boolean; c: number; x: number; y: number; a?: number; ice?: boolean }[]): Placed[] {
  return pl.filter((p) => p.al).map((p) => {
    const [x, z] = toMetres(p.x, p.y);
    return { id: `p:${p.id}`, kind: heroKind(p.c), x, z, polar: false, hero: true, ice: !!p.ice,
      ...(p.a === undefined ? {} : { face: Math.atan2(Math.cos(p.a), Math.sin(p.a)) }) };
  });
}

/** Below this ground speed (m/s) a hero is standing, not running. */
export const HERO_STILL_SPEED = 0.3;

/**
 * Does a hero stand in its idle pose instead of running? Owner: no running in place on snow, and on ice they slide
 * without their legs moving. So: idle when (nearly) stopped, and always while on ice.
 */
export const heroStill = (speedMetres: number, onIce: boolean): boolean => onIce || speedMetres < HERO_STILL_SPEED;

/** The character for a server enemy kind, if it's one of the art package's (else a Menagerie beast, beastFor). */
export const characterFor = (kind: string): RosterEntry | null => ICE_ROSTER[kind] ?? null;

/** `scale`: size relative to the species' own (trolls are big). */
export type Beast = { species: "wolf" | "bear" | "rat"; variant: string; polar?: boolean; seed: number; scale?: number };

const POLAR: Beast = { species: "bear", variant: "grizzly", polar: true, seed: 2 };

/**
 * The Menagerie's ice monsters: patrols are Arctic wolves in the ice maze and polar bears in Polar Pickup (`polar`),
 * chasers polar bears; spinners are snowballs on a chain.
 */
export function beastFor(kind: string, polar = false): Beast | "snowball" | null {
  if (kind === "patrol") return polar ? POLAR : { species: "wolf", variant: "pale", seed: 1 };
  if (kind === "chase") return POLAR;
  if (kind === "spin") return "snowball";
  // goblins, trolls and centaurs are characters (ICE_ROSTER); these beasts stand in only if their models can't load
  if (kind === "pack") return { species: "rat", variant: "wild", seed: 5, scale: 1.6 }; // goblin pack: small and quick
  if (kind === "guard") return { species: "bear", variant: "grizzly", seed: 6, scale: 1.35 }; // troll: big, lunges
  if (kind === "charge") return { species: "wolf", variant: "black", seed: 7, scale: 1.2 }; // centaur: a long gallop
  return null;
}

/** `lift`: metres the ice under it is raised by ripples (it rides the wave). */
export type Placed = { id: string; kind: string; x: number; z: number; polar: boolean; lift?: number;
  /** a player's hero (stands idle when stopped), and whether it's on ice (slides, legs still) */
  hero?: boolean; ice?: boolean;
  /** Which way it faces (heading, 0 = +z), when the server says (patrols: already facing back while paused at an end). */
  face?: number };

/** One entry per monster in a snapshot's enemy list ({k, p: [[x, y]...]}), ids stable by order, in metres. */
export function placeMonsters(en: { k: string; p: [number, number][]; f?: number[] }[], polar = false): Placed[] {
  const out: Placed[] = [];
  en.forEach((e, i) => e.p.forEach(([x, y], j) => {
    const [mx, mz] = toMetres(x, y);
    const f = e.f?.[j];
    // the server's facing is an angle in its x/y plane; metres keep x and put y on z, and a heading is atan2(x, z)
    out.push({ id: `${i}.${j}`, kind: e.k, x: mx, z: mz, polar, ...(f === undefined ? {} : { face: Math.atan2(Math.cos(f), Math.sin(f)) }) });
  }));
  return out;
}

/** Heading (radians, 0 faces +z) from the last move; keeps the old heading when standing still. */
export function headingFrom(dx: number, dz: number, prev: number): number {
  return Math.hypot(dx, dz) < 1e-3 ? prev : Math.atan2(dx, dz);
}

/** Monsters are drawn bigger than life so they read from straight above (a tile is 2 m; a wolf ~1.3 m long). */
export const BEAST_SCALE = 1.8;

/** Owner: a pacing wolf turns around in at most ~5 frames. Turning speed: half a turn in 5 frames at 60 fps. */
export const SPIN_RATE = Math.PI / (5 / 60);
/** Past this (radians) from where it should face, a monster spins on the spot instead of steering round. */
export const SPIN_FROM = 0.35;

/** The heading `dt` seconds into a spin from `h` toward `want` (the short way round), at SPIN_RATE. */
export function spinToward(h: number, want: number, dt: number): number {
  const d = Math.atan2(Math.sin(want - h), Math.cos(want - h));
  const step = SPIN_RATE * dt;
  return Math.abs(d) <= step + 1e-9 ? want : h + Math.sign(d) * step;
}
