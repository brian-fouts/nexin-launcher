// Client-side mirrors of server rules, used only for instant feedback (the server decides).
import { dist, distToPolyline } from "./geometry";
import type { GameConfig, GameMap, TowerRow } from "./protocol";

/** Same checks and messages as Game.placement_error in tower/sim.py (reach and gold last). */
export function placementError(
  map: GameMap, cfg: GameConfig, towers: TowerRow[], player: [number, number], gold: number,
  type: string, x: number, z: number,
): string | null {
  const t = cfg.towers[type];
  if (!t) return "Unknown tower.";
  const r = t.radius;
  const b = map.bounds;
  if (!(x >= b.minX + r && x <= b.maxX - r && z >= b.minZ + r && z <= b.maxZ - r)) return "That's off the map.";
  if (distToPolyline(x, z, map.path.points) < map.path.halfWidth + r) return "Towers can't go on the path.";
  if (distToPolyline(x, z, map.river.points) < map.river.halfWidth + r) return "Towers can't go in the water.";
  for (const [lx, lz, lr] of map.lakes) if (dist(x, z, lx, lz) < lr + r) return "Towers can't go in the water.";
  if (dist(x, z, map.castle.x, map.castle.z) < map.castle.r + r) return "Towers can't go on the castle.";
  if (dist(x, z, map.spawn.x, map.spawn.z) < 10 + r) return "Too close to the monster gate.";
  for (const [tx, tz, tr] of map.trees) if (dist(x, z, tx, tz) < tr + r) return "A tree is in the way.";
  for (const [rx, rz, rr] of map.rocks) if (dist(x, z, rx, rz) < rr + r) return "A rock is in the way.";
  for (const row of towers) {
    const other = cfg.towers[row[1]];
    if (dist(x, z, row[2], row[3]) < (other?.radius ?? r) + r) return "Towers can't overlap.";
  }
  if (dist(x, z, player[0], player[1]) > r + cfg.character.radius) return "Walk closer to build there.";
  if (gold < t.cost) return "Not enough gold.";
  return null;
}

export const WALK_CLOSER = "Walk closer to build there.";

/** What stops a build order: like placementError, but being too far is fine (the character walks there). */
export function buildBlocker(
  map: GameMap, cfg: GameConfig, towers: TowerRow[], player: [number, number], gold: number,
  type: string, x: number, z: number,
): string | null {
  const err = placementError(map, cfg, towers, player, gold, type, x, z);
  if (err !== WALK_CLOSER) return err;
  // Too far: still check the gold.
  return gold < (cfg.towers[type]?.cost ?? Infinity) ? "Not enough gold." : null;
}

/** Location-only problems (everything but gold): the build menu shows these for the spot. */
export function siteError(
  map: GameMap, cfg: GameConfig, towers: TowerRow[], player: [number, number], type: string, x: number, z: number,
): string | null {
  return placementError(map, cfg, towers, player, Number.MAX_SAFE_INTEGER, type, x, z);
}

/** WASD (and nothing else: arrows move the camera) to a direction on the ground. Screen up is north (-z). */
export function moveDirection(keys: Set<string>): [number, number] {
  let dx = 0;
  let dz = 0;
  if (keys.has("KeyW")) dz -= 1;
  if (keys.has("KeyS")) dz += 1;
  if (keys.has("KeyA")) dx -= 1;
  if (keys.has("KeyD")) dx += 1;
  const n = Math.hypot(dx, dz);
  return n === 0 ? [0, 0] : [dx / n, dz / n];
}

/** Arrow keys pan the camera. */
export function panDirection(keys: Set<string>): [number, number] {
  let dx = 0;
  let dz = 0;
  if (keys.has("ArrowUp")) dz -= 1;
  if (keys.has("ArrowDown")) dz += 1;
  if (keys.has("ArrowLeft")) dx -= 1;
  if (keys.has("ArrowRight")) dx += 1;
  return [dx, dz];
}

/** 125 -> "2:05"; 3725 -> "1:02:05". */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** 1234567 -> "1,234,567". */
export function formatNumber(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

/** Castle damage stage from lives left: 0 intact, 1 cracked (<=75%), 2 battered (<=50%), 3 burning (<=25%), 4 ruined. */
export function castleStage(lives: number, startingLives: number): number {
  if (lives <= 0) return 4;
  const f = lives / startingLives;
  if (f <= 0.25) return 3;
  if (f <= 0.5) return 2;
  if (f <= 0.75) return 1;
  return 0;
}

/** Visual size of a monster grows slowly with its health (level 1 = 1.0, capped). */
export function monsterScale(maxHp: number, baseHp: number): number {
  return Math.min(1.7, 1 + 0.07 * Math.log2(Math.max(1, maxHp / baseHp)));
}

type Upgrade = { costGrowth?: number; valuePerLevel?: number; rangePerLevel?: number };
const upgradeOf = (cfg: GameConfig) => ((cfg as GameConfig & { upgrade?: Upgrade }).upgrade ?? {});

/** Damage multiplier at a tower level: same rule as the server (sim.level_power). */
export function levelPower(cfg: GameConfig, level: number): number {
  const u = upgradeOf(cfg);
  const g = u.costGrowth ?? 1.5;
  let spent = 1;
  for (let k = 0; k < level - 1; k++) spent += g ** k;
  return spent * (1 + (u.valuePerLevel ?? 0.15) * (level - 1));
}

export function levelRange(cfg: GameConfig, level: number): number {
  return 1 + (upgradeOf(cfg).rangePerLevel ?? 0.06) * (level - 1);
}
