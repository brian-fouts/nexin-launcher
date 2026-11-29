// Client-side mirrors of server rules, used only for instant feedback (the server decides).
import { dist, distToPolyline } from "./geometry";
import { STATUS, type GameConfig, type GameMap, type MonsterRow, type TowerRow } from "./protocol";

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

/** 1, 2 or 4: towers double at levels 5 and 10 (sim.twins). */
export function levelTwins(cfg: GameConfig, level: number): number {
  const at = (upgradeOf(cfg) as Upgrade & { doubleAt?: number[] }).doubleAt ?? [5, 10];
  return 2 ** at.filter((a) => level >= a).length;
}

/** Towers that double their stream (damage per second) rather than firing twice as often. */
export const STREAM_ATTACKS = ["flame"]; // the laser pierces instead (sim.beam_pierce)

export function levelRange(cfg: GameConfig, level: number): number {
  return 1 + (upgradeOf(cfg).rangePerLevel ?? 0.06) * (level - 1);
}

/** What's happening to a monster, for its info panel: [what, detail] lines. */
export function monsterEffects(row: MonsterRow, cfg: GameConfig): [string, string][] {
  const out: [string, string][] = [];
  const mc = (cfg.monsters as Record<string, Record<string, unknown>>)[row[7]] ?? {};
  const bits = row[5];
  const speed = row[8] ?? 1;
  const towers = cfg.towers as Record<string, Record<string, unknown>>;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  if (bits & STATUS.FROZEN) out.push(["Frozen", "Can't move. A cannon or rocket hit shatters it for double damage. Frozen by level 10+ ice, it explodes when it dies."]);
  if (bits & STATUS.CHILLED) out.push(["Chilled", "Ice slows it down."]);
  if (bits & STATUS.SLOWED) out.push(["Slimed", "Slime slows it down."]);
  if (bits & STATUS.OILED) {
    const mult = Number(towers.oil?.igniteMultiplier ?? 8);
    out.push(["Oily", `10% slower. Fire burns it about ${mult}× hotter and sets the slick alight.`]);
  }
  if (bits & STATUS.BURNING) out.push(["Burning", "Fire keeps hurting it for a few seconds."]);
  if (bits & STATUS.CORRODED) out.push(["Corroded", "Slime eats away at it."]);
  if (bits & STATUS.PLAGUED) out.push(["Plague", "Hurts over time and spreads to monsters nearby."]);
  if (bits & STATUS.MARKED) out.push(["Marked", `Takes +${pct(Number(towers.marker?.bonus ?? 0.25))} damage from everything.`]);
  if ((row[10] ?? 0) > 0) out.push(["Damage over time", `${formatNumber(row[10] ?? 0)} per second`]);
  const evasion = Number(mc.evasion ?? 0);
  if (evasion > 0) {
    out.push(["Dodging", speed > 0 ? `About ${pct(evasion * Math.min(1, speed))} of bullets miss (less when it's slowed).` : "Can't dodge while frozen."]);
  }
  const armor = Number(mc.armor ?? 0) + Number(mc.armorShare ?? 0) * row[4];
  if (armor > 0) out.push(["Armor", `Each bullet, shell or bolt loses ${formatNumber(Math.round(armor))} damage. Beams and fire ignore it.`]);
  const doing = bits & STATUS.FROZEN ? "Stuck in ice" : speed < 0.99 ? `Walking at ${pct(speed)} of its normal speed` : "Walking at full speed";
  out.unshift(["Doing", `${doing}, ${pct(row[9] ?? 0)} of the way to the castle.`]);
  return out;
}

/** Beacon boost on a tower, e.g. "+25% damage · +10% range", or null. */
export function boostText(row: TowerRow): string | null {
  const b = row[9];
  if (!b) return null;
  const parts = [];
  if (b[0]) parts.push(`+${Math.round(b[0] * 100)}% damage`);
  if (b[1]) parts.push(`+${Math.round(b[1] * 100)}% range`);
  return parts.length ? parts.join(" · ") : null;
}

/** Is the pointer over a card, panel or menu (scrolling there must not zoom the map behind it)? */
export function overUi(target: EventTarget | null): boolean {
  return !!(target as Element | null)?.closest?.(".scrim, .card, .panel, .build-menu");
}
