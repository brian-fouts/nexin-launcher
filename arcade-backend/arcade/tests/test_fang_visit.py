"""Of Fire and Fang, the vampire bot's nightly visit ("The vampire bot visits every night", Numbers (VB1) in
docs/arcade/of-fire-and-fang.md; VB-R1 to VB-R11 in docs/tech/of-fire-and-fang.md)."""
import copy
import math
import random

import pytest

from arcade.games import fang, fang_maps
from arcade.games import fang_village as fv
from arcade.games import fang_vampire as fvp
from arcade.games import fang_visit as fvi
from arcade.games.fang_botnight import BOW_CODE, SIEGE_NIGHT
from arcade.tests.test_fang_night11 import bots, vampires
from arcade.tests.timing import best_of, perf_scale


# ------------------------------------------------------------------------------------------- 5a: fair light (VB-R1)
def hide_from_vampires(g, bid=None, uid=None):
    """The vampire side never sees building `bid` nor unit `uid` (out of sight whatever the bot does)."""
    see, sees, revealed = g._side_sees_buildings, g.sees, g.revealed

    def buildings(side, only=None, force=False):
        real = g.buildings
        if side == fang.VAMPIRES and bid in real:
            if only is not None:
                only = [b for b in only if b.bid != bid]
            g.buildings = {k: b for k, b in real.items() if k != bid}
        try:
            see(side, only, force)
        finally:
            g.buildings = real

    g._side_sees_buildings = buildings
    g.sees = lambda a, t: False if a.side == fang.VAMPIRES and t.uid == uid else sees(a, t)
    g.revealed = lambda a, t: False if a.side == fang.VAMPIRES and t.uid == uid else revealed(a, t)


def fair_run(hidden, ticks=200):
    """A vampire bot prowling a village of three still workers at night; `hidden`: with a torch and a villager in the
    middle of it that its side has not seen. Everything it decided, tick by tick."""
    g = fang.Game({"speed": "normal", "bot_skill": "normal"}, random.Random(3))
    g.seat("h0", "Ada", fang.HUMANS)
    g.add_bot(fang.VAMPIRES)
    g.begin()
    v = vampires(g)[0]
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    for u in [u for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER, fang.CREATURE)]:
        g.units.pop(u.uid)
    for i in range(3):
        a = 2 * math.pi * i / 3
        w = g._unit(fang.VILLAGER, fang.HUMANS, *g._walkable(vx + 14 * math.cos(a), vy + 14 * math.sin(a)), 25, 3.0)
        w.job, w.ordered_t = ("hold", w.x, w.y), 1e9
    v.x, v.y = g._walkable(vx + 34.0, vy)
    g.t = g.static()["day_s"] + 38.0  # 200 ticks: past night second 40, where it stops only prowling
    g.step(0.0)
    if hidden:
        torch = g._new_bid()  # the id its building takes
        x, y = g._walkable(vx, vy - 3.0)
        w = g._unit(fang.VILLAGER, fang.HUMANS, x, y, 25, 3.0)
        w.job, w.ordered_t = ("hold", x, y), 1e9
        hide_from_vampires(g, bid=torch + 1, uid=w.uid)
        b = g.place_building("torch", vx - 1.0, vy + 1.0, done=True)
        assert b.bid == torch + 1 and b.light in g.lights and b.light[3]
    out = []
    for _ in range(ticks):
        g.step(0.05)
        st = g.bn(v)
        out.append(repr((v.x, v.y, v.mx, v.my, v.prey, v.target, v.goal, v.dest, v.flee, v.act, v.hp,
                         {k: st[k] for k in st if k != "day"})))
    if hidden:
        assert b.bid not in g.vknown and w.uid not in g.knowledge(v.pid).seen
    return g, out


def test_an_unseen_torch_and_an_unseen_villager_leave_the_bots_decisions_byte_equal():
    _, plain = fair_run(False)
    g, hidden = fair_run(True)
    assert plain == hidden
    assert sum(1 for lt in g.lights if lt[3]) == len(g.known_pools()) + 1  # they do differ: one light it doesn't know


def test_every_place_a_bot_judges_goes_by_the_lights_its_side_remembers():
    g = bots(1, 1)
    v = vampires(g)[0]
    g.t = g.static()["day_s"] + 10.0
    g.step(0.0)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    x, y = g._walkable(vx + 38.0, vy)
    lit_r = g.known_lit_r()
    assert g.bot_light(x, y) < g.T_DETECT and g._dark_way(x - 1, y, x + 1, y)
    hide_from_vampires(g, bid=990)
    b = fv.Building(990, "torch", x - 0.2, y - 0.2, x + 0.2, y + 0.2)
    b.light = [round(x, 1), round(y, 1), fv.LIGHT_R["torch"], 1]
    g.buildings[990] = b
    g.lights.append(b.light)
    g.static_version += 1
    assert g.torch_light(x, y) > 0.9  # really lit; nobody in the coven saw it
    assert g.bot_light(x, y) < g.T_DETECT and g._dark_way(x - 1, y, x + 1, y)
    assert g.known_lit_r() == lit_r < g.village_lit_r()  # `_contact_r` keeps the real one
    assert g._contact_r() == g.village_lit_r() + 8.0
    v.x, v.y = x - 12.0, y
    dark = g._flee_spot(v, [])
    g.vrows[990] = (g._vrow(b), g._light_of(b))  # now it saw it
    g.vknown_ver += 1
    assert g.bot_light(x, y) > 0.9 and not g._dark_way(x - 1, y, x + 1, y)
    assert g.known_lit_r() == g.village_lit_r()
    assert g.bot_light(*g._flee_spot(v, [])) < g.T_DETECT and g.bot_light(*dark) is not None
    w = g._unit(fang.VILLAGER, fang.HUMANS, x - 12.0, y, 25, 3.0)
    w.body = (w.x, w.y)
    assert g.bot_light(*g.bot_drag_spot(v, w, [])) < g.T_DETECT
    b.light[3] = 0  # gone out: its side sees lights live, as built
    g.static_version += 1
    assert g.bot_light(x, y) < g.T_DETECT


# ------------------------------------------------------------------------------------------- 5b: the numbers (VB1)
def test_the_ramp_equals_table_1_and_rises_every_night_until_its_last_row():  # Done means 1
    table = {"easy": [(None, 10), (0.5, 10.5), (1.5, 11), (3, 11.5), (4, 12), (5, 13)],
             "normal": [(1, 10), (2, 11), (3, 12), (4, 13), (5, 14)],
             "hard": [(2, 12), (3, 13), (4, 14), (5, 14)]}
    for skill, rows in table.items():
        assert [(r["each"], r["light"]) for r in fvi.VISIT[skill]] == rows
        assert fvi.visit_row(skill, 99) == fvi.VISIT[skill][-1]
        sab = [("sabotage" in r["tools"]) for r in fvi.VISIT[skill]]
        assert sab == [n >= (2 if skill == "easy" else 1) for n in range(len(rows))]
        assert [("siege" in r["tools"]) for r in fvi.VISIT[skill]] == [
            skill != "easy" and n >= SIEGE_NIGHT[skill] for n in range(1, len(rows) + 1)]
        for seats in range(1, 7):
            for n in range(1, len(rows)):
                aim, then = fvi.visit_aim(skill, n, seats), fvi.visit_aim(skill, n + 1, seats)
                light, later = fvi.visit_row(skill, n)["light"], fvi.visit_row(skill, n + 1)["light"]
                assert then >= aim and later >= light and (then, later) != (aim, light), (skill, seats, n)
    assert [fvi.visit_aim("easy", 1, s) for s in (1, 3, 6)] == [1, 1, 1]  # one for the whole coven
    assert [fvi.visit_aim("easy", 2, s) for s in (1, 3, 6)] == [1, 2, 3]


def test_retreat_entry_and_lunge_blood_equal_table_4():  # Done means 3
    for bows, line, enter in ((0, .50, .65), (2, .50, .65), (3, .54, .69), (4, .66, .81), (5, .79, .94)):
        assert fvi.visit_line(bows, 8.0, 105) == pytest.approx(line, abs=0.011), bows
        assert fvi.visit_enter(bows, 8.0, 105) == pytest.approx(enter, abs=0.011), bows
    assert fvi.visit_enter(6, 8.0, 105) > 1.0  # no entry, lunge only
    for bows, line, enter in ((3, .50, .65), (4, .54, .69), (5, .63, .78), (6, .73, .88), (7, .82, .97)):
        assert fvi.visit_line(bows, 8.0, 135) == pytest.approx(line, abs=0.011), bows
        assert fvi.visit_enter(bows, 8.0, 135) == pytest.approx(enter, abs=0.011), bows
    assert fvi.visit_enter(8, 8.0, 135) > 1.0
    assert fvi.lunge_blood(8, 105) == pytest.approx(0.67, abs=0.011)
    assert all(fvi.lunge_blood(n, 105) <= 0.67 for n in range(9))  # Done means 8: none skips at 0.67 with 8 bows
    for bows in range(9):  # the lunge itself never starts under its own break-off line
        assert fvi.lunge_line(bows, 8.0, 105) < fvi.lunge_blood(bows, 105)
    assert fvi.take_s(4.9) == pytest.approx(8.0, abs=0.05) and fvi.take_s(9.8) == pytest.approx(14.0, abs=0.05)


