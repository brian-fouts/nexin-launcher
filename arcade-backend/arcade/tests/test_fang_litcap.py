"""Of Fire and Fang step 5 "Dark >= 40% always" (owner OK 2026-12-19: "Yes, cap at 60%"): a light that would push the
union of the lit pools over 60% of the play area is refused with the "lit_cap" code, whose text goes to the HUD hint
slot (fangRefusals.fixture.json + fangRefusals.test.ts check every code lands there)."""
import math

from arcade.games import fang_village as fv
from arcade.tests.test_fang_village import at, game, lead, unit


def brute_share(g, extra=()):
    """The union of the pools by 0.25 m samples (the check on the 1 m raster)."""
    pools = g._lit_pools() + list(extra)
    x0, y0, x1, y1 = g.play
    lit = tot = 0
    y = y0 + 0.5
    while y < y1:
        x = x0 + 0.5
        while x < x1:
            tot += 1
            lit += any((x - lx) ** 2 + (y - ly) ** 2 <= r * r for lx, ly, r in pools)
            x += 1.0
        y += 1.0
    return lit / tot


def torch_spots(g):
    x0, y0, x1, y1 = g.play
    for j in range(5):
        for i in range(5):
            yield x0 + 9 + i * 18, y0 + 9 + j * 18


def fill_to_cap(g):
    """Torches on a 18 m lattice over the whole map (paid for) until the cap refuses one; the refused spots."""
    g.res = {k: 10_000 for k in g.res}
    refused = []
    for x, y in torch_spots(g):
        for dx, dy in ((0, 0), (2, 0), (0, 2), (2, 2), (-2, 0), (0, -2), (4, 4)):
            why = g.can_place("torch", x + dx, y + dy)
            if why is None:
                assert g.place_building("torch", x + dx, y + dy, done=True) is not None
                break
            if why.code == "lit_cap":
                refused.append((x + dx, y + dy))
                break
    return refused


def test_the_lit_share_is_the_union_of_the_pools():
    g = game()
    assert abs(g.lit_share() - brute_share(g)) < 0.01
    vx, vy = g.m["village"]["x"], g.m["village"]["y"]
    with_one = g.lit_share(vx + 30, vy, fv.LIGHT_R["brazier"])
    assert abs(with_one - brute_share(g, [(vx + 30, vy, fv.LIGHT_R["brazier"])])) < 0.01
    lx, ly, lr, _ = g.lights[0]
    assert g.lit_share(lx, ly, lr) == g.lit_share()  # a pool on an existing one adds nothing


def test_a_light_past_60_percent_lit_is_refused_and_the_share_never_passes_it():
    g = game()
    refused = fill_to_cap(g)
    assert refused, "the lattice never reached the cap"
    share = g.lit_share()
    assert share <= fv.LIT_CAP + 1e-9 and abs(share - brute_share(g)) < 0.01
    assert share > 0.5  # the cap, not the light limit, stopped it
    assert len(g.lights) < g.MAX_LIGHTS
    # a wall is no light: the cap never refuses it
    x, y = refused[0]
    assert g.can_place("wall", x, y) is None or g.can_place("wall", x, y).code != "lit_cap"


def test_light_sites_count_toward_the_cap():
    g = game()
    g.res = {k: 10_000 for k in g.res}
    before = g.lit_share()
    x0, y0, _, _ = g.play
    b = g.place_building("torch", x0 + 9, y0 + 9, pay=True)
    assert b is not None and not b.done and b.light is None
    assert g.lit_share() > before + 0.02


def test_the_refusal_reaches_the_placing_player_with_its_code():
    g = game()
    refused = fill_to_cap(g)
    x, y = refused[0]
    lead(g, n=1)
    at(g, "h0", x, y - 4)
    g.t += 2.0
    g.fx = []
    g.command("h0", {"t": "place", "k": "torch", "f": 0, "x": x, "y": y})
    e = [x for x in g.fx if x.get("k") == "refused" and x.get("to") == "h0"]
    assert [(x["c"], x["why"]) for x in e] == [("lit_cap", fv.REFUSALS["lit_cap"])]
    assert g.fx_visible("h0", e[0]) and not g.fx_visible("v0", e[0])
    assert unit(g, "h0").alive and math.isfinite(g.lit_share())
