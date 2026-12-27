"""Of Fire and Fang: beside people the bots close the plan's wall by the first dusk, up to two sites a bot (docs/arcade/
of-fire-and-fang.md "Numbers (TP)" item 12, "Done means" 1 to 7). Set-up states, no matches; 8 to 11 were run by hand."""
import itertools
import math
import random

import pytest

from arcade.games import fang, fang_bots, fang_plans as P, fang_town as T, fang_village as fv, fang_walls as W
from arcade.games.fang_village import COST, upkeep_need
from arcade.tests import test_fang_repair as rp
from arcade.tests.test_fang_town import decide
from arcade.tests.timing import cpu_ms, perf_scale, tickwise_min

H, DT = rp.H, rp.DT
PLENTY = dict(wood=9999, stone=9999, food=9999, water=9999)


# ------------------------------------------------------------------------------------------------------- set-up
def village(n=3, plan=T.STONE_RING, skill="normal", at=60.0, res=PLENTY, bots=None):
    """n against n, one person (who does nothing) and bots, the plan in force, a morning's stock; no vampire stirs."""
    g = rp.game(bots=n - 1 if bots is None else bots, vampires=n, skill=skill)
    decide(g, plan)
    rp.clock(g, at)
    g.res.update(res)
    g.vampire_bot = lambda u: None
    return g


def bots_of(g):
    return [u for u in g._players() if u.pid in g.bots and u.side == H]


def hands(g, u):
    g._hands_see(u)
    return g.bot_hands[u.pid]


def is_open(h):
    return h.bid is not None or h.uid is not None


def put(g, item):
    b = g.place_building(item[1], item[2], item[3], f=item[5], done=True)
    assert b is not None, item
    g.hknown_ver += 1
    rp.see(g, b)
    return b


def line_up(g, left):
    """The line stands but for its last `left` pieces, the ones across from the first gate."""
    pieces = [e for e in g._plan_pieces() if e[1][0] == "line"]
    for e in pieces[:len(pieces) - left]:
        put(g, g._piece_item(e))
    assert len(g._wall_plan()[0]) == left


def run(g, s, each=None, stock=PLENTY):
    for _ in range(round(s * g.TICK)):
        if stock:
            g.res.update(stock)
        g.step(DT)
        if each:
            each()


def spots(g):
    return {b.bid: b for b in g.buildings.values() if b.owner in g.bots and b.kind in P.WALLS}


# ------------------------------------------------------------------------------------------------- a. the next piece
@pytest.mark.parametrize("plan", range(3))
@pytest.mark.parametrize("stood", [0, 15])
@pytest.mark.parametrize("n", [2, 4], ids=["two hands", "four hands"])
def test_the_line_grows_as_one_stretch_and_a_hand_stays_at_its_end(n, stood, plan, monkeypatch):
    """Done means 1. Four hands are two at an end, so each goes on every other piece (8 m)."""
    g = village(3, plan)
    monkeypatch.setattr(g, "_hand_cap", lambda: n)
    if stood:
        line_up(g, 30 - stood)
    g.wall_first = lambda: True
    g._wall_plan()
    ring, seen, last, steps = list(g._plan_ring), set(), {}, []

    def look():
        new = [b for bid, b in spots(g).items() if bid not in seen]
        for b in new:
            seen.add(b.bid)
            hand = next(h for u in bots_of(g) for h in g.bot_hands.get(u.pid, ()) if h.bid == b.bid)
            if hand in last:
                steps.append(math.dist(last[hand], (b.cx, b.cy)))
            last[hand] = b.cx, b.cy
        if new:
            up = {g._plan_ident(b.row()) for b in g.buildings.values()}
            runs, n = [], 0
            start = next(i for i, at in enumerate(ring) if at in up)
            for at in ring[start:] + ring[:start + 1]:
                if at in up:
                    runs += [n] if n else []
                    n = 0
                else:
                    n += 1
            assert sum(sorted(runs)[:-1]) <= 3, runs  # all but the way that is still open

    until = g.t + (30 - stood) * 24 / n
    while g.t < until and not (len(seen) == 30 - stood and all(g.buildings[b].done for b in seen)):
        run(g, 1, look)
    print([round(s, 1) for s in steps], len(last))
    assert len(seen) == 30 - stood and all(g.buildings[b].done for b in seen) and len(last) == n
    assert sum(steps) / len(steps) <= (8.0 if n == 2 else 12.0)


def test_a_new_hand_starts_at_the_end_with_fewer_hands():
    g = village(3)
    line_up(g, 20)
    queue = g._wall_plan()[0]
    ends = [item[2:4] for item, far in queue if far == 1]
    assert len(ends) == 2
    a, b = (hands(g, u)[0] for u in bots_of(g))
    b.uid, b.last = rp.workers(g)[0].uid, ends[0]
    first = g._line_item(a, queue)
    assert first[2:4] == ends[1]
    b.last = ends[1]
    assert g._line_item(a, queue)[2:4] == ends[0]
    a.last = ends[0]  # and one with a piece of its own goes on beside it
    b.last = ends[0]
    assert g._line_item(a, queue)[2:4] == ends[0]


# ------------------------------------------------------------------------------------------------- b. the wall first
@pytest.mark.parametrize("n,hands_", [(2, 2), (3, 4), (6, 8)])
@pytest.mark.parametrize("plan", [T.FIRELIGHT, T.WATCHPOSTS])
def test_the_wall_goes_first_from_the_moment_it_needs_every_hand(plan, n, hands_):
    """Done means 2: missing pieces x 8 s >= hands x (seconds to the building stop - 20 s)."""
    g = village(n, plan)
    left = len(g._wall_plan()[0])
    hand = hands(g, bots_of(g)[0])[0]
    moment = left * 8.0 / hands_ + 20.0 + 60.0
    g.left = moment + 1.0
    assert not g.wall_first() and g.hand_next(hand)[1] not in P.WALLS
    g.left = moment
    assert g.wall_first() and g.hand_next(hand)[1] in P.WALLS
    g.left = moment + 30.0
    assert g.wall_first()  # and stays so until it is closed


def test_the_moment_counts_in_the_lobbys_speed():
    from arcade.games import fang_maps
    g = village(3, T.FIRELIGHT)
    f = g._f = lambda: fang_maps.time_factor("fast")
    left = len(g._wall_plan()[0])
    g.left = (left * 8.0 / 4 + 80.0) * f() + 0.5
    assert not g.wall_first()
    g.left -= 0.5
    assert g.wall_first()


def test_from_day_2_a_known_gap_comes_before_a_missing_tower():
    g = village(3, T.WATCHPOSTS)
    line_up(g, 1)
    hand = hands(g, bots_of(g)[0])[0]
    g.left = 500.0
    assert not g.wall_first() and g.hand_next(hand)[1] == "tower"
    g.day = 2
    assert g.hand_next(hand)[1] in P.WALLS
    put(g, g.hand_next(hand))
    assert not g.wall_first() and g.hand_next(hand)[1] == "tower"


