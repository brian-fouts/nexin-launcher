"""Of Fire and Fang, TP item 11 (after the live check, 2026-12-26): a person's order wins over a bot's, for every order, a
bot never gets the villager back while that order stands, another person's villager stays theirs, and the answer says how many
of the picked ones take the order."""
import math
import random

import pytest

from arcade.games import fang
from arcade.games import fang_village as fv
from arcade.tests.test_fang_botplan import area_spot, evidence_toward
from arcade.tests.test_fang_build import short
from arcade.tests.test_fang_forge import forge
from arcade.tests.test_fang_unseen import World

H = fang.HUMANS
NONE = "Nobody can take that: too far from your hero, or another player's"


def game(seed=1):
    """Two people and a bot for the village, morning."""
    g = fang.Game({}, random.Random(seed))
    g.seat("h0", "Ann", H), g.seat("h1", "Ben", H), g.seat("v0", "Vlad", fang.VAMPIRES)
    g.add_bot(H)
    g.begin()
    g.res.update(wood=400, stone=200)
    return g


def hero(g, pid):
    return g.units[g.by_pid[pid]]


def bot(g):
    return hero(g, next(p for p in g.by_pid if p in g.bots and g._side_of(p) == H))


def people(g, kind=fang.VILLAGER):
    return [u for u in g.units.values() if u.alive and u.kind == kind and u.side == H]


def by(g, v, h, d=3.0):
    v.x, v.y = g._walkable(h.x + d, h.y)
    v.path, v.preq, v.dest = [], None, None


def act(g, msg, pid="h0"):
    g.fx, g._follow_t = [], {}
    g.command(pid, msg)
    return [(e["c"], e["why"]) for e in g.fx if e.get("k") == "noorder" and e.get("to") == pid]


def run(g, secs):
    for _ in range(int(secs / 0.05)):
        g.step(0.05)


def leave(g, pid, secs=11.0):
    g.set_connected(pid, False)
    g.t += secs


def order(g, c, v, near):
    """(the act, does v have the order now?) for each order of item 11's table."""
    ids = [v.uid] if type(v) is not list else [x.uid for x in v]
    wood = next(n["i"] for n in g.nodes if n["kind"] == "wood")
    if c in ("follow", "F", "F named", "Shift+F"):
        msg = {"follow": {"t": "follow", "v": ids}, "F": {"t": "order", "o": "follow"}, "F named": {"t": "order", "o": "follow", "v": ids[0]},
               "Shift+F": {"t": "order", "o": "follow", "all": True}}[c]
        return msg, lambda x: x.leader == near.uid
    if c in ("build", "teardown"):
        x, y = next((x, y) for dx in range(0, 30, 2) for dy in range(0, 20, 2)
                    for x, y in [(near.x - 14 + dx, near.y - 10 + dy)] if g.can_place("wall", x, y) is None)
        site = g.place_building("wall", x, y, done=c == "teardown", owner="h0")
    tgt = {"gather": lambda: {"id": wood}, "hunt": lambda: {"id": 0}, "build": lambda: {"id": site.bid}, "guard": lambda: {"x": near.x + 5, "y": near.y},
           "teardown": lambda: {"id": site.bid}, "forge": lambda: {"id": next(b.bid for b in g.buildings.values() if b.kind == "forge")}}.get(c)
    has = {"gather": lambda x: x.job == ("gather", wood), "hunt": lambda x: x.job == ("hunt", 0, False), "build": lambda x: x.job == ("build", site.bid),
           "guard": lambda x: x.job[0] == "hold", "teardown": lambda x: x.job == ("teardown", site.bid), "repair": lambda x: x.mend,
           "forge": lambda x: x.forge is not None, "plan": lambda x: x.plan, "free": lambda x: x.job[0] not in ("follow", "arm")}[c]
    return {"t": "cmd", "v": ids, "c": c, **({"tgt": tgt()} if tgt else {})}, has


CMDS = ("gather", "hunt", "build", "guard", "teardown", "repair", "forge", "plan")
FOLLOWS = ("follow", "F", "F named", "Shift+F")


def ready(c):
    g = game()
    if c == "forge":
        forge(g)
    v = people(g)[0]
    a = hero(g, "h0")
    for u in people(g) + people(g, fang.SOLDIER):  # nobody else within reach
        if u is not v and math.hypot(u.x - a.x, u.y - a.y) < 40:
            u.x, u.y = a.x - 45, a.y
    by(g, v, a, 10.0)
    return g, a, v


