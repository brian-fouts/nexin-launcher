# Castle Squabble: level curve, tower and shrine levels, behind reach (brief, step 3b)

game-designer, mode=brief, 2026-12-12. Plan: docs/arcade/castle-squabble.md "Feedback 2026-12-12" step 3b.
Math only, from castle.py at origin/main (e5b79210 live). Owner rules this keeps: "the same amount of gold should
produce a more useful army with upgraded buildings"; towers "a short-term defense, not a long-term strategy";
"monsters never go backwards, only forwards".

## 1. Spawner curve (unchanged: LEVEL_STEP 0.5, UPGRADE_FRAC 0.4)

Per-gold square-law edge vs the same gold at L1: ((1 + 0.5k) / (1 + 0.4k))^2, k = L - 1.

| L | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|---|---|---|
| edge vs L1 | 1.15 | 1.23 | 1.29 | 1.33 | 1.36 | 1.38 | 1.40 | 1.42 | 1.43 |

- Rises every level (the owner's rule), but with diminishing returns: most of the gain comes by L4. L10 vs L7 is 1.03.
- Counters (edge >= 1.25 at equal level): an L1 counter still wins against up to L3 (1.23) and fails from L4 (1.29).
  Once the counter is L4 or higher it holds at any gap (L10 vs L4: 1.43 / 1.29 = 1.07 < 1.25). Reading: early,
  levels beat counters only past a 2-level lead; late, counters decide.
- Upgrade vs a copy: a copy is edge 1.0 per gold (twice the stream, same income per gold). An upgrade is better per gold
  but concentrated. A razed L10 building loses 4.6x base gold, and the razer gets a quarter of it. So spreading out
  stays a real choice. No change.

## 2. Tower and shrine levels: STRUCT_STEP 0.25 (picked over "40% of the tower's current price")

Today each level costs 60 gold and adds +0.5 tower. That is 8.3 tower-equivalents per 1000 gold, more than the first
tower's 6.7, so upgrading bypasses the rising price. Linking the cost to the current price was rejected for two reasons:
a one-tower turtle still pays only 80 a level, and the popover price would change whenever you build something
elsewhere (hard to read). Pick: towers and shrines use **level_mult = 1 + 0.25 (L - 1)** (L10 3.25x); cost stays
60 / 64. A level = 4.2 per 1000 gold, between the 2nd tower (5.0) and the 3rd (4.0), so the brake holds.
Spawners and Banks keep 0.5.

L10 Arrow Tower (690 g): 2600 hp, 78 per hit (was 4400 / 132). Times to kill (same rules as the 2026-12-10 table):

| vs | Tower kills one | Result |
|---|---|---|
| L1 Goblin (light) | 2 s | tower wins (cheap units still bounce) |
| L1 Minotaur | 10 s; one Minotaur needs 170 s | tower wins vs L1 expensive units: fair, it cost 4.6x |
| 2 L4 Minotaurs (pens 704 g, equal gold) | 24 s each; they deal 76 dps | **Minotaurs win, lose 1** (~44 s) |
| 1 L10 Minotaur | 53 s; it kills the tower in 31 s | **Minotaur wins, loses 0** (equal level overpowers) |
| L1 Catapult Wagon | can't reach (out-ranged) | wagon wins in 57 s, loses 0 |
| 2 L4 Fire Dragons | 48 s each (x0.5 air) | dragons win, lose 1 |

At 0.5 the L10 tower beat 2 L4 Minotaurs and an L10 Minotaur, which broke "expensive units overpower it".

**Healing Shrine.** Range 150 from a slot centre reaches x <= 1042.5 (West). The castle face is at 1065 and the front
is mid-map, so a shrine never heals a front. It only heals at home, so the 200-unit cap doesn't change anything: healing
is per unit. Risk: stacking. Three L10 shrines at 0.5 = 165 hp/s per unit, which outheals two L10 Raiders (82 dps each).
Rules: STRUCT_STEP 0.25 (L10 32.5 hp/s), and shrines **don't stack**: a unit gets the strongest shrine in range,
not the sum. L10 shrine 32.5 < one L10 Raider's 82 dps: it cannot stall attackers of the same level.

## 3. Behind reach: cap at min(range, 32) (CTO input accepted)

A unit may hit a target up to **min(own range, 32)** behind it (MELEE_REACH 32 = the Troll's reach). Melee is unchanged
(ranges 26-32). Ranged units (Archer 170, Shaman 150, Dragon 120, Wagon 220) no longer shoot backwards. No ranged pair
can pass through: aggro = max(200, range + 60) ahead, and the fastest crossing of an Archer's 170 (Raider 115) takes
1.5 s > cd 1.0, so it shoots at least once while the target is in front. Pass-through is a melee-only issue, caused by
retarget timing (0.5-0.8 s at up to 207 u/s closing = 166 u, close to the 200 aggro). Gate: pooled seeds 1-6 <= 5%
(today 4.5%). Only if it goes over: units with no target retarget every 0.3-0.5 s (marching units only; CTO U3).

## 4. Feedback

Popover "now -> next" shows +25% for Tower/Shrine and +50% for spawners (server table, no new snapshot field: L6).
Shrine info line: "heals 10/s (+25% a level); shrines don't stack".

## Done means

1. castle.py: towers and shrines L10 = 3.25x (tower 2600 hp, 78 a hit; shrine 32.5 hp/s); spawners and Banks still
   5.5x; upgrade costs unchanged (pytest values per kind at L1/L4/L10).
2. A unit in range of 3 L10 shrines heals 32.5/s, not 97.5 (pytest).
3. Tower level value 0.25 / 60 < 1 / 200 (the 2nd tower's value per gold) (pytest).
4. TTK pytests (single interactions, <= 6 matches, < 1 min): L10 tower dies to 2 L4 Minotaurs (they lose <= 1) and to
   1 L10 Minotaur (it loses 0); kills an L1 Goblin in <= 2 s.
5. Spawner per-gold edge > 1 at every level, rising, <= 1.45 at L10 (pytest over the table above).
6. Behind cap: an Archer ignores an enemy 40 behind, a Grunt hits one 25 behind (pytest); ranged shots never fly
   backward (wire test: target x ahead of the shooter or within 32 behind); pass-through pooled seeds 1-6 <= 5%.
7. Popover/info text per section 4 (vitest, <= 3 lines).
8. MATCHLOG adds per player `tower_gold` (towers + their levels) and `upgrades` (count). Live over 10+ matches with
   upgrades: draws <= 20%; no side with >= 30% of its spend in towers ends a time-limit match (default 20 min) with
   > 50% castle hp while the other side's castle is lower; no unit kind/level > 35% of spawner gold.

## Built (level-designer, step 3b)

castle.py: `STRUCT_STEP = 0.25` for towers and shrines (`building_mult`), spawners/units/Banks keep `level_mult` 0.5;
costs unchanged; static `upgrade.steps` per kind for the popover (static table, no snapshot field). Shrines: per tick each
unit gets the strongest shrine in range. `BEHIND_REACH = 32`: `_find_target` (and the home-threat list) use
`min(range, 32)`; a unit whose target slipped further behind between looks drops it and looks again (one compare a unit).
MATCHLOG players add `tower_gold` (towers + their levels) and `upgrades`. Tests: test_castle_levels_3b.py,
test_castle_forward.py (attack-behind check, pooled pass-through as `-m slow`).

| Check | Result |
|---|---|
| L10 tower vs 2 L4 Minotaurs (fixed damage) | tower falls at 47.2 s, they lose 1 |
| L10 tower vs 1 L10 Minotaur | tower falls at 32.9 s, it loses 0 |
| L10 tower vs L1 Goblin standing in range | dead in 1 s (2 shots) |
| 3 L10 shrines on one unit | 32.5 hp/s |
| Tower level value per gold | 0.25 / 60 = 4.2 per 1000 (2nd tower 5.0, 3rd 4.0) |
| Pass-through, seeds 1-6 pooled | 1 quiet of 113 passes = 0.9% (gate 5%): no retarget change needed |
| Seeds 1-2 fixture (CI, L2 <= 30 s) | 20 s on the loaded dev Mac |