def test_without_stone_the_wall_goes_on_and_without_wood_it_waits():
    """Done means 3."""
    g = village(3, T.FIRELIGHT, res=dict(wood=300, stone=0, food=999, water=999))
    hand = hands(g, bots_of(g)[0])[0]
    assert g.hand_next(hand) is None or not COST[g.hand_next(hand)[1]].get("stone")
    g.left = len(g._wall_plan()[0]) * 2.0 + 80.0
    it = g.hand_next(hand)
    assert it[1] in P.WALLS
    keep = g.bot_keep()
    assert keep["wood"] == max(25, g.plan_reserve()[0]) + 40 and keep["stone"] == max(5, g.plan_reserve()[1]) + 10
    g.res["wood"] = keep["wood"] + COST[it[1]]["wood"]
    assert g.hand_next(hand) == it
    g.res["wood"] -= 1
    assert g.hand_next(hand) is None
    was = set(g.buildings)
    g.bot_arm = lambda u: None
    run(g, 5, stock=dict(g.res))
    assert set(g.buildings) == was and not any(v.leader for v in rp.workers(g))


# ------------------------------------------------------------------------------------------------- c. how many
def most_hands(g, s=12):
    """The most hands each bot had at once, and the village; every bot has something to build all the time."""
    most, all_ = {}, [0]

    def look():
        n = {u.pid: sum(map(is_open, g.bot_hands.get(u.pid, ()))) for u in bots_of(g)}
        for pid, k in n.items():
            most[pid] = max(k, most.get(pid, 0))
        all_[0] = max(all_[0], sum(n.values()))
    run(g, s, look, stock=dict(g.res))
    return most, all_[0]


@pytest.mark.parametrize("n,all_", [(2, 2), (3, 4), (6, 8)])
def test_a_second_hand_a_bot_as_long_as_the_village_has_room(n, all_):
    """Done means 4: bots' hands and people's plan builders stay under ceil(workers / 5), and every bot keeps its first."""
    most, together = most_hands(village(n))
    assert together == all_ and min(most.values()) >= 1 and max(most.values()) == 2


def test_peoples_plan_builders_count_and_every_bot_keeps_one():
    g = village(6)
    hero = g.units[g.by_pid["h0"]]
    vs = rp.workers(g)[:4]
    for v in vs:
        v.x, v.y = g._walkable(hero.x, hero.y)
    g.command("h0", {"t": "cmd", "c": "plan", "v": [v.uid for v in vs]})
    assert g._people_hands() == 4 and g._hand_cap() == 8 and g._hands_max() == 5
    most, together = most_hands(g)
    assert together == 5 and set(most.values()) == {1}


@pytest.mark.parametrize("good", ["food", "water"])
def test_no_second_hand_while_the_next_dawn_is_not_covered(good):
    g = village(3)
    need = upkeep_need(sum(u.alive and u.side == H for u in g.units.values()))[good]
    g.res[good] = need
    assert g._dawn_covered() and g._hands_max() == 4
    g.res[good] = need - 1
    assert g._hands_max() == 2
    most, together = most_hands(g)
    assert together == 2 and set(most.values()) == {1}


def one_each(g):
    """Four workers left beside the bot, the only one on wood, water, stone and food each; the soldiers beside them."""
    u = bots_of(g)[0]
    ws = rp.workers(g)
    works = [("gather", next(i for i, n in enumerate(g.nodes) if n["kind"] == k)) for k in ("wood", "water", "stone")]
    for v, job in zip(ws, works + [("hunt", None, True)]):
        v.job, v.x, v.y = job, u.x, u.y
    for v in ws[4:]:
        g.units.pop(v.uid)
    for s in g.units.values():
        if s.kind == fang.SOLDIER:
            s.x, s.y = u.x, u.y
    return u, ws[:4]


def test_the_last_worker_on_a_good_and_a_soldier_are_never_the_second_hand():
    """Done means 5."""
    g = village(2)
    u, ws = one_each(g)
    a, b = hands(g, u)
    a.bid = -1  # the first hand builds
    assert [g._good_of(v) for v in ws] == ["wood", "water", "stone", "food"] and g._lone_goods() == {"wood", "water", "stone", "food"}
    assert g._hand_worker(u, b) is None
    extra = rp.workers(village(2))[5]
    extra.uid, extra.x, extra.y, extra.job = 9001, u.x, u.y, ("gather", next(i for i, n in enumerate(g.nodes) if n["kind"] == "berries"))
    g.units[extra.uid] = extra  # berries and hunting are one: now either may go
    v = g._hand_worker(u, b)
    assert v is not None and v.kind == fang.VILLAGER and v in (extra, ws[3]) and v.leader == u.uid
    a.bid = None
    g._let_go(u, [v])
    b.uid = None
    for v in (extra, *ws[1:]):
        g.units.pop(v.uid)
    assert g._hand_worker(u, a) is ws[0]  # the first hand is as before


def test_a_hand_without_work_goes_back_while_the_other_builds():
    g = village(2)
    run(g, 6)
    u = bots_of(g)[0]
    a, b = hands(g, u)
    assert is_open(a) and is_open(b)
    until = g.t + 20
    while not (a.bid in g.buildings and b.bid in g.buildings and b.uid is not None):
        g.res.update(PLENTY)
        g.step(DT)
        assert g.t < until
    v, job = g.units[b.uid], g.units[b.uid].prev
    g.res.update(wood=0)
    g.buildings[b.bid].work = 99.0
    g.buildings[a.bid].work = -30.0
    seen = []
    run(g, 6, lambda: seen.append((g.t, v.leader, v.job[:2] if v.job else None, a.bid is not None)), stock=None)
    done = next(t for t, _, _, _ in seen if t)
    back = next((t for t, leader, j, other in seen if leader is None and j == job[:2] and other), None)
    if back is None:  # it had still to walk there: from the moment the site stood
        raise AssertionError(seen[-1])
    assert v.leader is None and a.uid is not None and done


# ------------------------------------------------------------------------------------------------- d. dusk
@pytest.mark.parametrize("left,secs,goes", [(6, 61, True), (6, 50, True), (6, 39, False), (7, 61, True), (7, 50, False), (7, 39, False)])
def test_the_last_six_pieces_go_on_until_40_s_before_dusk(left, secs, goes):
    """Done means 6."""
    g = village(3)
    line_up(g, left)
    g.left = float(secs)
    hand = hands(g, bots_of(g)[0])[0]
    it = g.hand_next(hand)
    assert (it is not None) == goes and (it is None or it[1] in P.WALLS)


def test_at_dusk_nobody_waits_beside_a_bot():
    g = village(3)
    rp.clock(g, rp.FALL - 100)
    run(g, 41)
    was = {b.bid for b in g.buildings.values() if b.owner in g.bots}
    assert was
    run(g, 8)
    assert {b.bid for b in g.buildings.values() if b.owner in g.bots} == was
    assert all(v.errand or v.leader is None for v in rp.workers(g))


