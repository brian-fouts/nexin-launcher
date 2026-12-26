"""Of Fire and Fang, the town plan's offer, vote and switch (docs/arcade/of-fire-and-fang.md "Numbers (TP)" items 5 and 8,
docs/tech TP-R5 to TP-R13; build plan step 26). Set-up states only, no matches."""
import json
import math
import os
import pathlib
import random
import statistics
import time

import pytest

from arcade.games import fang, fang_botnight, fang_creatures, fang_maps, fang_night, fang_plans as P, fang_sabotage
from arcade.games import fang_sunrules, fang_town as T, fang_vampire, fang_visit
from arcade.games import fang_village as fv
from arcade.tests.fang_leaks import WATCHER, assert_human_blind, assert_vampire_blind
from arcade.tests.test_fang_repair import DT, FALL, H, V, build, clock, game, said, see, workers
from arcade.tests.timing import perf_scale, tickwise_min

FIXTURE = pathlib.Path(__file__).resolve().parents[3] / "arcade-frontend" / "src" / "games" / "fangTown.fixture.json"
SPEEDS = ("slow", "normal", "fast")


# ------------------------------------------------------------------------------------------------------- set-up
def sent(m):
    """As it arrives from a browser."""
    return json.loads(json.dumps(m))


def vote(g, p, r=None):
    return sent({"t": "plan", "a": "vote", "p": p, "r": g.town_rounds if r is None else r})


def propose(p):
    return sent({"t": "plan", "a": "propose", "p": p})


def act(g, pid, m):
    g._follow_t = {}
    g.fx = []
    g.command(pid, m)
    return said(g, pid)


def finish(g):
    """The open vote runs out."""
    g.t = max(g.t, g.town_round.end)
    g.fx = []
    g._town_tick()
    return [e for e in g.fx if e["k"] == "plan"]


def decide(g, p, pid="h0"):
    """The first vote is over and plan p is in force."""
    act(g, pid, vote(g, p))
    if p not in [q for q, _ in g.town_round.picks.values()]:
        g.town_default = p
    finish(g)
    assert g.town_plan == p


def ready(g, pid="h0", t=200.0):
    """A living hero at the storehouse, by day, long after the last vote."""
    clock(g, t)
    g.town_ended = -1e9
    b = g.storehouses()[0]
    u = g.units[g.by_pid[pid]]
    u.x, u.y = b.door
    return u


def kill(g, pid):
    g.units[g.by_pid[pid]].alive = False


# ------------------------------------------------------------------------------------------------ R12 the offer
def far(quarry=37, trees=(22, 40), herds=(36, 45)):
    return {"quarry": quarry, "trees": list(trees), "herds": list(herds)}


INF = math.inf


@pytest.mark.parametrize("land,want", [
    (far(), [0, 1, 2]),
    (far(quarry=60, trees=(40,), herds=()), [0, 1, 2]),  # the limits count
    (far(quarry=60.1), [1, 2]),
    (far(trees=(40.1,)), [0, 2]),
    (far(quarry=24, trees=(24,), herds=(36,)), [0, 1]),  # one place 25 to 60 m out is not two
    (far(quarry=90, trees=(39,), herds=()), [0, 1]),  # only Firelight fits; Stone Ring misses by 30 m, Watchposts too: the first of them
    (far(quarry=61, trees=(20,), herds=()), [0, 1]),  # Stone Ring misses by 1 m, Watchposts by 5
    (far(quarry=70, trees=(20,), herds=(62,)), [1, 2]),  # Watchposts by 5 (the woods), Stone Ring by 10
    (far(quarry=INF, trees=(), herds=()), [0, 1]),  # nothing at all: still a choice
])
def test_what_the_land_offers(land, want):
    assert T.fits(land) == want


def test_todays_map_offers_all_three_at_each_size():
    g = game()
    assert g.town_offer == [(0, 0), (1, 0), (2, 0)]
    w = T.walks(g.m, g.map_hash)
    assert w["quarry"] <= 60 and min(w["trees"]) <= 40 and all(25 <= d <= 60 for d in w["herds"])
    sx, sy = g.m["village"]["storehouse"]
    q = g.quarry_node()
    assert math.dist((sx, sy), (q["x"], q["y"])) - 6 <= w["quarry"] <= 2 * math.dist((sx, sy), (q["x"], q["y"]))


