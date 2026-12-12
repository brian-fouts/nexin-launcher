"""Chonk Sticks round 2 step 7: headshot (docs/arcade/chonk-sticks.md "Headshot brief"; tech C28-C30).
A chonk being dragged (cargo of a returning hook H1, owner O1) is hit by an outgoing hook H2 (owner O2). Order:
shield (enemy H2 blocked) > HEADSHOT (O2 is V's enemy) > SAVE (O2 ally, O1 enemy) > nothing (both allies)."""
import random

import pytest

from arcade.games import chonk as ch

DT = 1 / 30


def game(seed=3):
    g = ch.Game({}, random.Random(seed))
    for i in range(4):
        g.add_player("abcd"[i], "ABCD"[i])
    g.begin()
    for c in g.chonks.values():
        c.shield = 0.0
    return g


def teams(g):
    t0 = [c for c in g.chonks.values() if c.team == 0]
    t1 = [c for c in g.chonks.values() if c.team == 1]
    return t0, t1


def hook(o, x, y, vx=0.0, vy=1.0, back=False, cargo=None, hid=1):
    return {"id": hid, "o": o.pid, "x": x, "y": y, "vx": vx, "vy": vy, "out": 0.0, "range": o.hook_range,
            "sp": o.hook_speed, "r": o.hook_r, "back": back, "cargo": cargo, "bounced": False, "dbl": False}


def drag(g, o1, o2, v, others=()):
    """V mid-river being dragged down by O1 (H1); H2 from O2 flying straight up at V, so they meet in one tick
    whichever hook moves first."""
    v.x, v.y = ch.MID, 300.0
    o1.x, o1.y = ch.MID, 590.0
    o2.x, o2.y = ch.MID + 300, 500.0
    for i, c in enumerate(others):
        c.x, c.y = 40.0 + 30 * i, 580.0
    h1 = hook(o1, v.x, v.y, back=True, cargo=v.pid, hid=1)
    v.dragged_by = o1.pid
    h2 = hook(o2, v.x, v.y + v.r + 50, vy=-1.0, hid=2)
    g.hooks = [h1, h2]
    g.fx.clear()
    return h1, h2


def kinds(g):
    return [e["k"] for e in g.fx]


def carriers_ok(g):
    """C28: no chonk is the cargo of two hooks and dragged_by matches its carrier's owner."""
    for c in g.chonks.values():
        carry = [h for h in g.hooks if h["cargo"] == c.pid]
        assert len(carry) <= 1, c.pid
        assert c.dragged_by == (carry[0]["o"] if carry else None), c.pid


def test_classic_enemy_drags_teammate_hooks_is_headshot():
    g = game()
    (a, b), (c, d) = teams(g)
    h1, h2 = drag(g, a, b, c, others=(d,))
    g._hooks(DT)
    assert not c.alive and "headshot" in kinds(g)
    assert h1["cargo"] is None and h2["cargo"] is None and h2["back"]
    e = next(e for e in g.fx if e["k"] == "headshot")
    assert e["by"] == b.name and e["with"] == a.name and e["v"] == c.name
    assert set(e) <= {"k", "x", "y", "by", "v", "with", "x1", "y1", "x2", "y2"}  # positions + display names only (C30)
    for k in ("x", "y", "x1", "y1", "x2", "y2"):  # fx coordinates are rounded to 0.1 like every other fx
        if k in e:
            assert e[k] == round(e[k], 1)
    kill = next(e for e in g.fx if e["k"] == "kill")
    assert (kill["x"], kill["y"]) == (round(c.x, 1), round(c.y, 1))  # the death plays where V was
    carriers_ok(g)


def test_both_chains_reach_the_victim_for_a_tick():
    g = game()
    (a, b), (c, d) = teams(g)
    h1, h2 = drag(g, a, b, c, others=(d,))
    g.hooks = [h2, h1]  # H1 processed after the headshot this tick: it holds at the victim
    vx, vy = c.x, c.y
    g._hooks(DT)
    assert not c.alive
    assert ch.dist(h1["x"], h1["y"], vx, vy) < 1 and ch.dist(h2["x"], h2["y"], vx, vy) <= c.r + h2["r"] + 1
    g._hooks(DT)
    assert ch.dist(h1["x"], h1["y"], vx, vy) > 1  # then it flies home