# ------------------------------------------------------------------------------------------------- e. people first
def test_a_hand_never_builds_a_persons_site_or_what_they_took_out():
    g = village(3)
    first, second = [e for e in g._plan_pieces() if e[1][0] == "line"][:2]
    mine = g.place_building(first[0][0], *first[2], f=first[0][3], owner="h0")
    g.town_out.add(second[1])
    g.town_ver += 1
    run(g, 40)
    assert mine.work == 0 and not mine.done
    assert second[1] not in {g._plan_ident(b.row()) for b in g.buildings.values()} and len(spots(g)) > 6


def test_a_death_in_town_puts_no_torch_of_the_bots_before_the_line():
    """Step 38's torch against a shadow is a village's that only bots run: beside a person every site stays a piece of the plan."""
    g = village(at=60.0)
    lines = [e for e in g._plan_pieces() if e[1][0] == "line"]
    store = g.storehouses()[0]
    w = g._unit(fang.VILLAGER, H, *store.door, 25, 3.0)
    g._taken(w, g._human_pids())
    g.units.pop(w.uid)
    plan, was = {it[1:4] for it in (g._piece_item(e) for e in g._plan_pieces())}, set(g.buildings)
    g.day = 2
    assert g._torch_due(bots_of(g)[0]) and g.shadow_torch(bots_of(g)[0]) is None
    g.day = 1
    run(g, 25)
    new = [b for bid, b in g.buildings.items() if bid not in was]
    assert len(new) >= 2 and all((b.kind, b.cx, b.cy) in plan for b in new) and not g.shadow_torches
    assert len(g._wall_plan()[0]) < len(lines)


def test_a_vote_ends_both_hands_after_what_they_have_paid():
    g = village(3)
    run(g, 8)
    was = set(spots(g))
    g._town_open(1, 1)
    run(g, 12)
    assert g.town_round is not None and set(spots(g)) == was and all(b.done for b in spots(g).values())
    assert not any(is_open(h) for u in bots_of(g) for h in g.bot_hands[u.pid])


def test_a_villager_a_person_takes_is_theirs_and_the_bot_finds_another():
    g = village(2)
    run(g, 6)
    u = bots_of(g)[0]
    h = next(h for h in g.bot_hands[u.pid] if h.bid is not None and h.uid is not None)
    site, v = g.buildings[h.bid], g.units[h.uid]
    site.work = -40.0
    hero = g.units[g.by_pid["h0"]]
    hero.x, hero.y = v.x, v.y
    g.command("h0", {"t": "follow", "v": [v.uid]})
    assert v.leader == hero.uid
    run(g, 4)
    assert v.leader == hero.uid and h.uid not in (None, v.uid) and g.units[h.uid].job == ("build", site.bid)


def test_a_seat_given_to_a_bot_keeps_what_it_had_begun():
    """An own site no hand knows gets a hand."""
    g = village(2)
    u = bots_of(g)[0]
    e = [e for e in g._plan_pieces() if e[1][0] == "line"][0]
    b = g.place_building(e[0][0], *e[2], f=e[0][3], owner=u.pid)
    run(g, 20)
    assert b.done


@pytest.mark.parametrize("how", ["easy", "all bots"])
def test_easy_and_a_village_only_bots_run_never_ask_the_hands(how, monkeypatch):
    """Done means 7: they build as they did; the 44 matches were compared by hand."""
    for name in ("hands_free", "hands_build", "hand_next", "wall_first", "_hands_see"):
        monkeypatch.setattr(fang.Game, name, lambda *a, **k: pytest.fail("asked"))
    if how == "easy":
        g = village(3, skill="easy")
    else:
        g = rp.game(humans=0, bots=3, vampires=3)
        rp.clock(g, 60.0)
        g.vampire_bot = lambda u: None
        own = lambda: [b.owner for b in g.buildings.values() if b.owner in g.bots and not b.done]  # noqa: E731
    run(g, 30, None if how == "easy" else lambda: len(own()) == len(set(own())) or pytest.fail("two sites"))
    assert any(b.owner in g.bots for b in g.buildings.values()) and not g.bot_hands


# ------------------------------------------------------------------------------------------------------- the cost
def test_the_look_of_five_bots_with_two_hands_stays_within_their_budget():
    """A bot's think at 6v6 has 0.3 ms (WB1), with both hands and the whole line in view. The hero's walk is not in it:
    paths have a budget of their own, and it walked to its site before."""
    def replay():
        g, out, walk = village(6), [], []
        real = g._goto
        g._goto = lambda *a, **k: walk.append(cpu_ms(lambda: real(*a, **k)))
        us = bots_of(g)
        run(g, 3)
        for k in range(40):
            for u in us:
                g.hknown_ver += k % 8 == 0  # somebody saw a new piece
                walk.clear()
                out.append(cpu_ms(lambda: (g.hands_free(u), g.hands_build(u))) - sum(walk))
            g.res.update(PLENTY)
            for _ in range(5):
                g.step(DT)
        return out
    ms = sorted(tickwise_min(replay, 5))
    print(f"\ntwo hands at 6v6: a bot's look mean {sum(ms) / len(ms):.3f} ms, median {ms[len(ms) // 2]:.3f}, at most {ms[-1]:.3f} (0.3)")
    assert ms[-1] <= 0.3 * perf_scale()
    assert W.HANDS == 2 and fang_bots.SLOTS == 5


# ------------------------------------------------------------------------------------- with the standing targets
def test_both_workers_of_a_bot_count_at_the_jobs_they_go_back_to_and_are_not_to_spare():
    """ST item 10 b and d, with a second site: also while they finish it after the bot let them go."""
    g = village(2)
    until = g.t + 30
    while True:
        run(g, 0.05)
        hs = [h for h in g.bot_hands.get(bots_of(g)[0].pid, ()) if h.bid is not None and h.uid is not None]
        vs = [g.units[h.uid] for h in hs]
        if len(vs) == 2 and all(v.job[0] == "build" for v in vs):
            break
        assert g.t < until
    was = [g._job_work(v.prev) for v in vs]
    assert None not in was

    def look():
        p = g._town_count()
        workers = [v for v in rp.workers(g)]
        for w in set(was):
            assert p.at[w] == sum((g._job_work(v.prev) if v in vs else g._work_of(v)) == w for v in workers)
            assert p.lent[w] == was.count(w)
        assert "build" not in p.at and not set(vs) & set(p.may)
        g._spare = (0, -1e9)
        assert g.spare_count() <= len(p.may)
        return p.at
    at = look()
    g.hold(bots_of(g)[0])  # a raid starts: they finish what is paid, then go back
    assert all(v.leader is None and v.errand for v in vs)
    assert look() == at


# --------------------------------------------------------------- the page needn't tell people to build while bots do (`bb`)
def beside(**kw):
    from arcade.tests.test_fang_repair import clock as set_clock
    from arcade.tests.test_fang_targets import beside as village
    g = village(**kw)
    set_clock(g, 60.0)
    return g


