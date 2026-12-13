// Skimmer Skirmish: the artist's ships in the game (docs/art/skimmer-skirmish.md step 9). Plugs skimmerArt/atlas.ts's
// drawShip into the skimmerShip.ts seam with setShipArt(). The seam carries no aim, so nothing here can show where a
// ship aims. The ship atlas is built on the first ship drawn (teams 0 red and 1 green; any other team rebuilds it once
// with all four); if it can't be built (no canvas, e.g. in tests) the interim ship stays.
import { buildShipAtlas, drawShip as drawArtShip, newPose, type Atlas, type Cam, type PlatformArt } from "./skimmerArt/atlas";
import { setShipArt, type ShipArt, type ShipState } from "./skimmerShip";

const SHIELD_LEFT = 2; // the seam says only "shielded": show the full bubble, no end blink
/** How long a muzzle flash shows (s): frame 0, then frame 1. */
export const MUZZLE_S = 0.1;
let extraFx: Atlas | undefined, extraPlat: PlatformArt | undefined;
/** The game's FX atlas (hit sparks) and platform art (the carried flag token), once built. */
export function setShipExtras(fx?: Atlas, plat?: PlatformArt) { extraFx = fx; extraPlat = plat; }

/** A ShipArt drawing skimmerArt's ships; `build` makes the atlas (tests pass a stub). */
export function makeShipArt(build: (teams: number[]) => Atlas = buildShipAtlas): ShipArt {
  let atlas: Atlas | null = null, teams = 2, failed = false;
  const pose = newPose(), cam: Cam = { k: 1, ox: 0, oy: 0 };
  return (g, s) => {
    if (failed) return;
    if (!atlas || s.team >= teams) {
      try { teams = s.team >= 2 ? 4 : 2; atlas = build(teams === 4 ? [0, 1, 2, 3] : [0, 1]); }
      catch { failed = true; setShipArt(null); return; }
    }
    poseOf(s, pose);
    // the game's context is already in world units (scale + translate): read it once per ship
    const m = g.getTransform();
    cam.k = m.a; cam.ox = m.e; cam.oy = m.f;
    drawArtShip(g, atlas, pose, cam, extraFx, extraPlat);
    g.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
  };
}

/** The seam's ShipState as the art's pose (pure: tested). */
export function poseOf(s: ShipState, p = newPose()) {
  p.team = s.team; p.x = s.x; p.y = s.y; p.t = s.now / 1000; p.phase = 0;
  // thruster on/off with the velocity (no fade: V2)
  p.move = s.vx || s.vy ? Math.atan2(s.vy ?? 0, s.vx ?? 0) : NaN;
  const fa = s.fireAge ?? 99;
  p.fire = fa < 0 || fa >= MUZZLE_S ? -1 : fa < MUZZLE_S / 2 ? 0 : 1;
  p.aim = p.fire >= 0 ? s.fireDir ?? 0 : 0; // only while the flash shows: never an aim cue
  p.shield = s.shield ? SHIELD_LEFT : 0;
  p.hitAge = s.hitAge ?? 99; p.hitDir = s.hitDir ?? 0; p.hitTeam = s.hitTeam ?? 0;
  p.hp = s.hpMax > 0 ? (s.hp / s.hpMax) * 100 : 100;
  p.carry = s.carrying ? (s.team === 0 ? 1 : 0) : -1; // the enemy's flag (two teams)
  p.pen = s.pen; p.shadow = true;
  return p;
}

/** Called once by the game: from now on every ship is the artist's. */
export function installShipArt() { setShipArt(makeShipArt()); }
