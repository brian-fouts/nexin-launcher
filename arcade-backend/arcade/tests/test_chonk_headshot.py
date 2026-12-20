"""Chonk Sticks round 2 step 7: headshot (docs/arcade/chonk-sticks.md "Headshot brief"; tech C28-C30).
A chonk being dragged (cargo of a returning hook H1, owner O1) is hit by an outgoing hook H2 (owner O2). Order:
shield (enemy H2 blocked) > HEADSHOT (O2 is V's enemy) > DENY (O2 ally, O1 enemy; feedback c895240d, was a SAVE) >
nothing (both allies)."""
import random

import pytest

from arcade.games import chonk as ch
from arcade.tests.chonk_checks import carriers_ok

DT = 1 / 30


# a vertical lane in the river clear of the fountain (inventory step 4: hooks bounce off it at MID)
LANE = ch.MID + 150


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
    v.x, v.y = LANE, 300.0
    o1.x, o1.y = LANE, 590.0
    o2.x, o2.y = LANE + 300, 500.0
    for i, c in enumerate(others):
        c.x, c.y = 40.0 + 30 * i, 580.0
    h1 = hook(o1, v.x, v.y, back=True, cargo=v.pid, hid=1)
    v.dragged_by = o1.pid
    h2 = hook(o2, v.x, v.y + v.r + o2.hook_r + 12, vy=-1.0, hid=2)  # 12 u: inside one tick at any hook speed
    g.hooks = [h1, h2]
    g.fx.clear()
    return h1, h2


def kinds(g):
    return [e["k"] for e in g.fx]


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


def test_enemy_drags_ally_hooks_is_deny_both_hooks_empty():
    """Feedback c895240d (owner: "if you hook an ally that is on an enemy hook, it is treated like a headshot where they
    die immediately. it says Denied! and it doesn't count as a kill for either team"): always, whatever V's HP and
    however long ago an enemy hit them (no may_deny gate)."""
    g = game()
    (a, b), (c, d) = teams(g)
    h1, h2 = drag(g, a, d, c, others=(b,))
    c.up["health"], c.hp, c.harm_t = 20, 500.0, -99.0  # full HP, no recent enemy damage: may_deny would say no
    gold, kills, score = {x.pid: x.gold for x in g.chonks.values()}, {x.pid: x.kills for x in g.chonks.values()}, list(g.score)
    levels = {x.pid: x.level for x in g.chonks.values() if x is not c}
    g._hooks(DT)
    assert not c.alive and "save" not in kinds(g) and "headshot" not in kinds(g)
    kill = [e for e in g.fx if e["k"] == "kill"]
    assert len(kill) == 1 and kill[0]["how"] == "deny" and kill[0]["tk"] == 1 and kill[0]["by"] == d.name
    assert (kill[0]["x"], kill[0]["y"]) == (round(c.x, 1), round(c.y, 1))  # the effect plays where the victim was
    assert kill[0]["tip"] == f"Denied by {d.name}: their hook hit you on an enemy's hook, so nobody scores."
    assert not {"share", "bounty"} & set(kill[0])
    assert h1["cargo"] is None and h2["cargo"] is None and h2["back"] and c.dragged_by is None
    assert {x.pid: x.gold for x in g.chonks.values()} == gold and {x.pid: x.kills for x in g.chonks.values()} == kills
    assert g.score == score and {x.pid: x.level for x in g.chonks.values() if x is not c} == levels
    carriers_ok(g)


def test_deny_holds_the_enemy_chain_at_the_victim_for_a_tick():
    g = game()
    (a, b), (c, d) = teams(g)
    h1, h2 = drag(g, a, d, c, others=(b,))
    g.hooks = [h2, h1]  # H1 moves after the deny this tick: it holds at the victim, then flies home empty
    vx, vy = c.x, c.y
    g._hooks(DT)
    assert not c.alive and ch.dist(h1["x"], h1["y"], vx, vy) < 1
    g._hooks(DT)
    assert ch.dist(h1["x"], h1["y"], vx, vy) > 1 and h1["cargo"] is None


def game3(seed=1):
    g = ch.Game({}, random.Random(seed))  # 3v3: V needs two allies (one drags, one throws)
    for i in range(6):
        g.add_player("abcdef"[i], "ABCDEF"[i])
    g.begin()
    for x in g.chonks.values():
        x.shield = 0.0
    return g


def test_ally_hook_passes_through_an_ally_dragged_ally_and_hits_the_enemy_behind():
    g = game3()
    t0, t1 = teams(g)
    v, o1, o2 = t1
    h1, h2 = drag(g, o1, o2, v, others=t0)
    e = t0[0]
    e.x, e.y = LANE, 170.0  # straight behind V on H2's way up
    for _ in range(20):
        g._hooks(DT)
        carriers_ok(g)
        if h2["back"]:
            break
    assert h2["back"] and (h2["cargo"] == e.pid or not e.alive or "hit" in kinds(g))
    assert h2["cargo"] != v.pid and v.dragged_by in (o1.pid, None)
    assert not {"save", "headshot", "block"} & set(kinds(g))


