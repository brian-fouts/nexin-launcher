"""Owner 2026-12-11: bots perceive other players with the same rules and limits as players (fog, line of sight, the
size of the screen) and act on what they remember: where someone was last seen, which way they were heading, and what
showed (carrying a flag, low health). "I've seen bots attack me from off screen and they shouldn't have known."""
import math
import random

import pytest

from arcade.games import bounty, chonk
from arcade.games import flintlock as F
from arcade.games.base import Sightings


# ------------------------------------------------------------------ the shared memory
def test_sightings_remember_heading_and_notes_then_forget():
    m = Sightings(forget=2.0)
    m.saw("x", 10.0, 100, 200, vx=50, vy=0, carry=True)
    assert m.last("x", 11.0)["carry"] is True
    assert m.guess("x", 11.0) == (150, 200)  # carried on along its heading
    assert m.guess("x", 11.9, ahead=1.0) == (150, 200)  # but only so far
    assert [k for k, _ in m.fresh(11.5)] == ["x"]
    assert m.last("x", 12.5) is None and m.fresh(12.5) == []  # faded
    m.saw("y", 0.0, 0, 0)
    m.drop("y")
    assert m.last("y", 0.0) is None


# ------------------------------------------------------------------ Flintlock: the screen, not just the fog
def flint():
    g = F.Game({"arena": "Quarry"}, random.Random(1))
    g.begin()
    g.add_player("h", "H")
    pid = g.add_bot()
    bot, h = g.gunners[pid], g.gunners["h"]
    if bot.team == h.team:
        pytest.skip("same team")
    for p in (bot, h):
        p.shield, p.lock = 0.0, 0.0
    return g, bot, h


@pytest.mark.parametrize("dx,dy,on", [
    (0, -500, True),     # up the screen, inside its 554
    (0, 500, False),     # down the screen: past 355, though inside the fog's 760
    (0, 340, True),
    (700, 0, False),     # past the screen's side
    (600, 0, True),
])
def test_flintlock_bot_sees_only_what_fits_a_players_screen(dx, dy, on):
    g, bot, h = flint()
    g._sees = lambda a, b: True  # isolate the screen rule from walls and cliffs
    h.x, h.y = bot.x + dx, bot.y + dy
    assert (h in g._bot_look(bot)) is on


def test_flintlock_bot_never_fires_at_someone_off_screen():
    g, bot, h = flint()
    g._sees = lambda a, b: True
    h.x, h.y = bot.x, bot.y + 600  # in the fog's reach, below the screen
    g._bot(bot, 1 / 30)
    assert bot.fire is False
    h.y = bot.y + 200  # now on screen
    g._bot(bot, 1 / 30)
    g.t += F.BOT_SKILL[g.skill]["react"]  # its reaction time after first sight (feedback 3e65ed4f)
    g._bot(bot, 1 / 30)
    assert bot.fire is True


def test_flintlock_hunter_goes_where_it_last_saw_you_not_where_you_are():
    g, bot, h = flint()
    bot.ai["role"] = "hunter"
    seen = {"on": True}
    g._sees = lambda a, b: seen["on"]
    h.x, h.y, h.mx, h.my = bot.x + 300, bot.y, 1.0, 0.0
    g._bot_look(bot)  # sees it heading east
    seen["on"] = False
    h.x, h.y = bot.x - 400, bot.y + 300  # it slipped away elsewhere, unseen
    g.t += 1.0
    gx, gy = g._bot_goal(bot)
    assert gx > bot.x + 300 and abs(gy - bot.y) < 1  # the last-seen spot, carried on east
    g.t += F.BOT_MEMORY + 1
    gx, gy = g._bot_goal(bot)
    assert (gx, gy) != (h.x, h.y)  # forgotten: wanders, still doesn't know


# ------------------------------------------------------------------ Chonk: the owner's fog hides the far bank
def chonks():
    g = chonk.Game({}, random.Random(3))
    g.add_player("h", "H")
    pid = g.add_bot()
    g.begin()
    bot, h = g.chonks[pid], g.chonks["h"]
    assert bot.team != h.team
    g.snack = None
    bot.shield = 0  # past its after-spawn idle (test_chonk_shield.py covers that)
    bot.x, bot.y = (chonk.RIVER_L - 40, 300) if bot.team == 0 else (chonk.RIVER_R + 40, 300)
    h.x, h.y = (chonk.RIVER_L + 100, 300) if bot.team == 0 else (chonk.RIVER_R - 100, 300)  # wading: always seen
    h.mx = h.my = 0.0
    assert g.sees(bot, h.x, h.y, h.r)
    return g, bot, h