def test_buildings_dont_change_the_offer():
    g = game()
    a = T.walks(g.m, g.map_hash)
    T._WALKS.clear()
    for i in range(6):
        build(g, i=i)
    assert T.walks(g.m, g.map_hash) == a


def test_300_seeds_default_evenly_and_draw_nothing_from_the_match():
    n, same = [0, 0, 0], 0
    g = game()
    for seed in range(300):
        g.rng = random.Random(seed)
        g._town_begin()
        n[g.town_default] += 1
        same += g.rng.random() == random.Random(seed).random()
    assert all(75 <= c <= 126 for c in n), n
    assert same == 300


def test_the_same_seed_gives_the_same_default_with_votes_or_without():
    a, b = game(), game()
    act(b, "h0", vote(b, 2))
    assert a.town_default == b.town_default


# ------------------------------------------------------------------------------------------------ R10, R11 the vote
@pytest.mark.parametrize("speed", SPEEDS)
def test_the_first_vote_lasts_30_real_seconds_at_every_speed(speed):
    g = fang.Game({"speed": speed}, random.Random(1))
    g.seat("h0", "H", H)
    g.seat("v0", "V", V)
    g.begin()
    for u in list(g.units.values()):
        u.alive = u.pid is not None
    assert g.town_plan == -1 and "plan" not in g.static("h0")
    n, g.fx = 0, []
    while g.town_round is not None:
        g._win = lambda: None
        g.step(DT)
        n += 1
    assert n * DT == pytest.approx(30.0, abs=DT + 1e-9)
    assert g.town_plan == g.town_default
    assert [(e["p"], e["h"]) for e in g.fx if e["k"] == "plan"] == [(g.town_default, T.DEFAULT)]


def test_most_votes_win():
    g = game(humans=3)
    act(g, "h0", vote(g, 0))
    act(g, "h1", vote(g, 2))
    act(g, "h2", vote(g, 2))
    (e,) = finish(g)
    assert g.town_plan == 2 and (e["p"], e["h"]) == (2, T.VOTED)


@pytest.mark.parametrize("first,then", [(0, 2), (2, 0), (1, 0)])
def test_a_tie_goes_to_the_plan_picked_first_also_within_one_tick(first, then):
    g = game(humans=2)
    act(g, "h1", vote(g, first))
    act(g, "h0", vote(g, then))
    finish(g)
    assert g.town_plan == first


def test_a_changed_vote_counts_from_its_new_time_the_same_again_keeps_it():
    g = game(humans=2)
    act(g, "h0", vote(g, 0))
    act(g, "h1", vote(g, 1))
    act(g, "h0", vote(g, 0))  # again: still the first
    assert g._town_tally() == {0: (1, 1), 1: (1, 2)}
    act(g, "h0", vote(g, 2))
    act(g, "h0", vote(g, 0))  # away and back: now the second
    finish(g)
    assert g.town_plan == 1


def test_who_leaves_isnt_counted_and_counts_again_with_the_old_time_when_back():
    g = game(humans=2)
    act(g, "h0", vote(g, 0))
    act(g, "h1", vote(g, 1))
    g.set_connected("h0", False)
    assert set(g._town_tally()) == {1}
    g.set_connected("h0", True)
    finish(g)
    assert g.town_plan == 0  # the tie: h0 was first
    g = game(humans=2)
    act(g, "h0", vote(g, 0))
    act(g, "h1", vote(g, 1))
    g.set_connected("h0", False)
    finish(g)
    assert g.town_plan == 1


def test_a_heros_pick_outlives_the_hero_but_the_dead_dont_vote():
    g = game(humans=2)
    act(g, "h0", vote(g, 1))
    kill(g, "h0")
    act(g, "h0", vote(g, 2))
    finish(g)
    assert g.town_plan == 1


def test_everybody_gone_the_vote_runs_out_and_the_default_comes():
    g = game(humans=2)
    act(g, "h0", vote(g, (g.town_default + 1) % 3))
    for p in ("h0", "h1"):
        g.set_connected(p, False)
    assert finish(g)[0]["h"] == T.DEFAULT and g.town_plan == g.town_default


