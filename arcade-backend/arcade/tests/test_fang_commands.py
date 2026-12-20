"""Of Fire and Fang, feedback 2026-12-19 step 8: select villagers and command them (owner 722856d7, 52e4abcd,
8acc6e9c, 18f97712; cto FC1-FC4, FC8). Reproduced first: F took the nearest villager, H let every follower go and
G / T / E picked any follower: there was no way to name which villager follows, unfollows or takes an order."""
import math
import time

import pytest

from arcade.games import fang
from arcade.games import fang_village as fv
from arcade.tests.test_fang_village import at, game, lead, open_spot, run, unit, villagers


def said(g, pid="h0"):
    return [(e["c"], e["why"]) for e in g.fx if e.get("k") == "noorder" and e.get("to") == pid]


def act(g, msg, pid="h0"):
    g.t += 0.3  # FC3: under the 4 acts a second limit
    g.fx = []
    g.command(pid, msg)
    return said(g, pid)


def near(g, kind, hero, n=1, free=True):
    vs = sorted((v for v in villagers(g, kind) if (v.leader is None) == free),
                key=lambda v: math.hypot(v.x - hero.x, v.y - hero.y))
    for v in vs[:n]:
        v.x, v.y = hero.x + 3, hero.y + 3  # within COMMAND_R
    return vs[:n]


# ----------------------------------------------------------------------------------------------- follow / unfollow
def test_follow_takes_exactly_the_named_villagers_and_unfollow_lets_only_those_go():
    g = game()
    hero = unit(g, "h0")
    w = near(g, fang.VILLAGER, hero, 2)
    s = near(g, fang.SOLDIER, hero, 1)
    assert act(g, {"t": "follow", "v": [w[0].uid, s[0].uid]}) == []
    assert sorted(v.uid for v in g.followers(hero)) == sorted([w[0].uid, s[0].uid])
    assert w[1].leader is None
    w0_job = w[0].prev
    assert act(g, {"t": "unfollow", "v": [s[0].uid]}) == []  # 8acc6e9c: a soldier unfollows, the worker stays
    assert [v.uid for v in g.followers(hero)] == [w[0].uid] and s[0].leader is None
    assert act(g, {"t": "unfollow", "v": [w[0].uid]}) == []
    assert g.followers(hero) == [] and (w[0].job[:2] == w0_job[:2] if w0_job else w[0].job[0] == "hold")


def test_bad_ids_are_one_reply_and_malformed_acts_are_silent():
    g = game(humans=2)
    hero, other = unit(g, "h0"), unit(g, "h1")
    v = near(g, fang.VILLAGER, hero, 1)[0]
    g._take(other, v)  # another hero's follower
    far = max(villagers(g, fang.VILLAGER), key=lambda u: math.hypot(u.x - hero.x, u.y - hero.y))
    far.x, far.y = hero.x + fv.COMMAND_R + 5, hero.y
    vamp = unit(g, "v0")
    replies = [act(g, {"t": t, "v": [i]}) for t in ("follow", "unfollow") for i in (v.uid, 999999, far.uid, vamp.uid, hero.uid)]
    assert all(r == [("none_ok", fv.REFUSALS["none_ok"])] for r in replies), replies
    assert v.leader == other.uid and far.leader is None
    for bad in ({"t": "follow"}, {"t": "follow", "v": []}, {"t": "follow", "v": [True]}, {"t": "follow", "v": "3"},
                {"t": "follow", "v": list(range(21))}, {"t": "follow", "v": [1.0]}):
        assert act(g, bad) == []
    assert act(g, {"t": "cmd", "v": [v.uid], "c": "burn", "tgt": {"id": 1}}) == []  # not a command
    assert act(g, {"t": "cmd", "v": [v.uid], "c": "gather", "tgt": 7}) == []


