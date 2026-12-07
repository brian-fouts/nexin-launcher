// The ice games' monsters as real beasts (owner: no placeholder monsters; ice monsters first): which creature each
// server enemy kind becomes, and where it stands on the 3D board. Pure (tested); iceMonsters.ts builds them.
import { toMetres } from "./iceBoardLogic";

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
  // goblins, trolls and centaurs (owner): their own models need the owner's Sketchfab/Mixamo tokens; until then each is
  // the Menagerie beast nearest its behaviour (docs/arcade/ice-escape-design.md)
  if (kind === "pack") return { species: "rat", variant: "wild", seed: 5, scale: 1.6 }; // goblin pack: small and quick
  if (kind === "guard") return { species: "bear", variant: "grizzly", seed: 6, scale: 1.35 }; // troll: big, lunges
  if (kind === "charge") return { species: "wolf", variant: "black", seed: 7, scale: 1.2 }; // centaur: a long gallop
  return null;
}

/** `lift`: metres the ice under it is raised by ripples (it rides the wave). */
export type Placed = { id: string; kind: string; x: number; z: number; polar: boolean; lift?: number };

/** One entry per monster in a snapshot's enemy list ({k, p: [[x, y]...]}), ids stable by order, in metres. */
export function placeMonsters(en: { k: string; p: [number, number][] }[], polar = false): Placed[] {
  const out: Placed[] = [];
  en.forEach((e, i) => e.p.forEach(([x, y], j) => {
    const [mx, mz] = toMetres(x, y);
    out.push({ id: `${i}.${j}`, kind: e.k, x: mx, z: mz, polar });
  }));
  return out;
}

/** Heading (radians, 0 faces +z) from the last move; keeps the old heading when standing still. */
export function headingFrom(dx: number, dz: number, prev: number): number {
  return Math.hypot(dx, dz) < 1e-3 ? prev : Math.atan2(dx, dz);
}

/** Monsters are drawn bigger than life so they read from straight above (a tile is 2 m; a wolf ~1.3 m long). */
export const BEAST_SCALE = 1.8;
