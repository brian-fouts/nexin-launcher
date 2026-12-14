"""Bling My Grunt queued orders, aggro and resume, tick cost and snapshot size (plan 2026-12-08 step 3; tech S1-S3)."""
import json
import math
import random
import statistics
import uuid

from arcade.games import bling
from arcade.tests.timing import cpu_ms, tickwise_min

DT = 1 / bling.TICK


def game(players=2, seed=3):
    g = bling.Game({}, random.Random(seed))
    for k in range(players):
        g.add_player(f"p{k}", f"P{k}")
    g.begin()
    g.units.clear()
    return g


def grunt(g, pid, x, y):
    g._spawn(pid)
    u = g.units[max(g.units)]
    u["x"], u["y"] = float(x), float(y)
    return u


def run_units(g, seconds, every=None):
    for _ in range(int(seconds * bling.TICK)):
        g._units(DT)
        if every:
            every()


def near(u, x, y, r):
    return math.hypot(u["x"] - x, u["y"] - y) < r


def yard(g, pid="p0"):
    """Three open spots inside pid's plot (a little L, no walls in the way)."""
    px, py, pw, ph = g.plot_rect(pid)
    return (px + 120.0, py + 120.0), (px + pw - 120.0, py + 120.0), (px + pw - 120.0, py + ph - 120.0)


def test_shift_click_queues_and_the_grunt_walks_them_in_order():
    g = game()
    a, b, c = yard(g)
    u = grunt(g, "p0", a[0], a[1] + 60)
    g.command("p0", {"act": "order", "ids": [u["id"]], "x": b[0], "y": b[1]})
    g.command("p0", {"act": "order", "ids": [u["id"]], "x": c[0], "y": c[1], "queue": True})
    assert u["route"] == [b, c]
    seen_b = []
    run_units(g, 20, lambda: seen_b.append(near(u, *b, 60)))
    assert any(seen_b)  # went by the first waypoint ...
    assert near(u, *c, 60) and u["route"] == [c]  # ... and stays at the last


def test_a_plain_click_replaces_the_queue_and_only_your_grunts_take_orders():
    g = game()
    a, b, c = yard(g)
    u = grunt(g, "p0", *a)
    for spot in (b, c):
        g.command("p0", {"act": "order", "ids": [u["id"]], "x": spot[0], "y": spot[1], "queue": True})
    assert len(u["route"]) == 2
    g.command("p0", {"act": "order", "ids": [u["id"]], "x": a[0], "y": a[1]})
    assert u["route"] == [a]
    g.command("p1", {"act": "order", "ids": [u["id"]], "x": 0, "y": 0})  # not p1's grunt
    assert u["route"] == [a]
    for _ in range(bling.route.MAX_QUEUE + 50):  # "endless", but capped
        g.command("p0", {"act": "order", "ids": [u["id"]], "x": b[0], "y": b[1], "queue": True})
    assert len(u["route"]) == bling.route.MAX_QUEUE


def test_stop_clears_the_queue_and_holds():
    g = game()
    a, b, c = yard(g)
    u = grunt(g, "p0", *a)
    g.command("p0", {"act": "order", "ids": [u["id"]], "x": b[0], "y": b[1]})
    g.command("p0", {"act": "order", "ids": [u["id"]], "x": c[0], "y": c[1], "queue": True})
    run_units(g, 1)
    g.command("p0", {"act": "stop", "ids": [u["id"]]})
    here = (u["x"], u["y"])
    assert u["hold"] and u["route"] == [here]
    run_units(g, 2)
    assert near(u, *here, 4)
    g.command("p0", {"act": "order", "ids": [u["id"]], "x": c[0], "y": c[1], "queue": True})
    assert u["route"] == [c] and not u["hold"]  # a queued order after stop starts from where it stands


