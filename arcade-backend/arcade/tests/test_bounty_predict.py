"""Bounty Hunters step B4 (docs/arcade/bounty-hunters.md, feedback 30c1ef55 step 4): the input seq the server echoes
for the client's prediction of your own hunter (BH5), the shared prediction rules (BH8) and the trace of scripted
inputs -> positions the client's step is checked against (bountyPredict.fixture.json, vitest within 0.5 u)."""
import json
import os
import random

import pytest

from arcade.games import bounty

DT = 1 / 30
FRONT = os.path.join(os.path.dirname(__file__), "..", "..", "..", "arcade-frontend", "src", "games")
TRACE_FRONT = os.path.join(FRONT, "bountyPredict.fixture.json")
WRITE = bool(os.environ.get("BOUNTY_WRITE_FIXTURES"))


def _game(*pids):
    g = bounty.Game({}, random.Random(1))
    for pid in pids:
        g.add_player(pid, pid.upper())
        g.hunters[pid].shield = 0
    return g


# ------------------------------------------------------------------------------- seq (BH5)
def test_seq_is_echoed_in_your_own_me_view_only():
    g = _game("a", "b")
    assert "seq" not in g.view("a")["me"]  # nothing sent yet
    g.command("a", {"mx": 1, "my": 0, "seq": 7})
    g.step(DT)
    g.step(DT)
    me = g.view("a")["me"]
    assert me["seq"] == 7 and me["sa"] == pytest.approx(2 * DT, abs=1e-3)  # applied for two ticks so far
    assert "seq" not in g.view("b")["me"]  # b sent nothing; a's seq is nowhere in b's view
    assert all("seq" not in h for h in g.view("b")["hunters"])
    assert "me" not in g.view(None)


def test_seq_keeps_the_highest_and_ignores_old_equal_and_junk_silently():
    g = _game("a")
    g.command("a", {"seq": 10})
    for junk in (9, 10, -1, 2 ** 31, 3.0, 11.5, "12", None, True, [13], {"v": 14}, float("nan")):
        assert g.command("a", {"mx": 0, "my": 0, "seq": junk}) is None  # no error, no reply
        assert g.hunters["a"].seq == 10
    g.command("a", {"seq": 2 ** 31 - 1})
    assert g.view("a")["me"]["seq"] == 2 ** 31 - 1


def test_a_junk_seq_still_moves_you():
    g = _game("a")
    g.hunters["a"].x = x0 = 500.0
    g.hunters["a"].y = 300.0
    g.command("a", {"mx": 1, "my": 0, "seq": "x"})
    g.step(DT)
    assert g.hunters["a"].x == pytest.approx(x0 + bounty.SPEED * DT)


def test_seq_age_restarts_when_a_newer_seq_arrives():
    g = _game("a")
    g.command("a", {"seq": 1})
    for _ in range(5):
        g.step(DT)
    g.command("a", {"seq": 2})
    g.step(DT)
    assert g.view("a")["me"]["sa"] == pytest.approx(DT, abs=1e-3)


def test_me_carries_root_fire_cooldown_and_cloak_for_the_replay():
    g = _game("a")
    g.command("a", {"seq": 1, "ax": 900, "ay": 300, "act": "fire"})
    g.step(DT)
    me = g.view("a")["me"]
    assert me["root"] == pytest.approx(bounty.STAB_ROOT) and me["fcd"] == pytest.approx(bounty.FIRE_CD)


# ------------------------------------------------------------------------------- one source (BH8)
def test_rules_fixture_matches_the_module():
    rules = bounty.prediction_rules()
    assert rules["SPEED"] == bounty.SPEED and rules["CLOAK_SPEED"] == 1.15 and rules["TICK"] == 30
    assert rules["WALLS"] == [list(w) for w in bounty.WALLS]
    if WRITE:
        with open(bounty.RULES_JSON, "w") as f:
            json.dump(rules, f, separators=(",", ":"))
            f.write("\n")
    if os.path.exists(bounty.RULES_JSON):  # a full checkout (the Docker test mounts only the backend)
        with open(bounty.RULES_JSON) as f:
            assert json.load(f) == rules, "bounty.py changed: rerun with BOUNTY_WRITE_FIXTURES=1"