def test_the_texts():
    assert len(fv.REFUSALS["arming"]) <= 60
    assert str(fv.why_("some_arming", n=1, m=2)) == "1 of 2 take it: the rest fetch a weapon first"
    assert fv.REFUSALS["none_ok"] == NONE
    assert str(fv.why_("some_ok", n=1, m=3)) == "1 of 3 take it: the rest are too far off or another player's"


# ------------------------------------------------------------------------------------------------ whose villager
@pytest.mark.parametrize("c", CMDS + FOLLOWS + ("free",))
@pytest.mark.parametrize("whose", ["free", "a bot's", "a person's", "an idle person's", "a gone person's", "too far"])
def test_a_persons_order_wins_over_a_bots_and_never_over_a_persons(whose, c):  # Done means 1 and 2
    g, a, v = ready(c)
    if whose == "a bot's":
        g._take(bot(g), v)
    elif "person" in whose:
        g._take(hero(g, "h1"), v)
        if whose == "an idle person's":
            g.t += 100.0  # still here, and not one act of theirs
        if whose == "a gone person's":
            leave(g, "h1")
    elif whose == "too far":
        v.x = a.x + fv.COMMAND_R + 5
    msg, has = order(g, c, v, a)
    was = (v.leader, v.job, v.by_hand)
    said = act(g, msg)
    if whose in ("free", "a bot's", "a gone person's"):
        assert said == [] and has(v), said  # all of them take it: the page's own line stands
        assert v.leader == (a.uid if c in FOLLOWS else None)
        assert v.by_hand == (c not in FOLLOWS + ("free",))  # Follow marks nobody
    else:
        assert (v.leader, v.job, v.by_hand) == was
        assert said == ([] if c == "F named" else [("no_free", fv.REFUSALS["no_free"])] if c in ("F", "Shift+F") else [("none_ok", NONE)])


@pytest.mark.parametrize("c", ("gather", "guard", "repair", "plan", "follow"))
def test_no_bot_has_him_back_a_minute_later(c):  # Done means 1
    g, a, v = ready(c)
    g._take(bot(g), v)
    msg, _ = order(g, c, v, a)
    assert act(g, msg) == []
    for _ in range(60):
        run(g, 1.0)
        assert v.leader == (a.uid if c == "follow" else None) and v.uid not in g._arming and not g.bot_may(v)
        assert v.alive


@pytest.mark.parametrize("src", ("paid", "rack"))
@pytest.mark.parametrize("c", CMDS + FOLLOWS + ("free",))
def test_on_a_bots_way_to_a_weapon_what_it_took_comes_back_once(c, src):  # Done means 1
    g, a, v = ready(c)
    msg, has = order(g, c, v, a)
    if src == "rack":
        g.rack_on = True
        g.rack["axe"] = 1
    stock = lambda: (g.res["wood"], g.res["stone"], dict(g.rack))
    was = stock()
    assert g.arm_unit(v, "axe", None, then=("hold", v.x, v.y)) and g._arming[v.uid][3] == src and stock() != was
    assert act(g, msg) == [] and has(v)
    g._arm_refunds()
    assert stock() == was and v.uid not in g._arming
    g._arm_refunds()
    assert stock() == was and v.kind == fang.VILLAGER
    if v.mend or v.plan or v.forge is not None:
        assert (v.mend_base or ("hold",))[0] not in ("arm", "follow")  # what it goes back to is work


def test_one_who_fetches_a_weapon_for_a_person_goes_on_with_it():
    g, a, v = ready("gather")
    act(g, {"t": "follow", "v": [v.uid]})
    g.command("h0", {"t": "arm", "w": "axe"})
    assert v.uid in g._arming
    msg, _ = order(g, "gather", v, a)
    busy = [("arming", "Fetching a weapon: takes orders once armed")]  # the reason, not "too far or another player's"
    for m in (msg, {"t": "follow", "v": [v.uid]}, {"t": "unfollow", "v": [v.uid]}, {"t": "cmd", "c": "guard", "v": [v.uid], "tgt": {"x": a.x, "y": a.y}}):
        assert act(g, m) == busy and v.job[0] == "arm"  # as before: H lets go
    mate, far = people(g)[1:3]
    by(g, mate, a), by(g, far, a, 30.0)
    some = [("some_arming", "1 of 2 take it: the rest fetch a weapon first")]  # the page counts both: the answer says who doesn't
    for m, job in ((msg, "gather"), ({"t": "cmd", "c": "guard", "tgt": {"x": a.x, "y": a.y}}, "hold")):
        assert act(g, {**m, "v": [v.uid, mate.uid]}) == some and mate.job[0] == job and v.job[0] == "arm"
    assert act(g, {**msg, "v": [v.uid, mate.uid, far.uid]}) == \
        [("some_mixed", "1 of 3 take it: others are too far, another's or fetch a weapon")]
    assert act(g, {**msg, "v": [v.uid, far.uid]}) == [("none_ok", NONE)]  # that one is too far
    by(g, far, a, 45.0)
    b = hero(g, "h1")
    b.x, b.y = a.x, a.y
    assert [c for c, _ in act(g, msg, "h1")] == ["none_ok"] and v.job[0] == "arm"
    leave(g, "h0")
    assert act(g, msg, "h1") == [] and v.job[0] == "gather"  # Ann is gone: Ben's order counts