# ------------------------------------------------------------------------------------------- 5b: staged visits
def stage(depth=4.0, skill="normal", coven=1, at=45.0, night=1, people=1, seed=3):
    """The start village at night second `at` with its lights but nobody in it except `people` still workers, the first
    `depth` m from the dark; the coven's bots in the dark outside, the first beside the way in. Returns
    (game, bots, workers). The human seat's hero stands in the far corner; no animals."""
    g = fang.Game({"speed": "normal", "bot_skill": skill}, random.Random(seed))
    g.seat("h0", "Ada", fang.HUMANS)
    for _ in range(coven):
        g.add_bot(fang.VAMPIRES)
    g.begin()
    for u in [u for u in g.units.values() if u.kind not in (fang.VAMPIRE, fang.HERO)]:
        g.units.pop(u.uid)
    g.wants_batterer = lambda u: False  # beasts come before its blow (VB4): test_fang_nightgame
    g.night_game = lambda: None  # no animals
    x0, y0, x1, y1 = g.play
    hero = g.units[g.by_pid["h0"]]
    hero.x, hero.y = g._walkable(x1 - 3.0, y1 - 3.0)
    st = g.static()
    g.t = (night - 1) * (st["day_s"] + st["night_s"]) + st["day_s"] + at
    g.step(0.0)
    assert g.night() and g.day == night
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    g._los_model()
    g._blockers.clear()  # what stands between them is another test's matter
    g.los_cache.clear()
    vs = vampires(g)
    for v in vs:
        v.hp = v.max
    best = None
    for i in range(60):
        for r in range(2, 60):
            a = 2 * math.pi * i / 60
            x, y = vx + r / 2 * math.cos(a), vy + r / 2 * math.sin(a)
            if g._free_nav(x, y) and (e := g._visit_entry(vs[0], x, y)) and (
                    best is None or abs(e[0] - depth) < abs(best[0] - depth)):
                best = (e[0], x, y, e[1])
    d, x, y, (sx, sy) = best
    assert abs(d - depth) < 0.6
    ws = []
    for i in range(people):
        px, py = (x, y) if i == 0 else g._walkable(2 * vx - x + 1.5 * i, 2 * vy - y)
        w = g._unit(fang.VILLAGER, fang.HUMANS, px, py, fv.WORKER_HP, 3.0)
        w.job, w.ordered_t = ("hold", w.x, w.y), 1e9
        ws.append(w)
    c, s = (sx - x) / (d + 1.2), (sy - y) / (d + 1.2)
    for i, v in enumerate(vs):
        v.x, v.y = g._walkable(sx + 4.0 * c - 3.0 * i * s, sy + 4.0 * s + 3.0 * i * c)
    return g, vs, ws


def go(g, seconds, until):
    for _ in range(int(seconds / 0.05)):
        g.step(0.05)
        if until():
            return True
    return False


def watch_outs(g, note):
    """A list that gets note(visit, why) each time a bot leaves an entry."""
    seen, out = [], g._visit_out

    def left(u, vis, why, clean=False):
        seen.append(note(vis, why))
        return out(u, vis, why, clean)

    g._visit_out = left
    return seen


def stages(g, v, seconds):
    """[(stage, reason)] v's visit goes through, in order."""
    out = []
    for _ in range(int(seconds / 0.05)):
        g.step(0.05)
        vis = g.visit_of(v)
        if not out or out[-1][0] != vis["stage"]:
            out.append((vis["stage"], vis["reason"]))
        if vis["stage"] in ("done", "skipped"):
            break
    return out


@pytest.mark.parametrize("depth", [2.0, 5.0, 8.0])
def test_a_visit_takes_somebody_drags_the_body_into_the_dark_and_feeds_only_there(depth):  # Done means 4
    g, (v,), (w,) = stage(depth)
    lit = []
    feed = g.start_feed

    def watched(u, b):
        lit.append((g.visit_of(v)["stage"], g.torch_light(b.x, b.y)))
        return feed(u, b)

    g.start_feed = watched
    seen = [s for s, _ in stages(g, v, 60)]
    assert seen[seen.index("approach"):][:4] == ["approach", "contact", "drag", "feed"], seen
    assert not w.alive and w.drained and v.xp > 0
    assert lit and all(light < g.T_DETECT for _, light in lit)
    assert g.torch_light(w.x, w.y) < g.T_DETECT
    assert g.night_contacts[(1, v.uid)] <= 120.0
    assert g.night_kills == {1: 1} and g.visit_log[-1][2] == "done"


def test_the_easy_night_1_light_drops_a_body_that_is_too_deep_and_the_kill_still_counts():  # Done means 6
    g, (v,), (w,) = stage(8.4, skill="easy")
    ev = watch_outs(g, lambda vis, why: (vis["stage"], why, vis["lit"]))
    xp = v.xp  # night 1: 10 s of light; a full take from 8.4 m needs 12
    assert fvi.take_s(8.4) > fvi.visit_row("easy", 1)["light"]
    assert go(g, 60, lambda: g.visit_of(v)["stage"] == "drag")
    assert go(g, 12, lambda: g.visit_of(v)["stage"] != "drag")
    stage_, why, lit = ev[-1]
    assert (stage_, why) == ("drag", "drag") and lit >= 10.0 - 1e-6
    assert not w.alive and g.torch_light(w.x, w.y) >= g.T_DETECT  # dropped where it lay, in the light
    go(g, 20, lambda: False)
    assert not w.drained and v.xp == xp  # no feed, no XP, and no way back in for it
    assert g.night_kills == {1: 1}


def test_prey_with_no_known_dark_within_the_drag_is_refused_before_any_blow():  # Done means 4
    g, (v,), (w,) = stage(5.0)
    humans = [w]
    go(g, 1.0, lambda: False)
    assert g.dark_rays(w.x, w.y)
    x, y = w.x, w.y
    pools = g.known_pools()
    g.known_pools = lambda: list(pools) + [(x, y, 18.0)]  # the heart of an 18 m brazier pool
    assert g.dark_rays(x, y) == [] and g._visit_entry(v, x, y) is None
    assert g._visit_prey(v, humans) is None and g._visit_prey(v, humans, lunge=True) is None
    assert g._drag_spot(v, w, [], 99.0) is None  # never "toward the nest"
    assert w.hp == fv.WORKER_HP


def test_dark_rays_end_past_every_pool_with_room_for_the_body():
    g, (v,), (w,) = stage(5.0)
    rays = g.dark_rays(w.x, w.y)
    assert rays == sorted(rays, key=lambda r: r[0])
    for d, c, s in rays:
        assert d <= fvi.ENTRY_MAX_M
        assert g.bot_light(w.x + (d + fvi.STAND_M) * c, w.y + (d + fvi.STAND_M) * s) < g.T_DETECT
        if d > 0.5:
            assert g.bot_light(w.x + (d - 0.3) * c, w.y + (d - 0.3) * s) >= g.T_DETECT


def test_two_bots_share_one_aim_and_never_claim_past_it():  # Done means 2
    g, vs, ws = stage(4.0, skill="easy", coven=2, people=3)
    a, b = vs
    assert g.aim_tonight() == 1
    assert go(g, 40, lambda: g.visit_of(a)["claim"] or g.visit_of(b)["claim"])
    first, other = (a, b) if g.visit_of(a)["claim"] else (b, a)
    assert not g.aim_room(other) and g.aim_room(first)
    most = 0
    for _ in range(int(80 / 0.05)):
        g.step(0.05)
        claims = sum(1 for v in vs if v.alive and g.visit_of(v)["claim"])
        most = max(most, g.night_kills.get(1, 0) + claims)
    assert most == 1
    assert all((1, v.uid) in g.night_contacts for v in vs if v.alive)  # the other one still came: a lunge


def test_a_claim_that_comes_to_nothing_leaves_the_kill_to_the_others():  # VB1 item 1: the aim is people killed
    g, (a, b), _ = stage(4.0, skill="easy", coven=2, people=3, at=60.0)
    vis, other = g.visit_of(b), g.visit_of(a)
    other.update(stage="out", claim=True, next=math.inf, exit=None)  # a is on its way with the only claim
    g.visit_tick = lambda u, dt, tick=g.visit_tick: u is a or tick(u, dt)
    think = g.visit_think
    g.visit_think = lambda u, *x: u is a or think(u, *x)
    vis.update(stage="approach", contact=True, shown=True)  # b has had its contact
    g.night_contacts[(1, b.uid)] = g.t
    go(g, 5, lambda: False)
    assert vis["stage"] == "approach" and not vis["claim"]  # it neither goes in nor calls it a night
    other["claim"] = False  # a found too many round its prey
    assert go(g, 60, lambda: vis["claim"])
    g.night_kills[1] = 1
    vis.update(kind=None, prey=None, claim=False, stage="approach", look=-math.inf)
    b.prey = None
    assert go(g, 3, lambda: vis["stage"] == "done")  # now there is enough for tonight


def test_a_players_kill_and_a_day_kill_stay_out_of_the_covens_count():
    g, (v,), (w,) = stage(4.0)
    g.bots.discard(v.pid)
    g.visit_death(w, v)
    assert g.night_kills == {}
    g.bots.add(v.pid)
    g.visit_death(w, v)
    assert g.night_kills == {1: 1}
    g.night = lambda: False
    g.visit_death(w, v)
    assert g.night_kills == {1: 1}


def on_way(g, v, stage_):
    assert go(g, 90, lambda: g.visit_of(v)["stage"] == stage_), g.visit_of(v)


def test_each_stage_times_out_into_the_next_one():  # Done means 5
    # approach: 40 s, then another entry
    g, (v,), (w,) = stage(4.0)
    assert go(g, 30, lambda: g.visit_of(v)["kind"] == "take")
    vis = g.visit_of(v)
    g._goto = lambda u, *a, **k: g._halt(u)  # it never gets there
    vis["stand"] = (v.x + 30.0, v.y)
    vis["way"] = [vis["stand"]]
    assert go(g, 41, lambda: vis["tries"] == 1) and vis["stage"] == "approach"
    # contact: no blow
    g, (v,), (w,) = stage(6.0)
    on_way(g, v, "contact")
    g.engage = lambda *a, **k: False
    g._steer = lambda u, *a, **k: g._halt(u)
    vis = g.visit_of(v)
    t0 = g.t
    assert go(g, 6, lambda: vis["stage"] == "out") and vis["reason"] == "no blow" and w.alive
    assert g.t - t0 <= vis["depth"] / 4.5 + 2.0 + 1.0
    # drag: 10 s, then drops the body
    g, (v,), (w,) = stage(3.0)
    on_way(g, v, "drag")
    vis = g.visit_of(v)
    vis["spot"], vis["lit"] = (v.x + 25.0, v.y), -99.0
    g._feed_clear = lambda b, humans: False
    t0 = g.t
    assert go(g, 12, lambda: vis["stage"] != "drag") and vis["reason"] == "drag"
    assert g.t - t0 <= 10.1 and v.act is None and w.uid in vis["dropped"]
    # feed: 6 s
    g, (v,), (w,) = stage(3.0)
    on_way(g, v, "feed")
    vis = g.visit_of(v)
    v.act = ("feed", w.uid, g.t + 99.0)  # it never finishes
    t0 = g.t
    assert go(g, 7, lambda: vis["stage"] != "feed") and g.t - t0 <= 6.1
    # out: another point once a second, and over after OUT_MAX_S wherever it stands
    g, (v,), (w,) = stage(3.0)
    on_way(g, v, "contact")
    vis = g.visit_of(v)
    g._visit_out(v, vis, "test")
    vis["exit"] = None
    g._goto = lambda u, *a, **k: g._halt(u)
    h = put_human(g, fang.VILLAGER, v.x + 3.0, v.y)
    t0 = g.t
    assert go(g, 31, lambda: vis["stage"] != "out") and vis["stage"] == "approach"
    assert h.alive and g.t - t0 <= fvi.OUT_MAX_S + 0.5