def flag(g):
    """What the person's page is told, at the next time `pb` goes out."""
    g.tick_no = g.tick_no // 80 * 80 + 48
    v = g.plan_view()
    assert "pb" in v
    return v.get("bb", 0)


def test_the_page_hears_that_bots_build_only_while_they_do():
    for skill, want in (("easy", 0), ("normal", 1), ("hard", 1)):
        assert flag(beside(skill=skill)) == want, skill
    g = beside()
    bots, g.bots = g.bots, {p for p in g.bots if g._side_of(p) != g.HUMANS_SIDE}  # only people
    assert not flag(g)
    g.bots = bots
    g.bots.add("h0")
    assert g.bot_village() and not flag(g)
    g.bots.discard("h0")
    g._town_open(1, 1)
    assert not flag(g)  # a vote: nobody builds
    g.town_round = None
    assert flag(g)
    g.phase = "night"
    assert not flag(g)
    g.phase = "day"
    g._bot_left = (g._bot_left[0], [])  # all they may place stands: what is left is the people's
    assert not flag(g)


def test_the_page_hears_when_the_bots_stop_and_when_they_go_on():
    """No piece of theirs moves for 60 s x f while some are missing. It comes from what the village remembers alone."""
    from arcade.games.fang_walls import IDLE_S
    g = beside()
    bot = next(p for p in g.bots if g._side_of(p) == g.HUMANS_SIDE)
    assert flag(g)
    g.t += IDLE_S * g._f() - 1
    assert flag(g)
    it = g.bot_items()[0]
    b = g.place_building(it[1], it[2], it[3], along_x=it[4], f=it[5], owner=bot)
    b.owner_uid = g.by_pid[bot]
    g._side_sees_buildings(g.HUMANS_SIDE, only=[b], force=True)
    assert flag(g)
    g.t += IDLE_S * g._f() - 1
    assert flag(g)
    for u in g._players():  # fallen where nobody saw it: not told before the standstill tells it
        if u.pid in g.bots:
            u.alive = False
    assert flag(g)
    g.t += 2
    assert not flag(g) and g.bot_items() and g.phase == "day"
    g.destroy_building(b.bid)
    if g.lost_known(b.bid) is not None:
        assert not flag(g)  # lost unseen: no word
    g.hrows.pop(b.bid, None)
    assert flag(g)


def test_only_people_hear_of_the_bots_building():
    g = beside()
    v = next(u.pid for u in g._players() if u.side == g.VAMPIRES_SIDE)
    g.tick_no = 48
    assert g.view("h0").get("bb") == 1 and "bb" not in g.view(v)


# ------------------------------------------------------------------------------------------- a person's forge site at the line
def gap_with_forge(plan=T.FIRELIGHT, owner="h0"):
    """The line stands but for one wall piece, and that is the smith's place of an unfinished forge: (game, piece, forge)."""
    g = village(plan=plan)
    g._wall_plan()
    vy = g.m["village"]["y"]
    line = [g._piece_item(e) for e in g._plan_pieces() if e[1][0] == "line"]
    it = next(i for i in line if i[1] == "wall" and i[4] and 4 < abs(i[2] - g.m["village"]["x"]) < 9 and i[3] < vy)
    b = g.place_building("forge", it[2], it[3] + 3.0, f=0, owner=owner)
    assert g._smith_cell(b.cx, b.cy, 0) in g.nav._cells_in_rect(*g.footprint("wall", it[2], it[3], True))
    for i in line:
        if i is not it:
            put(g, i)
    assert [q[0] for q in g._wall_plan()[0]] == [it]
    return g, it, b


def words(g, pid="h0"):
    """What `pid` alone is told from now on: [line]."""
    out, was = [], g.emit

    def emit(k, **e):
        if k == "word":
            assert e["to"] == pid and e["side"] == H
            out.append(e["line"])
        return was(k, **e)
    g.emit = emit
    return out


def at_side(g, b):
    """The work at forge b is done on open ground beside or behind it."""
    k = g._smith_cell(b.cx, b.cy, b.at)
    return b.at != b.f and bool(g.nav.walk[k]) and not any(
        k in g.nav._cells_in_rect(o.x0, o.y0, o.x1, o.y1) for o in g.buildings.values())


BEFORE = "The wall stands before your forge: work goes on at its side."


@pytest.mark.parametrize("plan", range(3))
@pytest.mark.parametrize("begun", [0.0, 4.0, None])
def test_a_persons_forge_never_keeps_the_bots_from_closing_the_wall(plan, begun):
    """Live check of 50d88759, "Numbers (TP)" 13 a: one piece short all night, for its spot was where the work at a person's
    forge is done. The work gives way, the forge stays as it is: front, place, owner, work. `begun` None: a finished one."""
    g, it, b = gap_with_forge(plan)
    if begun is None:
        g._complete(b, quiet=True)
        rp.see(g, b)
    else:
        b.work = begun

    def mine():
        return b.owner, b.f, b.along_x, b.x0, b.y0, b.x1, b.y1, b.done, b.work, b.row()[9]
    was, said = mine(), words(g)
    run(g, 40)
    assert g._wall_plan()[0] == [] and g.buildings[b.bid] is b and mine() == was
    assert at_side(g, b) and b.at in ((b.f + 1) % 4, (b.f + 3) % 4)
    assert said == [BEFORE]


def test_an_owner_who_is_away_hears_of_the_forge_once_they_are_back():
    g, it, b = gap_with_forge()
    said = words(g)
    g.connected["h0"] = False
    run(g, 20)
    assert g._wall_plan()[0] == [] and at_side(g, b) and said == []
    g.connected["h0"] = True
    run(g, 5)
    assert said == [BEFORE]
    g.connected["h0"] = False
    run(g, 2)
    g.connected["h0"] = True
    run(g, 5)
    assert said == [BEFORE]


def test_the_live_case_closes_by_dusk_on_fast():
    """The line-up it was seen with: 3v3, two Normal bots, Fast, Firelight, a forge site at (84, 60) from second 36 on."""
    g = fang.Game({"bot_skill": "normal", "speed": "fast"}, random.Random(1))
    g.seat("h0", "P", H)
    for side in (H, H, 1, 1, 1):
        g.add_bot(side)
    g.begin()
    g.town_round = None
    g.switch_plan(T.FIRELIGHT)
    b = None
    while g.phase != "night":
        g.step(DT)
        if b is None and g.t >= 36:
            b = g.place_building("forge", 84, 60, f=0, pay=True, owner="h0")
            assert (b.cx, b.cy) == (84, 60)
    assert g._wall_plan()[0] == [] and (b.f, b.owner, b.cx, b.cy, b.done) == (0, "h0", 84, 60, False) and at_side(g, b)