def fog_bank(g, h, y=300):
    """h steps back onto its own bank, into the bot's fog (nothing of the bot's team reveals it there)."""
    h.x, h.y = (chonk.RIVER_R + 60, y) if h.team == 1 else (chonk.RIVER_L - 60, y)
    g._fog_v += 1  # (what a tick does after things moved)


def test_chonk_bot_never_hooks_someone_it_cannot_see(monkeypatch):
    monkeypatch.setattr(chonk, "BOT_SCOUT_HOOK", 0.0)  # blind scouting throws: test_chonk_step4.py
    g, bot, h = chonks()
    fog_bank(g, h)
    for _ in range(300):
        bot.cd, bot.want_hook = 0.0, False
        g._bot(bot, 1 / 30)
        assert not bot.want_hook
        assert (bot.ax, bot.ay) != (h.x, h.y)


def test_chonk_bot_aims_where_it_last_saw_you():
    g, bot, h = chonks()
    g._bot(bot, 1 / 30)  # in plain sight: remembered
    assert "h" in bot.ai["mem"].seen
    last = (h.x, h.y)
    fog_bank(g, h, 150)  # moved off, now hidden
    h.x, h.y = h.x, 150
    g._bot(bot, 1 / 30)
    assert abs(bot.ax - last[0]) <= 46 and abs(bot.ay - last[1]) <= 46
    g.t += chonk.BOT_MEMORY + 1
    before = (bot.ax, bot.ay)
    g._bot(bot, 1 / 30)
    assert (bot.ax, bot.ay) == before  # forgotten: nothing to aim at


# ------------------------------------------------------------------ Bounty: hunt the last-seen spot
def test_bounty_bot_hunts_the_last_seen_spot_not_your_real_one():
    g = bounty.Game({}, random.Random(5))
    g.add_player("h", "Human")
    g.add_bot()
    g.begin()
    h = g.hunters["h"]
    bot = next(x for x in g.hunters.values() if x.pid != "h")
    bot.x, bot.y, h.x, h.y = 800.0, 250.0, 1000.0, 250.0
    h.mx = h.my = 0.0
    seen = {"on": True}
    g.visible_to = lambda viewer, o: seen["on"]
    g._bot(bot, 1 / 30)
    seen["on"] = False
    h.x, h.y = 200.0, 900.0  # gone, unseen
    g._bot(bot, 1 / 30)
    assert (bot.ax, bot.ay) == (1000.0, 250.0) and bot.mx > 0.9


# ------------------------------------------------------------------ Of Fire and Fang (step 4b)
def test_fang_bots_act_the_same_wherever_the_unseen_enemy_is():
    """Step 4b bots read only the map, the clock and their own state: moving the human hero anywhere (seen or not)
    never changes a vampire bot's path, day or night (step 7 adds memory through the same `sees` rule)."""
    from arcade.games import fang

    def run(hero_at):
        g = fang.Game({"speed": "fast"}, random.Random(5))
        g.seat("h", "H", fang.HUMANS)
        g.add_bot(fang.VAMPIRES)
        g.begin()
        h = g.seats["h"]
        bot = next(u for u in g._players() if u.pid in g.bots)
        path = []
        for i in range(400):
            if i == 200:
                g.t = g.static()["day_s"] + 1.0  # night
            h.x, h.y = hero_at
            g.step(1 / g.TICK)
            path.append((round(bot.x, 6), round(bot.y, 6)))
        return path

    assert run((320.0, 205.0)) == run((150.0, 500.0))