def queued_and_pulled(g):
    """p0's grunt walks a two-leg queue along its yard; a p1 grunt waits within aggro beside the first leg."""
    a, b, c = yard(g)
    u = grunt(g, "p0", *a)
    g.command("p0", {"act": "order", "ids": [u["id"]], "x": b[0], "y": b[1]})
    g.command("p0", {"act": "order", "ids": [u["id"]], "x": c[0], "y": c[1], "queue": True})
    foe = grunt(g, "p1", a[0] + 150, a[1] + 120)
    foe["hp"] = 1e9  # doesn't die by accident
    g.command("p1", {"act": "stop", "ids": [foe["id"]]})
    return u, foe, b, c


def test_aggro_pulls_a_queued_grunt_into_the_fight_and_keeps_its_queue():
    g = game()
    u, foe, b, c = queued_and_pulled(g)
    run_units(g, 0.5)
    assert u["tgt"] == ("u", foe["id"])
    run_units(g, 3)
    assert u["fight"] and near(u, foe["x"], foe["y"], 40)  # went off its line to fight
    assert u["route"] == [b, c]  # the queue is untouched


def test_resumes_the_queue_when_the_target_dies():
    g = game()
    u, foe, b, c = queued_and_pulled(g)
    run_units(g, 3)
    assert u["fight"]
    g._damage(("u", foe["id"]), 1e12, "p0")
    assert foe["id"] not in g.units
    run_units(g, 0.1)
    assert u["tgt"] is None and not u["fight"]
    run_units(g, 20)
    assert near(u, *c, 60)  # finished the queue from its head: b, then c


def test_resumes_the_queue_when_the_leash_ends_the_chase():
    """GD7 (G3): LEASH is measured from where the grunt left its route, not to the target."""
    g = game()
    o = (2400.0, 1000.0)  # open ground on the pair layout
    u = grunt(g, "p0", *o)
    goal = (o[0], o[1] + 300)
    g.command("p0", {"act": "order", "ids": [u["id"]], "x": goal[0], "y": goal[1]})
    foe = grunt(g, "p1", o[0] + 150, o[1])
    foe["hp"] = 1e9
    g.command("p1", {"act": "stop", "ids": [foe["id"]]})
    foe["lock"] = 10 ** 9
    run_units(g, 0.3)
    assert u["tgt"] == ("u", foe["id"]) and bling.dist(*u["leave"], *o) < 20
    leave = u["leave"]
    # the fight drifts: still within the leash, it keeps going
    for v in (u, foe):
        v["x"] += bling.LEASH - 40
    foe["route"][:] = [(foe["x"], foe["y"])]
    run_units(g, 0.3)
    assert u["tgt"] == ("u", foe["id"])
    # past the leash from the leave point: back to the queue, and the foe out there is not picked again
    for v in (u, foe):
        v["x"] += 60
    foe["route"][:] = [(foe["x"], foe["y"])]
    run_units(g, 0.1)
    assert u["tgt"] is None
    run_units(g, 1)
    assert u["tgt"] is None and bling.dist(u["x"], u["y"], *leave) < bling.LEASH
    run_units(g, 20)
    assert near(u, *goal, 30) and u["route"] == [goal] and u["leave"] is None


def test_retargeting_is_at_most_every_quarter_second_and_staggered():
    g = game()
    a, b, c = yard(g)
    us = [grunt(g, "p0", a[0] + 20 * k, a[1]) for k in range(10)]
    calls: dict = {}
    real = g._find

    def counting(u):
        calls.setdefault(u["id"], []).append(g.ticks)
        return real(u)

    g._find = counting
    run_units(g, 2)
    for u in us:
        ticks = calls[u["id"]]
        assert all(t2 - t1 >= bling.RETARGET_TICKS for t1, t2 in zip(ticks, ticks[1:]))
        assert len(ticks) == 2 * bling.TICK // bling.RETARGET_TICKS
    first = {calls[u["id"]][0] % bling.RETARGET_TICKS for u in us}
    assert len(first) == bling.RETARGET_TICKS  # spread over the ticks, not all at once


