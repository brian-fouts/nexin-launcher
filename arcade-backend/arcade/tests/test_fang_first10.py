"""Of Fire and Fang, first 10 minutes brief (docs/arcade/of-fire-and-fang.md, "First 10 minutes brief: vampire start and
teaching"): the day feed in shade (item 1), the night-1 cues (item 2), the game-over coach (item 3) and the dusk
warning's lead (item 4). Short runs only; the whole-match herd count is a sim test."""
import math
import random
import types

import pytest

from arcade.games import fang, fang_maps
from arcade.games import fang_vampire as fvp

MAP = fang_maps.MAPS[fang_maps.DEFAULT_MAP]
PLAY = MAP["play"]
FAR = (PLAY[0] / 2, PLAY[1] / 2)


def game(seed=1, settings=None):
    g = fang.Game(settings or {}, random.Random(seed))
    assert g.seat("h0", "Hero", fang.HUMANS)
    assert g.seat("v0", "Vamp", fang.VAMPIRES)
    g.begin()
    return g


def unit(g, pid):
    return g.units[g.by_pid[pid]]


def run(g, seconds, dt=0.05, until=None):
    for _ in range(int(round(seconds / dt))):
        g.step(dt)
        if until and until():
            return True
    return False


def at(g, t):
    g.t = t
    g.step(0.0)


def noon(g):
    at(g, g.static()["day_s"] / 2)


def clear_people(g):
    for u in [u for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER)]:
        g.units.pop(u.uid)
    h = unit(g, "h0")
    h.x, h.y = FAR


def spots(g, shaded, n=1):
    """Walkable in-play points at the current sun, `shaded` or in the sun, with a 2 m neighbour of the same kind
    (a carcass beside the vampire), far from the village."""
    x0, y0, x1, y1 = PLAY
    vx, vy = MAP["village"]["x"], MAP["village"]["y"]
    out = []
    for i in range(int(x0) + 4, int(x1) - 4, 2):
        for j in range(int(y0) + 4, int(y1) - 4, 2):
            if math.hypot(i - vx, j - vy) < 30:
                continue
            p, q = (float(i), float(j)), (float(i) + 1.5, float(j))
            if all(g._free_nav(x, y, fang.VAMPIRES) and g.shaded(x, y) == shaded for x, y in (p, q)):
                out.append(p)
                if len(out) >= n:
                    return out
    return out


def deer_body(g, x, y):
    """A fresh deer carcass at x, y (killed outright)."""
    d = next(u for u in g.units.values() if u.kind in (fang.STAG, fang.HIND) and u.alive)
    d.x, d.y = x, y
    g.kill(d.uid)
    return d


def stand(g, v, x, y):
    v.x, v.y, v.mx, v.my, v.retreat, v.goal, v.path = x, y, 0.0, 0.0, None, None, []
    g.step(0.05)


# ------------------------------------------------------------------------------------------------ item 1: day feed
def test_day_feed_on_an_animal_in_shade_gives_30_blood_in_3_s():
    g = game()
    noon(g)
    clear_people(g)
    v = unit(g, "v0")
    (x, y), = spots(g, True)
    d = deer_body(g, x + 1.5, y)
    stand(g, v, x, y)
    assert not g.sunlit(v) and v.light < fang.T_DETECT
    v.hp = 60.0
    g.command("v0", {"t": "feed"})
    assert v.act and v.act[0] == "feed"
    run(g, 3.1)
    assert v.act is None and d.drained and v.xp == 0
    assert v.hp == pytest.approx(60 + 30 - 3.15 * fvp.DRAIN_AWAKE, abs=0.3)