def test_interrupted_save_ally_drags_enemy_hooks_is_headshot():
    g = game()
    (a, b), (c, d) = teams(g)
    h1, h2 = drag(g, d, a, c, others=(b,))  # V's ally D drags V home, enemy A hooks V
    g._hooks(DT)
    assert not c.alive and "headshot" in kinds(g)
    assert "with" not in next(e for e in g.fx if e["k"] == "headshot")
    assert h1["cargo"] is None and h2["cargo"] is None
    carriers_ok(g)


def test_enemy_drags_ally_hooks_is_save_enemy_hook_empty():
    g = game()
    (a, b), (c, d) = teams(g)
    h1, h2 = drag(g, a, d, c, others=(b,))
    hp = c.hp
    g._hooks(DT)
    assert c.alive and c.hp == hp and "save" in kinds(g) and "headshot" not in kinds(g)
    assert h1["cargo"] is None and h2["cargo"] == c.pid and c.dragged_by == d.pid
    carriers_ok(g)


def test_ally_drags_ally_hooks_is_nothing():
    g = ch.Game({}, random.Random(1))  # 3v3: V needs two allies (one drags, one hooks)
    for i in range(6):
        g.add_player("abcdef"[i], "ABCDEF"[i])
    g.begin()
    for x in g.chonks.values():
        x.shield = 0.0
    t0, t1 = teams(g)
    v, o1, o2 = t1
    h1, h2 = drag(g, o1, o2, v, others=t0)
    cd = o2.cd
    g._hooks(DT)
    assert v.alive and v.dragged_by == o1.pid and h1["cargo"] == v.pid
    assert h2["cargo"] is None and h2["back"] and o2.cd == cd
    assert not {"save", "headshot", "block"} & set(kinds(g))
    carriers_ok(g)


def test_shielded_victim_blocks_and_first_hook_keeps_dragging():
    g = game()
    (a, b), (c, d) = teams(g)
    h1, h2 = drag(g, d, a, c, others=(b,))  # ally D drags a shielded V; enemy A's hook arrives
    c.shield = 3.0
    g._hooks(DT)
    assert c.alive and "block" in kinds(g) and "headshot" not in kinds(g)
    assert h1["cargo"] == c.pid and c.dragged_by == d.pid and h2["cargo"] is None
    carriers_ok(g)


def test_headshot_ignores_health_and_armor_and_skips_bullseye():
    g = game()
    (a, b), (c, d) = teams(g)
    c.up["health"], c.up["armor"] = 20, 20
    c.hp = 180.0
    h1, h2 = drag(g, a, b, c, others=(d,))
    g._hooks(DT)
    assert not c.alive and "bullseye" not in kinds(g) and "hit" not in kinds(g)


def test_returning_hooks_hit_nothing():
    g = game()
    (a, b), (c, d) = teams(g)
    h1, h2 = drag(g, a, b, c, others=(d,))
    h2["back"] = True  # B's hook coming home through the dragged V
    h2["y"] = c.y + 40  # its way home passes through V
    b.x, b.y = ch.MID, 20.0
    g._hooks(DT)
    assert c.alive and h1["cargo"] == c.pid and h2["cargo"] is None
    assert not {"headshot", "save", "block"} & set(kinds(g))


def test_rewards_go_to_the_second_thrower_only():
    g = game()
    (a, b), (c, d) = teams(g)
    gold = {x.pid: x.gold for x in (a, b, c, d)}
    team_before = {x.pid: x.earned["team"] for x in (a, b)}
    bounty_a = a.earned["bounty"]
    h1, h2 = drag(g, a, b, c, others=(d,))
    g._hooks(DT)
    assert b.kills == 1 and b.level == 1 and b.headshots == 1 and g.score[b.team] == 1
    assert a.kills == 0 and a.level == 0 and a.headshots == 0 and a.earned["bounty"] == bounty_a
    assert b.gold - gold[b.pid] == pytest.approx(ch.TEAM_SHARE + ch.BOUNTY_BASE)
    assert a.gold - gold[a.pid] == pytest.approx(ch.TEAM_SHARE)  # the normal team share every teammate gets, nothing more
    assert a.earned["team"] - team_before[a.pid] == b.earned["team"] - team_before[b.pid]
    assert c.deaths == 1


def test_death_tip_names_the_counter():
    g = game()
    (a, b), (c, d) = teams(g)
    drag(g, a, b, c, others=(d,))
    g._hooks(DT)
    kill = next(e for e in g.fx if e["k"] == "kill")
    assert kill["tip"] == f"Headshot by {b.name}: Stay near a teammate who can save you."