def full_house(pids):
    """8 players x 26 grunts (the worst case), everyone at war on the open ground in the middle of the ring of 8, some towers and barricades."""
    g = bling.Game({}, random.Random(5))
    for k, pid in enumerate(pids):
        g.add_player(pid, f"Player {k}")
        g.p[pid]["lv"].update(count=20, splash=10)
    g.begin()
    for k, pid in enumerate(pids):
        p = g.p[pid]
        for _ in range(26):
            g._spawn(pid)
        g.build(pid, "tower", p["gx"] + 120, p["gy"])
        g.build(pid, "barricade", p["gx"], p["gy"] + 120)
        mid = g.map.size / 2
        p["rally"] = (mid + 40 * math.cos(k), mid + 40 * math.sin(k))
        for u in [u for u in g.units.values() if u["owner"] == pid]:  # spread into the corridors round the middle
            a = g.rng.uniform(0, 2 * math.pi)
            u["x"], u["y"] = mid + 380 * math.cos(a), mid + 380 * math.sin(a)
    return g


def test_tick_is_cheap_at_eight_players_of_26_grunts():
    """tech S1, BG2: median of 20 ticks <= 20 ms on the test machine (a busy Mac measured a 11.6 ms mean); the target
    is <= 10 ms a tick on the Pi at 208 grunts with AGGRO 475 / LEASH 712 (G3: 3.8 ms measured). Same as the Castle
    tick tests (test_castle_longmap.py)."""
    fights = []

    def brawl():  # the same seeded brawl each replay; each tick's cheapest replay counts (load spikes don't)
        g = full_house([f"p{k}" for k in range(8)])
        assert len(g.units) == 208
        for _ in range(5):  # they meet
            g.step(DT)
        fights.append(sum(u["fight"] for u in g.units.values()))
        # the heaviest second of the match: everyone fights, splash on every swing
        return [cpu_ms(lambda: g.step(DT)) / 1000 for _ in range(20)]
    times = tickwise_min(brawl)
    assert min(fights) > 150  # a real brawl, not an idle map
    assert bling.AGGRO == 475 and bling.LEASH == 712
    med = statistics.median(times)
    print(f"bling tick at 208 grunts: median {med * 1000:.2f} ms, max {max(times) * 1000:.2f} ms (Pi target 10 ms)")
    assert med <= 0.020, f"median tick {med * 1000:.1f} ms"


def test_snapshot_is_small_and_paths_go_only_to_the_owner():
    """tech S3: the queued path (<= 64 points) goes only to its owner; <= 30 KB per client at 208 grunts."""
    pids = [str(uuid.uuid4()) for _ in range(8)]  # real identity ids are this long
    g = full_house(pids)
    me = pids[0]
    for u in g.units.values():  # worst case: all in my sight, each of my grunts with its own long queue
        u["x"], u["y"] = g.p[me]["gx"] + g.rng.uniform(-150, 150), g.p[me]["gy"] + g.rng.uniform(-150, 150)
        if u["owner"] == me:
            for k in range(100):
                g.command(me, {"act": "order", "ids": [u["id"]], "x": 100 + 20 * k + u["id"], "y": 300 + k, "queue": True})
    v = g.view(me)
    assert len(v["units"]) == 208
    size = len(json.dumps(v))
    assert size <= 30 * 1024, size
    paths = v["me"]["paths"]
    assert paths and all(len(pts) <= 64 for _, pts in paths)
    assert sum(len(pts) for _, pts in paths) <= bling.PATH_POINTS
    mine = {u["id"] for u in g.units.values() if u["owner"] == me}
    assert all(set(ids) <= mine for ids, _ in paths)
    other = g.view(pids[1])
    assert other["me"]["paths"] == []  # nobody else's queue
    assert "paths" not in json.dumps(g.view(None))  # watchers get none
    # grunts with the same queue share one entry
    g2 = game()
    a, b, c = yard(g2)
    us = [grunt(g2, "p0", *a) for _ in range(5)]
    g2.command("p0", {"act": "order", "ids": [u["id"] for u in us], "x": b[0], "y": b[1]})
    g2.command("p0", {"act": "order", "ids": [u["id"] for u in us], "x": c[0], "y": c[1], "queue": True})
    (ids, pts), = g2.view("p0")["me"]["paths"]
    assert sorted(ids) == sorted(u["id"] for u in us) and pts == [[round(b[0]), round(b[1])], [round(c[0]), round(c[1])]]
