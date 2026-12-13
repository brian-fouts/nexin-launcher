// Skimmer Skirmish: the artist's ships in the game (docs/art/skimmer-skirmish.md step 9). Plugs skimmerArt/atlas.ts's
// drawShip into the skimmerShip.ts seam with setShipArt(). The seam carries no aim, so nothing here can show where a
// ship aims. The ship atlas is built on the first ship drawn (teams 0 red and 1 green; any other team rebuilds it once
// with all four); if it can't be built (no canvas, e.g. in tests) the interim ship stays.
import { buildShipAtlas, drawShip as drawArtShip, newPose, type Atlas, type Cam } from "./skimmerArt/atlas";
import { setShipArt, type ShipArt, type ShipState } from "./skimmerShip";

const SHIELD_LEFT = 2; // the seam says only "shielded": show the full bubble, no end blink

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
    drawArtShip(g, atlas, pose, cam);
    g.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
  };
}

/** The seam's ShipState as the art's pose (pure: tested). */
export function poseOf(s: ShipState, p = newPose()) {
  p.team = s.team; p.x = s.x; p.y = s.y; p.t = s.now / 1000; p.phase = 0;
  p.move = NaN; // the seam has no move direction yet: no thruster flame
  p.fire = -1; p.shield = s.shield ? SHIELD_LEFT : 0; p.hitAge = 99;
  p.hp = s.hpMax > 0 ? (s.hp / s.hpMax) * 100 : 100;
  p.carry = s.carrying ? (s.team === 0 ? 1 : 0) : -1; // the enemy's flag (two teams)
  p.pen = s.pen; p.shadow = true;
  return p;
}

/** Called once by the game: from now on every ship is the artist's. */
export function installShipArt() { setShipArt(makeShipArt()); }