def test_ally_hook_through_an_ally_dragged_ally_reaches_full_range():
    g = game3()
    t0, t1 = teams(g)
    v, o1, o2 = t1
    x0, x1 = LANE - 420, LANE - 420 + o2.hook_range + 20
    y = next(y for y in range(40, ch.H - 40, 10)
             if not any(ch.seg_hits_rect(x0, y - 40, x1, y - 40, r) or ch.seg_hits_rect(x0, y + 40, x1, y + 40, r)
                        or ch.seg_hits_rect(x0, y, x1, y, r) for r in ch.ROCKS))
    o1.x, o1.y = LANE - 650, float(y)
    o2.x, o2.y = LANE - 450, float(y)
    v.x, v.y = LANE - 200, float(y)
    for i, c in enumerate(t0):
        c.x, c.y = 40.0 + 30 * i, 20.0 if y > 100 else ch.H - 20.0
    h1 = hook(o1, v.x, v.y, back=True, cargo=v.pid, hid=1)
    v.dragged_by = o1.pid
    h2 = hook(o2, x0, float(y), vx=1.0, vy=0.0, hid=2)
    g.hooks = [h1, h2]
    g.fx.clear()
    for _ in range(60):
        g._hooks(DT)
        carriers_ok(g)
        if h2["back"]:
            break
    assert h2["back"] and h2["cargo"] is None and h2["out"] >= h2["range"] - 1e-6
    assert not {"save", "headshot", "block", "thunk", "boing"} & set(kinds(g))


def test_an_ally_dragged_by_an_enemy_still_catches_my_hook():
    test_enemy_drags_ally_hooks_is_deny_both_hooks_empty()


def test_shielded_victim_blocks_and_first_hook_keeps_dragging():
    g = game()
    (a, b), (c, d) = teams(g)
    h1, h2 = drag(g, d, a, c, others=(b,))  # ally D drags a shielded V; enemy A's hook arrives
    c.shield = 3.0
    g._hooks(DT)
    assert c.alive and "block" in kinds(g) and "headshot" not in kinds(g)
    assert h1["cargo"] == c.pid and c.dragged_by == d.pid and h2["cargo"] is None
    carriers_ok(g)


def test_headshot_ignores_health_and_armor():
    g = game()
    (a, b), (c, d) = teams(g)
    c.up["health"], c.up["armor"] = 20, 20
    c.hp = 180.0
    h1, h2 = drag(g, a, b, c, others=(d,))
    g._hooks(DT)
    assert not c.alive and "hit" not in kinds(g)


def test_returning_hooks_hit_nothing():
    g = game()
    (a, b), (c, d) = teams(g)
    h1, h2 = drag(g, a, b, c, others=(d,))
    h2["back"] = True  # B's hook coming home through the dragged V
    h2["y"] = c.y + 40  # its way home passes through V
    b.x, b.y = LANE, 20.0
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
    assert kill["tip"] == f"Headshot by {b.name}: a second hook on a dragged chonk kills outright: a Wall across the chain ends the drag."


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
    """Bot c, off cooldown, with V dragged up toward O1, within c's range and catchable (drag_intercept)."""
    v.x, v.y = LANE, 400.0
    o1.x, o1.y = LANE, 20.0
    c.x, c.y = LANE + 200, 100.0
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
    if throws:  # leads along the drag: aim point is ahead of V toward A (up), wobble at most 45
        assert b.ay < c.y - 100 + 45


def test_bot_never_aims_a_second_hook_at_an_ally_on_an_enemy_hook():
    """Feedback c895240d: a second hook on an ally an enemy drags denies them, so bots never throw one on purpose."""
    g = game()
    (a, b), (c, d) = teams(g)
    bot_case(g, c, a, b)  # enemy C drags B's ally A
    assert g.bot_second_targets(b, seen) == []
    g.rng = Fixed(0.0)
    assert g._bot_second_hook(b, seen) is False and not b.want_hook


def test_bot_never_targets_shielded_ally_dragged_out_of_range_or_on_cooldown():
    g = game()
    (a, b), (c, d) = teams(g)
    bot_case(g, d, c, b)  # enemy C dragged by its ally D, shielded
    c.shield = 2.0
    assert g.bot_second_targets(b, seen) == []
    c.shield = 0.0
    bot_case(g, d, a, b)  # B's ally A dragged by enemy D: no target (c895240d: it would be a deny)
    assert g.bot_second_targets(b, seen) == []
    g.hooks[0]["o"] = b.pid  # A dragged by ally B: never a target for anyone on A's team
    assert g.bot_second_targets(a, seen) == []
    bot_case(g, a, c, b)
    b.cd = 1.0
    assert g.bot_second_targets(b, seen) == []
    b.cd = 0.0
    c.x = b.x + b.hook_range + 50
    c.y = b.y
    assert g.bot_second_targets(b, seen) == []
    c.x, c.y = LANE, 300.0
    assert g.bot_second_targets(b, lambda *a, **k: False) == []  # a hidden enemy is no target


