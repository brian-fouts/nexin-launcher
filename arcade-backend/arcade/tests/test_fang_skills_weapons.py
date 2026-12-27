"""Of Fire and Fang, weapon skill, titles and titled notices (docs/arcade/of-fire-and-fang.md "Numbers (VS)" items 3, 5
and 6, docs/tech VS-R3 to R11, R22; build plan step 17b). Set-up states only, no matches; item 4's tables are in
test_fang_balance.py."""
import json
import math
import time

import pytest

from arcade.games import fang, perception
from arcade.games import fang_skills as sk
from arcade.games import fang_village as fv
from arcade.games import fang_visit as fvi
from arcade.tests import test_fang_knowledge as kn
from arcade.tests.fang_leaks import WATCHER, assert_vampire_blind
from arcade.tests.test_fang_repair import DT, FALL, H, V, build, clock, workers
from arcade.tests.test_fang_skills import CARP, _townsfolk, cmd, follow, frozen, game, spy_credit, train
from arcade.tests.test_fang_vampire import SPOT
from arcade.tests.test_fang_village import game as village_game
from arcade.tests.test_fang_weapons import duel
from arcade.tests.timing import perf_scale

BOW, SWORD, AXE, PIKE = (sk.WEAPON_SKILL[w] for w in ("bow", "sword", "axe", "pike"))
MELEE = ("sword", "axe", "pike")


# ------------------------------------------------------------------------------------------------ VS-R5 the bow, real tick
def range_(speed="normal", s=1.0, d=10.0, post=False):
    """An archer of skill s `d` m from a lit vampire that stands there for good."""
    g = village_game(settings={"speed": speed})
    clock(g, FALL * g._f() + 10)  # (night: both see each other in the torch light all along)
    g._burn_paid_day = g.day
    a, v = duel(g, "bow", d)
    v.hp = v.max = 1e9
    train(g, a, BOW, s)
    frozen(g)
    a.cd = 0.0
    g.dusk_check = lambda u: None  # it holds out here
    if post:
        t = build(g, "tower", look=False)
        t.x0, t.x1, t.y0, t.y1 = a.x - 1, a.x + 1, a.y - 1, a.y + 1
        t.post, a.post = a.uid, t.bid
    return g, a, v


def shots(g, a, secs, each=lambda: None):
    """(when, at whom) of a's arrows in the next `secs`."""
    out, t1 = [], g.t + secs
    while g.t < t1:
        each()
        g.fx = []
        g.step(DT)
        out += [(g.t, e["tg"]) for e in g.fx if e["k"] == "arrow" and e["a"] == a.uid]
    return out


def gaps(ts):
    return [b[0] - a[0] for a, b in zip(ts, ts[1:])]


@pytest.mark.parametrize("post", [False, True])
def test_a_masters_arrows_on_the_real_tick(post):
    g, a, _ = range_(post=post)
    ts = shots(g, a, 12.0)
    assert [t - ts[0][0] for t, _ in ts] == pytest.approx([0, 2, 4, 6, 8, 9.6, 11.2], abs=0.05)


@pytest.mark.parametrize("speed", ["fast", "slow"])
def test_at_other_speeds_the_first_five_go_as_a_beginners_and_the_rest_1_6_s_apart(speed):
    g, a, _ = range_(speed)
    f = g._f()
    ts = shots(g, a, 17 * f)
    b, c, _ = range_(speed, 0.0)
    plain = shots(b, c, 17 * f)
    assert ts[:5] == plain[:5] and min(gaps(ts)[:4]) >= 2.0 * f - 1e-6
    late = gaps(ts)[4:]
    assert len(late) >= 4 and late == pytest.approx([1.6 * f] * len(late), abs=0.05)


