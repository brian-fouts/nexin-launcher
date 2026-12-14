// Chonk Sticks' state message (tech C3: 5v5 <= 2.5 KB). The server leaves out what didn't change or is at its default:
// the roster ([id, name, bank, colour]) with the fixed map (w, h, river, rocks: [] since step 4, fountain [x, y, r], limit) and the board ([id, kills, deaths,
// level, bought]) come only when they changed (chonk.py view: `since` = the socket's last `bv` pair), and a chonk row
// has no name/colour and no `sh`/`dr`/`bf`/`lv`/`q` while they're at their defaults. keepBlocks fills them back in from
// the last state, so the drawing code reads one full snapshot as before (g.board = [{id, n, tm, k, d, lv, b, c}]).

/** The blocks the server sends only on change. */
export const KEPT = ["w", "h", "river", "rocks", "fountain", "limit", "roster", "rows", "rules_v"] as const;

/** Step 3a (CTO HC12): the rules this client draws (arcade-backend chonk.py RULES_V: what hooks reflect off and how it
 *  is drawn). Bumped together with the server's, shipped in one deploy.sh call. */
export const CHONK_RULES_V = 2; // 2: items live (inventory step 8)

/** The HUD message for a server on newer rules than this client (static block `rules_v`), else null. */
export function rulesNotice(serverV: unknown): string | null {
  return typeof serverV === "number" && serverV > CHONK_RULES_V ? "Chonk Sticks was updated: reload the page to play the new rules" : null;
}

export type BoardRow = { id: string; n: string; tm: number; k: number; d: number; lv: number; b: number; c: number };

/** The board the drawing code reads: the roster joined with the scores. */
export function boardRows(roster: any[][], rows: any[][]): BoardRow[] {
  const score = new Map(rows.map((r) => [r[0], r]));
  return roster.map(([id, n, tm, c]) => {
    const s = score.get(id) ?? [id, 0, 0, 0, 0];
    return { id, n, tm, k: s[1], d: s[2], lv: s[3], b: s[4], c };
  });
}

/** `g` with the left-out blocks taken from `prev`, `g.board` as full rows and each chonk's name and colour from the
 *  roster. Mutates and returns `g` (once per state message, never per frame). */
export function keepBlocks(g: any, prev: any | null): any {
  if (Array.isArray(g.board)) { g.rows = g.board; g.board = undefined; } // the wire's compact board
  if (prev) for (const k of KEPT) if (g[k] === undefined) g[k] = prev[k];
  g.board = prev && g.roster === prev.roster && g.rows === prev.rows ? prev.board : boardRows(g.roster ?? [], g.rows ?? []);
  const by = new Map((g.board as BoardRow[]).map((r) => [r.id, r]));
  for (const ch of g.chonks ?? []) {
    const row = by.get(ch.id);
    if (row) { ch.n ??= row.n; ch.c ??= row.c; }
  }
  return g;
}
