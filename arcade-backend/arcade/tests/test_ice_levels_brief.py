"""Ice Shenanigans: 9 levels, one new thing each, the new surface first met in a lake (docs/arcade/ice-shenanigans.md
"Brief: tps feedback 2026-12-17", Done means 6-7; plan docs/feedback-2026-12-17.md step 15; tps 446dbf94 "when you
introduce something new, it should be easy at first (eg. big lake to skate in with infrequent obstacles) and then over
time it calls for more precision. reverse ice this thin where you can't really turn around is like final level hard").

Measured from the maps (icegen.survey reads the map, not the generator's plan). Plan step 16 picks the final knobs and
seeds; these tests hold whatever it picks to the brief. Run with -s to print the step-17 table."""
import time

import pytest

from arcade import catalog
from arcade.games import escape, icegen, levels, shroomgen
from arcade.games.levels import ICE, ICE_LEVELS

NAMES = ["Bunny Slope", "Mirror Lake", "Zig and Zag", "Frostbite Run", "Black Ice Bend", "Glacier Maze",
         "Teleport Tundra", "Ripple Rink", "The Long Freeze"]
# brief table: ordinary lane, narrowest mirror lane, monster cap (None: today's L6), special-ice share limit
LANE = [5, 5, 5, 4, 4, 4, 3, 3, 3]
MIRROR = [None, 5, 5, 4, 4, 4, 4, 4, 3]
CAP = [5, 5, 6, 8, 9, 10, 11, 12, None]
SHARE = [0.0, 0.25, 0.30, 0.35, 0.40, 0.45, 0.50, 0.55, None]
SURFACES = ["", "m", "mf", "mf", "mfu", "mfu", "mfu", "mfu", "mfu"]  # what each level may have
KINDS = [{"wolf"}] * 3 + [{"wolf", "pack"}] * 2 + [{"wolf", "pack", "centaur"}] + [{"wolf", "pack", "centaur", "troll"}] * 3
NEW = {2: ("surface", "m"), 3: ("surface", "f"), 4: ("kind", "pack"), 5: ("surface", "u"), 6: ("kind", "centaur"),
       7: ("kind", "troll"), 8: ("ripples", None)}
HINT_WORD = {2: "MIRROR", 3: "FAST", 4: "goblin", 5: "black ice", 6: "centaur", 7: "troll", 8: "ripple"}
IDS = [f"L{i + 1}" for i in range(9)]


# W hard (s) per the brief's column: (first two of the level's new monster kind, all monsters); None = "-"
W_BRIEF = [(1.5, 1.5), (None, 1.5), (None, 1.5), (1.5, 1.2), (None, 1.2), (1.5, 1.0), (1.5, 0.6), (None, 0.6), (None, 0.6)]  # L7/L8 0.8 -> 0.6: wolf speed decision
NEW_KIND = {4: "pack", 6: "centaur", 7: "troll"}
HIT = escape.R + escape.ENEMY_R


def window(e, mult=1.25):
    """The 2026-12-11 box formula (safe window, s) at the worst line across a mover's path, on hard (enemy x 1.25):
    (span - 2 hit - file) / v + pause - 2 hit / ice speed. Wolves and goblin files pace at 70 u/s x speed with
    TURN_PAUSE; centaurs gallop at 200 u/s x speed and rest `rest` s; a troll's window is its wind-up (the tell)."""
    sp = e.get("speed", 1.0) * mult
    if e["type"] == "guard":
        return e.get("windup", 0.0)
    (ac, ar), (bc, br) = e["path"] if e["type"] in ("patrol", "pack") else (e["a"], e["b"])
    span = (abs(bc - ac) + abs(br - ar)) * escape.T
    if e["type"] == "charge":
        return (span - 2 * HIT) / (200 * sp) + e.get("rest", 1.0) - 2 * HIT / escape.ICE_SPEED
    file = (e.get("n", 1) - 1) * e.get("gap", 0.9) * escape.T if e["type"] == "pack" else 0.0
    return (span - 2 * HIT - file) / (70 * sp) + escape.TURN_PAUSE - 2 * HIT / escape.ICE_SPEED


def windows(L, lv):
    """(W of the first two of the level's new kind or None, min W of every monster)."""
    new = NEW_KIND.get(lv)
    first2 = [window(e) for e in L["enemies"] if icegen.KIND_OF[e["type"]] == new][:2] if new else []
    return (min(first2) if first2 else None), min(window(e) for e in L["enemies"])