@pytest.mark.parametrize("s", [0.0, 0.3, 0.5, 0.8])
def test_later_arrows_come_2_s_less_a_fifth_of_the_skill(s):
    g, a, _ = range_(s=s)
    late = gaps(shots(g, a, 20.0))
    assert late[:4] == pytest.approx([2.0] * 4, abs=0.05)
    assert late[4:] == pytest.approx([2.0 - 0.4 * s] * len(late[4:]), abs=0.05)


def test_after_6_s_without_an_arrow_at_it_the_first_five_are_slow_again():
    g, a, v = range_()
    assert len(shots(g, a, 11.5)) == 7
    v.x += 40  # out of reach
    assert not shots(g, a, 6.0)
    v.x, v.y = SPOT
    assert gaps(shots(g, a, 11.5)) == pytest.approx([2, 2, 2, 2, 1.6, 1.6], abs=0.05)


def test_a_shorter_pause_keeps_the_count():
    g, a, v = range_()
    shots(g, a, 11.5)
    v.x += 40  # out of reach
    assert not shots(g, a, 3.0)
    v.x, v.y = SPOT
    assert gaps(shots(g, a, 4.0)) == pytest.approx([1.6, 1.6], abs=0.05)


def test_another_foe_gets_five_slow_ones_and_its_first_not_sooner_than_2_s():
    g, a, v = range_()
    bear = g.spawn(fang.CREATURE, V, *SPOT, owner="v0", sub="bear")
    bear.x, bear.y, bear.hp, bear.max = v.x, v.y + 14, 1e9, 1e9
    far = [bear.x, bear.y]

    def still():
        bear.x, bear.y, bear.mx, bear.my, bear.target = *far, 0.0, 0.0, None
    one = shots(g, a, 10.0, still)
    assert {u for _, u in one} == {v.uid} and len(one) == 6
    far[:] = [a.x + 3, a.y]  # it comes closer than the vampire
    ts = one[-1:] + shots(g, a, 12.0, still)
    assert {u for _, u in ts[1:]} == {bear.uid}
    assert gaps(ts)[0] >= 2.0 - 1e-6 and gaps(ts)[1:] == pytest.approx([2, 2, 2, 2, 1.6], abs=0.05)


def test_two_foes_by_turns_never_get_a_fast_arrow():
    g, a, v = range_()
    b = g.spawn(fang.CREATURE, V, *SPOT, owner="v0", sub="bear")
    b.hp = b.max = 1e9
    n = [0]

    def swap():
        b.mx = b.my = 0.0
        b.target = None
        b.x, b.y = (a.x + 4, a.y) if n[0] // 30 % 2 else (a.x + 15, a.y)
        n[0] += 1
    ts = shots(g, a, 30.0, swap)
    assert len({u for _, u in ts}) == 2
    assert min(d for d, p, q in zip(gaps(ts), ts, ts[1:]) if p[1] != q[1]) >= 2.0 - 1e-6


def test_one_more_look_an_arrow_at_most_and_only_after_five():
    g, a, v = range_()
    looks, real = [], g._shoot
    g._shoot = lambda u, reach, think=True: (looks.append((g.t, think)), real(u, reach, think))
    ts = shots(g, a, 20.0)
    extra = [t for t, think in looks if not think]
    assert extra and min(extra) > ts[4][0] and len(extra) <= len(ts) - 4


def test_what_the_table_reads_stays_at_2_s():
    assert fv.BOW_CD == fv.WEAPONS["bow"]["every"] == 2.0 and [sk.arrow_wait(n, 1.0) for n in (1, 4, 5, 9)] == [2, 2, 1.6, 1.6]


