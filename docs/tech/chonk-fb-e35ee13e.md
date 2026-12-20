# Chonk Sticks feedback e35ee13e: CTO requirements (mode=plan, 2026-12-20)

Plan: [docs/arcade/chonk-sticks.md "Feedback e35ee13e"](../arcade/chonk-sticks.md#feedback-e35ee13e-every-hit-hooks-you-mutual-hooks-meet-planned-2026-12-20)
(8112b2f4, branch work/fb-chonk-hooks). Still in force: `chonk-sticks.md` C1-C47 (C3 snapshot, C28 one carrier per
chonk), `feedback-2026-12-17.md` K1-K2, `feedback-2026-12-19-b.md` G11-G14. No new pod, image, endpoint, table,
dependency or AWS cost: pod resources unchanged (C1). Every item below is checkable in review.

## Facts read from the code (base afb6fab0)

- Tick is 30 Hz (DT 1/30, 33 ms). Budget tests: `test_chonk_chain.py::test_tick_budget_and_chain_bytes_with_10_l20_hooks_and_walking_throwers`
  and `test_chonk_hook_length.py::test_tick_budget_10_l20_bouncy_hooks_at_steep_angles` (mean <= 2 ms target, 4 ms asserted).
- `_row` already sends `hp` rounded to 0.1 every state message, and `dr` while dragged. Per-tick bleed needs no new field.
- A drag is one record: `h["cargo"] = v.pid` + `v.dragged_by = o.pid`; the dragger stands still and the tip retraces
  along h's chain. `draggers()` walks `dragged_by` up; `carriers_ok` (two test files) asserts one carrier per chonk,
  `dragged_by` == carrier's owner and no cycle (K1). A mutual hook is exactly the 2-cycle those checks forbid.
- `step()` counts `c.cd` down every tick, alive or dead, hook out or not. A hook leaves `self.hooks` by `_land`,
  by `_release` (thrower gone), or by being dropped elsewhere; only `_land` is named in plan step 2.

## M: mutual hooks (step 1)

- **M1 One pair record, not two drags.** A mutual hook is stored once (e.g. `h1["mate"] = h2["id"]` and back, plus
  the shared polyline P = thrower A + h1's chain up to B, its cumulative lengths computed once at the catch). Each
  tick: s_A += dsp2 x dt, s_B -= dsp1 x dt along P, both chonk and tip positions read from P; `_retrace` is not run
  on either half. Cost O(points crossed) per tick, P <= 64 points (G14 cap). No per-tick rebuild of P.
- **M2 Invariant, amended.** `dragged_by` stays acyclic except a pair flagged mutual (A.dragged_by = B and
  B.dragged_by = A, both hooks carrying each other, both with `mate`). `draggers()` stops at the mate. One shared
  `carriers_ok` helper in `tests/` (replace the two copies) asserts: one carrier per chonk; `dragged_by` == carrier's
  owner; no cycle other than a flagged pair; no `mate` without its partner hook in `self.hooks`.
- **M3 Termination.** The gap falls by (dsp1 + dsp2) x dt > 0 every tick (assert dsp > 0). Meet when gap <=
  rA + rB (+1 u): both put down by `_put_down` at their P points, both hooks removed in the same tick with no cargo
  and `dragged_by` cleared on both. Guard: if a pair lives longer than (len(P) / (dsp1 + dsp2)) + 1 s, end it the
  same way and count it in a test-visible counter (must stay 0 in the soak).
- **M4 Every exit path, defined and tested.** When one half ends early, the other becomes an ordinary drag whose
  chain is re-laid from P between the two current positions (no stale chain from B's old walk), so it can't cut
  through a Wall. Cases, one test each: thrower A or B dies (bleed, headshot by a third chonk, mine), save by an
  ally of A or of B (`_second_hook` SAVE), enemy Wall cut across P (both halves end, both put down; G3 semantics),
  owner leaves/disconnects (bot takeover keeps the pair; removal = death path), match end, Giant's Arm/grapple
  cannot start on a paired chonk. After each: `carriers_ok` holds the next tick.
- **M5 Deeper loop.** The release of the closing drag (plan "Deeper loops") runs in the same call as the catch, before
  any `dragged_by` is written, so no tick ever holds a cycle other than M2's pair. Test with 3 chonks + `carriers_ok`.
- **M6 View.** While paired, each hook's `b` is the P sub-path from its thrower to its tip (one built per pair per
  tick, reused for both rows via the `_cv` cache), so the two chains overlap exactly and never show a pre-catch
  shape. State message at 5v5 stays <= 2.5 KB median (C3); a pair adds <= one chain's bytes over today.
- **M7 Soak.** 5v5 bots, 2000 ticks, 3 seeds: no exception, `carriers_ok` every tick, M3 guard counter 0, no hook
  alive longer than round_trip(max range) + 2 s, no chonk with `dragged_by` set and no carrying hook.

## C: cooldown from the return (step 2)

- **C1e Single rule in `step()`.** `c.cd` counts down only when no hook in `self.hooks` has `o == c.pid`; `_throw`
  sets `HOOK_CD`. Do not reset cd in `_land` only: a hook that ends by `_release` (thrower died) or a mutual meet
  must also start the countdown. Test each exit (land, meet, headshot hold, Wall-cut straight return, owner death).
- **C2e HUD.** `me` gains no new field if the client already knows its hook is out from `hooks[].o`; otherwise add one
  1-byte flag, not a timer. `chonkHudLogic.test.ts`: out -> 2.6 s countdown -> ready.

## P: hooks pass hooks (step 3)

- **P1** The hook-vs-hook loop is deleted (removes an O(hooks^2) scan per tick). Test: two crossing enemy hooks both
  catch; no `clang` in `fx`. Client `clang` cases and the `anvil` mapping removed; a guard test fails if the server
  ever emits an unknown fx kind the client ignores silently (or the existing kinds list is updated).

## B: Bloodletter per tick (steps 4-5)

- **B1 Server.** In `_hooks`, per tick: for each hook with enemy cargo whose owner has the mod, `rate x dt` through
  one helper that checks alive + shield, sets `harm_t`, and on death calls `_credit(o, v, "bleed")` exactly once
  (then the drag is released by the death path, no second credit next tick). Mutual pair: both bleed. O(hooks).
- **B2 Network.** No per-tick event for the bleed (no fx spam): the drain is the `hp` field already sent each message
  (0.1 HP resolution). State bytes unchanged +- 1 %. `chomp.n` excludes bleed. Ends exactly at drop, save, Wall cut,
  headshot, meet (test each: HP constant the tick after).
- **B3 Client.** The HP bar reads `hp` each message; no new DOM, no allocation per frame (C2). Visible = the bar moves
  every message at rate >= 3 HP/s (>= 0.1 HP per 30 Hz message); the brief's rate must meet that.

## A: bots make room (step 7)

- **A1** Uses only what the bot sees (fog memory, owner rule): allies' and victim's positions from `sees`/memory.
  O(allies) per bot per tick (point-to-segment distance), no path search per tick: the goal point is recomputed at
  most 5 Hz and walked with the existing `walk_path`/route. 5v5 bot tick mean stays <= 2 ms Mac (4 ms asserted).

## S: smoother chains (step 9)

- **S1** Server/client constants equal (fixture to 1e-6). At R 180 the arcs still avoid Walls/rocks (`bend_rounds`
  boxes): test a 90-degree bounce next to a Wall and the fountain, arc points never inside a rect. Smoothed path
  <= 64 points still (cap test), G14 bounds re-run with the new constants: chain draw <= 1 ms/frame at 4x throttle
  with 12 chains, 0 allocations per frame.

## T: tick budget for the batch

- **T1** Extend one budget test: 10 chonks, 2 mutual pairs + 4 Bloodletter drags + 2 plain hooks, 600 ticks:
  mean <= 2 ms, 4 ms asserted (Pi ~2.5x = 5 ms, 15 % of the 33 ms tick).

## Round 2 (mode=plan, plan f5ebd3b4): OK

All of M1-M7, C1e-C2e, P1, B1-B3, A1, S1 and T1 are in the steps, each with tests. T1 is in step 7 (after steps 1 and 5,
so pairs and per-tick bleed both exist). An enemy Wall cut across P ends both halves, as M4 requires.

## Review (mode=review, 2026-12-20, ee584dca..2c61efc9): PASS

Measured (Mac, 5v5 bots with hook-back, 3 seeds x 2000 ticks, 10 views a tick): state median 1661 B, p99 2404,
max 2582 (C3/M6 <= 2.5 KB median: PASS); `step` mean 0.21 ms, p99 0.32, max 0.41; 10 views mean 0.58 ms;
`rides_dragger` max 0.03 ms a call (cached per tick in `_cv`). T1 0.24 ms/tick (verifier).

- M1 PASS: `_pair` builds P once (`_cap_path` <= 64), `_pair_step` moves both once a pass, `_retrace` skipped.
- M2 PASS: `draggers()` stops at the mate; one `tests/chonk_checks.py::carriers_ok`. M3 PASS: meet + guard
  (`pair_guard` 0 in the soak). M4 PASS: `_unpair` relays both from P; `_pair_cut` ends both; Arm refuses pairs;
  `_credit` unpairs first; one test per exit. M5 PASS: `_break_loop` before the `dragged_by` write. M6 PASS
  (`pair_chain` cached per tick; `ov` trims the second half). M7 PASS (3 seeds, invariant every tick).
- C1e PASS: one `busy` rule in `step()` + `_hooks_home` for every exit. C2e PASS: no new `me` field (`chonkHookMax`).
- P1 PASS: hook-vs-hook loop gone; `chonkFxKinds.ts` guard. B1 PASS: one `_bleed`, shield/team/alive checks, one
  credit. B2 PASS: no event, `hp` field. B3 PASS: ~10 HP/s at base drag (>= 0.67 HP per 15 Hz view), `hp` blended
  per frame through `blendById` with a constant key list (no per-frame allocation).
- A1 PASS: seen allies only, O(allies), goal at 5 Hz, no path search. S1 PASS: constants + wall/fountain/cap tests.
- Verifier note (drags lose up to 436 u in the first second): probe of 6 seeds x 3000 ticks found 2 drags whose
  chain grew > 130 u in 1 s, both with the dragger itself dragged by an enemy (D2: a dragged chonk keeps its drag
  and pays out chain). With a free dragger growth stays under walk speed. Not a bug.
- Note (no fix needed): `ov`/`row_chain` hide a dragged thrower's trailing chain that the server still cuts; it
  lies within ON_DRAGGER (12 u) of the dragger's drawn chain, so a Wall over it is over a visible chain.
- Security: no new endpoint, input or dependency; `ov` is server-made. Pods unchanged.
