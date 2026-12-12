# Capture the Flag (Flintlock Flags): design briefs

Game-designer briefs for the level-designer. The plan lives in `docs/arcade/flintlock-flags.md` (planner's); the tech
rules in `docs/tech/flintlock-flags.md` (CTO's); the art rules in `docs/art/flintlock-flags.md` (art-director's).

## Jump plan step 3: ledge-to-platform gaps on Quarry and Old Fort (brief, 2026-12-12)

Owner: "in ctf, the players do not roll - they jump. usually off a ledge to another platform". Steps 1 (jump) and
2 (bot jump edges) are live. This step gives both arenas real gaps to jump: a ledge, 1-2 tiles of lower ground, then
another platform. Edit `arcade-backend/arcade/games/flintlock_maps.py` (left halves only; `mirror()` makes the right)
and the arena fixtures. All numbers below come from `jump_arc()` / `reach()` in `flintlock.py` (import them; copy no
constants) and from `Arena._jump_edges()` / `field()`.

### What it teaches, in order

CTF has no level ladder: a match is one arena, and the two arenas are the progression (Quarry = vertical, first in
the list; Old Fort = corridors). The jump is taught inside each match, by where the gaps sit:

| Where | What's new | What it teaches |
|---|---|---|
| G5 spot, on the way out of spawn, own half | a 1-tile gap, floor one level below the takeoff | Space carries you over a gap; a miss only costs a short walk |
| Other own-half spots | a 2-tile gap (tighter margin) | take off near the edge; the jump is a skill, not a free move |
| Mid spots (Quarry plateau/nests -> mid platform; Old Fort ramparts -> outer platform) | a jump that saves a ramp detour, in view of enemies | when to jump: faster, but you land in the open and can't steer |
| Existing cliffs | "Too high to jump up: take a ramp" toast (step 1, G4) | jumps go down and across, never up |

Nothing else new is added in this step: no new tile type, no pits, no new pickups.

### Gap rule and widths (G2)

A gap is jumpable when `margin = reach(drop) - gap - 3R >= 0` (R = 18; take off R back, land R onto the far tile, R
to spare). `drop` = takeoff level minus landing level; gap floors are lower than both sides.

| drop | reach (u) | 1 tile (64) margin | 2 tiles (128) margin | 3 tiles |
|---|---|---|---|---|
| 0 (level to level) | 230 | 112 | 48 | fails (-16) |
| 1 | 291 | 173 | 109 | 45 |
| 2 | 335 | 217 | 153 | 89 |

- Widths: 1 or 2 tiles only (plan). Every gap's margin >= 40 u (a human takes off up to ~2R early and still lands).
- Per arena: 3-4 mirrored jump spots (6-8 gaps in all), at least one 1-tile and at least one 2-tile.
- Drop-0 gaps can be jumped both ways (the carrier can use them going home); drop-1/2 gaps are one-way. Have at least
  one drop-0 gap per arena so the return trip has a jump too.

### Difficulty and choice targets

Baseline today (origin/main 01ad5174), time = 64/250 s per walked tile, `jump_arc(drop)["air"]` per jump, flag base
to enemy flag base (out) and back, the same for both teams (mirrored):

| Arena | Walking only | With jump edges | Jump gain | Bots (tile-cost field, timed) |
|---|---|---|---|---|
| Quarry | 11.01 s | 10.28 s | 6.6% | 10.42 s |
| Old Fort | 8.96 s | 8.38 s | 6.5% | 8.96 s |

- **G1a:** with jump edges, the flag run (out and back, each team) is at most 15% faster than walking only on the
  new map. Jumping is a skill bonus, never the only way to win a race.
- **G1b:** cutting the gaps lengthens the walking-only flag run by at most 10% (Quarry <= 12.11 s, Old Fort
  <= 9.86 s). Walkers are never punished for not jumping.
- **G5:** for each team, at least one designed spot sits on the natural first route out of spawn: its takeoff tile
  is within 2 tiles of the walking-only shortest path from at least 2 of the 6 spawns to the enemy flag, within the
  first 15 tiles of it. It is the easy one: 1-tile gap, floor one level below the takeoff, margin >= 100 u. It is a
  shortcut, never required: every spawn reaches both flags by walking alone.
- **Missed jump:** a short jump drops you onto the gap floor alive. From every gap-floor tile, walking alone gets back
  onto the takeoff's level in <= 6 s (<= 23 tiles); no gap floor is a dead end you can only leave by jumping.
- **No new uber spot:** no landing platform is inside the enemy spawn zone (`GRACE_R` 640 u from the enemy flag
  base); no spawn, power-up, barrel or flag base sits in a gap or on a takeoff tile.
- **Reachability (J12):** every non-wall tile is reachable from every spawn and escapable back to it by walking plus
  jump edges; both flags are reachable from every spawn. No tile can kill by falling.
- Both arenas stay mirrored.

### Feedback the player gets

- Well done: whoosh on takeoff, thud on landing on the far platform, and the run time saved shows in the race.
- Failed: you visibly drop onto a darker floor (A8 shading), and the ramp out is in view, so you see why (too early
  a takeoff, or a 2-tile gap) and what to try next. Cliff too high: the step-1 toast.
- Candidate for later, not this step: a once-per-life toast after a short jump ("Short! Take off nearer the edge").

### Art rules the map must allow (art-director A8)

- Gap floors follow the level shading (darker = lower); cliff faces (`quarry_wall` / `stone_brick_wall_001`) and a
  mortar line on both sides of every gap.
- Old Fort parapets stay <= 20 tall; each takeoff edge gets a coping break or a worn step. Quarry's rock lip does the
  same.
- No scatter, braziers or props in gaps. The art-director reviews each gap from the game camera, the watcher view
  and one close-up (cliff faces both sides, no z-fighting) before deploy.

### Budgets (CTO J11, J12)

- J11: rerun the L1/L2 arena budgets (draw calls <= 24, triangles <= 150k, the `arenaLayout()` vitest) and the B1
  `renderer.info` counts on both arenas; record them in the step 3 commit message. No new piece kind unless it fits
  L1's split.
- J12: the reachability pytest above.

### CTO follow-ups for whoever next edits `flintlock.py`

Not map work; if this step leaves `flintlock.py` alone, they stay open for the next game-dev step:
1. One absolute assert: the whole `step()` <= 2 ms mean per tick with 12 bots on the Mac.
2. Cap `Arena._fields` with a 256-entry LRU.

### Done means (level-designer fills, game-designer checks)

1. A gap table per arena: spot, takeoff tile, landing tile, width (tiles), drop, `reach(drop)`, margin. Every margin
   >= 40 u; 3-4 mirrored spots per arena; >= 1 one-tile and >= 1 two-tile gap; >= 1 drop-0 gap.
2. Flag-run table per arena, both teams, out and back: walking-only before / after, with jump edges, jump gain, and
   the bots' route time with jump edges (the same timing as the baseline above). G1a gain <= 15%; G1b walking after
   <= 1.10 x before.
3. G5: per team, the spot id, which spawns' walking path passes within 2 tiles of its takeoff, and at which tile
   index (<= 15); its gap 1 tile, floor one level below takeoff, margin >= 100 u.
4. Missed jump: the worst walking time from a gap-floor tile back up to the takeoff level, per arena (<= 6 s).
5. pytest, passing: mirrored; reach + escape (J12); every designed gap passes G2 with the imported `reach`; G1a/G1b
   both teams both arenas; nothing placed in a gap or on a takeoff tile; no landing inside the enemy `GRACE_R`; the
   bot edge build still <= 20 ms and one `field()` <= 5 ms.
6. J11 numbers (L1/L2 vitest, B1 counts, both arenas) in the commit message.
7. Live: each gap is crossed by a running jump, a short jump lands on the gap floor alive, bots use the new edges
   (jump counts in a 5-minute 12-bot match on each arena, Old Fort above today's 12).

### Step 3 review (game-designer, 2026-12-12): FAIL on Old Fort, fix=level-designer

Checked 8aae83f6 with the test's own helpers. Quarry passes everything (gain 11.3%, bots 10.61 s and jump a designed
gap each way: (10,13)->(15,13) out, (29,13)->(24,13) back). Old Fort: margins, G1b, G5, missed jump, GRACE_R and J12
pass, but the flag run never touches a designed gap. Jump time 8.38 s and gain 6.5% are identical to before the step
(the gain comes from old cliff drops), and the bots' flag route uses no jump at all either way (8.96 s = walking).
The run goes along the level-0 corridors (rows 5 and 17-18, cols 10-29), so the new gaps sit on platforms nobody
needs. That misses the owner's "usually off a ledge to another platform" and Done means 7 (Old Fort jumps > 12).

Added targets (both arenas; Quarry already meets them):
- **G1c:** the jump-optimal flag run (each team, each way) crosses at least one designed gap, and the designed gaps
  alone are worth >= 5% of the walking time (gain with all edges minus gain with only non-designed edges).
- **G1d:** the bots' flag route (`bot_time`) is >= 5% faster than walking and crosses >= 1 designed gap each way.
- G1a (<= 15%) and G1b (walking after <= 9.86 s) still hold. One way to get there: make the centre crossing a
  level-1 lane (spurs/outer platform) with the gap on it, and leave the level-0 floor as the longer walk-around.

**Step 3 review round 2 (e1ad24b4): PASS.** Recomputed with the test helpers: Quarry gain 11.3%, designed share 5.3%,
bots 10.6% faster and over Q3 each way, missed jump 5.12 s; Old Fort walking 8.45 s (shorter than 8.96), gain 12.5%,
designed share 11.7%, bots 5.6% faster and over F4 each way, missed jump 1.79 s. G5, GRACE_R, J12 and mirror hold.
Centre power-up at (20.0, 8.5), level 0 just north of F4: a real choice (jump the lane for speed, or walk round and
grab it under fire from the lane), and a missed F4 jump lands next to it. Open for the verifier: Done means 7
(live jump counts, Old Fort > 12; Old Fort bots' gain is only 5.6%, so check the count).