def test_follow_caps_at_max_followers_and_says_so():
    g = game()
    hero = unit(g, "h0")
    vs = [v for v in g.units.values() if v.alive and v.side == fang.HUMANS and v.kind in (fang.VILLAGER, fang.SOLDIER)]
    for v in vs:
        v.x, v.y = hero.x + 2, hero.y + 2
    taken = []
    for i in range(0, len(vs), fv.MAX_PICK):
        r = act(g, {"t": "follow", "v": [v.uid for v in vs[i:i + fv.MAX_PICK]]})
        taken.append(r)
    assert len(g.followers(hero)) == min(len(vs), fv.MAX_FOLLOWERS)
    if len(vs) > fv.MAX_FOLLOWERS:
        assert any(r and r[0][0] == "max_followers" for r in taken)


def test_acts_share_the_rate_limit_and_refused_ones_count():
    g = game()
    hero = unit(g, "h0")
    v = near(g, fang.VILLAGER, hero, 1)[0]
    g.t += 2.0
    g.fx = []
    for _ in range(fv.FOLLOW_RATE):
        g.command("h0", {"t": "follow", "v": [999999]})
    g.command("h0", {"t": "follow", "v": [v.uid]})  # the 5th in a second: dropped
    assert v.leader is None and said(g)[-1][0] == "too_fast"


# --------------------------------------------------------------------------------------------------------- cmd
def test_gather_cmd_takes_followers_and_free_villagers_off_to_repeat_trips():
    g = game()
    hero = unit(g, "h0")
    a = near(g, fang.VILLAGER, hero, 2)
    act(g, {"t": "follow", "v": [a[0].uid]})
    wood = next(n for n in g.nodes if n["kind"] == "wood")
    assert act(g, {"t": "cmd", "v": [a[0].uid, a[1].uid], "c": "gather", "tgt": {"id": wood["i"]}}) == []
    for v in a:
        assert v.job == ("gather", wood["i"]) and v.leader is None  # 18f97712: out of the followers
    assert g.followers(hero) == []
    w0 = g.res["wood"]
    assert run(g, 150, until=lambda: g.res["wood"] >= w0 + 2 * fv.CARRY)
    assert all(v.job == ("gather", wood["i"]) for v in a)  # still on it: until told otherwise


def test_gather_cmd_at_a_point_names_the_grove_there():
    g = game()
    hero = unit(g, "h0")
    v = near(g, fang.VILLAGER, hero, 1)[0]
    from arcade.tests.test_fang_1219 import far_tree
    tx, ty = far_tree(g)
    assert act(g, {"t": "cmd", "v": [v.uid], "c": "gather", "tgt": {"x": tx + 1, "y": ty}}) == []
    assert v.job[0] == "gather" and g.nodes[v.job[1]].get("grove")


def test_an_emptied_bush_moves_its_pickers_to_the_next_in_fruit():
    g = game()
    hero = unit(g, "h0")
    bush = next(n for n in g.nodes if n["kind"] == "berries" and n["amt"] > 0)
    v = near(g, fang.VILLAGER, hero, 1)[0]
    act(g, {"t": "cmd", "v": [v.uid], "c": "gather", "tgt": {"id": bush["i"]}})
    bush["amt"] = 0
    run(g, 0.5)
    assert v.job[0] == "gather" and v.job[1] != bush["i"] and g.nodes[v.job[1]]["kind"] == "berries"


def test_hunt_cmd_names_a_herd_and_bad_targets_say_why():
    g = game()
    hero = unit(g, "h0")
    v = near(g, fang.VILLAGER, hero, 1)[0]
    hd = g.m["herds"][0]
    assert act(g, {"t": "cmd", "v": [v.uid], "c": "hunt", "tgt": {"x": hd["x"], "y": hd["y"]}}) == []
    assert v.job == ("hunt", 0, False)
    w = near(g, fang.VILLAGER, hero, 1)[0]
    assert act(g, {"t": "cmd", "v": [w.uid], "c": "hunt", "tgt": {"id": 9999}}) == [("no_herd", fv.REFUSALS["no_herd"])]
    assert act(g, {"t": "cmd", "v": [w.uid], "c": "build", "tgt": {"id": 9999}}) == [("no_site", fv.REFUSALS["no_site"])]
    assert act(g, {"t": "cmd", "v": [w.uid], "c": "gather", "tgt": {"x": 125, "y": 480}})[0][0] in ("nothing_here",)