def put_human(g, kind, x, y):
    x, y = g._walkable(x, y)
    u = g._unit(kind, fang.HUMANS, x, y, 200, 1.0)
    u.job, u.ordered_t = ("hold", x, y), 1e9
    return u


@pytest.mark.parametrize("stage_", ["approach", "contact", "drag", "feed", "out"])
def test_the_walk_home_beats_every_stage(stage_):  # Done means 5, VB-R2
    g, (v,), (w,) = stage(6.0)
    if stage_ == "approach":
        assert go(g, 30, lambda: g.visit_of(v)["kind"] is not None)
    else:
        on_way(g, v, stage_)
    g.home_need_s = lambda u: 1e9
    g.blow_home_s = lambda u, v, need: need
    assert go(g, 0.5, lambda: g.visit_of(v)["stage"] == "done")
    assert not g.on_visit(v) and v.act is None and v.target is None
    assert g.visit_log and g.visit_log[-1][:3] == (1, v.uid, "done")


def test_no_entry_starts_with_too_little_night_left():
    g, (v,), (w,) = stage(4.0)
    left = g.home_need_s(v) + fvi.LAST_ENTRY_S - 1.0
    g.home_need_s = lambda u: g.left - fvi.LAST_ENTRY_S + 1.0  # one second short of the last entry
    g.blow_home_s = lambda u, v, need: need
    assert left > 0
    go(g, 5, lambda: False)
    assert g.visit_of(v)["entries"] == 0 and w.alive and g.visit_of(v)["stage"] == "done"


# ------------------------------------------------------------------------------------------- 5b: when it breaks off
def test_on_a_visit_two_arrows_dont_break_it_off_and_two_blows_do():
    # VB1 item 4 / item 10 (`test_two_soldier_strikes_break_it_off..` holds off a visit): arrows already cost blood
    for ranged, off in ((True, False), (False, True)):
        g, (v,), (w,) = stage(6.0)
        s = put_human(g, fang.SOLDIER, *(2 * c for c in (g.m["village"]["x"] / 2, g.m["village"]["y"] / 2)))
        on_way(g, v, "contact")
        vis = g.visit_of(v)
        g.hurt(v, 1.0, s, ranged=ranged)
        g.hurt(v, 1.0, s, ranged=ranged)
        assert v.hits_taken == 2
        go(g, 0.4, lambda: vis["stage"] == "out")
        assert (vis["stage"] == "out") is off, ranged
        assert (vis["reason"] == "blows") is off


def test_on_a_visit_a_worker_5_m_off_doesnt_stop_the_drag_and_a_soldier_within_3_m_does():
    # VB1 item 2 / item 10 (`test_n16_5_a_bot_drags_to_an_unlit_spot..` holds off a visit)
    g, (v,), (w,) = stage(6.0)
    on_way(g, v, "drag")
    vis = g.visit_of(v)
    dx, dy = w.x - v.x, w.y - v.y
    d = math.hypot(dx, dy) or 1.0
    h = put_human(g, fang.VILLAGER, v.x + 5.0 * dx / d, v.y + 5.0 * dy / d)
    go(g, 1.0, lambda: vis["stage"] != "drag")
    assert vis["stage"] == "drag" and h.uid in g.bot_live(v)
    put_human(g, fang.SOLDIER, v.x + 2.5 * dx / d, v.y + 2.5 * dy / d)
    assert go(g, 0.6, lambda: vis["stage"] == "out") and vis["reason"] == "armed"
    assert v.act is None and w.drag is None


def test_it_retreats_at_about_half_its_blood_and_ends_in_the_dark():
    g, (v,), (w,) = stage(6.0)
    on_way(g, v, "contact")
    vis = g.visit_of(v)
    go(g, 1.0, lambda: v.lit)
    v.hp = 0.52 * v.max
    go(g, 0.3, lambda: vis["stage"] == "out")
    assert vis["stage"] in ("contact", "drag")
    v.hp = 0.49 * v.max
    assert go(g, 0.3, lambda: vis["stage"] == "out") and vis["reason"] == "blood"
    assert go(g, 4, lambda: not v.lit) and g.torch_light(v.x, v.y) < g.T_DETECT
    assert go(g, 32, lambda: vis["stage"] == "approach")
    assert all(math.hypot(h.x - v.x, h.y - v.y) >= 9.0 for h in g._seen_humans(g.bot_live(v)))


def test_the_feints_stop_after_the_first_entry():
    g, (v,), (w,) = stage(4.0)
    assert not g.visit_entered(v)
    on_way(g, v, "contact")
    assert g.visit_entered(v)
    n = len(v.bnight["feints"])
    v.bnight["next"] = -1e9
    go(g, 60, lambda: False)
    assert len(v.bnight["feints"]) == n


# ------------------------------------------------------------------------------------------- 5b: contact, every night
def learn(g, *built):
    """The vampire side has seen these buildings."""
    for b in built:
        g.vrows[b.bid] = (g._vrow(b), g._light_of(b))
        g.vknown.add(b.bid)
    g.vknown_ver += 1


def ring(g, r=26.0):
    """A closed wall ring round the village."""
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    return [g.place_building("wall", vx + r * math.cos(a / 60 * 2 * math.pi), vy + r * math.sin(a / 60 * 2 * math.pi),
                             done=True) for a in range(60)]


def test_nobody_in_reach_and_the_bot_claws_a_wall_or_gate_instead():  # Done means 7
    g, (v,), (w,) = stage(4.0, at=39.0)
    w.x, w.y = g._walkable(g.m["village"]["x"], g.m["village"]["y"] + 3.0)  # deep inside, out of reach
    w.job = ("hold", w.x, w.y)
    walls = [b for b in ring(g) if b is not None]
    assert walls
    g.step(0.05)
    learn(g, *walls)  # its side saw the ring go up
    hp = {b.bid: b.hp for b in g.buildings.values()}
    assert go(g, 80, lambda: (1, v.uid) in g.night_contacts), g.visit_of(v)
    struck = [g.buildings[k].kind for k, h in hp.items() if k in g.buildings and g.buildings[k].hp < h]
    assert struck and set(struck) <= set(fvi.LUNGE_KINDS)
    assert go(g, 5, lambda: g.visit_of(v)["stage"] != "contact")
    assert sum(h - g.buildings[k].hp for k, h in hp.items() if k in g.buildings) < 20  # one blow (VB4 item 10)
    go(g, 60, lambda: False)
    assert w.alive and g.night_kills == {}


def test_only_dark_blows_so_far_and_one_lunge_shows_it_to_the_town():  # Done means 7, item 5
    g, (v,), (w,) = stage(4.0, skill="easy", people=1)
    vis = g.visit_of(v)
    vis.update(stage="approach", contact=True, shown=False)
    g.night_kills[1] = 1  # the aim is full, and every blow fell in the dark
    lunges = watch_outs(g, lambda vis, why: (vis["kind"], vis["blows"]))
    tower = g.place_building("tower", *g._walkable(w.x, w.y - 3.0), done=True)
    go(g, 1, lambda: False)
    learn(g, tower)
    assert go(g, 60, lambda: vis["stage"] == "done"), vis
    assert [k for k, _ in lunges] == ["lunge"] and lunges[0][1] >= 1
    assert vis["shown"] and w.alive


def test_low_blood_at_dusk_feeds_on_an_animal_first_and_only_then_visits():  # Done means 8, item 6
    g, (v,), (w,) = stage(4.0, at=10.0)
    v.hp = 0.4 * v.max
    x, y = g._walkable(v.x + 6.0, v.y + 4.0)  # 2 m clear of the light (step 38 round 1)
    hind = g.spawn(fang.HIND, fang.WILD, x, y)
    g.visit_of(v)
    assert g.visit_hunger(v) >= 0.6
    assert go(g, 110, lambda: (1, v.uid) in g.night_contacts), (v.hp / v.max, g.visit_of(v))
    assert not hind.alive and g.visit_of(v)["stage"] != "skipped"


def test_low_blood_and_no_animal_is_skipped_for_blood_and_nothing_else_is():  # Done means 8
    g, (v,), (w,) = stage(4.0, at=10.0)
    v.hp = 0.3 * v.max  # under what its last blow takes: the last living vampire needs 0.35
    go(g, 225, lambda: g.visit_of(v)["stage"] in ("done", "skipped"))
    assert (g.visit_of(v)["stage"], g.visit_of(v)["reason"]) == ("skipped", "blood")
    assert g.visit_log == [(1, v.uid, "skipped", "blood", None)] and w.alive


def test_a_crowd_over_the_cap_still_gets_one_blow_that_only_wounds():
    # VB1 items 3 and 5 leave no target when everybody it can reach stands in a crowd and no building is at the edge;
    # contact every night is the owner's rule, so: one blow, a second beside them, only if its blood outlasts it
    g, (v,), (w,) = stage(5.0, at=60.0)
    w.hp = w.max = 200
    for i in range(10):  # item 1c: over the opener's cap too (24.5)
        put_human(g, fang.VILLAGER, w.x + 1.0 + 0.4 * i, w.y + 1.0)
    go(g, 1.0, lambda: False)
    humans = g._seen_humans(g.bot_live(v))
    threat = g.bot_threat(w, humans=humans, bot=v)
    assert not g.visit_affords(v, threat)
    crowd = [h for h in humans if math.hypot(h.x - w.x, h.y - w.y) <= fvi.WOUND_R]
    assert g.wound_affords(v, w, w.x, w.y, humans, 5.0) and len(crowd) >= 6
    assert not g.wound_affords(v, w, w.x, w.y, humans * 5, 5.0)  # and never one it might not walk away from
    assert go(g, 58, lambda: (1, v.uid) in g.night_contacts), g.visit_of(v)
    assert g.visit_of(v)["kind"] == "lunge"
    assert go(g, 3, lambda: g.visit_of(v)["stage"] == "out") and g.visit_of(v)["blows"] == 1
    assert g.night_kills == {}