def test_who_comes_back_sees_the_vote_in_the_first_view():
    g = game(humans=2)
    act(g, "h1", vote(g, 1))
    g.set_connected("h1", False)
    g.tick_no += 7
    assert "pv" not in g.view("h1")
    g.set_connected("h1", True)
    assert g.view("h1")["pv"][5] == 1


def test_a_person_who_joins_a_village_of_bots_can_propose():
    g = game(humans=0, bots=1)
    assert g.town_plan == g.town_default
    assert g.seat("late", "Late", H)
    ready(g, "late")
    p = (g.town_plan + 1) % 3
    assert act(g, "late", propose(p)) == [] and g.town_plan == p


# ------------------------------------------------------------------------------------------------ R9 the act
def state(g):
    r = g.town_round
    return (g.town_plan, g.town_ver, g.town_rounds, g.town_ended, r and (r.no, r.end, dict(r.picks)), dict(g.res), list(g.town_offer))


BAD = [None, 1.0, True, "1", -1, 3, 10 ** 9, [1], {"p": 1}]


@pytest.mark.parametrize("a", ["vote", "propose"])
def test_a_malformed_or_foreign_act_changes_nothing_and_says_nothing(a):  # WB4
    g = game(humans=2, vampires=2, bots=1)
    if a == "propose":
        decide(g, 0)
        for p in ("h0", "h1"):
            ready(g, p)
    bot = next(p for p in g.bots if g._side_of(p) == H)
    good = {"t": "plan", "a": a, "p": 1, "r": g.town_rounds}
    was = state(g)
    for pid in ("v0", bot, WATCHER):
        assert act(g, pid, sent(good)) == [] and state(g) == was and g.fx == [], pid
    for bad in BAD:
        assert act(g, "h0", sent({**good, "p": bad})) == [] and state(g) == was and g.fx == [], bad
    for bad in (None, 1.5, True, "1", [1]):
        assert act(g, "h0", sent({**good, "r": bad})) == [] and state(g) == was and g.fx == [], bad
    for bad in (None, 1, "", "Vote", ["vote"], {"vote": 1}):
        assert act(g, "h0", sent({**good, "a": bad})) == [] and state(g) == was and g.fx == [], bad
    kill(g, "h0")
    assert act(g, "h0", sent(good)) == [] and state(g) == was
    assert act(g, "h1", sent(good)) == [] and state(g) != was  # and the good one does


def test_a_late_vote_never_counts_in_another_round():
    g = game(humans=2)
    decide(g, 0)
    assert act(g, "h0", vote(g, 1, r=1)) == [] and g.town_plan == 0
    ready(g)
    act(g, "h0", propose(1))
    assert g.town_rounds == 2
    act(g, "h1", vote(g, 2, r=1))
    assert set(g.town_round.picks) == {"h0"}


def test_votes_proposals_and_orders_share_one_limit():
    g = game(humans=2)
    g._follow_t, g.fx = {}, []
    for k in range(fv.FOLLOW_RATE):
        g.command("h0", vote(g, k % 3))
    was = state(g)
    g.command("h0", vote(g, 1))
    assert state(g) == was and said(g) == ["too_fast"]
    g.command("h0", sent({"t": "forge", "w": "bow"}))
    g.command("h0", vote(g, 1))
    assert said(g) == ["too_fast"]  # said once a second
    g.command("h1", vote(g, 1))
    assert "h1" in g.town_round.picks  # each person's own
    g.t += 1.1
    g.command("h0", vote(g, 2))
    assert g.town_round.picks["h0"][0] == 2


def test_a_plan_that_isnt_on_offer_cant_be_picked():
    g = game()
    g.town_round.offer = [(0, T.OK), (1, T.SHORT)]
    for p in (1, 2):
        assert act(g, "h0", vote(g, p)) == ["plan_off"] and g.town_round.picks == {}


