"""Of Fire and Fang step 28 (cto N1a, N1c): how much a view may weigh, and the fields that go out on a change and every
two seconds only."""
import json

import pytest

from arcade.games import fang
from arcade.games import fang_targets as ft
from arcade.tests.test_fang_creatures import FAR, at, noon, unit
from arcade.tests.test_fang_skills import H, V, skilled_load
from arcade.tests.test_fang_village import game

LIMIT = 21_000  # N1a: B a second, a person or a watcher
VAMPIRE_LIMIT = 24_500  # with everybody forced into view; never raised: `en`, then `me`, on a change first (tech doc, N1a)
MESSAGE = 6144


def size(v):
    return len(json.dumps(v, separators=(",", ":")))


def four_seconds(g, pid):
    """The views of 4 s at the state g is in: B a second by field, and the largest message."""
    fields, most = {}, 0
    for g.tick_no in range(240, 320, g.SEND_EVERY):
        v = g.view(pid)
        most = max(most, size(v))
        for k, x in v.items():
            fields[k] = fields.get(k, 0) + size({k: x}) - 1  # its own comma or brace
        fields["{}"] = fields.get("{}", 0) + 1
    return {k: n / 4 for k, n in sorted(fields.items(), key=lambda f: -f[1])}, most


def show(who, fields, most):
    print(f"\n{who} at max load: {sum(fields.values()):.0f} B a second, at most {most} B; by field: "
          + ", ".join(f"{k} {n:.0f}" for k, n in fields.items()))


def crowded():
    """A person at max load: a vote open, ten builders, twelve repairers, sixty skilled villagers."""
    g, _ = skilled_load()
    pid = next(p for p, uid in g.by_pid.items() if g.units[uid].side == H)
    persons = [p for p, uid in g.by_pid.items() if g.units[uid].side == H]
    g.bots -= set(persons)
    g.view(pid)
    g.title_changed = g.hand_changed = g.forge_changed = g.plan_changed = g.mend_changed = -1e9
    g._town_open(g.by_pid[pid], 1)
    for i, p in enumerate(persons):
        g._vote(p, i % 3, g.town_rounds)
    g.town_changed = -1e9
    return g, pid


def test_n1a_a_persons_view_at_max_load():
    g, pid = crowded()
    k = g.knowledge(pid)
    for i, e in enumerate(g.evidence[:fang.MAX_EVIDENCE]):  # it found all there is
        k.ev[e["id"]] = [e["id"], round(e["x"] * 10), round(e["y"] * 10), i % 2, 45, g.t + 100]
    g.view(pid)
    fields, most = four_seconds(g, pid)
    show("a person's view", fields, most)
    assert {"sk", "ti", "bh", "fo", "pv", "pb", "mend", "ev", "bush", "u", "r"} <= set(fields)
    g.tick_no, g.title_changed, g.hand_changed, g.forge_changed, g.town_changed, g.plan_changed = 210, g.t, g.t, g.t, 210, g.t
    k.ev_out = g.bush_out = None  # every list at once
    v = g.view(pid)
    assert len(v["ti"]) == 60 * 2 and len(v["bh"]) == 60 and "sk" in v and len(v["fo"]) == 9 and len(v["pv"]) == 9 and len(v["pb"]) == 10
    assert "ev" in v and "bush" in v
    print(f"all lists at once {size(v)} B")
    assert sum(fields.values()) <= LIMIT and max(most, size(v)) <= MESSAGE


