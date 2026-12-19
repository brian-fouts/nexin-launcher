"""Castle Squabble snapshot size (docs/tech/castle-squabble.md U5; plan "Feedback 2026-12-11" step 1b): the building
list goes only when it changed (`bv`), damaged-building hp as a small `bh`, units as a flat int list. Limits at the
U1 state (400 units incl. 40 Harpies, 312 buildings, 10 players): steady <= 10 240 bytes compact JSON per player, a
snapshot with a building change <= 24 KB, a 10-player match <= 1 MB/s. Single snapshots, no simulation."""
import json
import random

import pytest

from arcade.games import castle as C
from arcade.tests.test_castle_bigmap import full_map, unit
from arcade.tests.conftest import BOT, Sock, lineup, make_room, seat

STEADY, CHANGED, PER_SECOND = 10_240, 24 * 1024, 1_000_000
HZ = C.TICK // C.Game.SEND_EVERY  # snapshots a second


def size(v) -> int:
    return len(json.dumps(v, separators=(",", ":")))


def decode_units(flat, kinds):
    """castleSnap.ts decodeUnits in Python: [id, kind, team, x, y, hp 0..1, fight, lvl, slowed]."""
    rows, uid = [], 0
    for i in range(0, len(flat), 5):
        d, code, x, y, hp = flat[i:i + 5]
        uid += d
        q = code >> 3
        rows.append([uid, kinds[q % len(kinds)], (code >> 2) & 1, x, y, hp / 100, (code >> 1) & 1, q // len(kinds) + 1,
                     code & 1])
    return rows


def battle(seed=7):
    """The U1 state as play has it: 360 buildings (every 5th damaged), 400 units with ids from a long match, mixed hp,
    most of them fighting, 40 Harpies."""
    rng = random.Random(seed)
    g, pids = full_map()
    kinds = [k for k in C.UNITS if k != "wyrm"]
    nid = 250_000  # 6-digit ids: a long match
    for i in range(2 * C.UNIT_CAP):
        t = i % 2
        nid += rng.randint(1, 40)
        u = unit(nid, "wyrm" if i < 40 else rng.choice(kinds), t, rng.uniform(0, C.W), rng.uniform(0, C.H), pids[t])
        u["hp"] = u["max"] * rng.random()
        u["fight"] = rng.random() < 0.8
        if rng.random() < 0.5:  # half of them under a Harpy's shriek (step 3a: the slowed bit costs no field)
            u["slow"] = 1.0
        g.units[nid] = u
    for b in list(g.buildings.values())[::5]:
        b["hp"] = b["max"] * rng.uniform(0.05, 0.95)
    g.nid = nid
    return g, pids


def change_a_building(g, pids):
    """One building sold and another built in its slot (two list changes)."""
    b = next(b for b in g.buildings.values() if b["owner"] == pids[0])
    assert g.sell(pids[0], b["id"])
    g.players[pids[0]]["gold"] = 10 ** 6
    assert g.build(pids[0], "barracks", b["x"], b["y"])


def test_steady_snapshot_is_at_most_10_kb_per_player():
    g, pids = battle()
    for p in pids + [None]:
        full = g.view(p)
        steady = g.view(p, full["bv"])
        assert "b" in full and "b" not in steady
        print(f"{p}: full {size(full)} B, steady {size(steady)} B")
        assert size(steady) <= STEADY


def test_a_building_change_sends_the_list_once_and_stays_under_24_kb():
    g, pids = battle()
    v = g.view(pids[0])
    bv = v["bv"]
    change_a_building(g, pids)
    v = g.view(pids[0], bv)
    assert v["bv"] != bv and "b" in v and len(v["b"]) == 2 * C.SLOTS_PER_TEAM
    assert size(v) <= CHANGED
    assert "b" not in g.view(pids[0], v["bv"])


def test_a_ten_player_match_sends_at_most_1_mb_a_second():
    """10 players x HZ snapshots, one building change during the second (a busy second: bots build every few s)."""
    g, pids = battle()
    held = {p: g.view(p)["bv"] for p in pids}  # everyone has the list
    total = 0
    for k in range(HZ):
        if k == 3:
            change_a_building(g, pids)
        for p in pids:
            v = g.view(p, held[p])
            held[p] = v["bv"]
            total += size(v)
    print(f"10 players, {HZ} Hz: {total} B/s")
    assert total <= PER_SECOND