def test_soldiers_guard_and_cannot_gather():
    g = game()
    hero = unit(g, "h0")
    s = near(g, fang.SOLDIER, hero, 1)[0]
    wood = next(n for n in g.nodes if n["kind"] == "wood")
    assert act(g, {"t": "cmd", "v": [s.uid], "c": "gather", "tgt": {"id": wood["i"]}}) == \
        [("workers_only", fv.REFUSALS["workers_only"])]
    assert act(g, {"t": "cmd", "v": [s.uid], "c": "gather", "tgt": {"x": -500, "y": -500}}) == \
        [("workers_only", fv.REFUSALS["workers_only"])]  # who before where (seen live: soldiers heard "nothing here")
    assert act(g, {"t": "cmd", "v": [s.uid], "c": "guard", "tgt": {"x": hero.x + 5, "y": hero.y}}) == []
    assert s.job == ("hold", hero.x + 5, hero.y) and s.leader is None
    assert act(g, {"t": "cmd", "v": [s.uid], "c": "guard", "tgt": {"x": -500, "y": 9e9}}) == []
    assert s.job[1:] == (g.play[0], g.play[3])  # clamped to the play area


def test_sites_need_no_follower_and_a_build_cmd_finishes_it_then_the_next_near_it():
    g = game()
    hero = unit(g, "h0")
    g.res.update(wood=500, stone=100)
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    n = len(g.buildings)
    assert act(g, {"t": "place", "k": "wall", "f": 0, "x": x, "y": y}) == []  # planner call 3: the site waits
    a = max(g.buildings)
    x2, y2 = open_spot(g, near=(x + 6, y))
    assert act(g, {"t": "place", "k": "wall", "f": 0, "x": x2, "y": y2}) == []
    b = max(g.buildings)
    assert len(g.buildings) == n + 2 and not g.buildings[a].done and g.buildings[a].work == 0
    v = near(g, fang.VILLAGER, hero, 1)[0]
    assert act(g, {"t": "cmd", "v": [v.uid], "c": "build", "tgt": {"id": a}}) == []
    assert run(g, 120, until=lambda: g.buildings[a].done and g.buildings[b].done), "both sites built"


def test_a_build_errand_follower_commanded_elsewhere_drops_its_queue():
    g = game()
    hero = unit(g, "h0")
    w = lead(g, n=1)[0]
    g.res.update(wood=500)
    x, y = open_spot(g)
    at(g, "h0", x, y - 8)
    act(g, {"t": "place", "k": "wall", "f": 0, "x": x, "y": y})
    assert w.errand
    s = max(g.buildings)
    wood = next(n for n in g.nodes if n["kind"] == "wood")
    act(g, {"t": "cmd", "v": [w.uid], "c": "gather", "tgt": {"id": wood["i"]}})
    assert w.job == ("gather", wood["i"]) and not w.errand and w.errands == [] and w.leader is None
    assert not g.buildings[s].done  # the site waits for a builder


def test_bots_use_the_same_acts():  # FC8
    import inspect
    from arcade.games import fang_botplan, fang_bots
    src = inspect.getsource(fang_bots) + inspect.getsource(fang_botplan)
    assert "self._take(" not in src and "self.follow(" not in src and "self.follow_act(" in src