def test_all_ten_targets_changing_every_second():
    """ST-R11: `tg` and `vc` together, every row and count another one each second; and the whole view with them."""
    g, pid = crowded()
    every = {ft.LIGHTS: 1, **dict.fromkeys((ft.BOW, ft.SWORD, ft.AXE, ft.PIKE, ft.SIZE), 60),
             **dict.fromkeys((ft.FOOD, ft.WATER, ft.WOOD), 400), ft.STONE: 200}
    for k, n in every.items():
        g._set_target(pid, k, n)
    rest, _ = four_seconds(g, pid)
    fields, most, folk = {}, 0, [u for u in g.units.values() if u.kind == fang.SOLDIER]
    for g.tick_no in range(240, 320, g.SEND_EVERY):
        g.t += g.SEND_EVERY / g.TICK
        if g.tick_no % 20 == 0:
            for k in every:  # the longest reason each kind has, then another one
                most_ = ft.FORGING if k in ft.ARMS else ft.NOTHING if k in ft.STOCKS else ft.NO_WOOD
                g.target_code[k] = ft.ON_IT if g.target_code[k] == most_ else most_
            for u in folk[:g.tick_no // 20 % 2 * 4 + 4]:
                u.w = "bow" if u.w == "axe" else "axe"
        v = g.view(pid)
        most = max(most, size(v))
        for k in ("tg", "vc"):
            if k in v:
                fields[k] = fields.get(k, 0) + size({k: v[k]}) - 1
    got = {k: n / 4 for k, n in fields.items()}
    print(f"\ntg and vc, all changing every second: {got} B a second")
    assert sum(got.values()) <= 150
    assert sum(n for k, n in rest.items() if k not in got) + sum(got.values()) <= LIMIT and most <= MESSAGE


def test_n1a_a_vampires_view_of_the_whole_village():
    g, _ = skilled_load()
    pid = next(p for p, uid in g.by_pid.items() if g.units[uid].side == V)
    g.live_ids = lambda p: {u.uid for u in g.units.values() if u.alive and not u.hidden and u.side == H}  # it sees every one
    fields, most = four_seconds(g, pid)
    show("a vampire's view of the whole village", fields, most)
    rows = g.view(pid)["u"]
    assert sum(1 for k in rows[1::7] if k in (fang.VILLAGER, fang.SOLDIER, 10, 11, 12)) == 60
    assert sum(fields.values()) <= VAMPIRE_LIMIT and most <= MESSAGE


# ------------------------------------------------------------------------------------------------ N1c slow fields
def views(g, pid, ticks):
    """What a client of `pid` gets over so many ticks, one view every SEND_EVERY."""
    out = []
    for _ in range(ticks):
        g.step(1 / g.TICK)
        if g.tick_no % g.SEND_EVERY == 0:
            out.append((g.tick_no, g.view(pid)))
    return out


def quiet():
    """Noon, no beast, both heroes far off, nobody picks a berry."""
    g = game(humans=2)
    noon(g)
    for c in [u for u in g.units.values() if u.side == fang.WILD]:
        g._remove_body(c)
    at(g, unit(g, "h1"), 450, 150)
    at(g, unit(g, "h0"), 450, 152)
    for u in g.units.values():
        if u.kind == fang.VILLAGER:
            u.job = ("hold", u.x, u.y)
    views(g, "h0", 60)
    return g


@pytest.mark.parametrize("field", ["ev", "bush"])
def test_n1c_quiet_fields_come_every_2_seconds(field):
    got = [t for t, v in views(quiet(), "h0", 160) if field in v]
    assert len(got) == 4 and {b - a for a, b in zip(got, got[1:])} == {40}


def test_n1c_evidence_found_or_expired_shows_in_the_next_view():
    g = quiet()
    w = g._unit(fang.VILLAGER, fang.HUMANS, *g._walkable(*FAR), 30, 3.0)
    g.kill(w.uid, by=unit(g, "v0").uid)
    at(g, unit(g, "h0"), FAR[0] + 10, FAR[1])
    k = g.knowledge("h0")
    for _ in range(40):
        got = views(g, "h0", 2)
        if k.ev:
            break
    assert [r[0] for r in got[-1][1]["ev"]] == list(k.ev) and len(k.ev) == 1  # in the very view after it was found
    g.tick_no += 40 + (20 - g.tick_no) % 40  # off the 2 s beat
    assert "ev" not in g.view("h0")
    g.tick_no += 2
    next(iter(k.ev.values()))[5] = g.t
    assert g.view("h0")["ev"] == []
    g.tick_no += 2
    assert "ev" not in g.view("h0")


def test_n1c_a_picked_bush_shows_in_the_next_view():
    g = quiet()
    n = next(n for n in g.nodes if n["kind"] == "berries" and n["amt"] > 0)
    g.tick_no += 40 + (20 - g.tick_no) % 40
    assert "bush" not in g.view("h0")
    n["amt"] -= 1
    g.tick_no += 2
    want = [n["amt"] for n in g.nodes if n["kind"] == "berries"]
    assert g.view("h0")["bush"] == want == g.view("h1")["bush"]  # both people's


@pytest.mark.parametrize("start", range(0, 40, 6))
def test_n1c_a_client_that_comes_back_has_both_within_2_seconds(start):
    g = quiet()
    g.tick_no += (start - g.tick_no) % 40
    got = views(g, "h0", 40)
    assert any("ev" in v for _, v in got) and any("bush" in v for _, v in got)


def test_n1c_neither_for_a_vampire_or_a_watcher():
    g = quiet()
    for pid in ("v0", None):
        assert not any({"ev", "bush", "pb", "pv"} & set(v) for _, v in views(g, pid, 80))


def test_n1a_a_watchers_view_at_max_load():
    g, _ = crowded()
    fields, most = four_seconds(g, "nobody")
    show("a watcher's view", fields, most)
    assert sum(fields.values()) <= LIMIT and most <= MESSAGE