# ------------------------------------------------------------------------------------------------ item 5: later
def test_a_proposal_asks_the_others_for_30_seconds_with_the_proposers_vote_in():
    g = game(humans=2)
    decide(g, 0)
    u = ready(g)
    assert act(g, "h0", propose(1)) == []
    r = g.town_round
    assert (r.no, r.end, r.by, r.want) == (2, g.t + 30.0, u.uid, 1) and r.picks == {"h0": (1, 1)} and g.town_plan == 0
    assert act(g, "h1", propose(2)) == ["plan_open"]
    act(g, "h1", vote(g, 0))  # the plan in force can be voted for
    finish(g)
    assert g.town_plan == 1  # the proposer's vote was first


def test_nobody_left_to_vote_the_plan_stays():
    g = game(humans=2)
    decide(g, 0)
    ready(g)
    act(g, "h0", propose(1))
    g.set_connected("h0", False)
    ver = g.town_ver
    (e,) = finish(g)
    assert (e["p"], e["h"]) == (0, T.KEPT) and g.town_plan == 0 and g.town_ver == ver


@pytest.mark.parametrize("other,at_once", [("idle", False), ("away", True), ("dead", True), ("bot", True), ("none", True)])
def test_alone_is_the_only_one_connected_and_alive(other, at_once):
    g = game(humans=1 if other in ("bot", "none") else 2, bots=1 if other == "bot" else 0)
    decide(g, 0)
    if other == "away":
        g.set_connected("h1", False)
    elif other == "dead":
        kill(g, "h1")
    ready(g)
    assert act(g, "h0", propose(2)) == []
    assert (g.town_plan == 2) == at_once == (g.town_round is None)
    if at_once:
        assert [(e["p"], e["h"]) for e in g.fx if e["k"] == "plan"] == [(2, T.AT_ONCE)]
        assert act(g, "h0", propose(1)) == ["plan_wait"]


@pytest.mark.parametrize("speed", SPEEDS)
def test_60_real_seconds_between_votes_at_every_speed(speed):
    g = fang.Game({"speed": speed}, random.Random(1))
    g.seat("h0", "H", H)
    g.seat("v0", "V", V)
    g.begin()
    decide(g, 0)
    end = g.t
    ready(g, t=end + 59.9)
    g.town_ended = end
    assert act(g, "h0", propose(1)) == ["plan_wait"]
    assert next(e["why"] for e in g.fx) == "The next vote can start in 1 s"
    clock(g, end + 60.0)
    assert act(g, "h0", propose(1)) == [] and g.town_plan == 1


@pytest.mark.parametrize("speed", SPEEDS)
def test_only_by_day_until_a_minute_of_game_time_before_nightfall(speed):
    g = fang.Game({"speed": speed}, random.Random(1))
    g.seat("h0", "H", H)
    g.seat("v0", "V", V)
    g.begin()
    decide(g, 0)
    f = fang_maps.time_factor(speed)
    day = fang_maps.DAY_S * f
    for t, ok in [(day - 60 * f - 0.2, True), (day - 60 * f + 0.2, False), (day - 1, False), (day + 5, False),
                  (day + fang_maps.NIGHT_S * f - 1, False), (day + fang_maps.NIGHT_S * f + 1, True)]:
        g.switch_plan(0)
        ready(g, t=t)
        assert act(g, "h0", propose(1)) == ([] if ok else ["plan_night"]), t
        assert g.town_plan == int(ok)


def test_only_a_hero_at_a_standing_storehouse():
    g = game()
    decide(g, 0)
    u = ready(g)
    b = g.storehouses()[0]
    u.x, u.y = b.cx + 8.1, b.cy
    assert act(g, "h0", propose(1)) == ["plan_far"]
    u.x = b.cx + 7.9
    b.done = False
    assert act(g, "h0", propose(1)) == ["plan_far"]
    b.done = True
    assert act(g, "h0", propose(1)) == [] and g.town_plan == 1


def test_firelight_needs_one_nights_wood_unless_it_is_the_plan_in_force():
    g = game()
    decide(g, 0)
    ready(g)
    g.res["wood"] = 15
    assert act(g, "h0", propose(1)) == ["plan_off"] and g.static("h0")["offer"] == [[0, 0], [1, 2], [2, 0]]
    g.res["wood"] = 16
    assert act(g, "h0", propose(1)) == [] and g.town_plan == 1
    g.res["wood"] = 0
    ready(g)
    g.town_dawn()
    assert g.town_offer == [(0, 0), (1, 0), (2, 0)] and g.town_plan == 1
    assert act(g, "h0", propose(1)) == []  # the one in force can always be chosen (again)