def test_day_feed_is_refused_in_the_sun_on_a_human_and_when_not_hungry_with_a_reason():
    g = game()
    noon(g)
    clear_people(g)
    v = unit(g, "v0")
    (sx, sy), = spots(g, False)
    d = deer_body(g, sx + 1.5, sy)
    stand(g, v, sx, sy)
    v.hp = 50.0
    g.fx.clear()
    g.command("v0", {"t": "feed"})
    assert v.act is None and [e["why"] for e in g.fx if e["k"] == "feedno"] == [fvp.FEED_NO["sun"]]
    assert all(e.get("to") == "v0" for e in g.fx if e["k"] == "feedno")  # to that player only
    (x, y), = spots(g, True)
    d.x, d.y = x + 1.5, y
    stand(g, v, x, y)
    v.hp = v.max - fvp.FULL_MARGIN + 1
    g.fx.clear()
    g.command("v0", {"t": "feed"})
    assert v.act is None and [e["why"] for e in g.fx if e["k"] == "feedno"] == ["Not hungry"]
    v.hp = v.max - fvp.FULL_MARGIN
    g.command("v0", {"t": "feed"})
    assert v.act and v.act[0] == "feed"  # exactly max - 10 may feed
    assert g.day_feed_no(v, d) is None
    w = next(u for u in g.units.values() if u.kind == fang.HERO)
    w.alive = False  # a human body by day: refused
    assert g.day_feed_no(v, w) == "human"


def test_night_feed_is_unchanged_full_or_not():
    g = game()
    at(g, g.static()["day_s"] + 10)
    clear_people(g)
    v = unit(g, "v0")
    (x, y), = spots(g, True) or [(70.0, 40.0)]
    d = deer_body(g, x + 1.5, y)
    stand(g, v, x, y)
    v.hp = v.max
    g.command("v0", {"t": "feed"})
    assert v.act and v.act[0] == "feed" and d.uid == v.act[1]


def test_a_bot_feeds_by_day_only_under_60_percent_and_on_a_shaded_way():
    g = fang.Game({"speed": "normal", "bot_skill": "normal"}, random.Random(5))
    g.seat("h", "H", fang.HUMANS)
    g.add_bot(fang.VAMPIRES)
    g.begin()
    for u in [u for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER)]:
        g.units.pop(u.uid)
    g.units[g.by_pid["h"]].x, g.units[g.by_pid["h"]].y = FAR
    noon(g)
    v = next(u for u in g.units.values() if u.kind == fang.VAMPIRE)
    (x, y), = spots(g, True)
    d = deer_body(g, x + 1.5, y)
    stand(g, v, x, y)
    v.hp = 0.65 * v.max
    assert not g.bot_day_feed(v, v.hp / v.max)  # 65%: no
    v.hp = 0.55 * v.max
    assert g.bot_day_feed(v, v.hp / v.max) and v.act[0] == "feed" and v.act[1] == d.uid
    # in the sun: the carcass beside it is refused (start_feed's own shade rule) and nothing is walked to through sun
    v.act = None
    (sx, sy), = spots(g, False)
    d.x, d.y = sx + 1.5, sy
    stand(g, v, sx, sy)
    assert g.sunlit(v) and g.day_feed_no(v, d) == "sun"
    assert not g._shaded_way(v, x, y) or g.shaded(sx, sy)  # a sunny start is never a 0-sun way


def test_shaded_way_samples_the_exact_shade():
    g = game()
    noon(g)
    (x, y), = spots(g, True)
    (sx, sy), = spots(g, False)
    v = types.SimpleNamespace(x=x, y=y, fires=None)
    assert g._shaded_way(v, x, y)
    assert not g._shaded_way(v, sx, sy)


@pytest.mark.parametrize("n,seed", [(1, 1), (1, 2), (1, 3), (6, 1), (6, 2), (6, 3)])
def test_herd_day_1_all_bot_vampires_feed_on_at_most_one_animal_each(n, seed):
    """Done means 1 (sim): an all-bot n v n day 1 at Normal; animal feeds per vampire <= 1 (N3 demand, no herd
    starved by the day feed); 2 for one hurt so badly that a first one can't bring it back (blood under 0.51 before it)."""
    g = fang.Game({"speed": "normal", "bot_skill": "normal"}, random.Random(seed))
    for _ in range(n):
        g.add_bot(fang.HUMANS)
        g.add_bot(fang.VAMPIRES)
    g.begin()
    fed, before = {}, {}  # pid -> animals; pid -> its blood share before the first
    emit = g.emit

    def counted(k, **kw):
        if k == "fed" and not kw.get("h"):
            u = g.units[g.by_pid[kw["to"]]]
            before.setdefault(kw["to"], (u.hp - kw["g"]) / u.max)
            fed[kw.get("to")] = fed.get(kw.get("to"), 0) + 1
        return emit(k, **kw)

    g.emit = counted
    day = g.static()["day_s"]
    run(g, day, dt=0.1, until=lambda: g.phase == "night")
    print(f"{n}v{n} seed {seed}: day-1 animal feeds per vampire {fed or 'none'}, blood before {before}")
    assert all(c <= (2 if before[pid] < 0.51 else 1) for pid, c in fed.items())


