// Skimmer Skirmish: the artist's ships in the game (docs/art/skimmer-skirmish.md step 9). Plugs skimmerArt/atlas.ts's
// drawShip into the skimmerShip.ts seam with setShipArt(). The seam carries no aim, so nothing here can show where a
// ship aims. The ship atlas is generated in the art worker when the first ship is drawn (teams 0 red and 1 green; any
// other team builds all four once); the interim ship draws until it is ready, and stays if it can't be built.
import { buildShipAtlasAsync, drawShip as drawArtShip, hpFromHullLevel, newPose, type Atlas, type Cam, type PlatformArt } from "./skimmerArt/atlas";
import { interimShip, setShipArt, type ShipArt, type ShipState } from "./skimmerShip";

const SHIELD_LEFT = 2; // the seam says only "shielded": show the full bubble, no end blink
/** How long a muzzle flash shows (s): frame 0, then frame 1. */
export const MUZZLE_S = 0.1;
let extraFx: Atlas | undefined, extraPlat: PlatformArt | undefined, extraPower: Atlas | undefined;
/** The game's FX atlas (hit sparks), platform art (the carried flag token) and, in a room with power-ups, the power-up
 *  atlas (PowerArt.atlas: armor plates, dark hulls), once built. */
export function setShipExtras(fx?: Atlas, plat?: PlatformArt, power?: Atlas) { extraFx = fx; extraPlat = plat; extraPower = power; }

/** A ShipArt drawing skimmerArt's ships; `build` makes the atlas (tests pass a stub). */
export function makeShipArt(build: (teams: number[]) => Promise<Atlas> = buildShipAtlasAsync): ShipArt {
  let atlas: Atlas | null = null, teams = 0, failed = false;
  const pose = newPose(), cam: Cam = { k: 1, ox: 0, oy: 0 };
  const start = (n: number) => {
    teams = n;
    build(n === 4 ? [0, 1, 2, 3] : [0, 1]).then((a) => { if (teams === n) atlas = a; }, () => { failed = true; setShipArt(null); });
  };
  return (g, s) => {
    if (failed) { interimShip(g, s); return; }
    const need = s.team >= 2 ? 4 : 2;
    if (need > teams) start(need);
    if (!atlas || !atlas.frames[(s.team === 0 ? "red" : s.team === 1 ? "green" : s.team === 2 ? "blue" : "yellow") + ".hull"]) { interimShip(g, s); return; }
    poseOf(s, pose);
    // the game's context is already in world units (scale + translate): read it once per ship
    const m = g.getTransform();
    cam.k = m.a; cam.ox = m.e; cam.oy = m.f;
    drawArtShip(g, atlas, pose, cam, extraFx, extraPlat, extraPower);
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
  p.hp = hpFromHullLevel(s.level); // the artist's hull look for the server's 0-4 level
  p.carry = !s.carrying ? -1 : s.carry != null && s.carry >= 0 ? s.carry : s.team === 0 ? 1 : 0; // its flag (3-4 teams), else the enemy's
  p.pen = s.pen; p.shadow = true;
  p.armor = !!s.armor; p.disabled = !!s.disabled; p.armorOff = s.armorOff ?? 99;
  return p;
}

/** Called once by the game: from now on every ship is the artist's. */
export function installShipArt() { setShipArt(makeShipArt()); }