def test_who_works_a_finished_forge_walks_to_its_side_and_goes_on_with_the_same_weapon():
    g, it, b = gap_with_forge()
    g._complete(b, quiet=True)
    rp.see(g, b)
    s = g.smithies[b.bid]
    v = next(u for u in g.units.values() if u.kind == g.VILLAGER and u.alive)
    v.x, v.y = g.nav.center(g._smith_cell(b.cx, b.cy, 1))
    g.hero_bot = lambda u, dt: None
    g.order_forge("h0", [v], b.bid)
    run(g, 12)
    front = (s.x, s.y)
    assert v.state == fv.FORGING and math.dist((v.x, v.y), front) < 0.3 and s.begun[1] > 1
    w, done = s.begun
    wood = g.res["wood"]
    for u in g.units.values():
        if u is not v and math.dist((u.x, u.y), it[2:4]) < 4:
            u.x, u.y = g.m["village"]["x"], g.m["village"]["y"]
    assert g.can_place("wall", it[2], it[3], owner="h0", f=it[5]) is not None
    bot = bots_of(g)[0]
    assert g.can_place("wall", it[2], it[3], owner=bot.pid, f=it[5]) is None  # who works there is no obstacle: it walks over
    wall = g.place_building("wall", it[2], it[3], f=it[5], owner=bot.pid)
    assert wall is not None and (s.x, s.y) != front and s.begun == [w, done] and g.res["wood"] == wood
    run(g, 3)
    g._complete(wall, quiet=True)
    run(g, 6)
    assert v.state == fv.FORGING and math.dist((v.x, v.y), (s.x, s.y)) < 0.3 and s.begun[0] == w and s.begun[1] > done
    ax, ay = b.cx + 0.95, b.cy - 1.7  # the anvil, by its front: it looks there
    assert math.degrees(math.atan2(ay - s.y, ax - s.x)) % 360 == pytest.approx(s.a, abs=1.0) == pytest.approx(v.a, abs=1.0)


def test_only_a_bots_wall_takes_the_ground_before_a_persons_forge_and_only_with_a_free_side():
    g, it, b = gap_with_forge()
    x, y, f = it[2], it[3], it[5]
    for u in g.units.values():
        if math.dist((u.x, u.y), (x, y)) < 12:
            u.x, u.y = g.m["village"]["x"], g.m["village"]["y"]
    no = "The forge needs this spot: build elsewhere"
    bot = bots_of(g)[0].pid
    assert g.can_place("wall", x, y, owner=bot, f=f) is None and b.at == b.f  # asking moves nothing
    assert g.can_place("wall", x, y, owner="h0", f=f) == no
    assert g.can_place("torch", *g.nav.center(g._smith_cell(b.cx, b.cy, 0)), owner=bot) == no
    room, g._smith_room = g._smith_room, lambda *a: False
    assert g.can_place("wall", x, y, owner=bot, f=f) == no
    g._smith_room = room
    b.owner = bot
    assert g.can_place("wall", x, y, owner=bot, f=f) == no  # a bot's own forge: as before
    b.owner = "h0"
    assert g.place_building("wall", x, y, owner=bot, f=f) is not None
    assert g.can_place("torch", *g.nav.center(g._smith_cell(b.cx, b.cy, b.at)), owner="h0") == no  # its side is kept free now


# ------------------------------------------------------------------------------------------- a gap that stays is told (13 c)
def blocked(kind, side="south", bends=False, **kw):
    """The line stands but for one place, and this building of a person's is in it: (game, building). Without `bends` no
    wall fits round it (test_fang_bend has those that do)."""
    g = village(**{"plan": T.FIRELIGHT, **kw})
    if not bends:
        g.bend_for = lambda *a: None
    g._wall_plan()
    v = g.m["village"]
    line = [g._piece_item(e) for e in g._plan_pieces() if e[1][0] == "line"]
    it = next(i for i in line if i[1] == "wall" and i[4] == (side == "south") and (
        i[3] < v["y"] and abs(i[2] - v["x"]) < 9 if side == "south" else i[2] < v["x"] and abs(i[3] - v["y"]) < 9))
    b = g.place_building(kind, it[2], it[3], f=0, owner="h0")
    for i in line:
        if i is not it:
            put(g, i)
    rp.see(g, b)
    return g, b


@pytest.mark.parametrize("kind, side", [("tower", "south"), ("forge", "south"), ("bell", "west"), ("torch", "west")])
def test_a_persons_building_in_the_lines_place_is_left_alone_and_told(kind, side):
    g, b = blocked(kind, side)
    said = words(g)
    run(g, 40)
    line = f"Gap in the {side} wall: your {kind} is in its place."
    assert said == [line] and len(g._wall_plan()[0]) == 1
    assert g.buildings[b.bid] is b and b.work == 0 and not b.done and b.owner == "h0"
    fall = g._night_times()[1]
    rp.clock(g, fall - 63)
    run(g, 1.5)
    assert said == [line]
    run(g, 40)
    assert said == [line] * 2  # once more, 60 s before nightfall


def test_no_gap_line_while_a_piece_can_still_be_built_or_for_a_bots_building():
    g, b = blocked("tower")
    said = words(g)
    b.owner = bots_of(g)[0].pid
    run(g, 5)
    assert said == []
    g, b = blocked("tower")
    said = words(g)
    g.hero_bot = lambda u, dt: None
    other = next(o for o in g.buildings.values() if o.kind == "wall" and o.cy > g.m["village"]["y"] + 9)
    g.destroy_building(other.bid)
    g._side_sees_buildings(H, force=True)
    run(g, 5)
    assert said == [] and len(g._wall_plan()[0]) == 2


def test_a_forge_without_a_free_side_leaves_the_gap_and_says_so():
    g, it, b = gap_with_forge()
    g._smith_room = lambda *a: False
    g.bend_for = lambda *a: None
    said = words(g)
    run(g, 20)
    assert said == ["Gap in the south wall: your forge is in its place."] and b.at == b.f and len(g._wall_plan()[0]) == 1


def test_the_words_reach_the_owner_alone():
    g, b = blocked("tower")
    e = {"k": "word", "side": H, "to": "h0", "line": "x"}
    assert [p for p in g.by_pid if g.fx_visible(p, e)] == ["h0"]
    assert not g.fx_visible("nobody", e)  # a watcher