# ------------------------------------------------------------------------------------------------ item 2: night-1 cues
def nightfall(g):
    at(g, g.static()["day_s"] + 10)


def test_seen_by_is_light_when_lit_and_detected_none_when_lit_and_unseen_touch_as_built():
    """Done means 6."""
    g = game()
    nightfall(g)
    clear_people(g)
    v, h = unit(g, "v0"), unit(g, "h0")
    lx, ly, r, _ = g.lights[0]
    stand(g, v, lx + 1, ly)
    assert v.light >= fang.T_DETECT
    me = g.view("v0")["me"]
    assert me["seen_by"] is None and me["hidden"] is False  # lit, but no human in range: unseen
    h.x, h.y = lx + 4, ly
    g.step(0.05)
    assert g.view("v0")["me"]["seen_by"] == "light"
    h.x, h.y = FAR
    stand(g, v, lx + r + 15, ly)  # out in the dark
    assert g.view("v0")["me"]["seen_by"] is None
    h.x, h.y = v.x + 1, v.y
    g.reveal(h, v, 5.0)
    g.step(0.05)
    assert g.view("v0")["me"]["seen_by"] == "touch"


def _tower_near(g, lx, ly):
    b = g.place_building("tower", lx + 12, ly + 12, done=True)
    assert b is not None
    return b


def test_torchlight_telegraph_fires_near_a_pool_covered_by_a_seen_tower_not_an_unseen_one():
    """Done means 5: within 5 m of a lit pool covered (TOWER_R) by a tower the vampire side has seen; an unseen tower
    (standing, never seen) gives no warning; once per pool per 30 s."""
    g = game()
    nightfall(g)
    clear_people(g)
    v = unit(g, "v0")
    lx, ly, r, _ = g.lights[0]  # the village's north-east torch: north of it is dark
    b = _tower_near(g, lx, ly)
    stand(g, v, lx, ly + r + 3)  # 3 m off the pool's edge
    assert v.light < fang.T_DETECT
    g.vrows.pop(b.bid, None)  # standing but never seen by the vampires
    g.fx.clear()
    for _ in range(10):
        g.vrows.pop(b.bid, None)
        g.step(0.05)
    assert not [e for e in g.fx if e["k"] == "torchwarn"]
    g.vrows[b.bid] = (g._vrow(b), g._light_of(b))  # now it has seen the tower
    run(g, 0.5)
    warns = [e for e in g.fx if e["k"] == "torchwarn"]
    assert len(warns) == 1 and warns[0]["to"] == "v0" and warns[0]["n"] == 1
    run(g, 2.0)
    assert len([e for e in g.fx if e["k"] == "torchwarn"]) == 1  # once per pool per 30 s


def test_an_arrow_on_a_player_vampire_says_the_tower_side_and_the_damage():
    g = game()
    nightfall(g)
    clear_people(g)
    v = unit(g, "v0")
    stand(g, v, *spots(g, True)[0])  # away from its nest (a nest raid halves blows)
    vx, vy = MAP["village"]["x"], MAP["village"]["y"]
    shooter = type("S", (), {"uid": 999, "kind": fang.SOLDIER, "post": 7, "x": vx, "y": vy + 20, "pid": None})()
    g.fx.clear()
    g.hurt(v, 8, shooter, ranged=True)
    e = next(e for e in g.fx if e["k"] == "shot")
    assert (e["to"], e["d"], e["dir"]) == ("v0", 8, "north")
    shooter.post = None
    g.hurt(v, 8, shooter, ranged=True)
    assert [e["dir"] for e in g.fx if e["k"] == "shot"] == ["north", ""]  # a foot archer: no tower