# ------------------------------------------------------------------------------------------------ VS-R4 melee
@pytest.mark.parametrize("w,first,plain,master", [("sword", 1.0, 1.0, 0.8), ("axe", 2.0, 2.0, 1.6), ("pike", 1.0, 1.0, 0.8)])
def test_blows_on_the_real_tick(w, first, plain, master):
    for s, every in ((0.0, plain), (1.0, master)):
        g = village_game()
        a, v = duel(g, w, 1.5)
        v.hp = v.max = 1e9
        train(g, a, sk.WEAPON_SKILL[w], s)
        frozen(g)
        hits, real = [], g.hurt
        g.hurt = lambda t, dmg, by, ranged=False: (hits.append(g.t) if by is a else None, real(t, dmg, by, ranged))
        t0 = None
        while len(hits) < 11:
            g.step(DT)
            t0 = g.t if t0 is None and a.target == v.uid else t0
            assert g.t < 60
        assert hits[0] - t0 == pytest.approx(first, abs=0.05 + 1e-6)
        assert (hits[-1] - hits[0]) / 10 == pytest.approx(every, abs=0.051)
        assert g.strike_every(a) == pytest.approx(every) and fv.WEAPONS[w]["every"] == plain


def test_only_the_skill_at_the_weapon_in_hand_counts():
    g = game()
    a = workers(g)[0]
    a.kind = fang.SOLDIER
    for w in MELEE:
        a.w = w
        for i in range(9):
            a.sk[i] = float(i != sk.WEAPON_SKILL[w])
        assert g.strike_every(a) == fv.WEAPONS[w]["every"]
    v = g.units[g.by_pid["v0"]]
    assert g.strike_every(v) == g.strike_every(g.units[g.by_pid["h0"]]) == 1.0  # nobody else has any


# ------------------------------------------------------------------------------------------------ VS-R2, R3 what counts
@pytest.mark.parametrize("w,n,later", [("bow", 8, 33), ("sword", 15, 65), ("axe", 8, 33), ("pike", 15, 65)])
def test_blows_to_a_title_and_to_a_master(w, n, later):
    for k, s in ((n, 0.30), (later, 0.80)):
        done = sk.skill_at(sk.WEAPON_SKILL[w], k * fv.WEAPONS[w]["every"])
        assert done >= s > sk.skill_at(sk.WEAPON_SKILL[w], (k - 1) * fv.WEAPONS[w]["every"]) - 0.012


@pytest.mark.parametrize("w", list(fv.WEAPONS))
@pytest.mark.parametrize("s", [0.0, 1.0])
def test_a_blow_or_arrow_counts_the_weapons_own_interval_at_any_skill(w, s):
    g = village_game()
    a, v = duel(g, w, 1.5)
    v.hp = v.max = 1e9
    train(g, a, sk.WEAPON_SKILL[w], s)
    a.cd = 0.0
    calls, landed, real = spy_credit(g), [], g.hurt
    g.hurt = lambda t, dmg, by, ranged=False: (landed.append(1) if by is a and not ranged else None, real(t, dmg, by, ranged))
    n = len(shots(g, a, 9.0))
    assert calls == [(a.uid, sk.WEAPON_SKILL[w], fv.WEAPONS[w]["every"])] * (n if w == "bow" else len(landed)) and calls


def test_an_arrow_that_misses_counts_too():
    g, a, v = range_(s=0.0)
    del g.credit  # (not frozen here)
    g.rng.random = lambda: 0.99
    calls = spy_credit(g)
    ts = shots(g, a, 5.0)
    assert len(calls) == len(ts) >= 2 and v.hp > 1e9 - 2


def test_only_vampires_and_beasts_teach_a_soldier():
    g = game()
    a = workers(g)[0]
    a.kind, a.w = fang.SOLDIER, "sword"
    calls = spy_credit(g)
    stag = next(u for u in g.units.values() if u.kind == fang.STAG)
    for t in (stag, workers(g)[1], g.units[g.by_pid["h0"]]):
        g.hurt(t, 0.1, a)
    assert calls == []
    bear = g.spawn(fang.CREATURE, fang.WILD, a.x, a.y, sub="bear")
    g.hurt(bear, 0.1, a)
    g.hurt(bear, 0.1, a, ranged=True)  # an arrow that lands counted when it went
    g.hurt(bear, 0.1, workers(g)[1])  # a worker's fists train nothing
    g.hurt(bear, 0.1, g.units[g.by_pid["h0"]])
    assert calls == [(a.uid, SWORD, 1.0)]