def test_a_bot_at_the_edge_of_the_map_never_flees_past_it():  # it stood at the edge for the rest of its night
    g, (v,), (w,) = stage(4.0, at=5.0)
    x0, y0, x1, y1 = g.m["play"]
    v.x, v.y = g._walkable((x0 + x1) / 2, y0 + 3)
    for hy in (v.y + 2.0, v.y + 14.0):  # somebody close on it, then further off
        w.x, w.y = v.x, hy
        x, y = g._flee_spot(v, [w])
        assert x0 < x < x1 and y0 < y < y1 and g._free_nav(x, y, v.side)


def test_with_everybody_deep_round_the_brazier_it_goes_as_deep_as_the_nights_light_allows():
    # VB1's lunge reaches 9 m, but the start village's 18 m brazier pool puts everybody 12-17 m deep. The owner: "vampires
    # can go into the torch light at night. they just get noticed"
    assert [fvi.lunge_volleys(d) for d in (0.0, 8.9, 9.0, 13.6, 18.0)] == [1, 1, 2, 3, 4]
    assert fvi.lunge_blood(2, 105, 14.0) == pytest.approx(0.1 + (6.4 * 2 * 3 + 8) / 105, abs=0.001)
    g = bots(1, 1)
    v = vampires(g)[0]
    g.t = g.static()["day_s"] - 25.0
    outs = watch_outs(g, lambda vis, why: (why, vis["blows"], vis["depth"], vis["lit"]))
    people = sum(1 for u in g.units.values() if u.alive and u.side == fang.HUMANS)
    assert go(g, 180, lambda: outs), g.visit_of(v)
    why, blows, depth, lit = outs[0]
    assert (why, blows) == ("lunge", 1) and 9.0 < depth <= g.deep_reach()
    assert go(g, 8, lambda: not v.lit) and g.visit_of(v)["lit"] <= fvi.visit_row("normal", 1)["light"]
    assert g.night_contacts[(1, v.uid)] <= 120.0 and v.hp >= 0.25 * v.max
    assert sum(1 for u in g.units.values() if u.alive and u.side == fang.HUMANS) == people - g.night_kills.get(1, 0)


def test_the_ritual_waits_when_its_blood_would_keep_the_bot_out_of_tonights_visit():  # VB1 item 9: visits come first
    g, (v,), (w,) = stage(4.0, at=5.0)
    g.visit_of(v)
    assert g.visit_first(v, 0.6 * v.max) and not g.visit_first(v, 0.7 * v.max)
    g.visit_of(v)["contact"] = True
    assert not g.visit_first(v, 0.6 * v.max)


# ------------------------------------------------------------------------------------------- 6: what stops at the aim
def in_the_dark(g, v, i=0):
    """A worker alone in the dark 6 m from v (item 1b's pick-off), further round the village with i."""
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    r = g.known_lit_r() + 8.0
    a = math.atan2(v.y - vy, v.x - vx) + 0.25 + 1.2 * i
    x, y = g._walkable(vx + r * math.cos(a), vy + r * math.sin(a))
    w = g._unit(fang.VILLAGER, fang.HUMANS, x, y, fv.WORKER_HP, 3.0)
    w.job, w.ordered_t = ("hold", x, y), 1e9
    assert g.bot_light(x, y) < g.T_DETECT
    return w


def killed_at(g, w, seconds):
    return g.night_t() if go(g, seconds, lambda: not w.alive) else None


def test_easy_night_1_nobody_is_picked_off_before_second_120_and_then_only_the_aims_one():  # item 1b, column 1
    g, (v,), (w,) = stage(4.0, skill="easy", at=41.0)
    g._visit_prey = g._visit_deep = lambda *a, **k: None  # no visit gets the one kill
    a, b = in_the_dark(g, v), in_the_dark(g, v, 1)
    g.units.pop(w.uid)
    assert not g.pick_ok(v)
    go(g, 78.0, lambda: False)
    assert a.alive and b.alive and g.night_t() < 120.0
    assert go(g, 60, lambda: not (a.alive and b.alive))
    assert g.night_kills == {1: 1} and not g.pick_ok(v)
    go(g, 60, lambda: False)
    assert a.alive or b.alive
    assert g.night_kills == {1: 1}


def test_easy_night_1_in_an_all_bot_village_picks_off_from_nightfall_with_a_claim():  # item 1b: nobody to show it to
    g, (a, b), _ = stage(4.0, skill="easy", coven=2, at=2.0)
    g.visit_of(a), g.visit_of(b)
    assert not g.pick_ok(a)  # somebody real plays the humans: not before second 120
    g.bots.add("h0")
    assert g.bot_village() and g.pick_ok(a) and g.pick_ok(b)
    a.prey = in_the_dark(g, a).uid
    assert g.pick_ok(a) and not g.pick_ok(b)  # its claim
    a.prey, g.night_kills[1] = None, 1
    assert not g.pick_ok(a)


# ------------------------------------------------------------------------------------------- 6: the opening take (1c)
def test_one_bot_the_one_with_the_most_blood_opens_until_the_covens_first_kill():
    g, vs, _ = stage(4.0, skill="easy", coven=3, at=45.0)
    a, b, c = vs
    vis = [g.visit_of(v) for v in vs]
    for v, x in zip(vs, vis):
        x.update(stage="approach", next=-math.inf, kind=None, claim=False, open=False)
        v.act = v.target = v.flee = v.prey = None
    a.hp, b.hp, c.hp = 90, 95, 92
    assert [g._opens(v) for v in vs] == [False, True, False]
    vis[1].update(open=True, kind="take", stage="approach", claim=False)  # b is on its way in
    assert not g._opens(a) and not g._opens(c)
    vis[1].update(open=False, kind=None, next=g.t + 30.0)  # it failed: its calm; the next one opens
    assert [g._opens(v) for v in vs] == [False, False, True]
    c.act = ("feed", 0, 0.0)  # busy with an animal
    assert [g._opens(v) for v in vs][0]
    c.act = None
    vis[2]["claim"] = True  # no room in the aim (1 at Easy)
    assert not g._opens(a)
    vis[2]["claim"] = False
    g.night_t = lambda: 92.0  # from second 92 the lunge comes first, for one still without its contact
    vis[0]["contact"] = True
    assert [g._opens(v) for v in vs] == [True, False, False]
    g.bot_skill = "normal"
    g.night_kills[1] = 1  # room is left, but the first kill is made
    assert g.aim_room(a) and not any(g._opens(v) for v in vs)


@pytest.mark.parametrize("skill,own", [("easy", 0.5), ("normal", 0.6), ("hard", 0.7)])
def test_the_openers_share_is_07_until_the_first_kill_and_the_others_keep_theirs(skill, own):
    g, (a, b), _ = stage(4.0, skill=skill, coven=2)
    a.hp = b.hp = 0.88 * 105
    g.visit_of(a)["open"], g.visit_of(b)["open"] = True, False
    assert g.visit_affords(a, 21.0) and not g.visit_affords(a, 24.0)  # 7 workers pass, one soldier more doesn't
    cap = own * b.hp / 3.0
    assert g.visit_affords(b, cap - 0.01) and not g.visit_affords(b, cap + 0.01)
    g.night_kills[1] = 1
    assert g.visit_affords(a, cap - 0.01) and not g.visit_affords(a, cap + 0.01)


def test_the_opener_takes_somebody_among_seven_whom_no_other_easy_bot_may():
    g, (v,), (w,) = stage(5.0, skill="easy")
    for i in range(7):
        put_human(g, fang.VILLAGER, w.x + 0.5 * math.cos(i), w.y + 0.5 * math.sin(i)).hp = fv.WORKER_HP
    v.hp = 0.93 * v.max
    go(g, 0.3, lambda: False)
    humans = g._seen_humans(g.bot_live(v))
    assert g.bot_threat(w, humans=humans, bot=v) == 21.0
    vis = g.visit_of(v)
    vis["open"] = False
    assert g._visit_prey(v, humans) is None
    vis["open"] = True
    assert g._visit_prey(v, humans) is not None
    assert go(g, 10, lambda: vis["kind"] == "take") and vis["open"]
    assert go(g, 60, lambda: g.night_kills == {1: 1})


def test_the_opener_makes_no_wounding_lunge_before_second_92_and_its_contact_by_120():
    g, (v,), (w,) = stage(5.0, skill="easy")
    w.hp = w.max = 200
    go(g, 0.3, lambda: False)
    outs, gave = watch_outs(g, lambda vis, why: vis["kind"]), g.visit_of(v)["gave"]
    ready = g._visit_ready

    def crowded(*a):  # it saw one worker from afar; at the entry it sees a crowd round him
        return ready(*a[:2], a[2] + [copy.copy(w) for _ in range(10)], a[3])

    g._visit_ready = crowded
    assert go(g, 40, lambda: gave)
    assert gave[0][1:] == ("take", "threat, blood or aim") and not outs, (gave, outs)
    go(g, 91.0 - g.night_t(), lambda: False)
    assert not outs and (1, v.uid) not in g.night_contacts
    assert go(g, 29, lambda: (1, v.uid) in g.night_contacts) and 92.0 <= g.night_t() <= 120.0
    assert g.visit_of(v)["kind"] == "lunge" and g.night_kills == {}


def test_easy_later_nights_a_pick_off_needs_room_and_holds_a_claim():  # item 1b, column 2
    g, (a, b), _ = stage(4.0, skill="easy", coven=2, night=2, at=5.0)
    assert g.aim_tonight() == 1
    g.visit_of(a), g.visit_of(b)
    assert g.pick_ok(a) and g.pick_ok(b)  # from nightfall on: the 120 s are night 1's
    w = in_the_dark(g, a)
    a.prey = w.uid
    assert g.pick_ok(a) and not g.pick_ok(b) and not g.aim_room(b)  # its claim
    a.prey, g.night_kills[2] = None, 1
    assert not g.pick_ok(a) and not g.pick_ok(b)


@pytest.mark.parametrize("skill,killed", [("easy", False), ("normal", True), ("hard", True)])
def test_a_pick_off_with_the_aim_full_happens_on_normal_and_hard_only(skill, killed):  # Done means 2
    g, (v,), (w,) = stage(4.0, skill=skill, night=2, at=5.0)
    g.units.pop(w.uid)
    g.night_kills[2] = aim = g.aim_tonight()
    w = in_the_dark(g, v)
    assert (killed_at(g, w, 30) is not None) is killed
    assert g.night_kills[2] == aim + killed  # it does count