def herds_only(g, monkeypatch):
    """A land where Watchposts lives by its herds."""
    monkeypatch.setitem(T._WALKS, g.map_hash, far(quarry=37, trees=(20,), herds=(36, 45, 45)))


def hunted_out(g):
    for u in g.units.values():
        if u.herd is not None:
            u.alive = False
    g._herds = None


def test_watchposts_goes_off_the_offer_when_the_humans_know_the_herds_are_gone(monkeypatch):
    g = game()
    decide(g, 0)
    herds_only(g, monkeypatch)
    hunted_out(g)
    for u in g.units.values():
        if u.side == H:
            u.x, u.y = g.play[2] - 3, g.play[1] + 3
    g.town_dawn()
    assert g.town_gone == set() and (2, 0) in g.town_offer  # nobody has seen it
    v = workers(g)[0]
    for h in g.m["herds"]:
        v.x, v.y = h["x"], h["y"]
        g._town_herds()
    assert g.town_gone == {0, 1, 2}
    ready(g)
    assert act(g, "h0", propose(2)) == ["plan_off"] and (2, T.GONE) in g.town_offer


# ------------------------------------------------------------------------------------------------ all-bot villages
def test_a_village_of_bots_takes_the_default_at_once_and_never_votes():
    g = game(humans=0, bots=3)
    assert g.town_plan == g.town_default >= 0 and g.town_round is None and g.town_rounds == 0
    assert not [e for e in g.fx if e["k"] == "plan"]


def test_it_changes_only_at_a_dawn_when_its_plan_is_off_the_offer():
    seen = set()
    for seed in range(12):
        g = game(humans=0, bots=3)
        g._town_rng = random.Random(seed)
        g.switch_plan(T.FIRELIGHT)
        g.fx = []
        g.res["wood"] = 16
        g.town_dawn()
        assert g.town_plan == T.FIRELIGHT
        g.res["wood"] = 15
        g._town_tick()
        assert g.town_plan == T.FIRELIGHT  # not before the dawn
        g.town_dawn()
        seen.add(g.town_plan)
        assert g.fx == [] and g.town_rounds == 0
    assert seen == {T.STONE_RING, T.WATCHPOSTS}


def test_a_dawn_of_the_match_asks_for_it():
    g = game()
    decide(g, 0)
    g.res["wood"] = 3
    g.phase = "dawn"
    g._dawn = lambda: None
    g.on_phase("night", "dawn")
    assert (1, T.SHORT) in g.town_offer


# ------------------------------------------------------------------------------------------------ R13 the switch
def shape(g):
    return (sorted((b.bid, b.kind, b.x0, b.y0, b.done, b.hp, b.stone, b.owner) for b in g.buildings.values()), dict(g.res),
            [(u.uid, u.job, u.leader, u.by_hand, u.mend) for u in g.units.values()], g.nav.nav_version, g.static_version)


@pytest.mark.parametrize("share", [0, 0.5, 1])
@pytest.mark.parametrize("a,b", [(a, b) for a in range(3) for b in range(3) if a != b])
def test_a_switch_touches_nothing_that_stands_and_swaps_the_missing_pieces(a, b, share):
    g = game()
    decide(g, a)
    g.res.update(wood=9999, stone=9999)
    pieces = g.town_lays[a]["pieces"]
    have = P._standing(g)
    for p in pieces[:round(share * len(pieces))]:
        if P.ident(p) not in have:
            x, y = P.spot(g, p)
            see(g, g.place_building(p[0], x, y, f=p[3], done=True))
    ready(g)
    was, stands = shape(g), P._standing(g)
    assert act(g, "h0", propose(b)) == [] and g.town_plan == b
    assert shape(g) == was
    i, ver, rows = g.static("h0")["plan"]
    assert i == b and len(rows) == len(g.town_lays[b]["pieces"])
    line = {P.ident(p) for p in g.town_lays[b]["line"]}
    old = {P.ident(p) for p in pieces[:round(share * len(pieces))]}
    assert len(line & stands) == len(line & old)  # every wall that stood on this plan's line still counts
    if g.town_lays[a]["line"] and P.PLANS[P.PLAN_IDS[a]][8]["line"] == P.PLANS[P.PLAN_IDS[b]][8]["line"]:
        assert len(line & old) == sum(p[0] in P.WALLS for p in pieces[:round(share * len(pieces))])