def test_a_blow_the_wings_turn_teaches_nobody():
    g = game()
    a, v = workers(g)[0], g.units[g.by_pid["v0"]]
    a.kind, a.w = fang.SOLDIER, "sword"
    calls = spy_credit(g)
    g.wings, g._guard_turns, g._parry = True, lambda t, by: True, lambda t, by: None
    g.hurt(v, 6, a)
    assert calls == []


def test_a_worker_that_takes_up_a_weapon_keeps_its_skills_and_its_title():
    g = game()
    v = workers(g)[0]
    train(g, v, CARP, 0.4)
    before = list(v.sk)
    follow(g, v)
    g._follow_t = {}
    g.command("h0", {"t": "arm", "w": "axe"})
    v.x, v.y = g.storehouses()[0].door
    for _ in range(140):
        g.step(DT)
    assert v.kind == fang.SOLDIER and v.w == "axe" and v.sk == before and v.title == CARP + 1
    train(g, v, AXE, 0.44)
    assert v.title == CARP + 1
    train(g, v, AXE, 0.46)
    assert v.title == AXE + 1
    v.w = "pike"
    assert v.sk[AXE] == pytest.approx(0.46) and v.sk[PIKE] == 0  # another weapon: the old one's stays


# ------------------------------------------------------------------------------------------------ the escape window (item 3)
def window(blood, n, s):
    """Seconds from the first hit to the last of n bows of skill s on a still vampire."""
    volleys = math.ceil(math.ceil(blood / fv.BOW_DMG) / (fv.HIT_STILL * n))
    return sum(sk.arrow_wait(k, s) for k in range(1, volleys))


def test_the_window_table():
    want = {90: [(24, 20.8), (12, 11.2), (8, 8), (6, 6)], 105: [(28, 24), (14, 12.8), (8, 8), (6, 6)],
            135: [(34, 28.8), (16, 14.4), (10, 9.6), (8, 8)], 180: [(48, 40), (24, 20.8), (16, 14.4), (12, 11.2)]}
    got = {b: [(window(b, n, 0), window(b, n, 1)) for n in (1, 2, 3, 4)] for b in want}
    for b, row in want.items():
        assert [x for r in got[b] for x in r] == pytest.approx([x for r in row for x in r]), (b, got[b])


def test_master_archers_never_shorten_the_8_s_to_get_out_of_the_light():
    for blood in range(90, 181):
        for n in (1, 2, 3, 4):
            for s in (0.3, 0.8, 1.0):
                assert window(blood, n, s) >= min(window(blood, n, 0), 8.0) - 1e-9, (blood, n, s)


def test_the_vampire_bots_nights_are_as_before():
    """Item 4: skill changes nothing in the ramp. A frozen copy, cell for cell."""
    def row(light, each, coven, *tools, lurk=0):  # lurk: step 38's own column
        return {"each": each, "coven": coven, "light": light, "tools": tools, "lurk": lurk}
    assert fvi.VISIT == {
        "easy": (row(10, None, 1), row(10.5, 0.5, None), row(11, 1.5, None, "sabotage"), row(11.5, 3, None, "sabotage", lurk=1),
                 row(12, 4, None, "sabotage", lurk=1), row(13, 5, None, "sabotage", lurk=1)),
        "normal": (row(10, 1, None), row(11, 2, None, "siege", "sabotage"), row(12, 3, None, "siege", "sabotage", lurk=2),
                   row(13, 4, None, "siege", "sabotage", lurk=2), row(14, 5, None, "siege", "sabotage", lurk=2)),
        "hard": (row(12, 2, None, "siege"), row(13, 3, None, "siege", "sabotage"), row(14, 4, None, "siege", "sabotage", lurk=fvi.ALL),
                 row(14, 5, None, "siege", "sabotage", lurk=fvi.ALL))}