def test_when_the_aim_fills_a_bot_on_easy_lets_go_of_the_person_it_hunts_at_once():
    g, (v,), (w,) = stage(4.0, skill="easy", night=2, at=5.0)
    g.units.pop(w.uid)
    w = in_the_dark(g, v)
    assert go(g, 10, lambda: v.prey == w.uid)
    g.night_kills[2] = g.aim_tonight()
    assert go(g, 0.3, lambda: v.prey is None and v.target is None) and w.alive


def test_no_blow_takes_the_coven_past_its_aim_whatever_led_to_it():
    # the last line of defence, at the blow: nightfall in mid-hunt, or two blows in one tick
    g, (a, b), (w,) = stage(4.0, skill="easy", coven=2, night=2, at=5.0)
    for v in (a, b):
        g.visit_of(v)
    w.hp = 1.0
    a.prey = w.uid
    assert not g.aim_stops_blow(a, w)
    assert g.aim_stops_blow(b, w)  # a holds the only claim
    g.night_kills[2] = 1
    assert g.aim_stops_blow(a, w)
    for v, x in ((a, 0.8), (b, -0.8)):  # both strike in the same tick
        v.x, v.y, v.target, v.next_strike = w.x + x, w.y, w.uid, g.t
    g._strike(a, 1.0), g._strike(b, 1.0)
    assert w.alive and a.target is None and b.target is None
    g.bots.discard(a.pid)
    assert not g.aim_stops_blow(a, w)  # a player's vampire is never stopped


def beast_of(g, v, sub, x, y):
    c = g._unit(fang.CREATURE, fang.VAMPIRES, x, y, 100, 4.0)
    c.sub, c.pid = sub, v.pid
    return c


def test_easy_night_1_the_bots_creatures_strike_nobody_and_no_building():  # item 1b, column 1
    for skill, night, strikes in (("easy", 1, False), ("easy", 2, True), ("normal", 1, True)):
        g, (v,), (w,) = stage(4.0, skill=skill, night=night, at=130.0)
        c = beast_of(g, v, "bear", w.x + 1.0, w.y)
        wall = g.place_building("wall", w.x + 6.0, w.y, done=True)
        g.step(0.0)
        assert g.lone(w) and g.night_creature_may_join(c, w.uid) is strikes
        assert g.aim_stops_blow(c, None) is not strikes  # a wall
        w.hp, hp = 200, wall.hp
        c.target, c.next_strike = w.uid, g.t  # struck by it, say: it would answer
        g._strike(c, 1.0)
        assert (w.hp < 200) is strikes
        c.x, c.y, c.target, c.next_strike = w.x + 5.0, w.y, ("b", wall.bid), g.t
        g._strike(c, 1.0)
        assert (wall.hp < hp) is strikes
        g.bots.discard(v.pid)  # a player's creature is never stopped
        assert g.night_creature_may_join(c, w.uid) and not g.aim_stops_blow(c, None)


def test_the_bots_creatures_pick_nobody_new_once_easys_aim_is_met_and_go_on_at_normal():  # item 1b, columns 2 and 3
    for skill, goes_on in (("easy", False), ("normal", True)):
        g, (v,), (w,) = stage(4.0, skill=skill, night=2, at=60.0)
        c = beast_of(g, v, "wolf", w.x + 1.0, w.y)
        g.step(0.0)
        w.hp = 1.0
        g.visit_of(v)
        assert g.night_creature_may_join(c, w.uid) and not g.aim_stops_blow(c, w)
        g.night_kills[2] = g.aim_tonight()
        assert g.night_creature_may_join(c, w.uid) is goes_on
        assert g.aim_stops_blow(c, w) is not goes_on


def test_a_creature_kill_takes_no_room_that_a_bots_claim_holds():
    g, (a, b), (w,) = stage(4.0, skill="easy", coven=2, night=2, at=60.0)
    g.visit_of(a)["claim"] = True
    g.visit_of(b)
    c = beast_of(g, b, "wolf", w.x + 1.0, w.y)
    w.hp = 1.0
    assert g.aim_stops_blow(c, w)  # a's entry has tonight's one
    g.visit_of(a)["claim"] = False
    assert not g.aim_stops_blow(c, w)


def test_easy_night_1_has_no_ritual_and_later_nights_do():
    for skill, night, tries in (("easy", 1, False), ("easy", 2, True), ("normal", 1, True)):
        g, (v,), _ = stage(4.0, skill=skill, night=night, at=5.0)
        c = g._unit(fang.CREATURE, fang.WILD, v.x + 1.5, v.y, 60, 4.0)
        c.sub = "boar" if skill == "normal" else "wolf"
        g.step(0.0)
        g.start_ritual = lambda u, uid: True
        assert g.bot_enchant(v, {c.uid}, 1.0) is tries, (skill, night)


def test_a_coven_of_six_and_its_beasts_kill_one_person_on_easy_night_1():  # Done means 2, pick-offs included
    g, vs, ws = stage(4.0, skill="easy", coven=6, people=4, at=39.0)
    ws += [in_the_dark(g, vs[0], i) for i in range(3)]
    for v in vs[:3]:
        beast_of(g, v, "wolf", v.x + 1.0, v.y)
    most = 0
    for _ in range(int(125 / 0.05)):
        g.step(0.05)
        most = max(most, g.night_kills.get(1, 0) + g._claims())
    assert sum(1 for w in ws if not w.alive) == 1 and g.night_kills == {1: 1} and most == 1
    assert all((1, v.uid) in g.night_contacts for v in vs if v.alive)


def test_two_bots_never_lunge_at_one_person_at_the_same_time():  # two wounding blows in one tick would kill
    g, (a, b), (w,) = stage(5.0, coven=2, at=60.0)
    w.hp = w.max = 25  # one L3 blow (19) wounds it, two would kill
    g.visit_of(a)["next"] = g.visit_of(b)["next"] = math.inf  # neither goes in by itself
    go(g, 1.0, lambda: False)
    humans = g._seen_humans(g.bot_live(a))
    assert w.uid in g.bot_live(a) and g._visit_prey(a, humans, lunge=True, wound=True)["uid"] == w.uid
    b.prey = w.uid
    assert g._visit_prey(a, humans, lunge=True, wound=True) is None


# ------------------------------------------------------------------------------------------- 6: the bows (item 4)
def test_the_bows_it_counts_are_those_it_saw_within_25_m_or_30_m_on_a_tower():
    g, (v,), _ = stage(4.0)
    x, y = v.x, v.y
    k = g.knowledge(v.pid)

    def archer(d, tower=False):
        s = put_human(g, fang.SOLDIER, x, y)
        s.w, s.post, s.x, s.y = "bow", 77 if tower else None, x + d, y
        k.note(g.t, s, "sight")
        return s

    k.seen.clear()
    near, far = archer(24.9), archer(25.1)
    assert g.bows_near(v, x, y) == 1
    up, out = archer(29.9, tower=True), archer(30.1, tower=True)
    assert g.bows_near(v, x, y) == 2
    # what it hasn't seen since doesn't change the count: they went elsewhere, one came down, another went up
    near.x, far.x, up.post, up.x, out.x, far.post = x + 90, x + 1, None, x + 90, x + 1, 77
    assert g.bows_near(v, x, y) == 2
    k.note(g.t, up, "sight")  # seen again, on the ground, far off
    assert g.bows_near(v, x, y) == 1
    k.seen[near.uid]["t"] = g.t - 60.1 * g._f()
    assert g.bows_near(v, x, y) == 0


# ------------------------------------------------------------------------------------------- 6: recover (item 6)
@pytest.mark.parametrize("skill", ["easy", "normal", "hard"])
def test_under_60_it_feeds_up_to_80_by_day_and_once_its_visits_are_over(skill):
    g, (v,), _ = stage(4.0, skill=skill, night=2, at=60.0)
    vis = g.visit_of(v)

    def at(blood):
        v.hp = blood * v.max
        return g.recover_hunger(v)

    vis["stage"] = "approach"
    assert at(0.3) == 0.0  # still visiting: `visit_hunger`'s matter
    for person, stage_ in ((False, "done"), (False, "skipped"), (True, "done"), (True, "skipped"), (True, "approach")):
        g.beside_person = lambda: person
        vis.update(stage=stage_, contact=stage_ == "approach")
        assert [at(b) for b in (0.79, 0.61, 0.59, 0.61, 0.79, 0.8, 0.79)] == (
            [0.8, 0.8, 0.8, 0.8, 0.8, 0, 0.8] if person else [0, 0, 0.8, 0.8, 0.8, 0, 0])  # VB4 item 11: from any blood below
        v.recovers = False
    g.night = lambda: False
    assert [at(b) for b in (0.79, 0.59, 0.79, 0.8, 0.79)] == [0, 0.8, 0.8, 0, 0]
    herd = [g.spawn(fang.HIND, fang.WILD, *g._walkable(v.x + 3 + i, v.y)) for i in range(2)]
    for h in herd:
        h.herd = 1
    live = {h.uid for h in herd}
    assert g._bot_may_take_animal(herd[0], 0.7, live, 0.8) and not g._bot_may_take_animal(herd[0], 0.7, live)
    assert not g._bot_may_take_animal(herd[0], 0.7, {herd[0].uid}, 0.8)  # never a herd's last one
    g.bots.discard(v.pid)
    assert at(0.3) == 0.0  # a player's vampire: its own matter


def test_after_its_visits_it_hunts_animals_from_under_60_to_80():
    g, (v,), (w,) = stage(4.0, night=2, at=60.0)
    g.units.pop(w.uid)
    g.visit_of(v)["stage"] = "done"
    v.hp = 0.3 * v.max
    herd = [g.spawn(fang.HIND, fang.WILD, *g._walkable(v.x + 5.0 + 2 * i, v.y + 4.0)) for i in range(4)]
    for h in herd:
        h.herd = 1
    assert go(g, 90, lambda: v.hp >= 0.8 * v.max), v.hp / v.max
    assert sum(1 for h in herd if not h.alive) == 2