@pytest.mark.parametrize("c", ("gather", "follow", "Shift+F"))
def test_a_page_being_reloaded_keeps_its_villagers_for_ten_seconds(c):
    g, a, v = ready(c)
    g._take(hero(g, "h1"), v)
    msg, has = order(g, c, v, a)
    for _ in range(2):  # each time the connection is lost counts from then
        leave(g, "h1", 9.0)
        g.set_connected("h1", False)  # said twice: the first one counts
        assert act(g, msg) and v.leader == hero(g, "h1").uid
        assert g.follow_act(bot(g), {"v": [v.uid]})
        g.set_connected("h1", True)
        g.t += 60.0
        assert act(g, msg) and v.leader == hero(g, "h1").uid
    leave(g, "h1", 11.0)
    assert g.follow_act(bot(g), {"v": [v.uid]}) and v.leader == hero(g, "h1").uid  # a bot never
    assert act(g, msg) == [] and has(v)


def test_a_bot_still_takes_nobody_from_anybody():  # Done means 2: all-bot matches don't change
    g, a, v = ready("follow")
    b = bot(g)
    by(g, v, b)
    g.add_bot(H)
    other = [hero(g, p) for p in g.by_pid if p in g.bots and g._side_of(p) == H and p != b.pid]
    for lead in [a, hero(g, "h1")] + [o for o in other if o is not None]:
        g._take(lead, v)
        for gone in (False, True):
            if lead.pid not in g.bots:
                g.set_connected(lead.pid, True)
                if gone:
                    leave(g, lead.pid)
            assert g.follow_act(b, {"v": [v.uid]}) and v.leader == lead.uid
    v.leader = None
    g.arm_unit(v, "axe", None)
    assert g.follow_act(b, {"v": [v.uid]}) and v.job[0] == "arm"


def test_f_takes_the_free_ones_first_then_the_bots():
    g, a, v = ready("F")
    near, armer, free1, free2 = v, *people(g)[1:4]
    by(g, near, a, 1.0), by(g, armer, a, 2.0), by(g, free1, a, 12.0), by(g, free2, a, 14.0)
    g._take(bot(g), near)
    g.arm_unit(armer, "axe", None)
    got = []
    for _ in range(4):
        assert act(g, {"t": "order", "o": "follow"}) == []
        got.append(max(g.followers(a), key=lambda u: u.fol_n))
    assert got == [free1, free2, near, armer]
    assert [c for c, _ in act(g, {"t": "order", "o": "follow"})] == ["no_free"]
    act(g, {"t": "order", "o": "hold"})
    g._take(bot(g), near)
    assert act(g, {"t": "order", "o": "follow", "all": True}) == []
    assert [u.uid for u in sorted(g.followers(a), key=lambda u: u.fol_n)][-1] == near.uid and len(g.followers(a)) == 4


def test_unfollow_is_for_your_own():
    g, a, v = ready("follow")
    g._take(bot(g), v)
    assert act(g, {"t": "unfollow", "v": [v.uid]}) == [("none_ok", NONE)] and v.leader == bot(g).uid


# ------------------------------------------------------------------------------------------------ how many take it
@pytest.mark.parametrize("c", ("gather", "plan", "repair", "guard", "teardown", "hunt", "follow"))
def test_the_answer_says_how_many_take_it(c):  # Done means 3
    g, a, v = ready(c)
    mate, far, extra = people(g)[1:4]
    by(g, mate, a), by(g, far, a, 30.0)
    g._take(bot(g), v), g._take(hero(g, "h1"), mate)
    msg, has = order(g, c, [v, mate, far], a)
    assert act(g, msg) == [("some_ok", "1 of 3 take it: the rest are too far off or another player's")]
    assert [u for u in (v, mate, far) if has(u) and (u is v or u.by_hand)] == [v]
    by(g, extra, a)
    msg, has = order(g, c, [v, extra], a)
    assert act(g, msg) == [] and has(v) and has(extra)
    assert act(g, order(g, c, [mate, far], a)[0]) == [("none_ok", NONE)]