# ------------------------------------------------------------------------------------------------ VS-R6 titles
@pytest.mark.parametrize("i", range(9))
def test_a_title_at_30_percent_and_master_at_80(i):
    g = game()
    v = workers(g)[0]
    for s, code in ((0.29, 0), (0.299, 0), (0.30, i + 1), (0.79, i + 1), (0.80, i + 11), (1.0, i + 11)):
        train(g, v, i, s)
        assert v.title == code == g.titles.get(v.uid, 0), s


def test_the_title_changes_over_only_with_a_lead_of_5_points():
    g = game()
    v = workers(g)[0]
    train(g, v, 0, 0.40)
    train(g, v, 1, 0.44)
    assert v.title == 1
    train(g, v, 1, 0.45)
    assert v.title == 2
    train(g, v, 0, 0.49)
    assert v.title == 2
    train(g, v, 0, 0.82)
    assert v.title == 11
    train(g, v, 1, 0.86)  # both masters, one 4 ahead
    assert v.title == 11
    train(g, v, 1, 0.88)
    assert v.title == 12


def test_a_first_title_goes_to_the_skill_that_reaches_it():
    g = game()
    v = workers(g)[0]
    train(g, v, 3, 0.29)
    train(g, v, 0, 0.30)
    assert v.title == 1
    train(g, v, 3, 0.34)
    assert v.title == 1


# ------------------------------------------------------------------------------------------------ VS-R7, R8 who gets them
def test_titles_go_out_every_4_s_and_for_half_a_second_after_a_change():
    g = game()
    a, b, c = workers(g)[:3]
    train(g, a, 0, 0.5)
    train(g, b, CARP, 0.9)
    train(g, c, 1, 0.2)
    g.title_changed = -1e9
    got = {g.tick_no: g.view("h0") for g.tick_no in range(80, 240, g.SEND_EVERY)}
    assert [t for t, x in got.items() if "ti" in x] == [104, 184] and got[104]["ti"] == [a.uid, 1, b.uid, CARP + 11]
    assert not any("ti" in x and ("sk" in x or "bh" in x or "mend" in x) for x in got.values())
    g.tick_no = 80
    train(g, c, 1, 0.31)
    assert g.view("h0")["ti"] == [a.uid, 1, b.uid, CARP + 11, c.uid, 2]
    g.t += 0.6
    train(g, c, 1, 0.35)  # the bar grows, the title stays: nothing to say
    assert "ti" not in g.view("h0")


def test_titles_name_only_who_is_in_the_same_view():
    g = game()
    vs = workers(g)
    for v in vs:
        train(g, v, 0, 0.5)
    g.kill(vs[0].uid)
    vs[1].hidden = True
    view = g.view("h0")
    rows = set(view["u"][0::7]) if not isinstance(view["u"][0], list) else {r[0] for r in view["u"]}
    assert set(view["ti"][0::2]) == {v.uid for v in vs[2:]} <= rows


def test_no_title_in_a_row_a_static_or_a_vampires_view():
    g = game()
    v = workers(g)[0]
    r = v.row()
    static = json.dumps(g.static("h0"))
    train(g, v, CARP, 0.9)
    assert v.row() == r and json.dumps(g.static("h0")) == static
    assert "ti" in g.view("h0") and "ti" not in g.view("v0") and "ti" not in g.view(WATCHER)


# ------------------------------------------------------------------------------------------------ VS-R11 the notices
def notices(g, secs, hold=lambda: None):
    out = []
    for _ in range(int(secs / DT)):
        hold()
        out += [e for e in g.fx if e.get("k") in ("missing", "taken")]
        g.fx = []
        g.step(DT)
    return out


def night_village(title):
    g = kn.game(humans=1, settings={"speed": "fast"})
    kn.night(g)
    w = kn.villagers(g, fang.VILLAGER)[0]
    if title:
        train(g, w, CARP, 0.4 if title == CARP + 1 else 0.9)
    assert w.title == title
    g.fx = []
    return g, w


