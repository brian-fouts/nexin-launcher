"""Chonk Sticks feedback 2026-12-17 step 4 (docs/feedback-2026-12-17.md D2, D3, D8; tech K1, K2, K3).
D2: a dragged chonk throws when its hook is ready, from where it is dragged; a one-time HUD log line says so.
K1: its hook hitting its own dragger is a normal hit, no second drag; drags never form a cycle.
D3/K2: one kill-credit function; a team-kill is the victim's death only; an enemy dragged by your teammate and
headshot by you is a full kill; sum of kills = enemy deaths.
D8: river snacks float one way with the current at 45 u/s, through everything, gone past the edge; one every 8 s,
at most 2 on the river."""
import math
import random

import pytest

from arcade.games import chonk as ch

DT = 1 / 30
LANE = ch.MID + 150  # a vertical lane in the river clear of the fountain


def game(seed=3, n=4):
    g = ch.Game({}, random.Random(seed))
    for i in range(n):
        g.add_player("abcdef"[i], "ABCDEF"[i])
    g.begin()
    for c in g.chonks.values():
        c.shield = 0.0
    g.snack, g.snack_timer = None, 1e9
    return g


def teams(g):
    return ([c for c in g.chonks.values() if c.team == 0], [c for c in g.chonks.values() if c.team == 1])


def hook(o, x, y, vx=0.0, vy=1.0, back=False, cargo=None, hid=1):
    return {"id": hid, "o": o.pid, "x": x, "y": y, "vx": vx, "vy": vy, "out": 0.0, "range": o.hook_range,
            "sp": o.hook_speed, "r": o.hook_r, "back": back, "cargo": cargo, "bounced": False, "dbl": False}


def carriers_ok(g):
    """C28: no chonk is the cargo of two hooks and dragged_by matches its carrier's owner; K1: no drag cycle."""
    for c in g.chonks.values():
        carry = [h for h in g.hooks if h["cargo"] == c.pid]
        assert len(carry) <= 1, c.pid
        assert c.dragged_by == (carry[0]["o"] if carry else None), c.pid
        assert c.pid not in g.draggers(c), c.pid


def kinds(g):
    return [e["k"] for e in g.fx]


def dragged_with_hook_at_dragger(g, dragger, v, lateral=20.0):
    """V mid-river being dragged down by DRAGGER (H1); V's own hook H2 flies straight down at the dragger, `lateral` u
    off its centre, close enough to meet it this tick."""
    v.x, v.y = LANE, 300.0
    dragger.x, dragger.y = LANE, 590.0
    h1 = hook(dragger, v.x, v.y, back=True, cargo=v.pid, hid=1)
    v.dragged_by = dragger.pid
    h2 = hook(v, LANE + lateral, dragger.y - dragger.r - v.hook_r - 12, vy=1.0, hid=2)
    g.hooks = [h1, h2]
    g.fx.clear()
    return h1, h2


# ================================================================== D2: throw while dragged
def test_a_dragged_chonk_throws_from_where_it_is_dragged():
    g = game()
    (a, _), (c, _) = teams(g)
    a.x, a.y = LANE, 590.0
    c.x, c.y = LANE, 300.0
    g.hooks = [hook(a, c.x, c.y, back=True, cargo=c.pid)]
    c.dragged_by = a.pid
    c.cd, c.want_hook, c.ax, c.ay = 0.0, True, ch.W - 10, 100.0
    x0, y0 = c.x, c.y
    g.step(DT)
    mine = [h for h in g.hooks if h["o"] == c.pid]
    assert len(mine) == 1 and mine[0]["path"][0] == (x0, y0)
    assert c.cd > 0 and c.dragged_by == a.pid  # still dragged: the drag ends when it lands, as today


def test_a_dragged_chonk_on_cooldown_does_not_throw():
    g = game()
    (a, _), (c, _) = teams(g)
    a.x, a.y, c.x, c.y = LANE, 590.0, LANE, 300.0
    g.hooks = [hook(a, c.x, c.y, back=True, cargo=c.pid)]
    c.dragged_by = a.pid
    c.cd, c.want_hook = 1.0, True
    g.step(DT)
    assert not [h for h in g.hooks if h["o"] == c.pid]


# ================================================================== K1: own dragger, chains
def test_hook_on_own_dragger_is_a_normal_hit_no_second_drag():
    g = game()
    (a, _), (c, _) = teams(g)
    h1, h2 = dragged_with_hook_at_dragger(g, a, c)
    hp = a.hp
    g._hooks(DT)
    assert a.alive and a.hp == pytest.approx(hp - g.hit_damage(ch.HOOK_DMG, c, a))
    assert "hit" in kinds(g) and "bullseye" not in kinds(g)
    assert a.dragged_by is None and h2["cargo"] is None and h2["back"]
    assert h1["cargo"] == c.pid and c.dragged_by == a.pid  # the first drag goes on
    carriers_ok(g)