def test_what_was_taken_down_stays_out_until_a_plan_is_chosen_again():
    g = game()
    decide(g, 0)
    p = g.town_lays[0]["pieces"][3]
    n, ver = len(g.static("h0")["plan"][2]), g.town_ver
    g.town_out.add(P.ident(p))
    g.town_ver += 1
    assert len(g.static("h0")["plan"][2]) == n - 1 and g.static("h0")["ring_n"] == 24
    ready(g)
    act(g, "h0", propose(0))  # the same plan, chosen again
    assert g.town_out == set() and len(g.static("h0")["plan"][2]) == n and g.town_ver == ver + 2


def test_each_plan_is_read_with_its_own_outline(monkeypatch):  # TP-R24
    lines = {s: dict(d) for s, d in P.LINES.items()}
    lines[8]["long"] = P.rect_line(12, 16, (-5, -8), (1, -8))
    plans = {k: dict(v) for k, v in P.PLANS.items()}
    plans[P.WATCHPOSTS][8] = {**plans[P.WATCHPOSTS][8], "line": "long"}
    real = P.layout
    monkeypatch.setattr(P, "layout", lambda p, s0, n: real(p, s0, n, lines, plans))
    g = game()
    decide(g, 0)
    assert g.static("h0")["ring_n"] == 24
    g.switch_plan(2)
    st = g.static("h0")
    assert st["ring_n"] == 26 == sum(r[0] < 2 for r in st["plan"][2])


# ------------------------------------------------------------------------------------------------ R5, R6 the static
@pytest.mark.parametrize("h,v", [(1, 1), (3, 3), (6, 6), (6, 1)])
def test_the_humans_static_carries_the_whole_plan_and_ring_n(h, v):
    g = game(humans=h, vampires=v)
    assert not {"plan", "ring_n", "offer"} & set(g.static("h0"))
    for p in range(3):
        g.switch_plan(p)
        st = g.static("h0")
        lay = g.town_lays[p]
        assert st["plan"][:2] == [p, g.town_ver] and st["ring_n"] == len(lay["line"]) and st["offer"] == [[0, 0], [1, 0], [2, 0]]
        assert [(fv.KINDS[k], x, y, f) for k, x, y, f in st["plan"][2]] == [(q[0], *P.spot(g, q), q[3]) for q in lay["pieces"]]
        assert len(json.dumps(st["plan"], separators=(",", ":"))) <= 3072


def test_a_change_resends_each_humans_static_once_and_nobody_elses():
    g = game(humans=2, vampires=2)
    others = ("v0", "v1", WATCHER)

    def keys():
        return {p: g.static_key(p) for p in ("h0", "h1") + others}
    k0 = keys()
    act(g, "h0", vote(g, 1))
    act(g, "h1", vote(g, 1))
    assert keys() == k0  # an open vote is in the view alone
    finish(g)
    k1 = keys()
    assert k1["h0"] == k1["h1"] != k0["h0"] and all(k1[p] == k0[p] for p in others)
    ready(g)
    act(g, "h0", propose(2))
    assert keys() == k1
    finish(g)
    k2 = keys()
    assert k2["h0"] != k1["h0"] and all(k2[p] == k0[p] for p in others)
    g.town_out.add(P.ident(g.town_lays[2]["pieces"][0]))
    g.town_ver += 1
    k3 = keys()
    assert k3["h0"] != k2["h0"] and all(k3[p] == k0[p] for p in others)


# ------------------------------------------------------------------------------------------------ R7 the view
def test_an_open_vote_in_the_view():
    g = game(humans=3)
    uid = g.by_pid["h1"]
    act(g, "h0", vote(g, 2))
    g.tick_no = 40
    assert g.view("h0")["pv"] == [1, 300, g.town_default, 0, -1, 2, [0, 0, 0], [1, 0, 0], [2, 1, 0]]
    assert g.view("h1")["pv"][5] == -1
    decide(g, 0)
    g.tick_no = 40
    assert "pv" not in g.view("h0")
    ready(g, "h1")
    g.res["wood"] = 3
    act(g, "h1", propose(2))
    act(g, "h0", vote(g, 0))
    assert g.view("h2")["pv"] == [2, round(10 * g.t + 300), 0, uid, 2, -1, [0, 1, 0], [1, 0, 2], [2, 1, 0]]