# ------------------------------------------------------------------------------------------- 6: the deep kill (item 5)
def test_a_deep_kill_is_allowed_and_refused_exactly_at_the_briefs_limits():  # Done means 2b
    assert fvi.deep_kill_m("easy", 1) == 18.0 and fvi.deep_kill_m("normal", 1) == 18.0
    for skill, rows in fvi.VISIT.items():
        reach = [fvi.deep_kill_m(skill, n + 1) for n in range(len(rows))]
        assert reach == sorted(reach)
    assert [fvi.deep_volleys(2 * d / 4.5) for d in (0.0, 1.0, 1.4, 5.9, 15.0)] == [0, 0, 1, 2, 4]
    g, (v,), (w,) = stage(4.0)
    for full, level, bows, threat in ((105, 3, 0, 28.0), (105, 3, 1, 15.0), (105, 3, 2, 2.9), (135, 5, 2, 12.0),
                                      (135, 5, 3, None)):
        v.max, v.level, v.hp = full, level, 0.97 * full
        g.bows_near = lambda u, x, y, n=bows: n
        for t in (threat, threat + 1.0) if threat is not None else (0.0,):
            g._melee_at = lambda *a, dps=t, **k: dps
            assert g.deep_affords(v, w, w.x, w.y, [], 2 * 15.0 / 4.5) is (t == threat), (full, bows, t)
    v.hp, v.max, v.level = 105, 105, 3
    g.bows_near, g._melee_at = lambda *a: 0, lambda *a: 0.0
    w.hp = 200.0  # more than its two blows: not reckoned for
    assert not g.deep_affords(v, w, w.x, w.y, [], 1.0)


def deep_stage(**kw):
    """One worker 12 m or so deep in the light, out of reach of a take."""
    g, (v,), (w,) = stage(8.0, **kw)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    for i in range(200):
        a, r = i * 0.7, 0.1 * i
        x, y = g._walkable(vx + r * math.cos(a), vy + r * math.sin(a))
        rays = g.dark_rays(x, y, reach=20.0)
        if rays and 10.0 <= rays[0][0] <= 13.0 and g._visit_entry(v, x, y, 13.5):
            w.x, w.y = x, y
            w.job = ("hold", x, y)
            return g, v, w
    raise AssertionError("no deep spot")


@pytest.mark.parametrize("contact", [False, True])
def test_a_deep_kill_strikes_a_worker_dead_and_leaves_the_body(contact):  # Done means 2b
    g, v, w = deep_stage()
    vis, xp = g.visit_of(v), v.xp
    vis.update(contact=contact, shown=contact)  # before and after the night's first contact
    outs = watch_outs(g, lambda vis, why: (vis["kind"], why, vis["lit"], vis["depth"]))
    assert go(g, 30, lambda: vis["kind"] is not None)
    assert vis["kind"] == "deep" and vis["claim"] and vis["depth"] > fvi.ENTRY_MAX_M
    assert go(g, 60, lambda: outs)
    kind, why, lit, depth = outs[0]
    assert (kind, why) == ("deep", "killed") and not w.alive and g.night_kills == {1: 1}
    assert go(g, 10, lambda: not v.lit) and vis["lit"] <= fvi.visit_row("normal", 1)["light"] + 0.5
    x, y = w.x, w.y
    assert go(g, 30, lambda: vis["stage"] in ("approach", "done")) and v.calm is not None
    go(g, 30, lambda: False)
    assert not w.drained and v.xp == xp and (w.x, w.y) == (x, y)  # no drag, no feed, no XP, no way back in for it


def test_a_deep_kill_needs_room_in_the_aim_and_stops_below_half_blood():
    g, v, w = deep_stage()
    vis = g.visit_of(v)
    go(g, 1.0, lambda: False)
    assert g._visit_deep(v, [])["uid"] == w.uid
    v.hp = 0.49 * v.max
    assert g._visit_deep(v, []) is None
    v.hp = v.max
    on_way(g, v, "contact")
    assert vis["kind"] == "deep"
    v.hp = 0.49 * v.max
    assert go(g, 0.4, lambda: vis["stage"] == "out") and vis["reason"] == "blood" and w.alive
    g, v, w = deep_stage()
    g.night_kills[1] = g.aim_tonight()
    go(g, 70, lambda: False)
    assert w.alive and g.night_kills == {1: 1}  # a wound at most


def test_a_deep_lunge_at_a_building_counts_who_stands_within_5_m():  # step 5 review
    g, (v,), (w,) = stage(8.0, at=60.0)
    b = g.place_building("storehouse", *g._walkable(w.x, w.y - 4.0), done=True)
    assert b is not None
    go(g, 1, lambda: False)
    g.vrows.clear()
    learn(g, b)
    vis = g.visit_of(v)
    pick = g._visit_building(v, [], vis, False, g.deep_reach())
    assert pick and pick["bid"] == b.bid
    x, y = pick["at"]
    crowd = [put_human(g, fang.HERO, x + 0.2 * i, y) for i in range(-6, 7)]
    assert not g.wound_affords(v, None, x, y, crowd, pick["depth"])
    again = g._visit_building(v, crowd, vis, False, g.deep_reach())
    assert again is None or math.hypot(again["at"][0] - x, again["at"][1] - y) > 1.0


# ------------------------------------------------------------------------------------------- 6: the town knows
def heard(g, v, seconds, until=None):
    """What the human player h0 is told or shown for `seconds`: the kinds of event sent to it, and "seen" once the
    vampire stands in its view."""
    told = set()
    for _ in range(int(seconds / 0.05)):
        g.fx = []
        g.step(0.05)
        told |= {e["k"] for e in g.fx if g.fx_visible("h0", e)}
        if v.uid in g.live_ids("h0"):
            told.add("seen")
        if until and until(told):
            break
    return told


def test_a_visit_reaches_the_human_player_the_same_night():  # item 5 "the humans know the same night"
    g, (v,), (w,) = stage(4.0)  # the player's hero stands by the victim: sees it come
    hero = g.units[g.by_pid["h0"]]
    hero.x, hero.y = g._walkable(w.x + 6.0, w.y)
    assert "seen" in heard(g, v, 40, lambda told: "seen" in told)
    # a townsperson who saw it carries the news to a player further off, in the village
    g, (v,), (w,) = stage(4.0)
    hero = g.units[g.by_pid["h0"]]
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    hero.x, hero.y = g._walkable(2 * vx - w.x, 2 * vy - w.y)
    put_human(g, fang.VILLAGER, w.x + 5.0, w.y)
    told = heard(g, v, 90, lambda told: told & {"report", "taken", "bell", "seen"})
    assert g.night() and told & {"report", "taken", "bell", "seen"}, told


def test_a_lunge_at_a_building_shakes_it_for_a_player_who_sees_it():
    g, (v,), (w,) = stage(8.0, at=60.0)
    b = g.place_building("storehouse", *g._walkable(w.x, w.y - 4.0), done=True)
    hero = g.units[g.by_pid["h0"]]
    hero.x, hero.y = g._walkable(b.cx, b.cy + 5.0)
    v.x, v.y, v.target, v.next_strike = b.x0 - 1.0, b.cy, ("b", b.bid), g.t
    g.step(0.05)
    g.fx = []
    v.target, v.next_strike = ("b", b.bid), g.t
    g._strike(v, 1.0)
    assert [e["k"] for e in g.fx if g.fx_visible("h0", e)] == ["bhit"]


# ------------------------------------------------------------------------------------------- 5b: fair and cheap
def test_what_a_visit_aims_at_is_something_it_saw():  # VB-R1
    g, (v,), (w,) = stage(5.0)
    assert go(g, 30, lambda: g.visit_of(v)["prey"] is not None)
    used = g.bn_targets(v)
    assert used["prey"] == w.uid and w.uid in g.knowledge(v.pid).seen
    assert used["building"] is None and g.bot_light(*used["entry"]) < g.T_DETECT
    hidden = put_human(g, fang.VILLAGER, w.x + 1.0, w.y)
    hide_from_vampires(g, uid=hidden.uid)
    g.knowledge(v.pid).seen.pop(hidden.uid, None)
    assert all(h.uid != hidden.uid for h in g._seen_humans(g.bot_live(v)))


def slips_behind_a_rock(g, v, w):
    """w, 5 m to the side of where it stood, with something in between: near enough to `sees`, but in no vampire's
    view. (where v last saw it, where it is)."""
    los = g.unit_los
    g.unit_los = lambda eye, t: False if t is w and eye.side == fang.VAMPIRES else los(eye, t)
    e = g.knowledge(v.pid).seen[w.uid]
    a = math.atan2(w.y - v.y, w.x - v.x) + math.pi / 2
    w.x, w.y = w.x + 5.0 * math.cos(a), w.y + 5.0 * math.sin(a)
    w.job = ("hold", w.x, w.y)
    g.knowledge(v.pid).live.discard(w.uid)
    return e["x"], e["y"]


@pytest.mark.parametrize("engaged", [False, True])
@pytest.mark.parametrize("depth,kind", [(6.0, "take"), (None, "deep")])
def test_a_prey_that_slips_out_of_view_is_sought_where_it_was_last_seen(depth, kind, engaged):  # VB-R1
    if kind == "deep":
        g, v, w = deep_stage()
    else:
        g, (v,), (w,) = stage(depth, at=45.0)
    vis = g.visit_of(v)
    assert go(g, 60, lambda: vis["stage"] == "contact" and (vis["engaged"] is not None) is engaged)
    assert vis["kind"] == kind and not vis["blows"]
    was = slips_behind_a_rock(g, v, w)
    outs = watch_outs(g, lambda vis, why: (why, v.x, v.y))
    off = 0
    for _ in range(int(6 / 0.05)):
        x, y = v.x, v.y
        g.step(0.05)
        if outs:
            break
        off = max(off, abs(math.degrees(math.remainder(
            math.atan2(v.my, v.mx) - math.atan2(was[1] - y, was[0] - x), 2 * math.pi)))) if v.mx or v.my else off
        assert v.target is None and vis["engaged"] is None
    assert off < 5.0  # straight to where it last saw it, never after it
    why, x, y = outs[0]
    assert why == "lost" and math.hypot(x - was[0], y - was[1]) <= 1.0  # it isn't there: out
    assert w.alive and w.hp == w.max and not vis["claim"]
    # and it is free to try somebody else, so the night's contact still comes
    put_human(g, fang.VILLAGER, *was)
    assert go(g, 60, lambda: (1, v.uid) in g.night_contacts) and w.hp == w.max


def test_the_sums_for_a_prey_out_of_view_go_by_where_it_was_last_seen():  # VB-R1
    g, v, w = deep_stage()
    vis = g.visit_of(v)
    assert go(g, 60, lambda: vis["stage"] == "contact" and vis["engaged"] is None)
    was = slips_behind_a_rock(g, v, w)
    w.hp = 500  # nor is its HP read
    asked = []
    deep = g.deep_affords
    g.deep_affords = lambda u, x, px, py, *a: (asked.append((x, px, py)), deep(u, x, px, py, *a))[1]
    assert go(g, 6, lambda: vis["stage"] == "out") and vis["reason"] == "lost"
    assert asked and all(x is None and (px, py) == was for x, px, py in asked)