def _survey(i):
    return icegen.survey(ICE[i], ICE_LEVELS[i][5].get("lake"))


SV = [_survey(i) for i in range(len(ICE))]


def test_nine_levels_in_the_briefs_order_and_the_level_select_offers_them():
    assert [r[1] for r in ICE_LEVELS] == NAMES and [L["name"] for L in ICE] == NAMES
    keys = {s["key"]: s for s in catalog.GAMES["ice-shenanigans"].schema}
    assert keys["start_level"]["max"] == len(ICE_LEVELS) == catalog.ICE_LEVEL_COUNT == 9
    shroom = {s["key"]: s for s in catalog.GAMES["sugar-rush"].schema}
    assert shroom["start_level"]["max"] == 6  # the other mazes keep theirs


@pytest.mark.parametrize("lv", range(2, 10), ids=IDS[1:])
def test_each_hint_names_only_its_new_thing(lv):
    hint = ICE_LEVELS[lv - 1][2]
    if lv == 9:
        assert hint.startswith("Everything at once")
        return
    assert hint.startswith("New:") and HINT_WORD[lv].lower() in hint.lower()
    assert not any(w.lower() in hint.lower() for k, w in HINT_WORD.items() if k != lv)


@pytest.mark.parametrize("i", range(9), ids=IDS)
def test_nothing_appears_before_its_level_and_the_new_thing_appears_on_it(i):
    lv, sv, L = i + 1, SV[i], ICE[i]
    surfaces = {ch for row in L["map"] for ch in row} & set("fmu")
    assert surfaces <= set(SURFACES[i]) and set(sv["kinds"]) <= KINDS[i]
    assert bool(L["ripples"]) == (lv >= 8)
    if lv in NEW:
        what, x = NEW[lv]
        assert (x in surfaces) if what == "surface" else (x in sv["kinds"]) if what == "kind" else L["ripples"]
    if lv in (2, 3, 5):  # and its first route tile is on its own level's lake (below), not before it
        assert sv["lake"]["surface"] == NEW[lv][1]


@pytest.mark.parametrize("lv", [2, 3], ids=["L2", "L3"])
def test_mirror_and_fast_ice_first_appear_as_a_big_empty_lake(lv):
    lake = SV[lv - 1]["lake"]
    seed, name, hint, hard, first, kn = ICE_LEVELS[lv - 1]
    st = icegen.generate(seed, name, hint, hard, first=first, tries=1, knobs=kn)[1]
    assert lake["fits"] and min(lake["size"]) >= 9 and max(lake["size"]) >= 12  # an open 9 x 12 of that surface
    assert lake["monsters"] == 0 and lake["section"] == 1
    assert lake["plain_before"] >= 2 * LANE[lv - 1]  # >= 2 cells of plain ice lead in
    assert st["lake"]["cell"] >= 8  # 8 or more route cells after the start


def test_black_ice_first_appears_as_a_lined_up_straight():
    lake = SV[4]["lake"]
    lanes = ICE_LEVELS[4][5]["lanes"]
    assert lake["surface"] == "u" and lake["section"] == 1 and lake["monsters"] == 0
    assert lake["width"] >= 5  # in a 5-tile lane
    assert lake["run"] >= icegen.BLACK_CELLS * lanes["u"]  # >= 4 cells straight
    assert lake["lined_up"] >= 2 * lanes["."]  # entered from 2+ cells of plain ice lined up with it
    assert lake["ahead"] >= 1  # plain ice straight ahead where it ends


@pytest.mark.parametrize("i", range(9), ids=IDS)
def test_lane_widths_margins_monsters_and_share(i):
    sv = SV[i]
    assert sv["lanes"]["."] == LANE[i]
    if MIRROR[i]:
        assert sv["lanes"]["m"] >= MIRROR[i]
        if i + 1 < 9:  # mirror lanes keep a U-turn plus a wrong-way correction (m >= 60) until the last level
            assert sv["margin"]["m"] >= 60
    if CAP[i] is not None:
        assert sv["monsters"] <= CAP[i]
    if SHARE[i] is not None:
        assert sv["share"] <= SHARE[i] + 1e-9


def test_three_tile_mirror_lanes_only_on_the_last_level():
    assert [sv["lanes"].get("m", 99) <= 3 for sv in SV] == [False] * 8 + [True]