def test_summary_and_matchlog_count_headshots():
    g = game()
    (a, b), (c, d) = teams(g)
    drag(g, a, b, c, others=(d,))
    g._hooks(DT)
    log = g.match_log()
    assert sorted(p["headshots"] for p in log["players"]) == [0, 0, 0, 1]
    assert all(isinstance(p["headshots"], int) and "name" not in p for p in log["players"])
    g.result = "Left bank won 1-0"
    s = g.summary()
    assert ["hs", "Headshots"] in s["cols"]
    assert sorted(r["hs"] for t in s["teams"] for r in t["players"]) == [0, 0, 0, 1]


def test_cargo_invariant_every_tick_in_a_bot_match():
    """C28 over a 5v5 bot match (seeded): after every tick one carrier per chonk, dragged_by = carrier's owner."""
    g = ch.Game({}, random.Random(7))
    for _ in range(10):
        g.add_bot()
    g.begin()
    for _ in range(round(90 / DT)):
        g.step(DT)
        carriers_ok(g)
        if g.result:
            break


# ---------------------------------------------------------------- bots (D4)
class Fixed(random.Random):
    def __init__(self, v):
        super().__init__(1)
        self.v = v

    def random(self):
        return self.v


def seen(*_a, **_k):
    return True


def bot_case(g, o1, v, c):
    """Bot c, off cooldown, with V dragged by O1 within c's range."""
    v.x, v.y = ch.MID, 300.0
    o1.x, o1.y = ch.MID - 400, 300.0
    c.x, c.y = ch.MID, 300.0 - 300
    c.cd = 0.0
    g.hooks = [hook(o1, v.x, v.y, back=True, cargo=v.pid)]
    v.dragged_by = o1.pid


@pytest.mark.parametrize("roll,throws", [(ch.BOT_HEADSHOT - 1e-6, True), (ch.BOT_HEADSHOT + 1e-6, False)])
def test_bot_headshot_chance(roll, throws):
    g = game()
    (a, b), (c, d) = teams(g)
    bot_case(g, a, c, b)  # teammate A drags enemy C; B may headshot
    assert [(t[0], t[2]) for t in g.bot_second_targets(b, seen)] == [(c, ch.BOT_HEADSHOT)]
    g.rng = Fixed(roll)
    b.want_hook = False
    assert g._bot_second_hook(b, seen) is throws and b.want_hook is throws
    if throws:  # leads along the drag: aim point is ahead of V toward A
        assert b.ax < c.x + 45


@pytest.mark.parametrize("roll,throws", [(ch.BOT_SAVE - 1e-6, True), (ch.BOT_SAVE + 1e-6, False)])
def test_bot_save_chance(roll, throws):
    g = game()
    (a, b), (c, d) = teams(g)
    bot_case(g, c, a, b)  # enemy C drags B's ally A; B may save
    assert [(t[0], t[2]) for t in g.bot_second_targets(b, seen)] == [(a, ch.BOT_SAVE)]
    g.rng = Fixed(roll)
    assert g._bot_second_hook(b, seen) is throws


def test_bot_never_targets_shielded_ally_dragged_out_of_range_or_on_cooldown():
    g = game()
    (a, b), (c, d) = teams(g)
    bot_case(g, d, c, b)  # enemy C dragged by its ally D, shielded
    c.shield = 2.0
    assert g.bot_second_targets(b, seen) == []
    c.shield = 0.0
    bot_case(g, d, a, b)  # B's ally A dragged by enemy D: save target
    assert [t[0] for t in g.bot_second_targets(b, seen)] == [a]
    g.hooks[0]["o"] = b.pid  # A dragged by ally B: never a target for anyone on A's team
    assert g.bot_second_targets(a, seen) == []
    bot_case(g, a, c, b)
    b.cd = 1.0
    assert g.bot_second_targets(b, seen) == []
    b.cd = 0.0
    c.x = b.x + b.hook_range + 50
    c.y = b.y
    assert g.bot_second_targets(b, seen) == []
    c.x, c.y = ch.MID, 300.0
    assert g.bot_second_targets(b, lambda *a, **k: False) == []  # a hidden enemy is no target


def test_bot_headshot_share_formula_at_5v5():
    """The brief's bullet-list formula on the constants: bot headshot share of kills <= 15% at 5v5."""
    drag_ticks = 8
    p_try = 1 - (1 - ch.BOT_HEADSHOT) ** drag_ticks
    aim = 0.5
    eligible = 4 * 0.16 * 0.7
    h = p_try * aim * eligible
    share = h / (h + 0.47)
    assert p_try == pytest.approx(0.28, abs=0.01)
    assert h == pytest.approx(0.063, abs=0.002)
    assert share <= 0.15