def test_it_goes_out_on_a_change_and_every_2_seconds_50_bytes_a_second_at_most():
    g = game(humans=3)
    g.town_round.end = 6000.0
    act(g, "h0", vote(g, 2))
    g.town_changed = -1e9
    size, got = 0, []
    for g.tick_no in range(200, 400, g.SEND_EVERY):
        v = g.view("h0")
        if "pv" in v:
            got.append(g.tick_no)
            size += len(json.dumps({"pv": v["pv"]}, separators=(",", ":"))) - 1
    assert got == [200, 240, 280, 320, 360] and size / 10 <= 50
    g.tick_no = 211
    assert "pv" not in g.view("h0")
    act(g, "h1", vote(g, 1))
    g.tick_no = 212
    assert "pv" in g.view("h0")
    g.tick_no = 214
    assert "pv" not in g.view("h0")


# ------------------------------------------------------------------------------------------------ R8 leaks
def start(p=0):
    """No vote open, plan p in force; everybody stands still, far from the vampires."""
    def go(g):
        g.town_round = None
        g.switch_plan(p)
        ready(g)
    return go


def open_vote(end, picks=()):
    def go(g):
        ready(g)
        g.town_round.end = g.t + end
        for pid, p in picks:
            act(g, pid, vote(g, p))
    return go


def then(first, *acts):
    def go(g):
        first(g)
        for pid, m in acts:
            act(g, pid, m)
    return go


def taken_out(g):
    start(0)(g)
    g.town_out.add(P.ident(g.town_lays[0]["pieces"][5]))
    g.town_ver += 1


@pytest.mark.parametrize("a,b", [
    (start(0), start(1)), (start(1), start(2)),
    (open_vote(2.0), start(2)),
    (open_vote(2.0, [("h0", 1), ("h1", 1)]), open_vote(90.0, [("h0", 2)])),
    (then(start(0), ("h0", propose(1))), start(0)),
    (taken_out, start(0)),
], ids=["plan", "plan2", "open against none", "votes and the end", "proposal", "a piece out"])
def test_no_vampire_or_watcher_learns_of_any_of_it(a, b):
    x, y = assert_vampire_blind(a, b, humans=2, ticks=100)
    x.tick_no = y.tick_no = 40
    assert x.view("h0").get("pv") != y.view("h0").get("pv") or x.static("h0").get("plan") != y.static("h0").get("plan")


def test_a_watcher_of_bots_or_of_a_finished_match_gets_no_plan_either():
    def go(p):
        g = game(humans=0, vampires=0, bots=2)
        g.switch_plan(p)
        g._town_choose(p, T.VOTED)
        return g
    a, b = go(0), go(1)
    for g in (a, b):
        assert g.bots_only()
        assert not any(g.fx_visible(WATCHER, e) for e in g.fx if e["k"] == "plan")
    for end in (None, {"side": H}):
        a.result = b.result = end
        for f in ("static", "static_key", "view"):
            assert json.dumps(getattr(a, f)(WATCHER)) == json.dumps(getattr(b, f)(WATCHER))
        assert not {"plan", "ring_n", "offer"} & set(a.static(WATCHER))


def test_the_event_goes_to_the_humans_alone():
    g = game(humans=2, bots=0, vampires=2)
    act(g, "h0", vote(g, 1))
    (e,) = finish(g)
    assert [p for p in ("h0", "h1", "v0", "v1", WATCHER) if g.fx_visible(p, e)] == ["h0", "h1"]
    g.result = {"side": H}
    assert not g.fx_visible(WATCHER, e) and not g.fx_visible("v0", e)


def test_the_vampires_side_reads_nothing_of_it():
    import inspect
    import re
    for m in (fang_vampire, fang_night, fang_visit, fang_sabotage, fang_sunrules, fang_creatures, fang_botnight, fang_maps):
        assert not re.search(r"(?<!on_)town_|fang_town|plan_act|switch_plan|\.bot_ring", inspect.getsource(m)), m.__name__


