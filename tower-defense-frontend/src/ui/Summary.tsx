// Game-over summary: monsters, towers and the waves that hurt, plus tips for next time.
import type { GameConfig } from "../game/protocol";
import { formatNumber } from "../game/rules";
import { costlyWaves, nextTime, type Summary } from "../game/summary";

export function SummaryView({ summary: s, cfg, goldLeft }: { summary: Summary; cfg: GameConfig; goldLeft: number }) {
  const { tips, coached } = nextTime(s, cfg, goldLeft, 3);
  const monsters = Object.entries(s.monsters).sort((a, b) => b[1].lives - a[1].lives || b[1].killed - a[1].killed);
  const towers = Object.entries(s.towers).sort((a, b) => b[1].damage - a[1].damage);
  const maxDamage = Math.max(1, ...towers.map(([, t]) => t.damage));
  const waves = costlyWaves(s, cfg).slice(0, 4);
  const mLabel = (k: string) => cfg.monsters[k]?.label ?? k;
  const tLabel = (k: string) => cfg.towers[k]?.label ?? k;
  return (
    <div className="summary">
      {tips.length > 0 && (
        <div className="summary-tips">
          <div className="summary-h">{coached ? "What would have changed this game" : "Next time"}</div>
          <ul>{tips.map((t, i) => <li key={i}>{t}</li>)}</ul>
        </div>
      )}
      <div className="summary-h">Towers</div>
      <table className="summary-table">
        <thead>
          <tr><th>Tower</th><th>Built</th><th>Best lvl</th><th>Gold</th><th>Damage</th><th title="Damage per 100 gold spent on it">Per 100g</th><th title="Lost to armor, dodged shots">Wasted</th></tr>
        </thead>
        <tbody>
          {towers.map(([k, t]) => (
            <tr key={k}>
              <td>{tLabel(k)}</td><td>{t.built}</td><td>{t.bestLevel}</td><td>{formatNumber(t.gold)}</td>
              <td className="bar-cell">
                <span className="bar" style={{ width: `${(t.damage / maxDamage) * 100}%`, background: cfg.towers[k]?.color }} />
                <span>{formatNumber(t.damage)}</span>
              </td>
              <td>{formatNumber(t.per100Gold)}</td>
              <td className="muted">{wasted(t)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="summary-cols">
        <div>
          <div className="summary-h">Monsters</div>
          <table className="summary-table">
            <thead><tr><th>Monster</th><th>Killed</th><th>Got through</th><th>Lives</th></tr></thead>
            <tbody>
              {monsters.map(([k, m]) => (
                <tr key={k}><td>{mLabel(k)}</td><td>{formatNumber(m.killed)}</td><td>{m.through}</td><td className={m.lives ? "bad" : ""}>{m.lives ? `−${m.lives}` : "0"}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <div className="summary-h">Waves that cost lives</div>
          {waves.length ? (
            <table className="summary-table">
              <tbody>
                {waves.map(([w, l, by]) => (
                  <tr key={w}><td>Wave {w}{cfg.levels?.[w - 1]?.title ? `: ${cfg.levels[w - 1].title}` : ""}</td><td className="bad">−{l}</td><td className="muted">{by}</td></tr>
                ))}
              </tbody>
            </table>
          ) : <p className="muted small">None until the end.</p>}
        </div>
      </div>
    </div>
  );
}

function wasted(t: { armorBlocked: number; dodged: number; beamLost: number }): string {
  const parts: string[] = [];
  if (t.armorBlocked >= 1) parts.push(`${formatNumber(Math.round(t.armorBlocked))} armor`);
  if (t.beamLost >= 1) parts.push(`${formatNumber(Math.round(t.beamLost))} slipped`);
  if (t.dodged) parts.push(`${formatNumber(t.dodged)} dodged`);
  return parts.join(" · ") || "—";
}
