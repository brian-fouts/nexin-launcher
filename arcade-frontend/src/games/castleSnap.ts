// Castle Squabble snapshots on the wire (docs/tech/castle-squabble.md U5, castle.py `view` / `wire_units`): the
// building list `b` comes only when it changed (`bv`), the damaged buildings' hp every time as `bh`, the units as one
// flat int list. These turn a snapshot back into the rows the rest of the client draws from. Pure (tested).
import type { BuildingRow } from "./castleLayer";

/** One unit row as the client draws it: [id, kind, team, x, y, hp 0..1, fighting 0/1, level 1-10, slowed 0/1]
 *  (slowed: under a Harpy's shriek, plan step 3a: the client shows the slowed cue). */
export type UnitRow = [number, string, number, number, number, number, number, number, number];

/** castle.py `wire_units`: 5 ints a unit (id minus the previous id, code = ((((level - 1) x kinds + kind) x 2 + team)
 *  x 2 + fighting) x 2 + slowed, x, y, hp %) -> rows. Rows already decoded (the bench scene) pass through. */
export function decodeUnits(u: readonly any[] | undefined, kinds: readonly string[] | undefined): any[] {
  if (!u || !u.length || typeof u[0] !== "number") return (u as any[]) ?? [];
  const out: UnitRow[] = new Array(Math.floor(u.length / 5));
  let id = 0;
  const n = kinds?.length || 10; // castle.py UNITS
  for (let i = 0, j = 0; i + 4 < u.length; i += 5, j++) {
    id += u[i];
    const code = u[i + 1], q = code >> 3;
    out[j] = [id, kinds?.[q % n] ?? String(q % n), (code >> 2) & 1, u[i + 2], u[i + 3],
      u[i + 4] / 100, (code >> 1) & 1, Math.floor(q / n) + 1, code & 1];
  }
  return out;
}

/** The building list a socket holds: the last full `b`, with each snapshot's `bh` applied (a building missing from
 *  `bh` is whole). The same array comes back while nothing changed, so per-list work (sorting, layer signatures)
 *  runs only on a change. A new socket (join, reconnect) gets the full list from the server first. */
export class BuildingList {
  private base: readonly BuildingRow[] = [];
  private rows: BuildingRow[] = [];
  private hpKey: string | null = null;

  merge(g: { b?: BuildingRow[]; bh?: [number, number][] }): BuildingRow[] {
    const bh = g.bh ?? [];
    let key = "";
    for (const [id, hp] of bh) key += `${id}:${hp};`;
    if (g.b) this.base = g.b;
    else if (key === this.hpKey) return this.rows;
    this.hpKey = key;
    const hp = new Map<number, number>(bh);
    this.rows = this.base.map((r) => {
      const h = hp.get(r[0]) ?? 1;
      if (r[6] === h) return r;
      const c = r.slice() as BuildingRow;
      c[6] = h;
      return c;
    });
    return this.rows;
  }
}