# ------------------------------------------------------------------------------- trace (BH8)
# name, (x, y, cloak), [(ticks, mx, my, fire on the first tick), ...]
TRACE_CASES = [
    ("open floor", (500.0, 300.0, 0.0), [(20, 1, 0, 0), (15, 1, 1, 0), (10, 0, -1, 0), (5, 0, 0, 0)]),
    ("wall slide", (760.0, 200.0, 0.0), [(25, 1, -1, 0), (10, -1, -1, 0)]),  # up into the north block, slides along
    ("corner", (330.0, 150.0, 0.0), [(25, 1, 1, 0), (10, 1, 0, 0)]),  # diagonal into the west pillar's top corner
    ("root", (500.0, 600.0, 0.0), [(5, 1, 0, 0), (6, 1, 0, 1), (6, 1, 0, 1), (20, 1, 0, 0), (3, 0, 1, 1)]),
    ("cloak", (500.0, 300.0, 1.0), [(40, 0, 1, 0), (5, 1, 0, 0)]),  # the cloak runs out mid-walk
    ("cloak stab", (500.0, 300.0, 3.0), [(10, 1, 0, 0), (20, 1, 0, 1)]),  # a stab breaks the cloak
    ("map edge", (40.0, 40.0, 0.0), [(15, -1, -1, 0), (20, -1, 0, 0), (10, 0, -1, 0)]),
]


def bounty_trace():
    """The server's own step (Game.step with one hunter) over scripted inputs; each tick: x, y, root, fire cooldown,
    cloak. The client's prediction step replays the same scripts (vitest)."""
    out = {"dt": DT, "cases": []}
    for name, (x, y, cloak), script in TRACE_CASES:
        g = _game("a")
        h = g.hunters["a"]
        h.x, h.y, h.cloak = x, y, cloak
        ticks = []
        for n, mx, my, fire in script:
            for i in range(n):
                g.command("a", {"mx": mx, "my": my, "ax": h.x + 100, "ay": h.y, **({"act": "fire"} if fire and i == 0 else {})})
                g.step(DT)
                ticks.append([h.x, h.y, h.root, h.cd["fire"], h.cloak])
        out["cases"].append({"name": name, "start": [x, y, cloak], "script": [list(s) for s in script], "ticks": ticks})
    return out


def test_trace_covers_the_cases():
    t = {c["name"]: c for c in bounty_trace()["cases"]}
    slide = t["wall slide"]["ticks"]
    assert any(abs(tk[1] - (170 + bounty.R)) < 1e-6 for tk in slide)  # against the block's south face
    assert slide[24][0] > 760 + 60  # and slid east along it
    assert t["map edge"]["ticks"][14][:2] == [bounty.R, bounty.R]
    root = t["root"]["ticks"]
    assert root[5][2] == pytest.approx(bounty.STAB_ROOT) and root[5][0] == pytest.approx(root[6][0])
    assert root[11][2] < bounty.STAB_ROOT  # the second fire, 6 ticks on, is still on cooldown
    assert t["cloak"]["ticks"][0][1] - 300 == pytest.approx(bounty.SPEED * 1.15 * DT)
    assert t["cloak"]["ticks"][-1][4] == 0
    assert t["cloak stab"]["ticks"][10][4] == 0


def test_trace_fixture_matches_the_server():
    """Regenerate with BOUNTY_WRITE_FIXTURES=1 after a movement change; the vitest checks the client against it."""
    want = bounty_trace()
    if WRITE:
        with open(TRACE_FRONT, "w") as f:
            json.dump(want, f, separators=(",", ":"))
            f.write("\n")
    if os.path.exists(TRACE_FRONT):
        with open(TRACE_FRONT) as f:
            got = json.load(f)
        assert [c["script"] for c in got["cases"]] == [c["script"] for c in want["cases"]]
        for gc, wc in zip(got["cases"], want["cases"]):
            assert gc["start"] == wc["start"]
            for gt, wt in zip(gc["ticks"], wc["ticks"]):
                assert gt == pytest.approx(wt, abs=1e-6)


def test_a_reconnect_resets_the_seq_so_the_new_client_is_echoed():
    """Verifier B4 fix round 1: reload / Resume keeps the seat but the new client counts from 1 again."""
    g = _game("a")
    g.set_connected("a", True)
    g.command("a", {"seq": 198})
    g.set_connected("a", False)
    g.set_connected("a", True)  # the new page
    assert "seq" not in g.view("a")["me"]
    g.command("a", {"mx": 1, "my": 0, "seq": 1})
    g.step(DT)
    assert g.view("a")["me"]["seq"] == 1 and g.view("a")["me"]["sa"] == pytest.approx(DT, abs=1e-3)


@pytest.mark.asyncio
async def test_room_reconnect_resets_the_seq():
    from .conftest import Sock, make_room, seat
    r = make_room("bounty-hunters", {"bots": 0})
    a1 = Sock()
    assert await r.connect(a1, seat("a")) == "player"
    pid = r.ords["a"]
    r.game.command(pid, {"seq": 198})
    await r.disconnect(a1)
    assert await r.connect(Sock(), seat("a")) == "player"
    assert r.ords["a"] == pid and r.game.hunters[pid].seq == -1
    r.game.command(pid, {"seq": 1})
    assert r.game.view(pid)["me"]["seq"] == 1