# ------------------------------------------------------------------------------- who stands on a piece that is due
@pytest.mark.parametrize("n", [1, 4])
@pytest.mark.parametrize("seed", [1, 2])
def test_who_built_a_forge_by_the_line_makes_way_and_the_ring_closes_by_dusk(seed, n):
    """As seen: 3v3, Hard, Fast, Firelight; a forge at (84, 60), front to the wall, the workers sent to it, then nothing."""
    g = fang.Game({"bot_skill": "hard", "speed": "fast"}, random.Random(seed))
    g.seat("h0", "P", H)
    for side in (H, H, 1, 1, 1):
        g.add_bot(side)
    g.begin()
    g.town_round = None
    g.switch_plan(T.FIRELIGHT)
    said, vs, b = words(g), [], None
    while g.phase != "night":
        g.step(DT)
        if b is None and g.t >= 20 and g.tick_no % g.TICK == 0:
            u = g.units[g.by_pid["h0"]]
            g.command("h0", {"t": "place", "k": "forge", "x": 84, "y": 60, "f": 0})
            b = next((b for b in g.buildings.values() if b.kind == "forge"), None)
            if b is None:
                continue
            assert (b.cx, b.cy, b.f) == (84, 60, 0)
            g.t += 1.0  # the orders' limiter
            vs = sorted((v for v in rp.workers(g) if v.leader is None and math.dist((v.x, v.y), (u.x, u.y)) < 25), key=lambda v: math.dist((v.x, v.y), (84, 60)))[:n]
            g.command("h0", {"t": "cmd", "v": [v.uid for v in vs], "c": "build", "tgt": {"id": b.bid}})
            assert len(vs) == n and all(v.job == ("build", b.bid) and v.by_hand for v in vs)
    assert b.done and g._wall_plan()[0] == [] and g.wall_inside() is not None
    assert not [w for w in said if w.startswith("Gap")] and all(v.by_hand for v in vs if v.alive)


def standing(who):
    """The line stands but for one piece, and `who` stands there: (game, the piece, that unit)."""
    g = village(plan=T.FIRELIGHT)
    g._wall_plan()
    line = [g._piece_item(e) for e in g._plan_pieces() if e[1][0] == "line"]
    v = g.m["village"]
    it = next(i for i in line if i[1] == "wall" and i[4] and i[3] < v["y"] and abs(i[2] - v["x"]) < 9)
    for i in line:
        if i is not it:
            put(g, i)
    hero = g.units[g.by_pid["h0"]]
    u = hero if who == "hero" else rp.workers(g)[0]
    for o in g.units.values():
        if o is not u and math.dist((o.x, o.y), it[2:4]) < 5:
            o.x, o.y = v["x"], v["y"]
    if who == "hero":
        u.x, u.y = it[2:4]
    else:
        hero.x, hero.y = it[2], it[3] + 6
        u.x, u.y, u.leader, u.job, u.carry, u.path = it[2], it[3], None, None, None, []
        g._follow_t.clear()
    return g, it, u


GAP = "Gap in the south wall: {} stands in its place."


def test_who_a_person_posted_there_stays_and_the_person_is_told():
    g, it, u = standing("worker")
    g.command("h0", {"t": "cmd", "v": [u.uid], "c": "guard", "tgt": {"x": it[2], "y": it[3]}})
    said = words(g)
    run(g, 4)
    assert said == []
    run(g, 30)
    line = GAP.format("somebody you posted")
    assert said == [line] and u.job == ("hold", *it[2:4]) and len(g._wall_plan()[0]) == 1
    rp.clock(g, g._night_times()[1] - 63)
    run(g, 1.5)
    assert said == [line]
    run(g, 20)
    assert said == [line] * 2 and math.dist((u.x, u.y), it[2:4]) < 1


def test_the_persons_own_hero_isnt_moved_either_and_who_only_passes_hears_nothing():
    g, it, u = standing("hero")
    said = words(g)
    run(g, 3)
    u.y += 6
    run(g, 3)
    assert said == []
    g, it, u = standing("hero")
    said = words(g)
    run(g, 20)
    assert said == ["Gap in the south wall: you stand in its place."] and (u.x, u.y) == it[2:4]
    u.y += 6
    run(g, 40)
    assert g._wall_plan()[0] == [] and len(said) == 1


@pytest.mark.parametrize("job", ["hold", "idle at a bare bush"])
def test_who_only_came_to_stand_there_steps_inside_and_goes_on(job):
    g, it, u = standing("worker")
    u.by_hand = True
    if job == "hold":
        u.job = ("hold", *it[2:4])
        u.stand = u.job, None  # as a site or a teardown leaves it
    else:
        for node in g.nodes:
            if node["kind"] == "berries":
                node["amt"] = 0
        u.job = ("gather", next(n["i"] for n in g.nodes if n["kind"] == "berries"))
    kind, said = u.job[0], words(g)
    run(g, 40)
    assert g._wall_plan()[0] == [] and said == [] and u.job[0] == kind and u.by_hand
    assert g._inside_line(u.x, u.y) and math.dist((u.x, u.y), it[2:4]) < 9


@pytest.mark.parametrize("smith", [False, True])
def test_the_live_spot_before_the_forge_whoever_built_it_or_works_it_with_a_full_rack(smith):
    """The worker stood at (83.4, 57.0) on "hold", or went back there from the forge each time the rack was full."""
    g, it, b = gap_with_forge()
    assert it[2:4] == (84, 57)
    g._complete(b, quiet=True)
    rp.see(g, b)
    v = rp.workers(g)[0]
    v.x, v.y, v.job, v.leader, v.by_hand, v.path, v.carry = 83.4, 57.0, ("hold", 83.4, 57.0), None, True, [], None
    v.stand = v.job, None  # it built the forge
    if smith:
        g._forge_room = lambda: False
        g.order_forge("h0", [v], b.bid)
    run(g, 60)
    assert g._wall_plan()[0] == [] and v.by_hand and v.job[0] in ("hold", "forge") and g._inside_line(v.x, v.y)


@pytest.mark.parametrize("kind", ["worker", "soldier"])
def test_who_a_person_leads_onto_the_line_and_lets_go_there_stays_and_the_person_is_told(kind):
    g, it, u = standing("worker")
    if kind == "soldier":
        u.kind, u.w = g.SOLDIER, "pike"
    u.leader, u.job = g.by_pid["h0"], ("follow", g.by_pid["h0"])
    g.command("h0", {"t": "order", "o": "hold"})
    real = g.may_aim
    g.may_aim = lambda v: v is not u and real(v)  # nobody needs it for work just now
    said = words(g)
    run(g, 30)
    assert len(g._wall_plan()[0]) == 1 and said == [GAP.format("somebody you posted")] and math.dist((u.x, u.y), it[2:4]) < 1


def test_when_nothing_tells_how_it_came_there_it_stays_and_who_ordered_it_last_is_told():
    g, it, u = standing("worker")
    g.give_by_hand("h0", u)
    u.job = ("hold", *it[2:4])
    said = words(g)
    run(g, 30)
    assert len(g._wall_plan()[0]) == 1 and said == [GAP.format("somebody you posted")] and math.dist((u.x, u.y), it[2:4]) < 1


def test_a_village_only_bots_run_moves_nobody_the_new_way():
    g = village(plan=T.FIRELIGHT)
    g.bot_village = lambda: True
    x, y = next(e[2] for e in g._plan_pieces() if e[1][0] == "line")
    assert g.off_the_line(x, y) == (x, y)
    g.bot_village = lambda: False
    assert g.off_the_line(x, y) != (x, y)


