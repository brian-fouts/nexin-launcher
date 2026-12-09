// The game-over summary table's DOM-free part (main.ts summaryTable; Castle Squabble and Chonk Sticks use it).
/** The class of a column's best value. Not "top": that is the page header bar's class in style.css (display: flex),
 *  and reusing it broke the table apart (step 5 verifier). */
export const BEST_CLASS = "best";

/** The class for player `p`'s cell in column `k`: the best value of the column (over both teams) stands out. */
export function cellClass(k: string, p: Record<string, any>, best: Record<string, number>): string {
  return best[k] > 0 && p[k] === best[k] && k !== "lost" ? BEST_CLASS : "";
}