def test_soldiers_dont_count_for_a_workers_job():
    g, a, v = ready("gather")
    s, far = people(g, fang.SOLDIER)[0], people(g)[1]
    by(g, s, a), by(g, far, a, 30.0)
    assert act(g, order(g, "gather", [v, s], a)[0]) == []
    assert act(g, order(g, "gather", [v, s, far], a)[0]) == [("some_ok", "1 of 2 take it: the rest are too far off or another player's")]
    assert act(g, order(g, "gather", [s], a)[0]) == [("workers_only", fv.REFUSALS["workers_only"])]
    assert act(g, order(g, "gather", [s, far], a)[0]) == [("none_ok", NONE)]
    assert act(g, order(g, "guard", [v, s, far], a)[0])[0][1].startswith("2 of 3 ")


def test_a_forge_takes_one_and_says_no_number():
    g, a, v = ready("forge")
    far = people(g)[1]
    by(g, far, a, 30.0)
    assert act(g, order(g, "forge", [v, far], a)[0]) == [] and v.forge is not None and far.forge is None


def test_one_who_fell_unseen_counts_as_taking_it_until_it_is_known():
    w = World("follower", "left")
    g, dead = w.g, w.w
    v = next(u for u in g.followers(w.h0) if u.uid != dead.uid)
    far = g.spawn(fang.VILLAGER, H, *w.away)
    say = lambda *who: act(g, {"t": "cmd", "v": [u.uid for u in who], "c": "guard", "tgt": {"x": w.x, "y": w.top}})
    assert say(v, dead, far)[0][1].startswith("2 of 3 ")
    g._take(w.h0, v)
    assert say(v, far)[0][1].startswith("1 of 2 ")
    known = World("follower", "left")
    known.g._news(known.g.fell[known.w.uid], "missing")
    g, dead = known.g, known.w
    v = next(u for u in g.followers(known.h0) if u.uid != dead.uid)
    assert say(v, dead)[0][1].startswith("1 of 2 ") and say(dead) == [("none_ok", NONE)]


@pytest.mark.parametrize("trade", ("idle", "follower", "bowman", "arming"))
@pytest.mark.parametrize("c", ("gather", "guard", "repair", "plan", "free", "follow", "unfollow"))
def test_n_of_m_gives_no_unseen_death_away(c, trade):
    """UD-R6 with item 11: the count and the reason are the same whether the one out of sight lives, lies there or his body is
    gone: alone, with one who takes it, with a soldier, with a free one too far off."""
    said = []
    for fate in ("alive", "left", "covered"):
        out = []
        for case in range(6):
            w = World(trade, fate)
            g = w.g
            if fate == "covered":
                g._remove_body(w.w)
                assert w.w.uid not in g.units and w.w.uid in g.fell
            near = next(u for u in people(g) if u is not w.w and math.hypot(u.x - w.h0.x, u.y - w.h0.y) <= 20)
            guard = next(u for u in people(g, fang.SOLDIER) if u is not w.w and math.hypot(u.x - w.h0.x, u.y - w.h0.y) <= 20)
            far = g.spawn(fang.VILLAGER, H, *w.away)
            who = [[], [near], [guard], [far], [near, far], [near, guard, far]][case]
            msg = {"t": c} if c in ("follow", "unfollow") else {"t": "cmd", "c": c}
            if c in ("gather", "guard"):
                msg["tgt"] = {"id": 0} if c == "gather" else {"x": w.x, "y": w.top}
            out.append(act(g, {**msg, "v": [w.w.uid] + [u.uid for u in who]}))
        said.append(out)
    assert said[0] == said[1] == said[2]
    assert any("take it" in str(x) for x in said[0]) or c == "unfollow"
    if trade == "arming" and c in ("gather", "guard"):  # one who takes it beside him: 1 of 2, and why, whether he lives or not
        assert said[0][1] == [("some_arming", "1 of 2 take it: the rest fetch a weapon first")]


def fr(g, h):
    g.tick_no -= g.tick_no % 10
    return g.view(h.pid)["me"]["fr"]