def test_bullseye_on_own_dragger_kills_it_and_drops_me():
    g = game()
    (a, _), (c, _) = teams(g)
    h1, h2 = dragged_with_hook_at_dragger(g, a, c, lateral=0.0)
    g._hooks(DT)
    assert not a.alive and "bullseye" in kinds(g)
    assert c.kills == 1 and g.score[c.team] == 1
    g._hooks(DT)  # the dead dragger's hook lets go
    assert c.dragged_by is None and not any(h["cargo"] == c.pid for h in g.hooks)
    carriers_ok(g)


def test_hook_flies_through_a_teammate_rescuing_me():
    g = game()
    (_, _), (c, d) = teams(g)
    h1, h2 = dragged_with_hook_at_dragger(g, d, c)  # D (my teammate) drags me home; my hook flies at D
    hp = d.hp
    g._hooks(DT)
    assert d.hp == hp and d.dragged_by is None and h2["cargo"] is None and not h2["back"]
    carriers_ok(g)


def test_three_chonk_chain_a_drags_b_b_hooks_c():
    g = game(n=6)
    (a, c, e), (b, _, _) = teams(g)
    a.x, a.y = LANE, 590.0
    b.x, b.y = LANE, 300.0
    c.x, c.y = LANE - 300, 300.0
    e.x, e.y = 40.0, 40.0
    g.hooks = [hook(a, b.x, b.y, back=True, cargo=b.pid, hid=1),
               hook(b, c.x + c.r + b.hook_r + 6, c.y + 20, vx=-1.0, vy=0.0, hid=2)]  # 20 u off centre: no bullseye
    b.dragged_by = a.pid
    g._hooks(DT)
    assert c.dragged_by == b.pid and b.dragged_by == a.pid
    assert g.draggers(c) == {b.pid, a.pid}
    carriers_ok(g)
    # C (dragged by B, dragged by A) throws back up the chain: at B, its own dragger = a normal hit, no drag
    hp = b.hp
    g.hooks.append(hook(c, c.x, c.y, vx=(b.x - c.x), vy=(b.y - c.y), hid=3))
    h3 = g.hooks[-1]
    m = math.hypot(h3["vx"], h3["vy"])
    h3["vx"], h3["vy"] = h3["vx"] / m, h3["vy"] / m
    for _ in range(round(12 / DT)):
        g._hooks(DT)
        carriers_ok(g)
        for x in g.chonks.values():
            assert math.isfinite(x.x) and math.isfinite(x.y)
        if not g.hooks:
            break
    assert b.hp < hp or not b.alive
    assert not g.hooks  # every drag lands: the chain ends


def test_draggers_walks_the_chain():
    g = game(n=6)
    (a, c, _), (b, d, _) = teams(g)
    b.dragged_by, c.dragged_by, d.dragged_by = a.pid, b.pid, c.pid
    assert g.draggers(d) == {a.pid, b.pid, c.pid} and g.draggers(a) == set()


def test_backhook_never_catches_my_own_dragger():
    g = game()
    (a, _), (c, _) = teams(g)
    a.x, a.y, c.x, c.y = LANE, 590.0, LANE, 300.0
    c.dragged_by = a.pid
    assert g._backhook_hit(hook(c, LANE, 500.0), c, LANE, 500.0, LANE, 600.0) is None


# ================================================================== K2 / D3: kill credit
def test_team_kill_is_a_death_only():
    """Repro (D3): no hook, chomp, headshot, mine or Arm path in chonk.py deals damage to a teammate today (a teammate's
    hook on a teammate rescues, saves or flies through: test_chonk_headshot.py); the one credit function still decides
    any team-kill (a future path, e.g. a stray Bloodletter): death + feed line, no kill, score or gold."""
    g = game()
    (a, b), (c, _) = teams(g)
    gold = {x.pid: x.gold for x in g.chonks.values()}
    g.fx.clear()
    g._damage(b, a, 0, how="headshot")
    assert not a.alive and a.deaths == 1 and a.team_killed == 1
    assert b.kills == 0 and b.level == 0 and g.score == [0, 0]
    assert all(x.gold == gold[x.pid] for x in g.chonks.values())
    kill = next(e for e in g.fx if e["k"] == "kill")
    assert kill["tk"] == 1 and kill["by"] == b.name and kill["v"] == a.name
    assert not {"tm", "share", "bounty", "cb"} & set(kill)  # no gold popups
    assert all(g.fx_visible(p, kill) for p in g.chonks)  # in everyone's feed