def test_who_passes_again_the_next_day_starts_anew_and_a_step_aside_does_not():
    g, it, u = standing("hero")
    run(g, 7)
    assert it[2:4] in g.stuck
    x, y = u.x, u.y
    u.y += 6
    run(g, 1.1)
    u.x, u.y = x, y
    run(g, 1.1)
    assert it[2:4] in g.stuck  # a second away is no leaving
    u.y += 6
    g._wall_plan = lambda: ([(it, 0)], [])  # nobody builds it meanwhile
    run(g, 5)
    u.x, u.y = x, y
    run(g, 2)
    assert it[2:4] not in g.stuck
    run(g, 5)
    assert it[2:4] in g.stuck


def test_several_people_posted_on_the_line_are_noticed_together():
    g, it, u = standing("worker")
    line = [g._piece_item(e) for e in g._plan_pieces() if e[1][0] == "line"]
    two = next(i for i in line if i[1] == "wall" and math.dist(i[2:4], it[2:4]) > 12)
    g.destroy_building(next(b.bid for b in g.buildings.values() if (b.cx, b.cy) == tuple(two[2:4])))
    g._side_sees_buildings(H, force=True)
    g.hknown_ver += 1
    v = rp.workers(g)[1]
    for w, at in ((u, it), (v, two)):
        w.x, w.y, w.leader, w.carry, w.path, w.job = at[2], at[3], None, None, [], ("hold", *at[2:4])
        w.stand, w.by_hand = (w.job, "h0"), True
    said = words(g)
    run(g, 8)
    assert set(g.stuck) == {it[2:4], two[2:4]} and len(said) == 2


@pytest.mark.parametrize("how", ["to its trees", "a walk order"])
def test_whose_way_was_shut_is_placed_there_only_if_a_person_sent_it_walking(how):
    g, it, u = standing("worker")
    v = g.m["village"]
    tgt = {"x": v["x"], "y": v["y"]} if how == "a walk order" else {"id": next(n["i"] for n in g.nodes if n["kind"] == "wood")}
    g.give_by_hand("h0", u)
    u.job = ("hold", tgt["x"], tgt["y"]) if how == "a walk order" else ("gather", tgt["id"])
    u.stand = (u.job, "h0") if how == "a walk order" else None
    u.dest, u.path = (v["x"], v["y"]), []
    u.preq = type("Done", (), {"done": True, "path": None})()
    g._goto(u, v["x"], v["y"])
    assert u.job == ("hold", *it[2:4])
    assert g.posted_by(u) == ("h0" if how == "a walk order" else None) and g.steps_aside(u) is (how != "a walk order")


def test_who_only_walks_across_the_spot_keeps_the_place_it_goes_to_and_its_tower():
    g, it, u = standing("worker")
    u.kind, u.w, u.post = g.SOLDIER, "bow", 7
    u.job = far = ("hold", it[2], it[3] + 20)
    g._clear_spot("wall", it[2], it[3], it[4])
    assert u.job is far and u.post == 7
    u.job = ("hold", *it[2:4])
    g._clear_spot("wall", it[2], it[3], it[4])
    assert u.job[1:] != it[2:4] and u.post is None


def test_with_nobody_to_tell_no_line_goes_out():
    g, it, u = standing("worker")
    u.by_hand, u.job = True, ("hold", *it[2:4])  # a mark, and nothing says whose
    assert g.posted_by(u) == ""
    sent, real = [], g.emit
    g.emit = lambda k, **e: sent.append((k, e)) or real(k, **e)
    run(g, 15)
    assert it[2:4] in g.stuck and len(g._wall_plan()[0]) == 1
    assert not [e for k, e in sent if k == "word"]


# ------------------------------------------------------------------------------------- whoever waits, whatever the job
def no_game(g):
    for herd in g.herds():
        for a in herd:
            a.alive = False


def no_berries(g):
    for node in g.nodes:
        if node["kind"] == "berries":
            node["amt"] = 0


@pytest.mark.parametrize("mark", [False, True])
@pytest.mark.parametrize("job", ["hunt without game", "an ordered hunt without game", "gather without a bush", "a load and no storehouse", "nothing", "plan"])
def test_whoever_waits_on_a_due_piece_steps_off_it_whatever_job_it_waits_in(job, mark):
    g, it, u = standing("worker")
    no_game(g)
    no_berries(g)
    if job == "a load and no storehouse":
        g.storehouses = lambda: []
        u.carry = "wood", 1
    bush = next(n["i"] for n in g.nodes if n["kind"] == "berries")
    u.job = {"hunt without game": ("hunt", 0, True), "an ordered hunt without game": ("hunt", 0, False), "gather without a bush": ("gather", bush),
             "a load and no storehouse": ("gather", bush), "nothing": None, "plan": ("plan", 0)}[job]
    if job == "plan":
        g.order_plan("h0", [u])
    elif mark:
        g.give_by_hand("h0", u)
    g.may_aim = lambda v, real=g.may_aim: v is not u and real(v)  # nobody takes it along for work
    kind, load, hand, said = u.job and u.job[0], u.carry, u.by_hand, words(g)
    run(g, 40)
    assert g._wall_plan()[0] == [] and said == []
    assert u.carry == load and u.by_hand is hand
    assert (u.job and u.job[0]) == ("hold" if job.startswith("an ordered") else kind) or job == "plan"


def test_who_works_at_a_forge_with_a_full_rack_steps_off_too():
    from arcade.games.fang_village import why_
    g, it, u = standing("worker")
    no_game(g)
    real = g.can_place
    g.can_place = lambda kind, x, y, *a, **kw: why_("blocked") if (x, y) == it[2:4] else real(kind, x, y, *a, **kw)
    v = g.m["village"]
    b = next(g.place_building("forge", v["x"] + dx, v["y"] + dy, f=0, owner="h0", done=True) for dx in range(-9, 11, 2) for dy in range(3, 11, 2)
             if real("forge", v["x"] + dx, v["y"] + dy, f=0) is None)
    rp.see(g, b)
    u.job = "hunt", 0, True
    run(g, 1.1)  # the forge is known as finished
    g.order_forge("h0", [u], b.bid)
    run(g, 3)
    assert u.job == ("forge", b.bid) and u.forge == b.bid
    for kind in g.rack:
        g.rack[kind] = g.forge_cap()
    g._forge_home(u, g.smithies[b.bid])  # the rack is full: its old job, where it stands
    u.x, u.y, u.path, u.preq = *it[2:4], [], None
    g.can_place = real
    assert u.job[0] != "forge" and len(g._wall_plan()[0]) == 1
    run(g, 40)
    assert g._wall_plan()[0] == [] and u.forge == b.bid and u.by_hand


def test_who_stepped_off_goes_back_to_work_as_soon_as_there_is_some():
    g, it, u = standing("worker")
    no_berries(g)
    bush = next(n for n in g.nodes if n["kind"] == "berries")
    g.give_by_hand("h0", u)
    u.job = ("gather", bush["i"])
    g._step_aside(u, g.due_feet()[0], None)
    assert u.aside is not None
    run(g, 0.5)
    assert u.aside is not None and u.job == ("gather", bush["i"])
    bush["amt"] = 60
    run(g, 0.5)
    assert u.aside is None and u.job == ("gather", bush["i"]) and u.dest is not None