def test_damaged_building_hp_goes_every_snapshot_as_bh():
    g = two_built()
    a = g.view("a")
    assert "bh" not in a  # all whole
    bid = a["b"][0][0]
    g.buildings[bid]["hp"] = g.buildings[bid]["max"] * 0.25
    v = g.view("a", a["bv"])
    assert "b" not in v and v["bh"] == [[bid, 0.25]] and v["bv"] == a["bv"]  # damage is no list change


def two_built():
    g = C.Game({"starting_gold": 100000}, random.Random(1))
    g.add_player("a", "A")
    g.add_player("b", "B")
    assert g.build("a", "barracks", *C.cell_center(0, 5, 5))
    assert g.build("b", "tower", *C.cell_center(1, 5, 5))
    return g


def test_list_version_bumps_on_build_sell_and_raze():
    g = two_built()
    v0 = g.bver
    assert g.build("a", "kennel", *C.cell_center(0, 6, 5))
    v1 = g.bver
    bid = next(b["id"] for b in g.buildings.values() if b["kind"] == "kennel")
    g.sell("a", bid)
    v2 = g.bver
    g._drop(next(iter(g.buildings.values())))  # razed
    assert v0 < v1 < v2 < g.bver


def test_units_wire_format_round_trips_and_level_1_costs_nothing():
    g, pids = battle()
    some = list(g.units.values())[:3]
    some[1]["lvl"] = 3
    some[2]["lvl"] = 2
    v = g.view(pids[0])
    rows = decode_units(v["u"], g.static()["ukinds"])
    assert len(rows) == len(g.units)
    for r, u in zip(rows, g.units.values()):
        assert r[0] == u["id"] and r[1] == u["kind"] and r[2] == u["team"]
        assert r[3] == round(u["x"]) and r[4] == round(u["y"])
        assert abs(r[5] - u["hp"] / u["max"]) <= 0.005 and r[6] == (1 if u["fight"] else 0)
        assert r[7] == u.get("lvl", 1) and r[8] == (1 if u.get("slow", 0.0) > g.t else 0)
    assert all(isinstance(n, int) for n in v["u"])
    assert len(v["u"]) == 5 * len(g.units)  # a level is in the code: no extra field


@pytest.mark.asyncio
async def test_room_sends_the_list_to_each_socket_once_and_in_full_on_reconnect():
    r = make_room("castle-squabble", {"seats": 2}, lineup(["a"], [BOT]))
    a, w = Sock(), Sock()
    await r.connect(a, seat("a"))
    await r.connect(w, seat("w", "watcher"))
    g = r.game  # the game knows "a" by its per-room ordinal "p1"
    me = g.players["p1"]
    me["gold"] = 10 ** 6
    assert g.build("p1", "barracks", *C.cell_center(me["team"], 4, 4))

    def states(s):
        return [m["g"] for m in s.sent if m["type"] == "state" and "g" in m]

    await r.broadcast()
    await r.broadcast()
    for s in (a, w):
        first, second = states(s)[-2:]
        assert "b" in first and len(first["b"]) == 1 and "b" not in second
    assert g.build("p1", "kennel", *C.cell_center(me["team"], 5, 4))
    await r.broadcast()
    await r.broadcast()
    for s in (a, w):
        changed, after = states(s)[-2:]
        assert len(changed["b"]) == 2 and "b" not in after
    await r.disconnect(a)  # reconnect: a new socket gets the whole list at once
    a2 = Sock()
    await r.connect(a2, seat("a"))
    assert len(states(a2)[0]["b"]) == 2 and states(a2)[0]["b"][0][7] == 1  # still "mine"
    late = Sock()  # a late watcher
    await r.connect(late, seat("v", "watcher"))
    assert len(states(late)[0]["b"]) == 2


@pytest.mark.asyncio
async def test_a_new_game_in_the_room_sends_the_list_again():
    r = make_room("castle-squabble", {"seats": 2}, lineup(["a"], [BOT]))
    a = Sock()
    await r.connect(a, seat("a"))
    await r.broadcast()
    gs = [m["g"] for m in a.sent if m["type"] == "state" and "g" in m]
    assert "b" in gs[0] and "b" not in gs[-1]
    assert r.view_sent
    old = r.game
    r.game = type(old)(r.session.settings, r.rng)  # another game object: its list starts over
    r.game.seat("a", "A", 0)
    r.game.begin()
    await r.broadcast()
    assert "b" in [m for m in a.sent if m["type"] == "state"][-1]["g"]