def test_fang_a_hidden_vampire_changes_nothing_a_human_bot_does():
    """Step 6 (CL3): human bots act only on `detects()`. A vampire concealed in shade, within their sight range by
    day, vs no vampire near at all: every human unit does exactly the same, tick for tick (seeded)."""
    from arcade.games import fang

    def spots(g, v):
        """Spots near the village where the humans' own sight pass says the vampire is concealed (shade, no pool)."""
        hx, hy = g.m["village"]["x"], g.m["village"]["y"]
        for r in range(16, 40, 2):
            for k in range(48):
                a = 2 * math.pi * k / 48
                x, y = hx + r * math.cos(a), hy + r * math.sin(a)
                if not g._free(x, y, fang.VAMPIRES):
                    continue
                v.x, v.y = x, y
                g.step(0.0)
                if v.uid not in g.seen[fang.HUMANS] and v.light < fang.CONCEAL_LIGHT:
                    yield x, y

    def run(at):
        g = fang.Game({"speed": "fast"}, random.Random(9))
        g.add_bot(fang.HUMANS)
        g.seat("v", "V", fang.VAMPIRES)
        g.begin()
        g.t = g.static()["day_s"] * 0.3
        g.step(0.0)
        v = g.seats["v"]
        if at == "find":
            return list(spots(g, v))
        v.x, v.y = at
        v.hp = v.max = 1e9  # the far spot is in the sun: it must not burn to death and end the match
        trace, touched = [], False
        for _ in range(300):
            v.mx = v.my = 0.0
            g.step(1 / g.TICK)
            # a touch (CL2) or the shade moving off it is a real detection: that spot doesn't count
            touched |= bool(g.private) or v.uid in g.seen[fang.HUMANS]
            trace.append(tuple((u.uid, round(u.x, 6), round(u.y, 6), u.job, u.target) for u in g.units.values()
                               if u.side == fang.HUMANS))
        near = min(math.hypot(u.x - v.x, u.y - v.y) for u in g.units.values() if u.side == fang.HUMANS and u.alive)
        return trace, near, touched

    far, _, seen = run((150.0, 500.0))
    assert not seen
    checked = 0
    for at in run("find"):
        hid, near, touched = run(at)
        if touched or near >= 40.0:  # only spots within the humans' day sight range, never touched
            continue
        assert hid == far, at
        checked += 1
        if checked == 2:
            break
    assert checked >= 1


# ------------------------------------------------------------------ Of Fire and Fang (step 9: full bots, K1)
def _fang_bots(h, v, seed=3):
    from arcade.games import fang
    g = fang.Game({}, random.Random(seed))
    for _ in range(h):
        g.add_bot(fang.HUMANS)
    for _ in range(v):
        g.add_bot(fang.VAMPIRES)
    g.begin()
    return g


def test_fang_a_vampire_bot_hunts_only_what_its_own_eyes_saw_not_its_coven_mates():
    """K1: two vampire bots; a lone villager near one of them only. The far bot never takes it as prey."""
    from arcade.games import fang, fang_village as fv
    g = _fang_bots(1, 2)
    g.t = g.static()["day_s"] + 10
    g.step(0.0)
    a, b = [u for u in g._players() if u.pid in g.bots and u.side == fang.VAMPIRES]
    for u in [u for u in g.units.values() if u.side == fang.HUMANS or u.kind == fang.CREATURE]:
        u.x, u.y = 600.0, 100.0
    a.x, a.y = g._walkable(150.0, 500.0)
    b.x, b.y = g._walkable(400.0, 300.0)
    w = g._unit(fang.VILLAGER, fang.HUMANS, *g._walkable(158.0, 500.0), fv.WORKER_HP, 3.0)
    w.job = ("hold", w.x, w.y)
    for _ in range(60):
        g.step(1 / g.TICK)
        assert b.prey != w.uid and w.uid not in g.knowledge(b.pid).seen
    assert w.uid in g.knowledge(a.pid).seen  # the near one saw it


def test_fang_a_vampire_bot_never_walks_to_a_creature_it_has_not_seen():
    from arcade.games import fang
    g = _fang_bots(1, 1)
    g.t = g.static()["day_s"] + 10
    g.step(0.0)
    v = next(u for u in g._players() if u.pid in g.bots and u.side == fang.VAMPIRES)
    v.level, v.hp = 3, v.max
    for u in [u for u in g.units.values() if u.side == fang.HUMANS or u.kind in (fang.CREATURE, fang.STAG, fang.HIND)]:
        if u.kind == fang.CREATURE:
            g.units.pop(u.uid)
        else:
            u.x, u.y = 600.0, 100.0
    v.x, v.y = g._walkable(150.0, 500.0)
    bear = g.spawn(fang.CREATURE, fang.WILD, *g._walkable(150.0 + 28.0, 500.0), sub="bear")  # within ENCHANT_LOOK
    bear.home = (bear.x, bear.y, 0.5)
    for _ in range(40):
        g.step(1 / g.TICK)
        if bear.uid not in g.knowledge(v.pid).live:
            assert v.act is None or v.act[0] != "ritual"
    seen = bear.uid in g.knowledge(v.pid).seen
    moved = math.hypot(v.x - bear.x, v.y - bear.y) < 27.0
    assert moved == seen or seen  # it walks to the bear only once its own eyes saw it