def test_bot_headshot_share_formula_at_5v5():
    """The revised brief's formula on the constants (hook speed 1230, DRAG_SPEED 0.7): about half of a drag's ticks
    pass the intercept test; bot headshot share of kills <= 15% at 5v5, saves 3-8% of enemy drags. Calibrated at
    hook speed 1230; since the speed and length brief the per-tick chance scales by 0.9 / the drag's seconds
    (ch.bot_drag_chance), which keeps the tries per drag, and so this share, at any speed (test_chonk_hook_length.py)."""
    drag_s = [d / (1230 * ch.DRAG_SPEED) for d in (650, 938)]
    assert drag_s == pytest.approx([0.75, 1.09], abs=0.01)
    usable = int(sum(drag_s) / 2 * 30 / 2)
    assert usable == 13
    hit, eligible = 0.6, 0.42
    h_brief = (1 - (1 - 0.02) ** usable) * hit * eligible  # the brief's 0.02 before calibration: 11%
    assert h_brief == pytest.approx(0.058, abs=0.003)
    assert ch.BOT_HEADSHOT == round(0.02 * 11 / 17.29, 3)  # scaled once by target / measured (calibration pass)
    h = (1 - (1 - ch.BOT_HEADSHOT) ** usable) * hit * eligible
    share = h / (h + 0.47)
    assert share <= 0.15
    saved = (1 - (1 - ch.BOT_SAVE) ** usable) * hit * eligible * 0.5  # geometry: g / D < (1 - k) / k half the time
    assert 0.03 <= saved <= 0.08


def test_drags_return_at_drag_speed_empty_hooks_at_full_speed():
    g = game()
    (a, b), (c, d) = teams(g)
    a.x, a.y = LANE - 500, 300.0
    c.x, c.y = LANE, 300.0
    b.x, b.y = LANE + 400, 100.0
    d.x, d.y = 40.0, 580.0
    full = hook(a, LANE - 200, 500.0, back=True, hid=1)
    full["y"] = 300.0
    dragging = hook(b, c.x, c.y, back=True, cargo=c.pid, hid=2)
    c.dragged_by = b.pid
    g.hooks = [full, dragging]
    x0, y0 = full["x"], dragging["y"]
    g._hooks(DT)
    assert x0 - full["x"] == pytest.approx(a.hook_speed * DT)
    moved = ch.dist(c.x, c.y, LANE, 300.0)
    assert moved == pytest.approx(b.hook_speed * ch.DRAG_SPEED * DT) and ch.DRAG_SPEED == 0.7


# ---------------------------------------------------------------- headshot tuning brief (items 2 and 5)
def test_kill_event_carries_how_and_the_assist():
    g = game()
    (a, b), (c, d) = teams(g)
    drag(g, a, b, c, others=(d,))
    g._hooks(DT)
    kill = next(e for e in g.fx if e["k"] == "kill")
    assert kill["how"] == "headshot" and kill["kid"] == b.pid and kill["aid"] == a.pid


def test_interrupted_save_headshot_has_no_assist():
    g = game()
    (a, b), (c, d) = teams(g)
    drag(g, d, a, c, others=(b,))
    g._hooks(DT)
    kill = next(e for e in g.fx if e["k"] == "kill")
    assert kill["how"] == "headshot" and "aid" not in kill


def test_chomp_kill_how():
    g = game()
    (a, b), (c, d) = teams(g)
    c.hp = 1.0
    g._damage(a, c, ch.CHOMP_DMG, how="chomp")
    kill = next(e for e in g.fx if e["k"] == "kill")
    assert kill["how"] == "chomp" and "aid" not in kill


def test_drag_intercept_solves_the_meeting_point():
    """|P + V t - S| = u t: the aim point is where the victim is at t and the bot's hook gets there at t."""
    g = game()
    (a, b), (c, d) = teams(g)
    bot_case(g, a, c, b)
    x, y, t = g.drag_intercept(b, g.hooks[0])
    sp = g.hooks[0]["sp"] * ch.DRAG_SPEED
    assert (x, y) == pytest.approx((c.x, c.y - sp * t))  # dragged straight up toward A
    assert ch.dist(b.x, b.y, x, y) == pytest.approx(b.hook_speed * t)
    assert 0 < t < (ch.dist(c.x, c.y, a.x, a.y) - a.r) / sp - DT


def test_drag_intercept_none_when_the_drag_ends_first_or_recedes():
    g = game()
    (a, b), (c, d) = teams(g)
    bot_case(g, a, c, b)
    c.y = a.y + a.r + 10  # about to land: no time left
    g.hooks[0]["y"] = c.y
    assert g.drag_intercept(b, g.hooks[0]) is None
    bot_case(g, a, c, b)
    b.x, b.y = LANE, 590.0  # straight behind V, which recedes at hook speed: never caught
    assert g.drag_intercept(b, g.hooks[0]) is None
    g.rng = Fixed(0.0)
    b.want_hook = False
    assert g._bot_second_hook(b, seen) is False and not b.want_hook
