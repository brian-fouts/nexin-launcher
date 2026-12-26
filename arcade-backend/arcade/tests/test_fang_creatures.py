"""Of Fire and Fang step 8: creatures, evidence, nest raids (docs/arcade/of-fire-and-fang.md step 8; N2 caps, N5 combat,
N7 ritual and siege, N9 nest raid, N11 evidence; cto S2 rows "ritual" / "creature control", K2). Short runs only."""
import math
import random

import pytest

from arcade.games import fang, fang_creatures as fc, fang_maps, perception
from arcade.games import fang_vampire as fvp
from arcade.games import fang_village as fv

MAP = fang_maps.MAPS[fang_maps.DEFAULT_MAP]
VILLAGE = (MAP["village"]["x"], MAP["village"]["y"])
PLAY = MAP["play"]
# open ground with room on every side: on the 90 m map that is the village clearing (tests clear its people first;
# the old open meadow far from the village no longer exists)
FAR = VILLAGE
AWAY = (PLAY[2] - 4.0, PLAY[1] + 4.0)  # the play rect's far (south-east) corner: out of every sight of FAR


def game(humans=1, vampires=1, seed=1):
    g = fang.Game({}, random.Random(seed))
    for i in range(humans):
        assert g.seat(f"h{i}", f"Hero {i}", fang.HUMANS)
    for i in range(vampires):
        assert g.seat(f"v{i}", f"Vamp {i}", fang.VAMPIRES)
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


def night(g):
    g.t = g.static()["day_s"] + 10
    g.step(0.0)


def held_ev(g, pid):
    """The evidence a player's client holds: `ev` of a view on its 2 s beat (N1c)."""
    now, g.tick_no = g.tick_no, 14
    try:
        return g.view(pid)["ev"]
    finally:
        g.tick_no = now


def noon(g):
    g.t = g.static()["day_s"] / 2
    g.step(0.0)


def clear_village(g):
    for u in [u for u in g.units.values() if u.kind in (fang.VILLAGER, fang.SOLDIER)]:
        g.units.pop(u.uid)


def clear_wild(g):
    for u in [u for u in g.units.values() if u.side == fang.WILD]:
        g.units.pop(u.uid)


def at(g, u, x, y):
    u.x, u.y = g._walkable(x, y)
    u.mx = u.my = 0.0


def beast(g, sub, x, y, owner=None):
    side = fang.VAMPIRES if owner else fang.WILD
    c = g.spawn(fang.CREATURE, side, *g._walkable(x, y), owner=owner, sub=sub)
    assert c is not None
    return c


def ritual_setup(sub="bear", level=3):
    g = game()
    night(g)
    clear_village(g)
    clear_wild(g)
    v = unit(g, "v0")
    at(g, v, *FAR)
    v.level, v.max = level, fang.vampire_hp(level, 1, 1)
    v.hp = v.max
    h = unit(g, "h0")
    at(g, h, *AWAY)
    c = beast(g, sub, v.x + 2.0, v.y)
    g.step(0.0)  # the sight pass: the vampire sees it
    return g, v, c


def roll(g, value):
    g.rng.random = lambda: value


# ------------------------------------------------------------------------------------------------ numbers (N7, N2, N5)
def test_ritual_odds_follow_n7():
    assert fc.ritual_odds("bear", 3) == pytest.approx(0.90)
    assert fc.ritual_odds("boar", 3) == pytest.approx(0.85)
    assert fc.ritual_odds("wolf", 3) == pytest.approx(0.70)
    assert fc.ritual_odds("wolf", 7) == pytest.approx(0.86)
    assert fc.ritual_odds("bear", 8) == pytest.approx(0.98)  # capped
    assert fc.ritual_odds("bear", 3, 0.5) == pytest.approx(0.45)  # x the share of the channel done
    assert fc.ritual_odds("bear", 3, 0.0) == 0.0
    # the expected blood per wolf the table quotes: 29 at L3, 23 at L7
    assert round(fc.SPECIES["wolf"]["cost"] / fc.ritual_odds("wolf", 3)) == 29
    assert round(fc.SPECIES["wolf"]["cost"] / fc.ritual_odds("wolf", 7)) == 23
    assert {k: (s["cost"], s["hp"], s["dps"], s["bmult"]) for k, s in fc.SPECIES.items()} == {
        "bear": (25, 200, 10, 1.0), "boar": (25, 120, 8, 1.5), "wolf": (20, 60, 7, 0.0)}
    # N11, step 5 scale (x 0.625 of 25 / 20 / 35): the radii table
    assert {k: s["sight"] for k, s in fc.SPECIES.items()} == {"bear": 16.0, "boar": 12.0, "wolf": 22.0}
    assert {k: s["sight"] for k, s in fc.SPECIES.items()} == {k: fang_maps.RADII["eye_" + k] for k in fc.SPECIES}


