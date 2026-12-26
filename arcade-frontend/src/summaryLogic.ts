// The game-over summary table's DOM-free part (main.ts summaryTable; Castle Squabble and Chonk Sticks use it).
/** The class of a column's best value. Not "top": that is the page header bar's class in style.css (display: flex),
 *  and reusing it broke the table apart (step 5 verifier). */
export const BEST_CLASS = "best";

/** The class for player `p`'s cell in column `k`: the best value of the column (over both teams) stands out. */
export function cellClass(k: string, p: Record<string, any>, best: Record<string, number>): string {
  return best[k] > 0 && p[k] === best[k] && k !== "lost" ? BEST_CLASS : "";
}

export interface SummaryTeam { name: string; won: boolean; draw?: boolean; castle?: number; note?: string; heading?: string }

/** A team's heading and its class (null: the result line above already says it): winners, defeated, or a draw for both teams (owner 2026-12-10, Castle Squabble:
 *  at the time limit "the game ends in a draw"). */
export function teamHeading(t: SummaryTeam, result = ""): { text: string; cls: string } | null {
  if (t.heading && t.heading === result) return null;
  if (t.heading) return { text: t.heading, cls: t.won ? "won" : "lost" }; // the game's own words (Een: nobody won)
  const detail = t.note ?? (t.castle != null ? `castle ${t.castle}` : "");
  const what = detail ? `${t.name} (${detail})` : t.name; // no empty brackets (Een's "The rest", live check 2026-12-20)
  if (t.draw) return { text: `🤝 Draw: ${what}`, cls: "draw" };
  return t.won ? { text: `🏆 Winners: ${what}`, cls: "won" } : { text: `Defeated: ${what}`, cls: "lost" };
}

/** A row's class: "out" for an eliminated player (Bling My Grunt sends `out`), drawn in dried-blood red. */
export function rowClass(p: Record<string, any>): string {
  return p.out ? "out" : "";
}