def carried(e, title):
    """The notice as it was, and the code as its last field."""
    code = {"c": title} if title else {}
    return list(e.items())[-1] == ("c", title) if title else "c" not in e, {k: x for k, x in e.items() if k not in code}


@pytest.mark.parametrize("title", [0, CARP + 1, CARP + 11])
def test_the_missing_notice_names_the_title(title):
    g, w = night_village(title)
    sx, sy = g._store()
    hero = kn.unit(g, "h0")
    kn.put(hero, sx + 2, sy)
    w = kn._lost_one(g)
    if title:
        train(g, w, CARP, 0.4 if title == CARP + 1 else 0.9)
    kn.put(w, sx + 3, sy + 3)
    kn.ticks(g, 8)
    kn.put(w, *kn._away(g))
    kn.put(hero, g.play[2] - 6, g.play[1] + 6)
    g.kill(w.uid, by=kn.unit(g, "v0").uid)
    while w.uid not in g.missing:
        kn._hold(g, w, 0.5)
        assert g.t < 1000
    g._remove_body(w)
    assert not notices(g, 0.5)
    kn.put(hero, sx + 2, sy)  # it reads the board: the body is gone, the notice still knows
    got = notices(g, 2)
    assert len(got) == 1
    ok, rest = carried(got[0], title)
    assert ok and rest == {"k": "missing", "to": "h0", "n": g.name_of(w.uid), "at": g.place_name(sx + 3, sy + 3)}


@pytest.mark.parametrize("title", [0, CARP + 1, CARP + 11])
def test_taken_names_the_title(title):
    g, w = night_village(title)
    kn.put(kn.villagers(g, fang.VILLAGER)[1], w.x + 2, w.y)
    g.kill(w.uid, by=kn.unit(g, "v0").uid)
    got = [e for e in g.fx if e.get("k") == "taken"]
    assert len(got) == 1
    ok, rest = carried(got[0], title)
    assert ok and rest == {"k": "taken", "to": "h0", "n": g.name_of(w.uid), "at": g.place_name(w.x, w.y)}


@pytest.mark.parametrize("title", [0, CARP + 1, CARP + 11])
def test_found_dead_names_the_title(title):
    g, w = night_village(title)
    kn.quiet(g)
    x, y = kn._away(g)
    kn.put(w, x, y)
    kn.put(kn.unit(g, "h0"), *kn.far(g, x, y))
    g.kill(w.uid, by=kn.unit(g, "v0").uid)
    assert not [e for e in g.fx if e.get("k") == "taken"]
    kn.put(kn.villagers(g, fang.VILLAGER)[1], x + 2, y)
    got = notices(g, 0.5)
    assert len(got) == 1
    ok, rest = carried(got[0], title)
    assert ok and rest == {"k": "taken", "to": "h0", "n": g.name_of(w.uid), "at": g.place_name(x, y), "f": 1}


def test_no_notice_with_a_title_reaches_a_vampire_and_a_watcher_reads_none():
    g, w = night_village(CARP + 1)
    kn.put(kn.villagers(g, fang.VILLAGER)[1], w.x + 2, w.y)
    g.kill(w.uid, by=kn.unit(g, "v0").uid)
    e = next(e for e in g.fx if e["k"] == "taken")
    assert g.fx_visible("h0", e) and not g.fx_visible("v0", e) and not g.fx_visible(WATCHER, e)
    assert g.fx_strip("h0", e)["c"] == CARP + 1
    g.result = "Vampires win"  # then a watcher is sent everything
    assert g.fx_visible(WATCHER, e) and "c" in e and "c" not in g.fx_strip(WATCHER, e)