def test_nobody_waits_on_a_due_piece_in_the_first_place():
    """A hunter home for the night, a mender by the storehouse: their waiting spot is inside where the wall is to come."""
    g, it, u = standing("worker")
    house = g.storehouses()[0]
    house.door = tuple(it[2:4])
    g.doors_look = lambda: None
    for spot in (g._by_storehouse(u)[1:], g.off_the_line(*it[2:4])):
        assert g._on_due(*spot) is None
    g._wall_plan = lambda: ([(it, 0)], [])  # nobody builds it meanwhile
    g._due = None, ()
    u.job, u.x, u.y = ("hunt", 0, True), *g._walkable(it[2] + 3, it[3] + 9)
    g._hunt_home = lambda *a: True
    g.may_aim = lambda v: False
    run(g, 10)
    assert g._on_due(u.x, u.y) is None and u.job[0] == "hunt" and math.dist((u.x, u.y), it[2:4]) < 9


# ------------------------------------------------------------------------------------------- a gap that stays is told
def held(who="occupied"):
    """The line but for one piece, which `can_place` refuses for `who`: (game, piece, [on])."""
    from arcade.games.fang_village import why_
    g, it, u = standing("worker")
    u.x, u.y = g.m["village"]["x"], g.m["village"]["y"]
    on, real = [True], g.can_place

    def can(kind, x, y, *a, **kw):
        return why_(who) if on[0] and (x, y) == it[2:4] else real(kind, x, y, *a, **kw)
    g.can_place = can
    return g, it, on


@pytest.mark.parametrize("who,line", [("occupied", "somebody keeps standing in its place"), ("blocked", "something keeps it from being built")])
def test_a_gap_that_stays_for_any_reason_is_told_once_and_again_before_nightfall(who, line):
    g, it, on = held(who)
    said = words(g)
    u, keep = rp.workers(g)[0], None
    if who == "occupied":  # the same one all the time
        def keep():
            u.x, u.y = it[2:4]
    run(g, 17, each=keep)
    assert said == []
    run(g, 20, each=keep)
    assert said == [f"Gap in the south wall: {line}."]
    rp.clock(g, g._night_times()[1] - 63)
    run(g, 1.5, each=keep)
    assert len(said) == 1
    run(g, 22, each=keep)  # (the clock's jump counts as a break)
    assert said == [f"Gap in the south wall: {line}."] * 2


def test_nothing_is_told_while_the_wall_is_simply_being_built_or_the_wood_is_short():
    g, it, on = held()
    said = words(g)
    for _ in range(6):  # people pass, 8 s at a time
        on[0] = True
        run(g, 8, stock=None)
        on[0] = False
        g.res["wood"] = 0
        run(g, 3, stock=None)
    run(g, 30, stock={"wood": 0})
    assert said == [] and len(g._wall_plan()[0]) == 1


@pytest.mark.parametrize("sees", [False, True])
def test_a_hidden_vampire_is_never_the_somebody_who_keeps_standing_there(sees):
    """People walk through one after the other; that a vampire stands there all the time is nothing the village knows."""
    g, it, on = held()
    vamp = next(u for u in g.units.values() if u.kind == fang.VAMPIRE)
    folk, n = rp.workers(g)[:3], [0]
    real = g._held_look

    def look(queue):  # who is there when it is looked at: the vampire, and somebody else each second
        n[0] += 1
        for u in g.units.values():
            if u.side == H:
                u.x, u.y = it[2:4] if u is folk[n[0] % 3] else (g.m["village"]["x"], g.m["village"]["y"])
        vamp.x, vamp.y, vamp.hp = *it[2:4], 1e6  # (the sun)
        (g.seen[H].add if sees else g.seen[H].discard)(vamp.uid)
        real(queue)
    g._held_look = look
    said = words(g)
    run(g, 35)
    assert vamp.alive and n[0] >= 30 and (vamp.uid in g._held[it[2:4]].who) is sees
    assert said == (["Gap in the south wall: somebody keeps standing in its place."] if sees else [])


def test_who_is_attacked_while_it_steps_aside_strikes_back_first():
    g, it, u = standing("worker")
    vamp = next(o for o in g.units.values() if o.kind == fang.VAMPIRE)
    g._step_aside(u, g.due_feet()[0], None)
    assert u.aside is not None
    u.target, u.mx, u.my, u.path = vamp.uid, 0.0, 0.0, []
    for think in (False, True):
        g._villager_beside(u, DT, g._f(), think)
        assert u.aside is None and (u.mx, u.my, u.path) == (0.0, 0.0, []) and u.target == vamp.uid


# ------------------------------------------------------------------------------------ which buildings a look at the line needs
def test_only_peoples_buildings_can_be_in_a_pieces_place():
    """A match beside a person, from the first morning past the first night: asked with people's buildings alone
    (`_people_rows`, the wood pass of the targets), every piece of the line has the same building in its place as with all of
    them, also when that building is gone and nobody has seen it yet."""
    g = village(plan=T.FIRELIGHT, at=20.0)
    g._wall_plan()
    line = [g._piece_item(e) for e in g._plan_pieces() if e[1][0] == "line"]
    walls = [i for i in line if i[1] == "wall"]
    v, seen, sizes = g.m["village"], set(), []
    south = [i for i in walls if i[4] and i[3] < v["y"]]
    mine = [g.place_building(kind, i[2] + dx, i[3] + dy, f=f, owner="h0", done=done) for kind, i, dx, dy, f, done in (
        ("tower", south[1], 0, 0, 0, True), ("forge", south[-2], 0, 3, 2, False), ("torch", [i for i in walls if not i[4]][3], 0, 0, 0, True),
        ("wall", next(i for i in walls if i[4] and i[3] > v["y"]), 1, 0, 0, True))]
    mine = [b for b in mine if b is not None]
    assert len(mine) >= 3

    def look():
        everything, people = [row for row, _ in g.hrows.values()], g._people_rows()
        for it in line:
            one, other = g._in_its_place(it, everything), g._in_its_place(it, people)
            assert one is other, (g.t, it)
            if one is not None:
                seen.add((one.kind, one.bid in g.buildings))
        sizes.append((len(people), len(everything)))

    def fall(b):
        g.destroy_building(b.bid)
        look()  # remembered still: nobody has looked since

    for b in mine:
        rp.see(g, b)
    left = [mine[0], mine[-1]]
    ticks = itertools.count()
    end = g._night_times()[1] + 30
    while g.t < end and not g.result:
        run(g, 0.05)
        if next(ticks) % 20 == 0:
            look()
        if left and g.t > end - 60 * len(left):
            fall(left.pop())
    assert g.t >= end and len(g._wall_plan()[0]) < 6
    assert {("tower", True), ("torch", True), ("tower", False)} <= seen
    assert max(all_ for _, all_ in sizes) > 6 * max(people for people, _ in sizes)
