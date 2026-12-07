// The game-over summary: what the server counted, and tips worked out from it.
import type { GameConfig } from "./protocol";

export type TowerSummary = {
  built: number; bestLevel: number; gold: number; damage: number; armorBlocked: number; dodged: number; beamLost: number;
  per100Gold: number;
};
export type MonsterSummary = { killed: number; through: number; lives: number };
export type Summary = {
  level: number; time: number; damage: number; goldEarned: number;
  monsters: Record<string, MonsterSummary>;
  towers: Record<string, TowerSummary>;
  /** wave -> monster kind -> lives lost */
  waves: Record<string, Record<string, number>>;
  /** Advice worked out by the server from this game's play log and its learned expertise (tower/coach.py). */
  coach?: string[];
};

/** What the game-over screen advises: the server's coach when it has something, else the built-in tips. */
export function nextTime(s: Summary, cfg: GameConfig, goldLeft = 0, max = 3): { tips: string[]; coached: boolean } {
  if (s.coach && s.coach.length) return { tips: s.coach.slice(0, max), coached: true };
  return { tips: summaryTips(s, cfg, goldLeft, max), coached: false };
}

const label = (cfg: GameConfig, kind: string, what: "towers" | "monsters") =>
  ((cfg[what] as Record<string, { label?: string }>)[kind]?.label ?? kind.replace(/_/g, " "));

/** Up to `max` concrete tips, most important first. */
export function summaryTips(s: Summary, cfg: GameConfig, goldLeft = 0, max = 4): string[] {
  const tips: string[] = [];
  const has = (k: string) => (s.towers[k]?.built ?? 0) > 0;
  const through = (k: string) => s.monsters[k]?.through ?? 0;
  const lives = (k: string) => s.monsters[k]?.lives ?? 0;
  if (through("runner")) {
    const slowLevel = Math.max(s.towers.ice?.bestLevel ?? 0, s.towers.slime?.bestLevel ?? 0);
    // Owner: leaking with a level 3 Ice and being told to upgrade the Ice isn't realistic. The strategy search
    // (docs/tower-defense-strategies.md) finds a slow at level 1 is enough; what wins is damage where they're slowed.
    tips.push(slowLevel === 0
      ? `Runners got through (${lives("runner")} lives). At full speed they dodge most bullets: build Ice or Slime before wave 5 and they're easy.`
      : `Runners still got through (${lives("runner")} lives). Slowing them isn't enough: they need damage while they're slow. Put your strongest tower (a Machine Gun or Laser) where your ${has("ice") ? "Ice" : "Slime"} hits and upgrade that tower.`);
  }
  if (through("brute")) {
    tips.push(`Brutes cost you ${lives("brute")} lives. Armor eats small hits: use Cannons, Rockets, Lasers or fire (Oil + Flamethrower is brutal).`);
  }
  if (through("swarm")) {
    tips.push(`The Swarm got through (${lives("swarm")} lives). Too fast and many for bullets: use area damage like Flamethrowers on Oil, Tesla, Cannons or Plague.`);
  }
  if (through("grunt") && tips.length < 2) {
    tips.push(`Ordinary monsters got through (${lives("grunt")} lives): you needed more damage. Upgrade your best tower before building new ones.`);
  }
  const rows = Object.entries(s.towers).filter(([, t]) => t.gold > 0);
  const builtTotal = rows.reduce((a, [, t]) => a + t.built, 0);
  const topLevel = rows.reduce((a, [, t]) => Math.max(a, t.bestLevel), 1);
  if (builtTotal >= 6 && topLevel <= 2) {
    tips.push("Upgrades are better value than more towers: a level 3 tower hits about 4.5× as hard for 3.5× the gold.");
  }
  for (const [k, t] of rows) {
    if (t.armorBlocked > t.damage && t.armorBlocked > 100) {
      tips.push(`Armor blocked most of your ${label(cfg, k, "towers")} damage (${Math.round(t.armorBlocked)} lost). Bigger hits go through armor.`);
    }
    if (t.dodged >= 30) tips.push(`Fast monsters dodged ${t.dodged} ${label(cfg, k, "towers")} shots. Slowed monsters dodge less.`);
  }
  const ranked = rows.filter(([, t]) => t.damage > 0).sort((a, b) => b[1].per100Gold - a[1].per100Gold);
  if (ranked.length >= 2) {
    const [best, worst] = [ranked[0], ranked[ranked.length - 1]];
    tips.push(`Best value: ${label(cfg, best[0], "towers")} (${best[1].per100Gold} damage per 100 gold). Least: ${label(cfg, worst[0], "towers")} (${worst[1].per100Gold}).`);
  }
  if (goldLeft >= 500) tips.push(`You ended with ${goldLeft} gold unspent: gold in the bank doesn't stop monsters.`);
  return tips.slice(0, max);
}

/** The waves that cost lives, worst first: [wave, lives, "2 Runner, 1 Grunt"]. */
export function costlyWaves(s: Summary, cfg: GameConfig): [number, number, string][] {
  return Object.entries(s.waves)
    .map(([w, by]): [number, number, string] => [
      Number(w),
      Object.values(by).reduce((a, b) => a + b, 0),
      Object.entries(by).map(([k, n]) => `${label(cfg, k, "monsters")} ${n}`).join(", "),
    ])
    .sort((a, b) => b[1] - a[1] || a[0] - b[0]);
}