# ------------------------------------------------------------------------------------------------ item 3: the coach
def ended(g, result):
    g.result = result


def test_coach_vampire_lines_for_arrows_melee_sun_starve_and_nest_to_the_loser_only():
    """Done means 8 (vampire side): each cause's line, from the deaths as they happen; the winner gets none."""
    lines = {}
    for cause in ("arrows", "melee", "sun", "starve", "nest"):
        g = game()
        clear_people(g)
        v, h = unit(g, "v0"), unit(g, "h0")
        if cause == "sun":
            noon(g)
            v.sun_t = 7.4
            g.kill(v.uid, cause="burned")
        elif cause == "starve":
            g.kill(v.uid, cause="starved")
        elif cause == "nest":
            noon(g)
            v.nest = (v.x, v.y, "Hollow")
            g.evidence.append({"k": "body", "v": v.uid, "b": 1})
            v.hp = 3
            g.hurt(v, 10, h)
        else:
            nightfall(g)
            stand(g, v, *spots(g, True)[0])  # away from its nest
            if cause == "arrows":
                g.lit_since[v.uid] = g.t - 9
                s = type("S", (), {"uid": 999, "kind": fang.SOLDIER, "post": 7, "x": v.x, "y": v.y, "pid": None})()
                s2 = type("S", (), {"uid": 998, "kind": fang.SOLDIER, "post": 8, "x": v.x, "y": v.y, "pid": None})()
                v.light = 1.0
                g.hurt(v, 8, s, ranged=True)
                v.hp = 3
                g.hurt(v, 8, s2, ranged=True)
            else:
                v.hp = 3
                g.hurt(v, 10, h)
        assert not v.alive
        assert any(e["k"] == "coach" and e["to"] == "v0" for e in g.fx)  # the hint slot the moment it happens
        g.step(0.0)
        assert g.result == "Humans won"
        lines[cause] = g.coach("v0")
        assert g.coach("h0") is None  # the winner gets no coach line
    print(lines)
    assert lines["arrows"].startswith("Shot by 2 archers in the torchlight") and "(9 s in the light)" in lines["arrows"]
    assert lines["melee"].startswith("Killed by Hero ") and lines["melee"].endswith("strike only villagers working alone.")
    assert lines["sun"].startswith("Burned: 7 s in the sun")
    assert lines["starve"] == "Starved: 0 blood at dawn. Feed on an animal in shade by day, or a villager at night."
    assert lines["nest"].startswith("Cornered in your nest") and "1 kill you left in the open" in lines["nest"]


def test_coach_human_lines_night_losses_starved_breach_biggest_cause():
    """Done means 8 (humans): the biggest cause by count."""
    g = game()
    g.hloss["night"] += ["north of the village", "north of the village", "near the Hollow"]
    g.starved = 1
    g.hloss["breach"].append(("east", 333.0, ["unlit", "wood"]))
    v = unit(g, "v0")
    ended(g, "Vampires won")
    assert g.coach("h0") == "3 of your people were killed outside the light at night (most north of the village)."
    assert g.coach("v0") is None
    g.hloss["night"] = []
    g.starved = 4
    assert g.coach("h0").startswith("Your people starved: 4")
    g.starved = 0
    assert g.coach("h0") == "The east wall broke at 5:33 (unlit / wood)."
    assert v is not None


def test_a_night_death_outside_the_light_is_counted_and_a_wall_break_noted():
    g = game()
    nightfall(g)
    w = next(u for u in g.units.values() if u.kind == fang.VILLAGER)
    w.x, w.y = FAR[0] + 40, FAR[1] + 40
    g.kill(w.uid)
    assert len(g.hloss["night"]) == 1
    b = g.place_building("wall", MAP["village"]["x"] + 14, MAP["village"]["y"], done=True)
    g.note_broken(b)
    d, t, words = g.hloss["breach"][0]
    assert d == "east" and "wood" in words