# ------------------------------------------------------------------------------------------------ VS-R8 leaks
def archers(skill):
    """Two archers in the light shoot at a player's vampire: their first five arrows at it."""
    def go(g):
        clock(g, FALL + 60)
        g.bot_village = lambda: False
        _townsfolk(g, skill, False, still=True)
        v = g.units[g.by_pid["v0"]]
        for u in list(g.units.values()):
            if u.side == H and u.pid is None and u.kind == fang.VILLAGER or u.side == fang.WILD:
                g.units.pop(u.uid)
        v.x, v.y = SPOT
        v.hp = v.max = 1e9
        g.add_light(*SPOT)
        for i, a in enumerate([u for u in g.units.values() if u.kind == fang.SOLDIER][:2]):
            a.w, a.post, a.cd = "bow", None, 0.0
            a.x, a.y = SPOT[0] - 8, SPOT[1] + 4 * i
            a.job = ("hold", a.x, a.y)
            g.add_light(a.x, a.y)
        frozen(g)
    return go


def test_the_first_five_arrows_of_a_master_tell_a_vampire_nothing():
    got = []
    real = fang.Game.emit

    def emit(self, k, **kw):
        if k == "arrow":
            got.append(kw)
        return real(self, k, **kw)
    fang.Game.emit = emit
    try:
        a, b = assert_vampire_blind(archers(1.0), archers(0.0), ticks=int(8.8 / DT))
    finally:
        fang.Game.emit = real
    assert len(got) == 2 * 2 * 5 and {e["lo"] for e in got} == {1430}
    assert a.titles and not b.titles


def test_a_masters_missing_notice_tells_a_vampire_nothing():
    def setup(skill):
        def go(g):
            clock(g, FALL + 60)
            _townsfolk(g, skill, False, still=True)
            w = workers(g)[0]
            w.x, w.y = kn._away(g)
            g.name_of(w.uid)
            g.vseen[w.uid] = g.t - perception.NOTICE_S * g._f() + 0.5
            g.vseen_at[w.uid] = g._store()
            g._village_sees = lambda u, store=True: u is not w
            g.units[g.by_pid["h0"]].x, g.units[g.by_pid["h0"]].y = g._store()
        return go
    a, b = assert_vampire_blind(setup(1.0), setup(0.0), ticks=60)
    assert a.missing and set(a.missing) == set(b.missing)


def test_titles_and_marks_dont_go_to_a_mate_of_the_other_side_after_free():
    g = game()
    v = workers(g)[0]
    train(g, v, 0, 0.5)
    cmd(g, [v], "free")
    assert v.title == 1 and "ti" in g.view("h0") and "ti" not in g.view("v0")


# ------------------------------------------------------------------------------------------------ VS-R21 the tick
def test_master_archers_fit_in_the_ticks_share():
    """60 archers at 1.6 s an arrow at max load: a tick has 60 / 32 arrows, each with one look more than a beginner's."""
    from arcade.tests.test_fang import max_load
    g = max_load()
    g.credit, real = (lambda u, i, w: None), g.credit
    foe = next(u for u in g.units.values() if u.kind == fang.VAMPIRE)
    us = [u for u in g.units.values() if u.sk is not None and u.alive]
    for u in us:
        u.kind, u.w, u.volley, u.cd = fang.SOLDIER, "bow", (-1, 9, g.t), 0.0  # it looks, and may not loose
    looks = counts = math.inf
    for _ in range(20):
        t0 = time.thread_time()
        for u in us:
            g._shoot(u, fv.BOW_R, False)
        looks = min(looks, time.thread_time() - t0)
        t0 = time.thread_time()
        for u in us:
            g.may_loose(u, foe.uid, True)
            g.loosed(u, foe)
            real(u, BOW, 2.0)
            u.volley, u.cd = (-1, 9, g.t), 0.0
        counts = min(counts, time.thread_time() - t0)
    ms = 1000 * (looks + counts) / len(us) * 60 / 32
    print(f"\nmaster archers a tick at max load: {ms:.4f} ms ({1000 * looks / len(us):.4f} a look; share 0.04)")
    assert ms <= 0.03 * 2 * perf_scale()