def test_the_free_tile_counts_who_the_order_frees():
    """The verifier's finding: a bot's follower is freed too. For every villager the list and the order agree."""
    g, a, v = ready("gather")
    mine, bots, mates, idle, far = people(g)[:5]
    for u in (mine, bots, mates, idle):
        by(g, u, a)
    by(g, far, a, 30.0)
    g._take(bot(g), bots), g._take(bot(g), far), g._take(hero(g, "h1"), mates)
    assert act(g, order(g, "gather", [mine], a)[0]) == []
    want = fr(g, a)
    assert mine.uid in want and bots.uid in want and not {mates.uid, idle.uid, far.uid} & set(want)
    done, was = [], g._free_hand
    g._free_hand = lambda u: (done.append(u.uid), was(u))
    act(g, {"t": "cmd", "c": "free", "v": [u.uid for u in people(g)][:60]})
    assert sorted(done) == want
    g.tick_no += 5 - g.tick_no % 10
    assert g.view(a.pid)["me"]["fr"] == []  # at once, not on the next beat
    g.t += 1.0
    assert "fr" not in g.view(a.pid)["me"]
    g.kill(a.uid)
    assert fr(g, a) == []


@pytest.mark.parametrize("trade", ("idle", "follower", "bowman", "arming", "repairer", "builder", "forger"))
def test_the_free_tiles_list_gives_no_unseen_death_away(trade):
    said = []
    for fate in ("alive", "left", "covered"):
        w = World(trade, fate)
        if fate == "covered":
            w.g._remove_body(w.w)
        out = [fr(w.g, h) for h in (w.h0, w.h1)]
        w.g.command("h0", {"t": "cmd", "c": "free", "v": [w.w.uid]})
        said.append(out + [fr(w.g, h) for h in (w.h0, w.h1)])
    assert said[0] == said[1] == said[2]
    assert trade != "arming" or w.w.uid in said[0][0] and w.w.uid not in said[0][2]


def test_a_mixed_plan_order_says_who_takes_it_before_why_it_waits():
    g = game()
    short(g)  # only the bell is missing, and there is no wood for it
    a, (v, far) = hero(g, "h0"), people(g)[-2:]
    by(g, v, a), by(g, far, a, 30.0)
    said = act(g, order(g, "plan", [v, far], a)[0])
    assert [c for c, _ in said] == ["some_ok"] and said[0][1].startswith("1 of 2 ")
    run(g, 0.7)
    codes = [e["c"] for e in g.fx if e.get("k") == "noorder" and e.get("to") == "h0"]
    assert codes[0] == "some_ok" and "plan_wood" in codes[1:]


def test_too_many_followers_still_says_the_cap():
    g, a, v = ready("follow")
    g._take(bot(g), v)
    for _ in range(fv.MAX_FOLLOWERS - len(g.followers(a))):
        u = g.spawn(fang.VILLAGER, H, a.x, a.y)
        g._take(a, u)
    assert act(g, {"t": "follow", "v": [v.uid]})[0][0] == "max_followers" and v.leader == bot(g).uid


# ------------------------------------------------------------------------------------------------ what the bot does then
def test_the_bots_site_gets_another_builder():  # Done means 4
    g = game()
    b, a = bot(g), hero(g, "h0")
    job = None
    for _ in range(1200):
        run(g, 0.1)
        fol = [v for v in g.followers(b) if v.job and v.job[0] == "build"]
        if fol:
            v, job = fol[0], fol[0].job
            break
    assert job, "the bot never built"
    a.x, a.y = v.x + 2, v.y
    msg, has = order(g, "gather", v, a)
    assert act(g, msg) == [] and has(v)
    for _ in range(300):
        run(g, 0.1)
        site = g.buildings.get(job[1])
        if site is None or site.done or any(u is not v and u.job == job for u in people(g)):
            break
    assert site is not None and (site.done or any(u.job == job for u in people(g))) and v.job != job


def test_a_raid_that_lost_its_soldiers_goes_home():  # Done means 4
    g = fang.Game({"bot_skill": "hard"}, random.Random(1))
    g.seat("h0", "Ann", H)
    g.add_bot(H), g.add_bot(fang.VAMPIRES)
    g.begin()
    g.t = g.static()["day_s"] * 0.15  # early day: time for the far areas too
    g.step(0.0)
    b, a = bot(g), hero(g, "h0")
    a.x, a.y = b.x, b.y
    for v in people(g, fang.SOLDIER)[:2]:
        by(g, v, b, 2.0)
        v.w = "axe"
    evidence_toward(g, b.pid, *area_spot(g, 1), 1)
    g.bot_pays = lambda it: False  # the wall would come first (ST item 10g)
    r = g._raid_start(b)
    assert r is not None and len(r["soldiers"]) == 2
    crew = [g.units[i] for i in r["soldiers"]]
    assert act(g, {"t": "cmd", "v": [v.uid for v in crew], "c": "guard", "tgt": {"x": a.x, "y": a.y}}) == []
    assert all(v.leader is None and v.by_hand for v in crew)
    g._raid_step(b, r)
    assert b.pid not in g.bot_raids and all(v.job[0] == "hold" and v.by_hand for v in crew)