def test_a_prey_that_dies_out_of_view_is_not_known_to_be_dead():  # VB-R1
    g, (v,), (w,) = stage(6.0, at=45.0)
    vis = g.visit_of(v)
    assert go(g, 60, lambda: vis["stage"] == "contact")
    was = slips_behind_a_rock(g, v, w)
    g.kill(w.uid, cause="starved")
    g.step(0.05)
    assert vis["stage"] == "contact"
    assert go(g, 6, lambda: vis["stage"] == "out") and vis["reason"] == "lost"
    assert math.hypot(v.x - was[0], v.y - was[1]) <= 1.0 and w.uid not in vis["dropped"]


def test_a_pick_off_in_the_dark_follows_nobody_it_cannot_see():  # VB-R1
    g, (v,), (w,) = stage(4.0, at=5.0)
    g.units.pop(w.uid)
    w = in_the_dark(g, v)
    w.hp = w.max = 500.0
    assert go(g, 20, lambda: v.target == w.uid)
    was = slips_behind_a_rock(g, v, w)
    for _ in range(40):
        g.step(0.05)
        assert v.target is None
    assert math.hypot(v.x - was[0], v.y - was[1]) < math.hypot(v.x - w.x, v.y - w.y)


def test_somebody_it_remembers_who_died_out_of_its_view_stays_on_its_mind():  # VB-R1, `_bot_prey`
    def run(dies):
        g, (v,), (w,) = stage(4.0, at=5.0)
        g.units.pop(w.uid)
        w = in_the_dark(g, v)
        assert go(g, 10, lambda: v.prey == w.uid and v.target is None)
        slips_behind_a_rock(g, v, w)
        if dies:
            g.kill(w.uid, cause="starved")
        out = []
        for _ in range(60):
            g.step(0.05)
            out.append((v.prey, round(v.x, 3), round(v.y, 3)))
        return g, v, w, out

    _, _, w, lives = run(False)
    g, v, w, dies = run(True)
    assert lives == dies and dies[20][0] == w.uid  # it can't tell
    g._mem(v).saw(w.uid, g.t, w.x, w.y, lit=False)
    del g.unit_los
    v.x, v.y = g._walkable(w.x + 6.0, w.y)
    go(g, 0.5, lambda: False)
    assert w.uid not in g._mem(v).seen  # now it sees the body


def test_a_players_vampire_has_no_visit():
    g = fang.Game({"speed": "normal"}, random.Random(3))
    g.seat("h0", "Ada", fang.HUMANS)
    g.seat("v0", "Vlad", fang.VAMPIRES)
    g.begin()
    v = g.units[g.by_pid["v0"]]
    g.t = g.static()["day_s"] + 45.0
    go(g, 5, lambda: False)
    assert g.night() and not g.on_visit(v) and g._visit_now(v) is None and g.visit_log == []


def test_the_take_choice_feeds_until_possession_is_built():
    g, (v,), (w,) = stage(4.0)
    assert g.bot_take_choice(v, w) == "feed"
    g.bot_take_choice = lambda u, b: "enchant"  # an unknown choice never feeds and never wedges the visit
    on_way(g, v, "drag")
    assert go(g, 12, lambda: g.visit_of(v)["stage"] == "out") and not w.drained


def test_a_visit_look_is_cheap_and_runs_once_a_second():  # VB-R7: <= 1.0 ms Mac, worst case
    g = bots(6, 6, speed="fast")
    f = fang_maps.time_factor("fast")
    g.t = g.static()["day_s"] + 45.0 * f
    g.step(0.05)
    for _ in range(40):
        g.step(0.05)
    v = vampires(g)[0]
    humans = g._seen_humans(g.bot_live(v))
    for u in list(g.units.values()):  # it knows everybody and every building
        if u.side == fang.HUMANS and u.alive:
            g.knowledge(v.pid).seen[u.uid] = {"x": u.x, "y": u.y, "t": g.t, "kind": u.kind, "c": None}
    learn(g, *g.buildings.values())
    v.hp = v.max
    vis = g.visit_of(v)

    def look():
        # the dearest look: before the first contact, after a failed entry, everybody and every building tried
        vis.update(stage="approach", kind=None, contact=False, tries=2, look=-math.inf, next=-math.inf, off=0,
                   since=g.t, last=False)
        v.act = v.target = v.flee = v.prey = None
        g._visit_look(v, vis, humans, 1.0, 0.0)

    def nothing():  # ... and none of them will do
        g._visit_entry = lambda *a, **k: (entry(*a, **k), None)[1]
        look()
        del g._visit_entry

    entry = g._visit_entry

    def deep():  # the deep kill's own look, nobody in reach
        vis.update(stage="approach", kind=None, contact=True, shown=True, tries=0, look=-math.inf, next=-math.inf,
                   since=g.t, last=False, deep=True)
        v.act = v.target = v.flee = v.prey = None
        g.knowledge(v.pid).live.update(u.uid for u in g.units.values() if u.side == fang.HUMANS and u.alive)
        g._visit_entry = lambda *a, **k: (tried.append(1), entry(*a, **k), None)[2]
        g._visit_look(v, vis, humans, 1.0, 0.0)
        del g._visit_entry

    tried = []

    def resort():  # the last resort's own look
        vis.update(stage="approach", kind=None, contact=False, tries=2, look=-math.inf, next=-math.inf, off=0,
                   since=g.t, last=True)
        v.act = v.target = v.flee = v.prey = None
        g._visit_entry = lambda *a, **k: (entry(*a, **k), None)[1]
        g._visit_look(v, vis, humans, 1.0, 0.0)
        del g._visit_entry

    found, none, last, dark = (best_of(f, n=20) for f in (look, nothing, resort, deep))
    print(f"\nvisit look: {found:.2f} ms with a pick, {none:.2f} ms with none, {last:.2f} ms the last resort, "
          f"{dark:.2f} ms the deep kill")
    assert tried and max(found, none, last, dark) <= 1.0 * perf_scale()
    g._visit_give_up(v, vis, "test")
    seen = []
    prey = g._visit_prey
    g._visit_prey = lambda *a, **k: (seen.append((a[0].uid, g.t)), prey(*a, **k))[1]
    go(g, 6, lambda: False)
    assert seen
    by = {}
    for uid, t in seen:
        by.setdefault(uid, []).append(t)
    for ts in by.values():
        steps = sorted(set(round(t, 3) for t in ts))
        assert all(b - a >= fvi.LOOK_S * f - 0.06 for a, b in zip(steps, steps[1:]))


# ------------------------------------------------------------------------------------------- 5b: two older bugs fixed
def test_the_walk_home_round_the_ring_never_turns_back_on_itself():
    # a 40 degree leg cuts ~2 m inside the ring, and over 1 m inside counted as "in the light: straight out first", so
    # it stepped in and out until dawn and then went home through the village's archers
    g, (v,), (w,) = stage(4.0)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    r = g.known_lit_r() + fvp.HOME_OUT_M
    a = math.atan2(v.nest[1] - vy, v.nest[0] - vx) + math.pi * 0.9
    v.x, v.y = g._walkable(vx + (r - 1.8) * math.cos(a), vy + (r - 1.8) * math.sin(a))
    wx, wy, _ = g._home_way(v, *v.nest[:2])
    assert math.hypot(wx - v.x, wy - v.y) > 6.0  # a whole leg on, not the 2 m back out


def test_a_vampire_bot_stays_on_cells_a_path_can_start_from():
    # a bot wedged on a boulder's edge cell beside its Hollow for whole nights: `_free` lets a player stand there
    g = bots(1, 1)
    v = vampires(g)[0]
    spots = []
    x0, y0, x1, y1 = g.play
    for i in range(int((x1 - x0) * 4)):
        for j in range(int((y1 - y0) * 4)):
            x, y = x0 + i / 4, y0 + j / 4
            if g._free(x, y, fang.VAMPIRES) and not g._free_nav(x, y, fang.VAMPIRES) and \
                    g._free_nav(x - 0.3, y, fang.VAMPIRES):
                spots.append((x, y))
    assert spots
    x, y = spots[0]
    for bot in (True, False):
        g.bots.add(v.pid) if bot else g.bots.discard(v.pid)
        v.act, v.state, v.x, v.y, v.mx, v.my, v.level = None, 0, x - 0.3, y, 1.0, 0.0, 5
        g.young = lambda u: False
        for _ in range(4):
            g._move(v, 0.05)
        assert g._free_nav(v.x, v.y, fang.VAMPIRES) if bot else v.x >= x - 0.1


# ------------------------------------------------------------------------------------------- 6: sims (VB-R11)
@pytest.mark.sim
@pytest.mark.parametrize("h,v,skill", [(1, 1, "easy"), (1, 1, "normal"), (1, 1, "hard"), (3, 3, "normal"),
                                       (6, 6, "easy")])
def test_sims_nights_1_to_3_have_contact_every_night_and_keep_to_the_aim(h, v, skill):  # Done means 10
    g = bots(h, v, seed=1, speed="fast", skill=skill)
    f = fang_maps.time_factor("fast")
    st, vs, blood, first_death = g.static(), vampires(g), {}, None
    for n in (1, 2, 3):
        fall = (n - 1) * (st["day_s"] + st["night_s"]) + st["day_s"]
        while g.t < fall + st["night_s"] - 0.1 and not g.result:
            g.step(0.05)
            if n not in blood and g.night():
                blood[n] = {u.uid: u.hp / u.max for u in vs if u.alive}
            dead = [u.uid for u in vs if not u.alive]
            if dead and first_death is None:
                first_death = (dead[0], n, round(g.t - fall) if g.night() else g.phase, g.vdeaths.get(dead[0]))
        for u in (u for u in vs if u.alive):
            at, vis = g.night_contacts.get((n, u.uid)), g.visit_of(u)
            print(f"\n{h}v{v} {skill} night {n} bot {u.uid}: contact {at and round(at / f)} s, blood "
                  f"{blood[n].get(u.uid, 0):.2f} -> {u.hp / u.max:.2f}, {vis['stage']} {vis['reason']}", end="")
            if at is None or at > fvi.FIRST_BLOW_S * f:
                print(f" LATE: {'low blood at second 40, ' if vis['low'] else ''}gave up {vis['gave']}", end="")
            if at is None:
                assert (vis["stage"], vis["reason"]) == ("skipped", "blood")
            else:
                assert at <= (155.0 if vis["low"] else fvi.FIRST_BLOW_S) * f + 1.0
        kills = g.night_kills.get(n, 0)
        print(f"\n{h}v{v} {skill} night {n}: kills {kills} of {fvi.visit_aim(skill, n, v)}")
        if skill == "easy":
            assert kills <= fvi.visit_aim(skill, n, v)
        if n == 1:
            assert sum(1 for u in g.units.values() if u.alive and u.side == fang.HUMANS) > (h + v) and not g.result
    print(f"first vampire death: {first_death}")