def test_headshot_on_an_enemy_dragged_by_my_teammate_is_a_full_kill():
    g = game()
    (a, b), (c, d) = teams(g)
    c.x, c.y = LANE, 300.0
    a.x, a.y = LANE, 590.0
    b.x, b.y = LANE + 300, 500.0
    d.x, d.y = 40.0, 580.0
    h1 = hook(a, c.x, c.y, back=True, cargo=c.pid, hid=1)
    c.dragged_by = a.pid
    h2 = hook(b, c.x, c.y + c.r + b.hook_r + 12, vy=-1.0, hid=2)
    g.hooks = [h1, h2]
    g.fx.clear()
    gold_b = b.gold
    g._hooks(DT)
    assert not c.alive and c.deaths == 1
    assert b.kills == 1 and b.headshots == 1 and g.score[b.team] == 1 and b.gold > gold_b
    ks = [e["k"] for e in g.fx]
    assert "headshot" in ks and "kill" in ks
    kill = next(e for e in g.fx if e["k"] == "kill")
    assert kill["kid"] == b.pid and kill.get("aid") == a.pid and "tk" not in kill and kill["bounty"] > 0
    g.result = "Left bank won 1-0"
    row = next(r for t in g.summary()["teams"] for r in t["players"] if r["n"] == b.name)
    assert row["k"] == 1 and row["hs"] == 1


@pytest.mark.parametrize("how", ["hook", "far", "bullseye", "chomp", "headshot", "mine", "arm"])
def test_every_path_credits_once(how):
    g = game()
    (a, _), (c, _) = teams(g)
    c.hp = 1.0
    g.fx.clear()
    g._damage(a, c, 0 if how in ("bullseye", "headshot") else 50, how=how)
    assert not c.alive and c.deaths == 1 and a.kills == 1 and g.score[a.team] == 1 and g.score[c.team] == 0
    assert [e["k"] for e in g.fx].count("kill") == 1
    g._damage(a, c, 50, how=how)  # a dead chonk can't die twice
    assert c.deaths == 1 and a.kills == 1


# ================================================================== K3: bullseye in every feed
def test_bullseye_reaches_every_clients_feed():
    g = game()
    (a, b), (c, d) = teams(g)
    a.x, a.y = 60.0, 300.0
    c.x, c.y = ch.W - 60.0, 300.0  # deep in the left team's fog
    b.x, b.y, d.x, d.y = 60.0, 60.0, ch.W - 60.0, 60.0
    h = hook(c, a.x + a.r + c.hook_r + 6, a.y, vx=-1.0, vy=0.0)
    g.hooks = [h]
    g.fx.clear()
    g._hooks(DT)
    be = next(e for e in g.fx if e["k"] == "bullseye")
    for pid in list(g.chonks) + [None]:
        assert g.fx_visible(pid, be)
        s = g.fx_strip(pid, be)
        assert s["by"] == c.name and s["v"] == a.name
    b.level = d.level = 0
    assert ch.BULLSEYE == 7 and g.bullseye_window(d, b) / (b.r + d.hook_r) == pytest.approx(7 / 40)  # 17.5% at chonk 0


# ================================================================== D2 [GD6]: the one-time HUD log line
def test_hook_tip_once_when_dragged_by_an_enemy_with_hook_ready():
    g = game()
    (a, _), (c, _) = teams(g)
    a.x, a.y, c.x, c.y = LANE, 590.0, LANE, 300.0
    g.hooks = [hook(a, c.x, c.y, back=True, cargo=c.pid)]
    c.dragged_by, c.cd = a.pid, 0.0
    g.fx.clear()
    g._hook_tips()
    tips = [e for e in g.fx if e["k"] == "hooktip"]
    assert tips == [{"k": "hooktip", "to": c.pid, "text": "Hooked? Your hook still works: throw it!"}]
    g.fx.clear()
    g._hook_tips()
    assert not [e for e in g.fx if e["k"] == "hooktip"]  # once a match


def test_no_hook_tip_on_cooldown_for_rescues_or_bots():
    g = game()
    (a, b), (c, d) = teams(g)
    c.dragged_by, c.cd = a.pid, 2.0  # hook not ready
    d.dragged_by = c.pid  # a teammate's rescue
    g.fx.clear()
    g._hook_tips()
    assert not [e for e in g.fx if e["k"] == "hooktip"]
    g2 = ch.Game({}, random.Random(1))
    g2.add_bot()
    g2.add_bot()
    g2.begin()
    x, y = list(g2.chonks.values())
    y.dragged_by, y.cd = x.pid, 0.0
    g2.fx.clear()
    g2._hook_tips()
    assert not [e for e in g2.fx if e["k"] == "hooktip"]