def test_the_public_static_holds_no_ring_n():
    g = game()
    decide(g, 0)
    assert not {"plan", "ring_n", "offer"} & (set(g._static_all()) | set(g.static("v0")) | set(g.static(WATCHER)))


def broken_wall(gone):
    def go(g):
        start(0)(g)
        g.res.update(wood=999, stone=999)
        p = g.town_lays[0]["pieces"][4]
        b = g.place_building(p[0], *P.spot(g, p), f=p[3], done=True)
        see(g, b)
        for u in g.units.values():
            if u.side == H:
                u.x, u.y, u.job, u.carry = g.play[0] + 5, g.play[1] + 5, None, None
        g._goto = lambda *a, **k: False
        clock(g, FALL + 60)
        if gone:
            g.destroy_building(b.bid)
        g.hit = b
    return go


def test_a_plan_wall_that_breaks_unseen_changes_nothing_the_humans_get():
    a, b = assert_human_blind(broken_wall(False), broken_wall(True), ticks=40)
    assert a.hit.bid in a.buildings and b.hit.bid not in b.buildings
    assert a.static("h0")["plan"] == b.static("h0")["plan"] and b.hit.bid in [r[0] for r in b.static("h0")["buildings"]]


def test_herds_hunted_out_unseen_dont_show_in_the_offer(monkeypatch):
    def go(gone):
        def f(g):
            start(0)(g)
            herds_only(g, monkeypatch)
            for u in g.units.values():
                if u.side == H and u.pid != "h0":
                    u.x, u.y, u.job, u.carry = g.play[2] - 4, g.play[1] + 4, None, None
            for h in g.units.values():
                if h.herd is not None:
                    h.x, h.y = g.play[0] + 2, g.play[3] - 2
            if gone:
                hunted_out(g)
            g.town_dawn()
        return f
    a, b = assert_human_blind(go(False), go(True), ticks=2)
    assert a.herd_alive(0) and not b.herd_alive(0) and a.town_offer == b.town_offer


# ------------------------------------------------------------------------------------------------ the client's copy
def fixture():
    g = game(humans=2)
    first = g.view("h0")["pv"]
    return {"plans": list(P.PLAN_IDS), "vote_s": T.VOTE_S, "pause_s": T.PAUSE_S, "propose_r": T.PROPOSE_R, "latest_s": T.LATEST_S,
            "why": {"ok": T.OK, "gone": T.GONE, "short": T.SHORT},
            "how": {"voted": T.VOTED, "default": T.DEFAULT, "kept": T.KEPT, "at_once": T.AT_ONCE},
            "vote": vote(g, 2), "propose": propose(1), "pv": first, "kinds": list(fv.KINDS)}


def test_the_clients_copy_of_the_vote_is_the_servers():
    if not FIXTURE.parent.is_dir():
        pytest.skip("arcade-frontend not mounted")
    if os.environ.get("FANG_WRITE_FIXTURES") == "1":
        FIXTURE.write_text(json.dumps(fixture(), indent=1) + "\n")
    assert json.loads(FIXTURE.read_text()) == fixture(), "run FANG_WRITE_FIXTURES=1 pytest -k clients_copy"


# ------------------------------------------------------------------------------------------------ R21 cost
def test_the_town_plans_part_of_a_tick_is_within_its_share():
    from arcade.tests.test_fang import max_load

    def run():
        g = max_load()
        g.bots -= {p for p in g.by_pid if g._side_of(p) == H}
        g._town_open()
        hunted_out(g)  # the herds are looked for each second
        out = []
        for g.tick_no in range(1, 81):
            t0 = time.thread_time()
            g._town_tick()
            for p in g.by_pid:
                if p.startswith("h") and g.tick_no % 2 == 0:
                    g.town_view(p)
            out.append(1000 * (time.thread_time() - t0))
        return out
    ticks = tickwise_min(run)
    print(f"\ntown plans a tick: mean {statistics.mean(ticks):.4f} ms, max {max(ticks):.4f} ms (share 0.03)")
    assert statistics.mean(ticks) <= 0.03 * perf_scale()