def test_lane_margin_matches_the_brief():
    # D = 2v / TURN: 48 u on plain/mirror ice, 79 u on fast ice; m = lane - (D + 2R)
    for w, plain, fast in ((5, 94, 63), (4, 62, 31), (3, 30, -1)):
        assert icegen.lane_margin(w, ".") == pytest.approx(plain, abs=0.5)
        assert icegen.lane_margin(w, "m") == pytest.approx(plain, abs=0.5)
        assert icegen.lane_margin(w, "f") == pytest.approx(fast, abs=0.5)
    assert icegen.lane_margin(5, ".", speed=0.85) > icegen.lane_margin(5, ".")  # easy: slower ice, more room


@pytest.mark.parametrize("lake", ["m", "f", "u"])
def test_any_seed_with_a_lake_knob_keeps_the_lake_rules(lake):
    kn = icegen.knobs(5 if lake != "u" else 4, lanes={"u": 5} if lake == "u" else None, surfaces="mfu", lake=lake)
    for seed in (101, 102, 103):
        got = icegen.search(seed, "x", "", 0.3, kn, tries=300)
        assert got, seed
        _, L, st = got
        sv = icegen.survey(L, lake)
        assert min(sv["first"].values()) >= 0 and sv["lake"]["section"] == 1 and sv["lake"]["monsters"] == 0
        assert sv["first"][lake] == sv["lake"]["at"] and st["lake"]["cell"] >= 8
        if lake == "u":
            assert sv["lake"]["width"] >= 5 and sv["lake"]["run"] >= icegen.BLACK_CELLS * 5
        else:
            assert sv["lake"]["fits"]


def test_cap_ease_and_need_knobs():
    kn = icegen.knobs(3, cap=4, need={"pack": 1}, ease={"kind": "pack", "n": 1, "speed": 0.5})
    base = icegen.knobs(3, need={"pack": 1})
    k, L, _ = icegen.search(5, "x", "", 0.6, kn, tries=300)
    L0, _ = icegen.generate(5, "x", "", 0.6, first=k, tries=1, knobs={**base, "cap": 4})
    assert len(L["enemies"]) <= 4 and any(e["type"] == "pack" for e in L["enemies"])
    first_pack = lambda lv: next(e for e in lv["enemies"] if e["type"] == "pack")
    assert first_pack(L)["speed"] == pytest.approx(round(first_pack(L0)["speed"] * 0.5, 2))


def test_special_ice_share_climbs_from_mirror_lake_to_the_long_freeze():
    """Brief: special share climbs L2 -> L9 (each level's limit is in SHARE)."""
    shares = [sv["share"] for sv in SV[1:]]
    assert shares == sorted(shares) and shares[0] > 0, shares


def test_every_kind_met_so_far_is_on_each_level():
    assert [set(sv["kinds"]) for sv in SV] == KINDS


@pytest.mark.parametrize("i", range(3), ids=IDS[:3])
def test_wolves_leave_l1s_window_on_the_five_tile_levels(i):
    """Brief W column L1-L3: every monster W hard >= 1.5 s (L2/L3 wolves pace the whole lane, like Bunny Slope's)."""
    assert all(window(e) >= 1.5 for e in ICE[i]["enemies"]), [round(window(e), 2) for e in ICE[i]["enemies"]]


@pytest.mark.parametrize("lv", [4, 6], ids=["L4 pack", "L6 centaur"])
def test_the_first_two_of_a_new_moving_kind_leave_a_one_and_a_half_second_window(lv):
    assert windows(ICE[lv - 1], lv)[0] >= 1.5


def test_every_level_builds_on_its_first_try_and_all_levels_build_within_a_second():
    """Tech R2: each shipped seed generates on its first try; Ice + Shroom levels together build in <= 1.0 s."""
    t0 = time.process_time()
    for seed, name, hint, hard, first, kn in ICE_LEVELS:
        icegen.generate(seed, name, hint, hard, first=first, tries=1, knobs=kn)
    for seed, name, hint, lv, first in levels.SHROOM_LEVELS:
        shroomgen.generate(seed, name, hint, lv, first=first, tries=1)
    took_s = time.process_time() - t0
    if took_s > 1.0:  # cto I2b: the budget; CI asserts ~2x so a loaded Mac never blocks a deploy
        print(f"\nWARNING: Ice + Shroom levels build s {took_s} over its 1.0 budget (cto I2b)")
    assert took_s <= 2.0