def test_fang_a_hero_bot_never_acts_on_a_missing_person_it_does_not_know_is_missing():
    """K1 / CL6: the village may know someone is missing; the hero bot reacts only once the notice reached it."""
    from arcade.games import fang, fang_village as fv
    g = _fang_bots(1, 1)
    g.t = g.static()["day_s"] / 2
    g.step(0.0)
    hero = next(u for u in g._players() if u.pid in g.bots and u.side == fang.HUMANS)
    w = g._unit(fang.VILLAGER, fang.HUMANS, *g._walkable(150.0, 500.0), fv.WORKER_HP, 3.0)
    g.vseen_at[w.uid] = (w.x, w.y)
    g.missing[w.uid] = {"t": g.t, "at": None}  # the village noticed; the hero hasn't heard
    for _ in range(20):
        g.step(1 / g.TICK)
    assert hero.pid not in g.bot_search and w.uid not in g.bot_handled.get(hero.pid, set())
    g.knowledge(hero.pid).news[("missing", w.uid)] = g.t  # now the notice reached it
    for _ in range(10):
        g.step(1 / g.TICK)
    assert w.uid in g.bot_handled[hero.pid] and g.bot_search.get(hero.pid, (None,))[0] == w.uid  # it searches


def test_fang_a_hero_bot_reacts_to_a_hidden_body_only_once_told_and_searches_the_named_place():
    """UD0: a body was hidden: the bot does nothing until the notice reached it, then goes where the notice says."""
    from arcade.games import fang, fang_village as fv, perception
    g = _fang_bots(1, 1)
    g.t = g.static()["day_s"] / 2
    g.step(0.0)
    hero = next(u for u in g._players() if u.pid in g.bots and u.side == fang.HUMANS)
    w = g._unit(fang.VILLAGER, fang.HUMANS, *g._walkable(150.0, 500.0), fv.WORKER_HP, 3.0)
    seen = g._walkable(200.0, 450.0)
    g._village_sees = lambda u, store=True: u is not w
    real, told = g._tell, []
    g._tell = lambda pid, news: told.append(news)  # the notice is born, but reaches nobody yet
    g.kill(w.uid)
    g._remove_body(w)
    g.vseen[w.uid], g.vseen_at[w.uid] = g.t - perception.NOTICE_DAY_S * g._f() + 0.5, seen
    for _ in range(30):
        g.step(1 / g.TICK)
    assert w.uid in g.missing and g.away[0].uid == w.uid
    assert hero.pid not in g.bot_search and w.uid not in g.bot_handled.get(hero.pid, set())
    g._tell = real
    g._tell(hero.pid, {("missing", w.uid): g.t})
    for _ in range(10):
        g.step(1 / g.TICK)
    assert g.bot_search[hero.pid][:3] == (w.uid, *seen)  # never where it fell


# ------------------------------------------------------------------ Nexin Nebula: its own screen, and the station it last saw
def test_nebula_bots_act_the_same_wherever_an_unseen_enemy_is():
    from arcade.games import nebula_bots
    from arcade.tests.nebula_kit import OFF, game, own_station, put, team

    def decided(x, y, held):
        g = game(2, on=OFF)
        g.t = 100.0
        s = put(g, team(g, 0)[0], 1500, 3000)
        s.station = g.station.look()  # open, when its seat last saw it
        put(g, team(g, 1)[0], x, y)
        if held:
            own_station(g, 1)
        nebula_bots.think(g, s)
        b = s.brain
        return b.job, b.goal, b.foe, b.aim_at, b.home, dict(b.memory.seen)

    want = decided(4500, 500, False)
    assert want[2] is None and not want[5]
    assert decided(1500, 3420, False) == want  # just below its screen
    assert decided(3000, 3000, True) == want  # on the station, which has changed hands since
    assert decided(1500, 3200, False) != want  # on its screen