# ------------------------------------------------------------------------------------------- FC4: incremental
def test_forty_pickers_on_emptied_bushes_re_pick_over_several_ticks():
    g = game()
    hero = unit(g, "h0")
    all_bushes = [n for n in g.nodes if n["kind"] == "berries"]
    for n in all_bushes:
        n["amt"] = 10
    bushes = all_bushes[:4]
    sh = g.storehouses()[0]
    while len(villagers(g, fang.VILLAGER)) < 40:
        v = g.spawn(fang.VILLAGER, fang.HUMANS, sh.cx + 6, sh.cy + 6)
        v.job = ("hold", v.x, v.y)
    vs = villagers(g, fang.VILLAGER)[:40]
    for i, v in enumerate(vs):
        g._command(v, ("gather", bushes[i % len(bushes)]["i"]))
    for b in bushes:
        b["amt"] = 0
    ticks = []
    for k in range(6):
        before = {v.uid: v.job for v in vs}
        g.step(0.05)
        ticks.append(sum(1 for v in vs if v.job != before[v.uid]))
    assert sum(1 for n in ticks if n) >= 3 and max(ticks) <= math.ceil(len(vs) / 3), ticks
    assert g._nearest_node("berries", hero.x, hero.y) is not None


def test_a_cmd_costs_little():
    g = game()
    hero = unit(g, "h0")
    vs = near(g, fang.VILLAGER, hero, 10)
    wood = next(n for n in g.nodes if n["kind"] == "wood")
    t0 = time.process_time()
    for _ in range(50):
        g.cmd_act(hero, {"v": [v.uid for v in vs], "c": "gather", "tgt": {"id": wood["i"]}})
    ms = (time.process_time() - t0) * 1000 / 50
    print(f"cmd for 10 villagers: {ms:.3f} ms")
    assert ms < 2.0


def test_the_view_lists_own_followers_for_the_ready_tiles_in_join_order():
    g = game(humans=2)
    hero = unit(g, "h0")
    w = near(g, fang.VILLAGER, hero, 2)
    act(g, {"t": "follow", "v": [w[1].uid]})
    act(g, {"t": "follow", "v": [w[0].uid]})
    assert g.view("h0")["me"]["fl"] == [[w[1].uid, 0], [w[0].uid, 0]]
    assert g.view("h1")["me"].get("fl") == []  # FO3: own followers only


# ------------------------------------------------------- owner 2026-12-20: follow names who follows (side report)
def test_at_dawn_three_named_villagers_near_you_follow_and_a_bad_pick_says_why():
    """A live tester sent {t:"follow", v:[3 ids]} at dawn and nobody followed, with no refusal. Server side the act
    works at dawn (the recall's saved jobs are dropped for the follow); a pick that can't follow answers none_ok.
    (A socket message without the {type:"input"} envelope never reaches the game: room.py drops it unread.)"""
    from arcade.tests.test_fang_night import big, recalled_worker
    g = big(1, 1)
    recalled_worker(g)
    assert g.dusk_jobs
    g.t = g._night_times()[2] + 0.5  # just after dawn
    g.step(0.05)
    hero = unit(g, "h0")
    vs = near(g, fang.VILLAGER, hero, 3)
    assert act(g, {"t": "follow", "v": [v.uid for v in vs]}) == []
    assert all(v.leader == hero.uid and v.job == ("follow", hero.uid) for v in vs)
    run(g, 3.0)
    assert all(v.leader == hero.uid and v.job == ("follow", hero.uid) for v in vs)  # still following 3 s on
    assert act(g, {"t": "follow", "v": [999999]}) == [("none_ok", fv.REFUSALS["none_ok"])]


def test_the_order_follow_with_no_id_recruits_nobody_and_asks_for_a_pick():
    g = game()
    hero = unit(g, "h0")
    near(g, fang.VILLAGER, hero, 3)
    for msg in ({"t": "order", "o": "follow"}, {"t": "order", "o": "follow", "all": True}):
        assert act(g, msg) == [("pick_villager", fv.REFUSALS["pick_villager"])]
        assert g.followers(hero) == []