# ================================================================== D8: river snacks
def test_snacks_float_one_way_through_everything_and_leave():
    g = game()
    g.snack_timer = ch.SNACK_FIRST
    g.snacks = []
    g.snack_timer = 0.0
    g._snack(DT)
    s = g.snack
    assert s is not None and s["y"] == -ch.SNACK_R and s["x"] == ch.MID
    ys = [s["y"]]
    g.snack_timer = 1e9
    while g.snacks:
        g._snack(DT)
        if g.snacks:
            ys.append(g.snack["y"])
            assert g.snack["x"] == ch.MID  # straight down the river, through the fountain
    assert all(b - a == pytest.approx(ch.SNACK_SPEED * DT) for a, b in zip(ys, ys[1:]))  # never turns back
    assert ys[-1] <= ch.H + ch.SNACK_R < ys[-1] + ch.SNACK_SPEED * DT
    assert len(ys) * DT == pytest.approx((ch.H + 2 * ch.SNACK_R) / ch.SNACK_SPEED, abs=2 * DT)  # 14.4 s on the map


def test_snack_cadence_first_at_10_then_every_8_max_2():
    g = ch.Game({}, random.Random(5))
    assert g.snack_timer == ch.SNACK_FIRST == 10.0
    spawns, most = [], 0
    for i in range(round(60 / DT)):
        n = len(g.snacks)
        g._snack(DT)
        if len(g.snacks) > n:
            spawns.append((i + 1) * DT)
        most = max(most, len(g.snacks))
    assert spawns[0] == pytest.approx(10.0, abs=DT)
    assert all(b - a == pytest.approx(ch.SNACK_EVERY, abs=DT) for a, b in zip(spawns, spawns[1:]))
    assert most == ch.SNACK_MAX == 2


def test_a_due_snack_waits_for_a_free_slot():
    g = ch.Game({}, random.Random(5))
    g.snacks = [{"x": ch.MID, "y": 100.0, "kind": "heal"}, {"x": ch.MID, "y": 200.0, "kind": "heal"}]
    g.snack_timer = 0.0
    g._snack(DT)
    assert len(g.snacks) == 2
    g.snacks.pop()
    g._snack(DT)
    assert len(g.snacks) == 2 and g.snacks[-1]["y"] == -ch.SNACK_R


def test_a_hook_takes_the_first_snack_on_its_way_and_view_lists_both():
    g = game()
    (a, _), _ = teams(g)
    a.x, a.y = ch.RIVER_L - a.r - 1, 150.0
    near = {"x": ch.MID - 60, "y": 150.0, "kind": "heal"}
    far = {"x": ch.MID + 60, "y": 150.0, "kind": "speed"}
    g.snacks = [far, near]
    v = g.view(a.pid)
    assert v["snack"]["k"] == "speed" and [q["k"] for q in v["snacks"]] == ["speed", "heal"]
    h = hook(a, a.x + a.r, a.y, vx=1.0, vy=0.0)
    g.hooks = [h]
    for _ in range(30):
        g._hooks(DT)
        if h["cargo"] is not None:
            break
    assert h["cargo"] is near and g.snacks == [far]
    assert "snacks" not in g.view(a.pid)  # one snack: the `snack` key alone


# ================================================================== the soak (K1)
def test_5v5_bot_soak_2000_ticks_with_throws_while_dragged():
    g = ch.Game({}, random.Random(11))
    for _ in range(10):
        g.add_bot()
    g.begin()
    g.limit = 999
    dragged_throws = []
    throw = g._throw

    def counting(c):
        if c.dragged_by is not None:
            dragged_throws.append(c.pid)
        throw(c)
    g._throw = counting
    tk = 0
    for _ in range(2000):
        g.step(DT)
        tk += sum(1 for e in g.fx if e["k"] == "kill" and e.get("tk"))
        g.fx.clear()
        carriers_ok(g)
        for c in g.chonks.values():
            assert math.isfinite(c.x) and math.isfinite(c.y) and math.isfinite(c.hp)
        for h in g.hooks:
            assert math.isfinite(h["x"]) and math.isfinite(h["y"])
        assert sum(1 for h in g.hooks if h["o"] in g.chonks) == len(g.hooks)
        assert len(g.snacks) <= ch.SNACK_MAX
    assert dragged_throws, "no bot threw while dragged"
    kills = sum(c.kills for c in g.chonks.values())
    deaths = sum(c.deaths for c in g.chonks.values())
    assert kills > 0 and kills == deaths - sum(c.team_killed for c in g.chonks.values()) == deaths - tk
    for t in (0, 1):
        assert g.score[t] == sum(c.kills for c in g.chonks.values() if c.team == t)