def test_the_room_sends_the_coach_line_to_that_player_only():
    """Done means 8: the card's coach line goes to the loser's own player, never to the winner or a watcher."""
    import asyncio
    from arcade.tests.conftest import Sock, lineup, make_room, seat
    r = make_room("of-fire-and-fang", line=lineup(["a"], ["b"]))
    socks = {p: Sock() for p in ("a", "b", "w")}

    async def go():
        for p in ("a", "b"):
            await r.connect(socks[p], seat(p))
        await r.connect(socks["w"], seat("w", "watcher"))
        g = r.game
        vp = next(p for p, uid in g.by_pid.items() if g.units[uid].kind == fang.VAMPIRE)
        g.kill(g.by_pid[vp], cause="starved")
        r.tick(0.05)
        await r.broadcast()
        return g, vp

    g, vp = asyncio.run(go())
    assert r.phase == "ended"
    ident = {pid: who for who, pid in r.ords.items()}
    card = {who: socks[who].states()[-1]["room"]["summary"] for who in ("a", "b", "w")}
    assert card[ident[vp]]["coach"].startswith("Starved: 0 blood at dawn")
    assert all("coach" not in card[w] for w in card if w != ident[vp])


# ------------------------------------------------------------------------------------------------ item 4: dusk warning
def test_dusk_warning_lead_covers_the_worst_laden_walk_home():
    """Done means 9: 60 >= 1.2 x the worst laden walk home + 5 on the map: the farthest play corner to the 1v1
    village's lit edge at the carry speed (N1 x0.7)."""
    from arcade.games import fang_teach, fang_village as fv
    g = game()
    nightfall(g)
    lit = g.village_lit_r()
    vx, vy = MAP["village"]["x"], MAP["village"]["y"]
    x0, y0, x1, y1 = PLAY
    far = max(math.hypot(x - vx, y - vy) for x in (x0, x1) for y in (y0, y1)) - lit
    laden = fang_maps.unit_speed(fang_maps.WALK_SPEED, "normal") * fv.CARRY_MULT  # 2.1 m/s
    walk = far / laden
    print(f"\nworst corner {far + lit:.0f} m - lit {lit:.0f} m = {far:.0f} m at {laden:.1f} m/s = {walk:.0f} s; "
          f"lead needs >= {1.2 * walk + 5:.0f} s")
    assert fang_teach.DUSK_WARN_S == 60.0 and fang_teach.DUSK_WARN_S >= 1.2 * walk + 5


def test_day_1_a_villager_the_vampire_side_sees_is_named_to_the_player_vampire_once_and_never_at_night():
    """Review V4 (d1a7a8f6): "Remember <name> <place>": the server names each villager its side sees, by day on day 1,
    to the player vampire only, once; an unseen villager is never named (K1)."""
    g = game()
    noon(g)
    seen = [u for u in g.units.values() if u.kind == fang.VILLAGER][:1]
    unseen = [u for u in g.units.values() if u.kind == fang.VILLAGER][1:2]
    g.fx.clear()
    for _ in range(12):
        g.seen[fang.VAMPIRES] = {seen[0].uid}  # what the side's sight pass holds this tick
        g.teach_tick()
        g.tick_no += 1
    named = [e for e in g.fx if e["k"] == "named"]
    assert len(named) == 1 and named[0]["to"] == "v0" and named[0]["uid"] == seen[0].uid
    assert named[0]["n"] == g.name_of(seen[0].uid) and named[0]["at"] == g.place_name(seen[0].x, seen[0].y)
    assert unseen[0].uid not in {e["uid"] for e in named}
    nightfall(g)
    g.fx.clear()
    for _ in range(12):
        g.seen[fang.VAMPIRES] = {unseen[0].uid}
        g.teach_tick()
        g.tick_no += 1
    assert not [e for e in g.fx if e["k"] == "named"]  # night: no names (the tip is a day-1 goal)