# ------------------------------------------------------------------------------- step 38: the last one out ("Numbers (LS)" item 6)
def coven(blood=(0.45, 0.40, 0.30), bows=2, skill="normal", depth=3.0):
    """A coven late in the night with nobody in reach and one wall `depth` m from the dark, `bows` bowmen it knows of
    near it. (game, bots, the wall)"""
    g, vs, (w,) = stage(depth + 1.6, skill=skill, coven=len(blood), at=60.0)
    x, y = w.x, w.y
    g.units.pop(w.uid)
    wall = g.place_building("wall", x, y, done=True)
    for b in [b for b in g.buildings.values() if b.kind == "storehouse"]:  # the wall is the only thing to strike
        g.buildings.pop(b.bid)
        g.vrows.pop(b.bid, None)
        g.vknown.discard(b.bid)
    learn(g, wall)
    for v, share in zip(vs, blood):
        v.hp = share * v.max
        g.visit_of(v).update(stage="approach", since=g.t, tries=0)
        for i in range(bows):
            g.knowledge(v.pid).seen[9000 + i] = {"kind": fang.SOLDIER, "c": BOW_CODE, "t": g.t + 1e6, "x": x, "y": y + 9.0}
    need = max(g.home_need_s(v) for v in vs)
    g.home_need_s = lambda u: need
    g.t += g.left - need - fvi.SENT_LEFT_S + 1.0  # the clock stands a second past the moment one is sent
    g.phase, g.left, g.day = fang.clock_at(g.t, g.speed)
    g.recover_hunger = g.visit_hunger = lambda u: 0.0  # no animals here
    g.beside_person = g.pairs = lambda: False  # (beside a person a lunge takes less blood, VB4 item 10: test_fang_nightgame)
    return g, vs, wall


def nights_end(g, vs):
    """Play until every visit is over; [(uid, kind, blows, why)] of every entry left."""
    outs = []
    leave = g._visit_out

    def left(u, vis, why, clean=False):
        outs.append((u.uid, vis["kind"], vis["blows"], why))
        return leave(u, vis, why, clean)
    g._visit_out = left
    assert go(g, 90, lambda: all(g.visit_of(v)["stage"] in ("done", "skipped") or not v.alive for v in vs))
    return outs


def test_each_bot_without_a_contact_of_its_own_goes_for_one_last_blow_one_after_the_other():  # step 38 round 1, test 4
    g, vs, wall = coven(blood=(0.45, 0.40, 0.30, 0.9), bows=1)
    g.visit_of(vs[3]).update(stage="done", contact=True)  # had its contact: that is no reason for the others to stay home
    g.night_contacts[1, vs[3].uid] = 30.0
    hp, going = wall.hp, []
    out = g._visit_out

    def left(u, vis, why, clean=False):
        going.append([o.uid for o in vs if g.visit_of(o)["stage"] == "contact"])
        return out(u, vis, why, clean)
    g._visit_out = left
    outs = nights_end(g, vs)
    assert outs == [(v.uid, "lunge", 1, "lunge") for v in vs[:3]] and wall.hp < hp  # the most blood first
    assert going == [[v.uid] for v in vs[:3]]  # never two in the light
    assert g.sent_out == {1: [v.uid for v in vs[:3]]} and {u for _d, u in g.night_contacts} == {v.uid for v in vs}
    assert {e[2] for e in g.visit_log} == {"done"}


@pytest.mark.parametrize("case", ["all at 0.24", "a soldier 7 m from it", "too many bows"])
def test_no_last_blow(case):
    g, vs, wall = coven(**{"all at 0.24": {"blood": (0.24, 0.24, 0.24), "bows": 0}, "too many bows": {"bows": 5}}.get(case, {}))
    if case == "a soldier 7 m from it":
        s = put_human(g, fang.SOLDIER, wall.cx, wall.cy)
        g._seen_humans = lambda seen=None: [s]
    assert nights_end(g, vs) == []
    for v in vs:  # nowhere passes: it really is at risk of death
        assert (g.visit_of(v)["stage"], g.visit_of(v)["reason"]) == ("skipped", "blood")


@pytest.mark.parametrize("blood,goes", [(0.36, True), (0.34, False)])
def test_the_last_living_vampire_needs_a_tenth_more(blood, goes):
    g, (v,), wall = coven(blood=(blood,), bows=0)
    assert nights_end(g, [v]) == ([(v.uid, "lunge", 1, "lunge")] if goes else [])
    assert (g.visit_of(v)["stage"], g.visit_of(v)["reason"] == "blood") == (("done", False) if goes else ("skipped", True))


def test_a_players_vampire_is_never_sent():
    g, vs, _wall = coven(blood=(0.40, 0.30))
    g.bots.discard(vs[0].pid) if isinstance(g.bots, set) else g.bots.pop(vs[0].pid)
    x, y = vs[0].x, vs[0].y
    assert g._blow_due(vs[1], 70.0)  # nor waited for
    nights_end(g, vs[1:])
    assert (vs[0].x, vs[0].y) == (x, y) and vs[0].uid not in g.sent_out[1]


def test_one_with_the_blood_to_lunge_is_not_sent():
    g, vs, _wall = coven(blood=(0.6, 0.4, 0.3))
    outs = nights_end(g, vs)
    assert vs[0].uid not in g.sent_out.get(1, []) and (vs[0].uid, "lunge") in {o[:2] for o in outs}  # it lunges as built


def test_the_last_blows_blood_equals_the_briefs_table():
    table = {105: (0.25, 0.30, 0.36, 0.42), 135: (0.25, 0.25, 0.30, 0.35)}
    for most, want in table.items():
        assert [round(fvi.sent_blood(n, most, 3.0), 2) for n in (1, 2, 3, 4)] == list(want)
        assert fvi.sent_blood(2, most, 8.0) == fvi.sent_blood(4, most, 3.5)
    assert fvi.sent_blood(0, 105, 0.0) == fvi.SENT_BLOOD


def long_way(night=1):
    """A bot whose dark walk to its worker's way in takes about 36 s: round the lights. (game, bot, worker)"""
    g, (v,), (w,) = stage(4.0, night=night, at=30.0)
    g.visit_hunger = g.recover_hunger = lambda u: 0.0
    ent = g._visit_entry(v, w.x, w.y)
    route = g._dark_route
    x, y, (sx, sy) = v.x, v.y, ent[1]
    c, s, off = (x - sx) / math.hypot(x - sx, y - sy), (y - sy) / math.hypot(x - sx, y - sy), math.hypot(x - sx, y - sy)
    m = (35.8 * fvi.VISIT_SPEED - off) / 8  # four times out into the dark and back, as long as the way round a large town
    way = [(x + m * c, y + m * s), (x, y)] * 4

    def detour(u, x, y):
        while way and math.hypot(u.x - way[0][0], u.y - way[0][1]) <= 2.0:
            way.pop(0)
        return [*way, (x, y)] if way else route(u, x, y)
    g._dark_route = detour
    g._visit_prey = lambda u, humans, **k: None if "lunge" in k else {"uid": w.uid, "at": (w.x, w.y), "depth": ent[0], "stand": ent[1]}
    g.visit_of(v).update(stage="approach", since=g.t)
    return g, v, w


def test_the_long_way_round_gets_the_time_its_walk_takes():  # step 38 round 1, test 7
    g, v, w = long_way()
    outs = watch_outs(g, lambda vis, why: why)
    assert go(g, 4, lambda: g.visit_of(v)["kind"] == "take")
    vis = g.visit_of(v)
    assert 35.0 <= vis["walk"] <= 36.4 and vis["gave"] == []
    assert go(g, 60, lambda: (1, v.uid) in g.night_contacts), (vis["gave"], outs)


def test_a_walk_that_never_ends_is_called_off_and_the_shortest_one_comes_next():
    g, v, w = long_way()
    assert go(g, 4, lambda: g.visit_of(v)["kind"] == "take")
    vis, t0 = g.visit_of(v), g.t
    limit = vis["walk"] * 1.3 + 6.0
    assert 52.0 < limit < 54.0
    g._goto = lambda u, *a, **k: g._halt(u)
    assert go(g, 70, lambda: vis["gave"])
    assert vis["gave"][0][1:] == ("take", "walk") and abs(g.t - t0 - limit) < 0.6 and vis["slow"]
    assert fvi.APPROACH_S == 40.0 and fvi.APPROACH_MAX_S == 60.0


def test_called_off_for_time_it_takes_the_entry_with_the_shortest_walk():
    g, (v,), (w,) = stage(4.0)
    x, y = w.x, w.y
    vis = g.visit_of(v)
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    v.x, v.y = g._walkable(2 * vx - v.x, 2 * vy - v.y)  # the far side
    g._seen_humans = lambda seen=None: [w]
    w.x, w.y = vx, vy  # ways in all round
    g._open_line = lambda *a, **k: True
    first = g._visit_entry(v, vx, vy, 30.0)
    vis["slow"] = True
    near = g._visit_entry(v, vx, vy, 30.0, cost=lambda d, a, b: math.hypot(a - v.x, b - v.y))
    assert math.hypot(near[1][0] - v.x, near[1][1] - v.y) <= math.hypot(first[1][0] - v.x, first[1][1] - v.y)
    asked = []
    entry = g._visit_entry
    g._visit_entry = lambda *a, cost=None, **k: asked.append(cost) or entry(*a, cost=cost, **k)
    w.x, w.y = x, y
    g.knowledge(v.pid).seen[w.uid] = {"kind": fang.VILLAGER, "t": g.t, "x": x, "y": y, "c": 0, "up": False}
    g._visit_prey(v, [w])
    assert asked and all(c is not None for c in asked)