def test_review_table(capsys):
    """Done means 7, printed for the step-17 review (pytest -s)."""
    rows = []
    for i, (sv, L) in enumerate(zip(SV, ICE)):
        lake = sv.get("lake")
        lk = "" if not lake else (f" lake {lake['surface']} {lake.get('size') or (lake['width'], lake['run'])} "
                                  f"monsters {lake['monsters']}")
        w2, wall = windows(L, i + 1)
        b2, ball = W_BRIEF[i]
        wt = (f" W hard first-two {'-' if w2 is None else f'{w2:.2f}'} (brief {b2 or '-'}) all {wall:.2f} (brief {ball})"
              + ("" if (w2 is None or w2 >= b2) and wall >= ball else " GAP"))
        rows.append(f"L{i + 1} {L['name']:16} first {sv['first']} lanes {sv['lanes']} m {sv['margin']} "
                    f"monsters {sv['monsters']} {sv['kinds']} share {sv['share']:.2f} ripples {len(L['ripples'])}{lk}{wt}")
    with capsys.disabled():
        print("\nIce levels (brief 2026-12-17):\n" + "\n".join(rows))
    assert len(rows) == 9


@pytest.mark.parametrize("i", range(9), ids=IDS)
def test_every_monster_leaves_the_briefs_window_on_hard(i):
    """Brief W column "all": every monster's W hard (box formula) meets the level's floor (fix 2026-12-17)."""
    assert windows(ICE[i], i + 1)[1] >= W_BRIEF[i][1]


@pytest.mark.parametrize("i", [6, 7, 8], ids=IDS[6:])
def test_three_tile_lane_levels_keep_brisk_wolves(i):
    """Wolf speed decision (step 17 re-check): W hard "all" >= 0.6 on L7-L9 and their wolves (3-tile lanes) move at
    speed 0.45-0.55, not slower than L1's; the knob itself is 0.6 on all three."""
    assert ICE_LEVELS[i][5]["w_hard"][1] == 0.6 and windows(ICE[i], i + 1)[1] >= 0.6
    span = lambda e: abs(e["path"][1][0] - e["path"][0][0]) + abs(e["path"][1][1] - e["path"][0][1])
    # wolves in 3-tile lanes (wall to wall: 2 tiles of path); L7's 4-tile mirror lanes give a 3-tile path and a faster
    # wolf for the same 0.6 s window
    wolves = [e["speed"] for e in ICE[i]["enemies"] if e["type"] == "patrol" and span(e) == 2]
    assert wolves and all(0.45 <= v <= 0.55 for v in wolves), wolves


@pytest.mark.parametrize("lv", [4, 6, 7], ids=["L4 pack", "L6 centaur", "L7 troll"])
def test_the_first_two_of_each_new_kind_meet_the_first_column(lv):
    assert windows(ICE[lv - 1], lv)[0] >= W_BRIEF[lv - 1][0]


def test_generator_window_matches_the_review_formula():
    for L in ICE:
        for e in L["enemies"]:
            assert icegen.window(e) == pytest.approx(window(e))


@pytest.mark.parametrize("w", [0.6, 0.8, 1.2, 1.5])
def test_fit_window_solves_speed_for_the_target(w):
    """The speed comes from the box formula solved for W (no search): W >= target, and within 0.01 speed of it."""
    assert icegen.HIT == HIT
    wolf = {"type": "patrol", "path": [[1, 5], [4, 5]], "speed": 3.0}
    assert icegen._fit_window(wolf, w) and window(wolf) >= w
    faster = {**wolf, "speed": wolf["speed"] + 0.01}
    assert window(faster) < w
    troll = {"type": "guard", "windup": 0.4}
    assert icegen._fit_window(troll, w) and troll["windup"] == w


@pytest.mark.parametrize("i", range(3, 9), ids=IDS[3:])
def test_wolves_pace_wall_to_wall_from_l4(i):
    """Wolves in 4/3-tile lanes cross the whole lane (a 4-tile lane = 3 tiles centre to centre)."""
    spans = {abs(b[0] - a[0]) + abs(b[1] - a[1]) for e in ICE[i]["enemies"] if e["type"] == "patrol"
             for a, b in [e["path"]]}
    assert spans and min(spans) >= 2
    if i < 6:  # L4-L6: 4-tile lanes everywhere
        assert spans == {3} or spans == {3, 4}