@pytest.mark.parametrize("h,v,want", [(1, 1, 4), (3, 3, 8), (2, 1, 4), (5, 5, 11), (6, 6, 8)])
def test_wild_creatures_start_at_their_dens(h, v, want):
    g = game(h, v)
    wild = [u for u in g.units.values() if u.kind == fang.CREATURE and u.side == fang.WILD]
    assert len(wild) == min(2 * v + 2, g.wild_creature_count(v)) == want  # N2, trimmed to keep the herds' room
    herds = [len([a for a in h if a.alive]) for h in g.herds()]
    assert sum(herds) + sum(fv.herd_regrowth(n) for n in herds) + len(wild) <= fang.MAX_WILD  # one dawn's regrowth fits
    subs = [u.sub for u in wild]
    assert [subs.count(k) for k in ("bear", "boar", "wolf")] == [(want + 3) // 4, (want + 1) // 4, want // 2]  # 1 : 1 : 2
    for u in wild:
        assert min(math.hypot(d["x"] - u.x, d["y"] - u.y) for d in g.m["dens"] if d["kind"] == u.sub) < 6
        assert u.hp == u.max == fc.SPECIES[u.sub]["hp"]
    assert sum(1 for u in g.units.values() if u.side == fang.WILD) <= fang.MAX_WILD


def test_creature_caps():
    g = game()
    v = unit(g, "v0")
    assert g.creature_cap(v) == 2  # N2: 2 per vampire ...
    v.level = 6
    assert g.creature_cap(v) == 3  # ... 3 at level 6+
    g3 = game(humans=3, vampires=1)
    assert g3.creature_cap(unit(g3, "v0")) == 3  # ... or when H / V >= 3
    for _ in range(fang.CREATURES_PER_VAMPIRE):
        assert g.spawn(fang.CREATURE, fang.VAMPIRES, 300, 300, owner="v0", sub="bear")
    assert g.spawn(fang.CREATURE, fang.VAMPIRES, 300, 300, owner="v0", sub="bear") is None  # cto: <= 3 per vampire


# ------------------------------------------------------------------------------------------------ the ritual (S2)
def test_ritual_full_channel_enchants_and_spends_blood():
    g, v, c = ritual_setup("bear")
    roll(g, 0.89)  # under 0.90: success
    hp = v.hp
    g.command("v0", {"t": "ritual"})
    assert v.act and v.act[0] == "ritual" and v.hp == hp - 25
    assert g.view("v0")["me"]["act"] == "ritual"
    run(g, fc.RITUAL_S - 0.2)
    assert c.side == fang.WILD and v.state == fc.RITUAL and not (c.mx or c.my)  # held still while it channels
    run(g, 0.4)
    assert c.side == fang.VAMPIRES and c.pid == "v0" and v.act is None
    fx = next(e for e in g.fx if e["k"] == "enchant")
    assert fx["ok"] == 1 and fx["s"] == "bear" and fx["to"] == "v0" and not g.fx_visible("h0", fx)
    assert c.uid in g.view("v0")["me"]["cr"]


@pytest.mark.parametrize("sub", ["boar", "bear"])
def test_a_failed_bear_or_boar_ritual_angers_for_anger_s_then_lets_go(sub):
    # step 11 R2b: on a vampire that stands there, the price is the cost + <= 30 blood, and the beast lets go at 4 s x f
    g, v, c = ritual_setup(sub)
    at(g, v, FAR[0] - 30.0, FAR[1])  # out in the dark, no building between (a blow must land)
    at(g, c, v.x + 2.0, v.y)
    g.step(0.0)
    f = fang_maps.time_factor(g.speed)
    hp0 = v.hp
    blows = []
    hurt = g.hurt
    g.hurt = lambda t, dmg, by, ranged=False: (blows.append(dmg) if by is c else None, hurt(t, dmg, by, ranged))
    roll(g, 0.9999)  # the ritual fails
    g.command("v0", {"t": "ritual"})
    while v.act is not None:
        g.step(0.05)
    t0 = g.t
    assert c.target == v.uid
    while g.t < t0 + fc.ANGER_S * f - 0.1:
        g.step(0.05)
        v.mx = v.my = 0.0  # it stands
    assert c.target == v.uid  # still angry just before ANGER_S
    while g.t < t0 + fc.ANGER_S * f + 0.1:
        g.step(0.05)
        v.mx = v.my = 0.0
    assert c.target != v.uid and c.alive and c.side == fang.WILD  # let go: back to roaming its den
    run(g, 3)
    assert len(blows) == 3 and sum(blows) <= 30  # first blow at +1 s: <= 3 s of blows (boar 24, bear 30)
    assert hp0 - v.hp <= fc.SPECIES[sub]["cost"] + sum(blows) + 1.0  # + the night's drain, nothing else
    assert c.target != v.uid


def test_a_failed_bear_fights_and_a_failed_wolf_flees():
    g, v, c = ritual_setup("bear")
    roll(g, 0.91)
    g.command("v0", {"t": "ritual"})
    run(g, fc.RITUAL_S + 0.2)
    assert c.side == fang.WILD and c.target == v.uid  # the blood is spent and the bear fights
    assert next(e for e in g.fx if e["k"] == "enchant")["ok"] == 0
    g, v, c = ritual_setup("wolf")
    roll(g, 0.71)
    g.command("v0", {"t": "ritual"})
    run(g, fc.RITUAL_S + 0.2)
    assert c.side == fang.WILD and c.target is None and c.flee is not None
    x0 = math.hypot(c.x - v.x, c.y - v.y)
    run(g, 2)
    assert math.hypot(c.x - v.x, c.y - v.y) > x0 + 4  # it runs off


@pytest.mark.parametrize("value,ok", [(0.44, True), (0.46, False)])
def test_moving_ends_the_channel_and_rolls_on_the_share_done(value, ok):
    g, v, c = ritual_setup("bear")
    roll(g, value)
    g.command("v0", {"t": "ritual"})
    run(g, fc.RITUAL_S / 2)  # half the channel: odds 0.90 x 0.5 = 0.45
    g.command("v0", {"t": "move", "dx": 1, "dy": 0})
    assert v.act is None
    assert (c.side == fang.VAMPIRES) is ok


def test_a_hit_ends_the_channel_too():
    g, v, c = ritual_setup("bear")
    roll(g, 0.0)
    g.command("v0", {"t": "ritual"})
    run(g, 1.0)
    g.hurt(v, 1, unit(g, "h0"))
    assert v.act is None and c.side == fang.VAMPIRES  # share 1/3 x 0.9 = 0.3 > 0.0


def test_ritual_s2_bad_cases_are_no_ops():
    def tried(g, v, c, msg=None):
        hp = v.hp
        g.command("v0", msg or {"t": "ritual"})
        return v.act is not None or v.hp != hp or c.side != fang.WILD

    g, v, c = ritual_setup("bear")
    noon(g)
    assert not tried(g, v, c)  # day
    g, v, c = ritual_setup("wolf", level=1)
    assert not tried(g, v, c)  # wolf tier 2 > level 1
    g, v, c = ritual_setup("bear")
    v.hp = 24
    assert not tried(g, v, c)  # blood under the cost
    g, v, c = ritual_setup("bear")
    c.x = v.x + fc.RITUAL_R + 1
    assert not tried(g, v, c)  # out of reach
    g, v, c = ritual_setup("bear")
    for bad in ("x", True, 10 ** 9, -1, None.__class__.__name__, [c.uid], 2.5):
        assert not tried(g, v, c, {"t": "ritual", "tg": bad}), bad
    assert not tried(g, v, c, {"t": "ritual", "tg": unit(g, "h0").uid})  # not a creature
    g, v, c = ritual_setup("bear")
    v.ritual_cd = g.t + 5
    assert not tried(g, v, c)  # cooldown
    g, v, c = ritual_setup("bear")
    beast(g, "bear", 300, 300, owner="v0")
    beast(g, "boar", 300, 300, owner="v0")
    assert not tried(g, v, c)  # at its cap (2 at L3)
    g, v, c = ritual_setup("bear")
    c.side, c.pid = fang.VAMPIRES, "v0"
    hp = v.hp
    g.command("v0", {"t": "ritual", "tg": c.uid})
    assert v.act is None and v.hp == hp  # already enchanted
    g, v, c = ritual_setup("bear")
    h = unit(g, "h0")
    at(g, h, c.x - 1, c.y + 1)
    g.step(0.0)
    g.command("h0", {"t": "ritual"})
    assert h.act is None and c.side == fang.WILD  # a hero has no ritual
    g, v, c = ritual_setup("bear")
    c.x, c.y = 600.0, 600.0  # hidden from it: unseen ids are no-ops (S3)
    g.step(0.0)
    c.x, c.y = v.x + 2, v.y
    assert c.uid not in g.seen[fang.VAMPIRES]
    assert not tried(g, v, c, {"t": "ritual", "tg": c.uid})  # in reach, but not seen this pass


# ------------------------------------------------------------------------------------------------ control (S2, N7 siege)
def owned_setup(sub="bear"):
    g = game(vampires=2)
    clear_village(g)
    clear_wild(g)
    noon(g)
    v = unit(g, "v0")
    c = beast(g, sub, *FAR, owner="v0")
    g.step(0.0)
    return g, v, c


def test_creature_control_s2():
    g, v, c = owned_setup()
    g.command("v0", {"t": "move", "u": c.uid, "dx": 1, "dy": 0})
    assert c.mx == 1 and v.mx == 0  # the owner moves its creature by day, not its vampire
    g.command("v0", {"t": "stop", "u": c.uid})
    assert c.mx == 0
    g.command("v1", {"t": "move", "u": c.uid, "dx": 1, "dy": 0})
    assert c.mx == 0  # another vampire's player: no
    g.command("h0", {"t": "move", "u": c.uid, "dx": 1, "dy": 0})
    assert c.mx == 0  # a human: no
    for bad in ("x", True, 2.5, 10 ** 9, unit(g, "v1").uid):
        g.command("v0", {"t": "move", "u": bad, "dx": 1, "dy": 0})
        assert c.mx == 0 and unit(g, "v1").mx == 0, bad
    wild = beast(g, "wolf", FAR[0] + 10, FAR[1])
    before = (wild.mx, wild.my)
    g.command("v0", {"t": "move", "u": wild.uid, "dx": 0.6, "dy": 0.8})
    assert (wild.mx, wild.my) == before  # a wild one: never the player's
    g.command("v0", {"t": "feed", "u": c.uid})
    assert c.act is None
    night(g)
    before = (c.mx, c.my)
    g.command("v0", {"t": "move", "u": c.uid, "dx": 0.6, "dy": 0.8})
    assert (c.mx, c.my) == before  # night: the player has the vampire, not the creature
    c.alive = False
    noon(g)
    before = (c.mx, c.my)
    g.command("v0", {"t": "move", "u": c.uid, "dx": 0.6, "dy": 0.8})
    assert (c.mx, c.my) == before  # a dead one: no


def test_the_day_night_control_switch():
    g, v, c = owned_setup()
    g.command("v0", {"t": "move", "u": c.uid, "dx": 1, "dy": 0})
    run(g, 0.5)
    assert c.mx == 1  # day: it walks where its player sends it
    # nightfall: it drops the order and comes to its vampire
    at(g, v, FAR[0] - 30, FAR[1])
    night(g)
    assert c.mx <= 0  # the day's order is gone: it turns to its vampire
    d0 = math.hypot(v.x - c.x, v.y - c.y)
    run(g, 3)
    d1 = math.hypot(v.x - c.x, v.y - c.y)
    assert d1 < d0 - 5 or d1 <= fc.FOLLOW_R + 0.5
    # at dawn it stands still again until its player moves it
    v.mx = v.my = 0
    g.creatures_phase("night", "dawn")
    assert c.mx == c.my == 0 and c.target is None


def test_night_creatures_join_their_vampires_fight():
    g, v, c = owned_setup("wolf")
    night(g)
    h = unit(g, "h0")
    at(g, v, *FAR)
    at(g, c, FAR[0] - 2, FAR[1])
    at(g, h, FAR[0] + 1.5, FAR[1])
    g.step(0.0)
    v.target = h.uid
    g.step(0.05)
    assert c.target == h.uid


@pytest.mark.parametrize("sub,secs", [("bear", 30), ("boar", 25)])
def test_bears_and_boars_batter_a_wood_wall_at_the_table_rate(sub, secs):
    g, v, c = owned_setup(sub)
    bid = g.add_building(FAR[0] - 1, FAR[1] + 1.2, FAR[0] + 1, FAR[1] + 2.2, 2.5)
    b = g.buildings[bid]
    b.hp = b.max = fv.HP["wall"]
    g.vknown.add(bid)
    g.command("v0", {"t": "attack", "u": c.uid})  # X: the wall it touches
    assert c.target == ("b", bid)
    assert not run(g, secs - 1.5, until=lambda: bid not in g.buildings)
    assert run(g, 3, until=lambda: bid not in g.buildings)  # N7: 1 bear 30 s, 1 boar 25 s (+ the first strike's 1 s)


def test_a_wolf_never_batters_and_creatures_batter_only_walls_and_gates():
    g, v, c = owned_setup("wolf")
    bid = g.add_building(FAR[0] - 1, FAR[1] + 1.2, FAR[0] + 1, FAR[1] + 2.2, 2.5)
    g.vknown.add(bid)
    g.command("v0", {"t": "attack", "u": c.uid, "b": bid})
    assert c.target is None
    g, v, c = owned_setup("bear")
    bid = g.add_building(FAR[0] - 1, FAR[1] + 1.2, FAR[0] + 1, FAR[1] + 2.2, 2.5, kind="tower")
    g.vknown.add(bid)
    g.command("v0", {"t": "attack", "u": c.uid, "b": bid})
    assert c.target is None
    bid = g.add_building(FAR[0] - 1, FAR[1] - 2.2, FAR[0] + 1, FAR[1] - 1.2, 2.5)
    g.command("v0", {"t": "attack", "u": c.uid, "b": bid})
    assert c.target is None  # a wall its side has never seen (S3)


def test_a_wolf_hunts_a_lone_villager_by_day_not_one_in_company():
    g, v, c = owned_setup("wolf")
    w = g._unit(fang.VILLAGER, fang.HUMANS, *g._walkable(FAR[0] + 20, FAR[1]), fv.WORKER_HP, 3.0)
    friend = g._unit(fang.VILLAGER, fang.HUMANS, *g._walkable(FAR[0] + 24, FAR[1]), fv.WORKER_HP, 3.0)
    for u in (w, friend):
        u.job = ("hold", u.x, u.y)
    run(g, 3)
    assert c.prey is None and c.target is None  # two together: not alone
    g.units.pop(friend.uid)
    assert run(g, 15, until=lambda: not w.alive)  # alone: hunted down and killed
    ev = next(e for e in g.evidence if e.get("b") == w.uid)  # the wolf's kill points to its vampire's nest
    true = math.degrees(math.atan2(v.nest[1] - w.y, v.nest[0] - w.x))
    assert abs((ev["dir"] - true + 180) % 360 - 180) <= fc.EVIDENCE_ERR


def test_a_moving_creature_is_the_players_not_the_hunts():
    g, v, c = owned_setup("wolf")
    w = g._unit(fang.VILLAGER, fang.HUMANS, *g._walkable(FAR[0] + 20, FAR[1]), fv.WORKER_HP, 3.0)
    w.job = ("hold", w.x, w.y)
    g.command("v0", {"t": "move", "u": c.uid, "dx": -1, "dy": 0})
    run(g, 2)
    assert c.prey is None and c.mx == -1


# ------------------------------------------------------------------------------------------------ evidence (N11, K2)
def test_evidence_direction_points_to_the_nest_within_20_degrees():
    g = game()
    night(g)
    v = unit(g, "v0")
    for i in range(30):  # bodies on a diagonal across the play rect
        x, y = PLAY[0] + (PLAY[2] - PLAY[0]) * (i + 0.5) / 30, PLAY[1] + (PLAY[3] - PLAY[1]) * (i * 7 % 30 + 0.5) / 30
        w = g._unit(fang.VILLAGER, fang.HUMANS, *g._walkable(x, y), fv.WORKER_HP, 3.0)
        g.kill(w.uid, by=v.uid)
        e = next(e for e in g.evidence if e.get("b") == w.uid)
        true = math.degrees(math.atan2(v.nest[1] - w.y, v.nest[0] - w.x))
        assert abs((e["dir"] - true + 180) % 360 - 180) <= fc.EVIDENCE_ERR + 0.5  # the noise, then a whole degree
    errs = {round(fc.evidence_dir(0, uid)) for uid in range(50)}
    assert len(errs) > 10  # it varies body to body ...
    assert fc.evidence_dir(0, 7) == fc.evidence_dir(0, 7)  # ... and is fixed per body


def test_evidence_cap_is_40_oldest_first():
    g = game()
    for i in range(50):
        g.add_evidence(100 + i, 100, "carcass")
    assert len(g.evidence) == fang.MAX_EVIDENCE == 40
    assert g.evidence[0]["x"] == 110


def test_evidence_is_found_by_the_players_eyes_only_and_then_kept():
    g = game(humans=2)
    noon(g)
    clear_wild(g)
    v = unit(g, "v0")
    h0, h1 = unit(g, "h0"), unit(g, "h1")
    w = g._unit(fang.VILLAGER, fang.HUMANS, *g._walkable(*FAR), fv.WORKER_HP, 3.0)
    g.kill(w.uid, by=v.uid)
    eid = g.evidence[-1]["id"]
    at(g, h0, 450, 150)
    at(g, h1, 450, 152)
    run(g, 0.5)
    for pid in ("h0", "h1"):
        assert held_ev(g, pid) == []  # not found yet (K2)
    assert not any(e["k"] == "evidence" for e in g.fx)
    at(g, h0, FAR[0] + 10, FAR[1])  # in day sight (40 m) of the body
    run(g, 0.5)
    ev = held_ev(g, "h0")
    assert [r[0] for r in ev] == [eid] and ev[0][3] == 0  # a body
    assert held_ev(g, "h1") == []  # the teammate hasn't seen it (own eyes, K1)
    fx = next(e for e in g.fx if e["k"] == "evidence")
    assert fx["to"] == "h0" and fx["kd"] == "body" and fx["w"] in perception.SECTORS and fx["p"]
    assert not g.fx_visible("h1", fx) and not g.fx_visible("v0", fx)
    assert "ev" not in g.view("v0")
    # hidden afterwards: the finder keeps it as found (fog rule); nobody else can find it now
    g._remove_body(w)
    at(g, h1, FAR[0] + 10, FAR[1] + 2)
    run(g, 0.5)
    assert [r[0] for r in held_ev(g, "h0")] == [eid] and held_ev(g, "h1") == []
    # until its lifetime ends (N11: one cycle)
    g.t += g.know_forget + 1
    assert held_ev(g, "h0") == []


def test_hiding_a_kill_leaves_nothing_to_find():
    g = game()
    noon(g)
    v = unit(g, "v0")
    w = g._unit(fang.VILLAGER, fang.HUMANS, *g._walkable(*FAR), fv.WORKER_HP, 3.0)
    g.kill(w.uid, by=v.uid)
    g._remove_body(w)
    at(g, unit(g, "h0"), FAR[0] + 5, FAR[1])
    run(g, 0.5)
    assert held_ev(g, "h0") == [] and not any(e["k"] == "evidence" for e in g.fx)


# ------------------------------------------------------------------------------------------------ nest raids (N9)
def asleep_at_nest():
    g = game()
    noon(g)
    clear_village(g)
    clear_wild(g)
    v = unit(g, "v0")
    g.shade_depth = lambda x, y, who=None, need=2: need if math.hypot(x - v.nest[0], y - v.nest[1]) <= 4 else 0
    v.x, v.y = v.nest[:2]
    run(g, 1)
    assert v.state == fvp.SLEEPING
    return g, v


@pytest.mark.parametrize("here", [True, False])
def test_a_players_woken_vampire_never_strikes_back_by_itself(here):
    """Owner's hard rule 2026-12-25: a hit wakes a person's vampire (raid event), and fighting is up to them."""
    g, v = asleep_at_nest()
    if not here:
        g.set_connected("v0", False)
    h = unit(g, "h0")
    at(g, h, v.x + 1.5, v.y)
    h.a = 180.0
    g.hurt(v, 10, h)
    for _ in range(80):
        g.step(0.05)
        assert v.state == 0 and v.target is None and (v.mx, v.my) == (0, 0)  # awake while the raider stands there
    g.hurt(v, 10, h)
    assert h.hp == h.max and [e["to"] for e in g.fx if e["k"] == "raid"] == ["v0"]  # told once a waking
    if here:
        g.command("v0", {"t": "attack", "tg": h.uid})
        run(g, 3)
        assert h.hp < h.max  # their own order still works
    g.command("v0", {"t": "stop"})
    v.target = None
    at(g, h, v.x + 60, v.y)
    run(g, 0.5)
    assert v.state == fvp.SLEEPING  # the raider is gone


def test_in_its_nest_a_vampire_takes_half_damage_and_a_bots_wakes_to_fight():
    g, v = asleep_at_nest()
    g.bots.add("v0")
    h = unit(g, "h0")
    at(g, h, v.x + 1.5, v.y)
    hp = v.hp
    g.hurt(v, 10, h)
    assert hp - v.hp == pytest.approx(5)  # x0.5 in its own nest
    assert v.state != fvp.SLEEPING and v.target == h.uid
    fx = next(e for e in g.fx if e["k"] == "raid")
    assert fx["to"] == "v0" and not g.fx_visible("h0", fx)
    v.x, v.y = v.nest[0] + 6, v.nest[1]  # out of the nest's shade: full damage
    hp = v.hp
    g.hurt(v, 10, h)
    assert hp - v.hp == pytest.approx(10)


def test_a_woken_vampire_never_follows_a_foe_out_of_its_nest_shade():
    g, v = asleep_at_nest()
    v.pid = None  # the AI steering (bots and AI close in on their own)
    h = unit(g, "h0")
    at(g, h, v.x + 6, v.y)  # in sun, outside the shade
    v.target = h.uid
    x0 = (v.x, v.y)
    run(g, 1)
    assert math.hypot(v.x - x0[0], v.y - x0[1]) < 0.5
    assert g.holds_nest(v, h.x, h.y) and not g.holds_nest(v, v.nest[0] + 1, v.nest[1])
    night(g)
    assert not g.holds_nest(v, h.x, h.y)  # at night it hunts where it likes


# ------------------------------------------------------------------------------------------------ the view (K2)
def test_creature_rows_carry_the_species_and_never_the_owner():
    g, v, c = owned_setup("boar")
    h = unit(g, "h0")
    at(g, h, FAR[0] + 20, FAR[1])
    run(g, 0.5)
    vh = g.view("h0")
    rows = {vh["u"][i]: vh["u"][i + 1] for i in range(0, len(vh["u"]), 7)}
    assert rows.get(c.uid) == fc.VIEW_KIND["boar"]
    assert c.uid not in vh["en"]  # 20 m: the enchanted look isn't readable (K2)
    at(g, h, FAR[0] + 6, FAR[1])
    run(g, 0.5)
    assert c.uid in g.view("h0")["en"]  # up close
    assert c.uid in g.view("v0")["en"] and c.uid in g.view("v1")["en"]  # the vampires know their side's
    assert fang.CREATURE not in g.view("v0")["u"][1::7]  # rows never say 3: the species code


def test_k2_no_enchanted_flag_or_unfound_evidence_in_300_ticks():
    g = game(humans=2, vampires=1, seed=4)
    rng = random.Random(4)
    v = unit(g, "v0")
    c = beast(g, "wolf", v.x + 3, v.y, owner="v0")
    for i in range(6):
        w = g._unit(fang.VILLAGER, fang.HUMANS, *g._walkable(rng.uniform(160, 480), rng.uniform(280, 480)), 30, 3.0)
        g.kill(w.uid, by=v.uid)
    for tick in range(300):
        for pid in ("h0", "h1"):
            if tick % 10 == 0:
                g.command(pid, {"t": "move", "dx": rng.uniform(-1, 1), "dy": rng.uniform(-1, 1)})
        g.step(0.05)
        for pid in ("h0", "h1"):
            view = g.view(pid)
            k = g.knowledge(pid)
            assert {r[0] for r in view.get("ev", [])} <= set(k.ev)
            eyes = g.eyes(pid)
            for uid in view["en"]:
                assert any(math.hypot(e.x - g.units[uid].x, e.y - g.units[uid].y) <= fc.ENCHANT_SEE_R for e in eyes)
            for e in g.fx:
                if e["k"] == "evidence" and g.fx_visible(pid, e):
                    assert e["e"] in k.ev
            assert c.uid not in view["en"] or c.uid in g.live_ids(pid)
        g.fx.clear()


# --- game-designer review (step 8 round 1) ---------------------------------------------------------------------------
def test_creature_speeds_are_n1():
    """N1: bear 3.3, boar 4.2, wolf 5.0 m/s (a failed bear ritual can be escaped at the vampire's speed)."""
    g = game()
    for sub, want in (("bear", 3.3), ("boar", 4.2), ("wolf", 5.0)):
        c = beast(g, sub, FAR[0], FAR[1])
        assert c.base == want and fang_maps.unit_speed(c.base, "normal") == want
        assert fc.SPECIES[sub]["speed"] == want


def test_a_wolf_kills_at_most_one_villager_a_day():
    g, v, c = owned_setup("wolf")
    a = g._unit(fang.VILLAGER, fang.HUMANS, *g._walkable(FAR[0] + 20, FAR[1]), fv.WORKER_HP, 3.0)
    a.job = ("hold", a.x, a.y)
    assert run(g, 15, until=lambda: not a.alive)
    assert c.kill_day == g.day
    b = g._unit(fang.VILLAGER, fang.HUMANS, *g._walkable(c.x + 12, c.y), fv.WORKER_HP, 3.0)
    b.job = ("hold", b.x, b.y)
    run(g, 15)
    assert b.alive and c.prey is None and c.target is None  # its one kill today: it stays by the body
    assert math.hypot(c.x - a.x, c.y - a.y) <= 5.0  # by the body


def test_a_bot_wolf_goes_back_to_its_nest_area_after_its_kill():
    g = fang.Game({}, random.Random(1))
    g.seat("h0", "H", fang.HUMANS)
    g.add_bot(fang.VAMPIRES)
    g.begin()
    clear_village(g)
    clear_wild(g)
    noon(g)
    v = next(u for u in g._players() if u.pid in g.bots)
    v.nest = (*g._walkable(FAR[0] - 30, FAR[1] + 6), "test")
    c = beast(g, "wolf", *FAR, owner=v.pid)
    c.kill_day = g.day
    run(g, 20)
    assert math.hypot(c.x - v.nest[0], c.y - v.nest[1]) <= fc.NEST_HOLD_R + 0.5


def test_dawn_refills_the_dens_to_the_creature_count_enchanted_ones_counting():
    g = game(3, 3)
    n = g.creature_n
    assert n == 8
    cs = [u for u in g.units.values() if u.kind == fang.CREATURE and u.alive]
    cs[0].side, cs[0].pid = fang.VAMPIRES, "v0"  # one enchanted
    for c in cs[1:4]:
        g.kill(c.uid)  # three dead
    g.t = g.static()["day_s"] + 10
    g.step(0.05)
    assert g.phase == "night"
    g.t = g.static()["day_s"] + g.static().get("night_s", 240) - 0.01
    while g.phase == "night":
        g.step(0.05)
    alive = [u for u in g.units.values() if u.kind == fang.CREATURE and u.alive]
    assert len(alive) == n  # the three dead came back, the enchanted one counted
    subs = [u.sub for u in alive]
    assert [subs.count(k) for k in ("bear", "boar", "wolf")] == [2, 2, 4]
    assert sum(1 for u in alive if u.side == fang.WILD) == n - 1


def test_confirmed_numbers():
    """Game-designer round 1 confirmations: reach 4 m, cooldown 10 s, lone 10 m, N7 odds, a boar breaks a stone wall
    in 75 s (900 HP at 8 dps x 1.5)."""
    assert fc.RITUAL_R == 4.0 and fc.RITUAL_CD == 10.0 and fc.LONE_R == 10.0
    assert fc.ritual_odds("bear", 3) == pytest.approx(0.90) and fc.ritual_odds("wolf", 5) == pytest.approx(0.78)
    assert fc.ritual_odds("bear", 10) == pytest.approx(0.98)
    boar = fc.SPECIES["boar"]
    assert fv.UPGRADE["wall"][1] / (boar["dps"] * boar["bmult"]) == pytest.approx(75.0)


def test_every_den_type_is_reachable_from_every_nest_area_in_one_night():
    """Step 8 verify #3: from each nest area, the walk (nav path) to the nearest den of each species and back at L3
    speed, plus the 3 s ritual, fits well inside one night (here <= 0.6 of it), so no area is limited to one species."""
    from arcade.games import fang_path
    g = game()
    q = fang_path.PathQueue(g.nav)
    night = fang_maps.NIGHT_S
    worst = 0.0
    for a in g.m["nest_areas"]:
        s = a["spots"][0]
        best = {}
        for d in g.m["dens"]:
            r = q.request(g.nav.cell_of(s["x"], s["y"]), g.nav.cell_of(*g._near_walk(d["x"], d["y"])), "o")
            for _ in range(5000):
                if r.done:
                    break
                q.run()
            assert r.done and r.path, (a["id"], d)
            p = r.path
            m = sum(math.dist(g.nav.center(p[i]), g.nav.center(p[i + 1])) for i in range(len(p) - 1))
            best[d["kind"]] = min(best.get(d["kind"], math.inf), m)
        assert set(best) == {"bear", "boar", "wolf"}
        for kind, m in best.items():
            secs = 2 * m / fang.VAMPIRE_SPEED + fc.RITUAL_S
            worst = max(worst, secs / night)
            print(f"\n{a['id']} -> {kind}: {m:.0f} m, round trip {secs:.0f} s of a {night:.0f} s night")
            assert secs <= 0.6 * night
    assert worst > 0


def test_the_verify8_scenario_is_local_only_and_sets_up_the_step_8_checks(monkeypatch):
    """Step 8 verify #4: settings {"scenario": "verify8"} only with dev scenarios allowed (FANG_DEV_SCENARIOS=1 or
    Django DEBUG; production runs DEBUG=false): a wolf and a boar by the vampire's nest, a manned tower, a known nest."""
    from arcade.games import fang_dev

    def make():
        g = fang.Game({"scenario": "verify8"}, random.Random(1))
        g.add_bot(fang.HUMANS)
        g.add_bot(fang.VAMPIRES)
        g.begin()
        return g

    monkeypatch.delenv("FANG_DEV_SCENARIOS", raising=False)
    monkeypatch.setattr(fang_dev, "allowed", lambda: False)  # production
    g = make()
    assert g.scenario is None and not g.evidence
    assert not any(b.kind == "tower" for b in g.buildings.values())
    monkeypatch.undo()
    monkeypatch.setenv("FANG_DEV_SCENARIOS", "1")
    g = make()
    assert g.scenario == "verify8"
    v = next(u for u in g._players() if u.kind == fang.VAMPIRE)
    near = {c.sub for c in g.units.values() if c.kind == fang.CREATURE and c.side == fang.WILD
            and math.hypot(c.x - v.nest[0], c.y - v.nest[1]) <= 13}
    assert {"wolf", "boar"} <= near
    for c in g.units.values():  # open ground, not wedged on an outcrop (step 8 re-check: the wolf at the Hollow)
        if c.kind == fang.CREATURE and c.side == fang.WILD and math.hypot(c.x - v.nest[0], c.y - v.nest[1]) <= 13:
            assert fang_dev.is_open(g, c.x, c.y), (c.sub, c.x, c.y)
    wolf = min((c for c in g.units.values() if c.kind == fang.CREATURE and c.sub == "wolf"),
               key=lambda c: math.hypot(c.x - v.nest[0], c.y - v.nest[1]))
    assert fang_dev.clear_run(g, wolf.x, wolf.y, *v.nest[:2])  # its flee from a ritual at the nest is open
    tower = next(b for b in g.buildings.values() if b.kind == "tower")
    assert tower.done and tower.post is not None and g.units[tower.post].kind == fang.SOLDIER
    h = next(u for u in g._players() if u.side == fang.HUMANS)
    (row,) = g.knowledge(h.pid).ev.values()
    ex, ey, deg = row[1] / 10, row[2] / 10, row[4]
    want = math.degrees(math.atan2(v.nest[1] - ey, v.nest[0] - ex))
    assert abs((deg - want + 180) % 360 - 180) <= 1  # the trail points at the nest


def test_the_verify8_wolf_runs_off_after_a_failed_ritual(monkeypatch):
    """Step 8 re-check: the verify8 wolf spawned wedged against the Hollow outcrop and never ran off after a failed
    ritual. It now spawns on open ground with a clear run away from the nest: a failed ritual sends it >= 15 m off."""
    monkeypatch.setenv("FANG_DEV_SCENARIOS", "1")
    g = fang.Game({"scenario": "verify8"}, random.Random(1))
    g.add_bot(fang.HUMANS)
    g.add_bot(fang.VAMPIRES)
    g.begin()
    v = next(u for u in g._players() if u.kind == fang.VAMPIRE)
    w = min((c for c in g.units.values() if c.kind == fang.CREATURE and c.sub == "wolf"),
            key=lambda c: math.hypot(c.x - v.nest[0], c.y - v.nest[1]))
    v.x, v.y = v.nest[0], v.nest[1]
    x0, y0 = w.x, w.y
    v.act = ("ritual", w.uid)
    g.rng.random = lambda: 0.9999  # the ritual fails
    g.end_ritual(v, 1.0)
    assert w.flee is not None and w.side == fang.WILD
    for _ in range(int(12 * g.TICK)):
        g.step(1 / g.TICK)
    assert math.hypot(w.x - x0, w.y - y0) >= 15.0


def test_a_battered_wall_sends_a_hit_only_to_those_who_see_it():
    """Step 8 re-check: each bear / boar blow on a wall or gate is a "bhit" fx (the client shakes the wall ~0.1 s, art:
    a shake only). K1: it reaches the beast's owner, whoever sees the beast, or whoever has the wall in sight range
    now; a hero far off in the village gets nothing."""
    g, v, c = owned_setup("bear")
    h, v1 = unit(g, "h0"), unit(g, "v1")
    # step 5 scale: the wall stands at the herd ground farthest from both (was > 60 m off on the 640 m map); out of
    # every day sight of the hero (in the village) and the other vampire (at its nest)
    see = max(fang_maps.RADII["human_day_see"], fang_maps.RADII["vampire_day_see"])
    sx, sy = max(((hd["x"], hd["y"]) for hd in g.m["herds"]),
                 key=lambda p: min(math.hypot(p[0] - h.x, p[1] - h.y), math.hypot(p[0] - v1.x, p[1] - v1.y)))
    assert math.hypot(h.x - sx, h.y - sy) > see and math.hypot(v1.x - sx, v1.y - sy) > see
    at(g, c, sx, sy)
    sx, sy = c.x, c.y
    bid = g.add_building(sx - 1, sy + 1.2, sx + 1, sy + 2.2, 2.5)
    b = g.buildings[bid]
    b.hp = b.max = fv.HP["wall"]
    g.vknown.add(bid)
    g.step(0.0)
    g.command("v0", {"t": "attack", "u": c.uid})
    g.fx = []
    run(g, 2.5)
    hits = [e for e in g.fx if e["k"] == "bhit"]
    assert hits and all(e["b"] == bid and e["a"] == c.uid for e in hits)
    e = hits[0]
    assert g.fx_visible("v0", e)  # its own bear
    assert not g.fx_visible("h0", e) and not g.fx_visible("v1", e)  # nobody else sees that wall
    # the hero walks up from the village side: the wall is in its day sight range now
    d = math.hypot(h.x - sx, h.y - sy)
    k = (fang_maps.RADII["human_day_see"] - 5.0) / d
    at(g, h, sx + (h.x - sx) * k, sy + (h.y - sy) * k)
    g.step(0.0)
    assert g.fx_visible("h0", e)
    # RV1 (K2): what each receiver gets carries no attacker id (the room sends fx_strip's dict)
    for pid in ("h0", "v0"):
        assert g.fx_strip(pid, e) == {"k": "bhit", "b": bid}
    assert "a" in e  # ... it stays on the server for bhit_seen


def _against_rock(g, near):
    """A walkable cell with rock (not a building) 2-3 cells on its +x side, open ground on its -x side: fleeing from
    a threat on the -x side runs straight into the rock."""
    nav = g.nav
    built = set()
    for b in g.buildings.values():
        built.update(nav._cells_in_rect(b.x0, b.y0, b.x1, b.y1))
    cx, cy = near
    best = None
    for k in range(len(nav.walk)):
        j, i = divmod(k, nav.w)
        if not (3 <= i < nav.w - 3) or not nav.walk[k]:
            continue
        x, y = nav.center(k)
        d = math.hypot(x - cx, y - cy)
        if d > 60 or (best is not None and d >= best[0]):
            continue
        rock = j * nav.w + i + 2
        if not nav.walk[rock] and rock not in built and all(nav.walk[j * nav.w + i - s] for s in (1, 2, 3)):
            best = (d, x, y)
    return best[1:] if best else None


@pytest.mark.parametrize("cause", ["ritual", "struck"])
def test_a_wolf_fleeing_from_beside_an_outcrop_paths_round_it_and_ends_15_m_away(cause):
    """Step 8 re-check follow-up: a wild wolf's flee is pathed (round rocks and trees), never a straight line into the
    rock; it ends >= 15 m from where it stood, from beside the Hollow outcrop too."""
    g = game()
    clear_wild(g)
    noon(g)
    nest = g.m["nest_areas"][0]["spots"][0]
    spot = _against_rock(g, (nest["x"], nest["y"]))
    assert spot is not None
    x0, y0 = spot
    w = beast(g, "wolf", x0, y0)
    v = unit(g, "v0")
    at(g, v, x0 - 3.0, y0)  # the threat on the open side: straight away is the rock
    v.x, v.y = x0 - 3.0, y0
    g.step(0.0)
    if cause == "ritual":
        v.act = ("ritual", w.uid)
        g.rng.random = lambda: 0.9999  # the ritual fails
        g.end_ritual(v, 1.0)
    else:
        g.flee_from(w, v.x, v.y)
    assert w.flee is not None and math.hypot(w.flee[0] - x0, w.flee[1] - y0) >= fc.FLEE_MIN_M - 2.0
    at(g, v, *FAR)  # the vampire leaves (no fight)
    run(g, 25 * g._f(), until=lambda: w.flee is None)
    assert math.hypot(w.x - x0, w.y - y0) >= 15.0


def _wedge(g, near):
    """A boulder's cell outside its ellipse (free for _free, not nav-walkable: no path starts there), the one nearest
    `near` (the verify8 wolf's repro spot, found on the current map)."""
    best = None
    for k in g.nav.rock_cells:
        if g.nav.walk[k]:
            continue
        cx, cy = g.nav.center(k)
        for dx in (-0.75, -0.25, 0.25, 0.75):
            for dy in (-0.75, -0.25, 0.25, 0.75):
                x, y = cx + dx, cy + dy
                d = math.hypot(x - near[0], y - near[1])
                if g._free(x, y, fang.WILD) and (best is None or d < best[0]):
                    best = (d, x, y)
    assert best is not None
    return best[1:]


def test_a_wolf_wedged_on_a_rock_cell_snaps_off_it_and_flees_15_m(monkeypatch):
    """Final local check: verify8 at fast speed, the wild wolf ended day 1 at (214.5, 231.5) on the 640 m map, a boulder's cell outside
    its ellipse where no path starts, and a failed ritual left it there 45+ s. A flee now starts from the nearest
    walkable cell (a short hop), and the pathed run gets it >= 15 m away."""
    monkeypatch.setenv("FANG_DEV_SCENARIOS", "1")
    g = fang.Game({"scenario": "verify8", "speed": "fast"}, random.Random(1))
    g.add_bot(fang.HUMANS)
    g.add_bot(fang.VAMPIRES)
    g.begin()
    v = next(u for u in g._players() if u.kind == fang.VAMPIRE)
    w = min((c for c in g.units.values() if c.kind == fang.CREATURE and c.sub == "wolf" and c.side == fang.WILD),
            key=lambda c: math.hypot(c.x - v.nest[0], c.y - v.nest[1]))
    wx, wy = _wedge(g, v.nest[:2])
    w.x, w.y = wx, wy
    k = g.nav.cell_of(w.x, w.y)
    assert not g.nav.walk[k] and g._free(w.x, w.y, w.side)  # the repro spot: free for _free, no path starts here
    v.x, v.y = w.x - 3.0, w.y
    v.act = ("ritual", w.uid)
    g.rng.random = lambda: 0.9999  # the ritual fails
    g.end_ritual(v, 1.0)
    assert w.flee is not None
    assert g.nav.walk[g.nav.cell_of(w.x, w.y)] and math.hypot(w.x - wx, w.y - wy) <= 3.0  # the nearest cell
    v.x, v.y = v.nest[0], v.nest[1]
    for _ in range(int(25 * g._f() * g.TICK)):
        g.step(1 / g.TICK)
        if w.flee is None:
            break
    assert math.hypot(w.x - wx, w.y - wy) >= 15.0


@pytest.mark.parametrize("how", ["wander", "hunt"])
def test_a_creature_near_the_hollow_outcrop_never_lands_on_an_unwalkable_cell(how):
    """(a) a creature's every step (wander, hunt: straight steering, round rocks) ends on a nav-walkable cell."""
    g = game()
    clear_wild(g)
    noon(g)
    hollow = next(a for a in g.m["nest_areas"] if a["name"] == "Hollow")["spots"][0]
    spots = []
    for k in range(len(g.nav.walk)):
        if k in g.nav.rock_cells and not g.nav.walk[k]:
            x, y = g.nav.center(k)
            if math.hypot(x - hollow["x"], y - hollow["y"]) <= 25:
                spots.append((x, y))
    assert spots  # the outcrop's rock cells
    w = beast(g, "wolf", *g._walkable(*_wedge(g, (hollow["x"], hollow["y"]))))
    bad = 0
    for i in range(int(40 * g.TICK)):
        tx, ty = spots[(i // 10) % len(spots)]
        if how == "wander":
            w.goal = (tx, ty)
            g._creature_steer(w, (tx, ty), 0.2)
        else:
            g._creature_steer(w, (tx + 0.3, ty - 0.3), 0.5)  # chasing prey standing on the rock's edge
        g._move(w, 1 / g.TICK)
        if not g.nav.walk[g.nav.cell_of(w.x, w.y)]:
            bad += 1
    assert bad == 0
