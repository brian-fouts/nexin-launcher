"""Flintlock gun bands (docs/arcade/flintlock-flags.md, "Gun cooldown brief", Done means 3-5; feedback 89006b01).

Math only, no game ticks: time-to-kill (TTK) of a 100 HP standing gunner (R 18, 36 wide) from the numbers in GUNS,
with the brief's models. Hit chances are integrals (deterministic quadrature), not sampled.
- perfect: no aim error. Pellet i flies at -s + 2s(i+u)/n, u ~ U(0,1); a volley ball at U(-s, s); a shell lands on target.
- bot / strafe: aim error N(0, sigma) per axis, sigma = BOT_AIM_ERR x (0.5 + d / VIEW); strafe adds a miss of
  0.3 x 250 x flight time across the line of fire (the bot leads 0.7 of a 250/s strafe).
TTK = (shots - 1) x reload; volley: (balls - 1) x every, plus (reload - every) for each new crank."""
import math

import pytest

from arcade.games import flintlock as F

DISTS = [150, 250, 390, 500, 600, 760, 1000]
STEPS = 200  # quadrature steps


def phi(x):
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def p_lateral(off, sigma):
    """Chance a ball whose line passes `off` from the body's centre (plus N(0, sigma) aim error) hits the body."""
    if sigma <= 0:
        return 1.0 if abs(off) <= F.R else 0.0
    return phi((F.R - off) / sigma) - phi((-F.R - off) / sigma)


def mean_over(lo, hi, f):
    """Mean of f over [lo, hi] (midpoint rule)."""
    h = (hi - lo) / STEPS
    return sum(f(lo + (k + 0.5) * h) for k in range(STEPS)) / STEPS


def sigma_of(d, aim):
    return F.BOT_AIM_ERR * (0.5 + d / F.VIEW) if aim != "perfect" else 0.0


def miss_of(d, aim, flight):
    return 0.3 * F.SPEED * flight if aim == "strafe" else 0.0


def ttk(gun_id, d, aim="perfect"):
    """Seconds to kill at distance d (None: out of range)."""
    gun = F.GUNS[gun_id]
    if d > gun["range"]:
        return None
    sig = sigma_of(d, aim)
    kind = gun["kind"]
    if kind == "lob":
        flight = min(2.0, max(1.0, 1.0 + d / 900))
        mu = miss_of(d, aim, flight)
        inner, outer = gun["r"] + F.R, gun["frag_r"] + F.R
        dmg = gun["dmg"] * p_disc(inner, mu, sig) + gun["frag"] * (p_disc(outer, mu, sig) - p_disc(inner, mu, sig))
        return (math.ceil(F.HP / dmg - 1e-9) - 1) * gun["reload"]
    mu = miss_of(d, aim, d / gun["speed"])
    s = math.radians(gun.get("spread", 0))
    if kind == "single":
        per = gun["dmg"] * p_lateral(mu, sig)
        return (math.ceil(F.HP / per - 1e-9) - 1) * gun["reload"]
    if kind == "spread":
        n = gun["pellets"]
        hits = sum(mean_over(-s + 2 * s * i / n, -s + 2 * s * (i + 1) / n, lambda a: p_lateral(mu + d * math.tan(a), sig))
                   for i in range(n))
        return (math.ceil(F.HP / (gun["dmg"] * hits) - 1e-9) - 1) * gun["reload"]
    # burst: a ball every `every` s, `balls` per crank, then a reload
    p = mean_over(-s, s, lambda a: p_lateral(mu + d * math.tan(a), sig))
    balls = math.ceil(F.HP / gun["dmg"] - 1e-9) / p
    cranks = math.ceil(balls / gun["balls"] - 1e-9)
    return (balls - 1) * gun["every"] + (cranks - 1) * (gun["reload"] - gun["every"])


def p_disc(radius, mu, sig):
    """Chance a 2D landing N((mu, 0), sigma) is within `radius` of the target."""
    if sig <= 0:
        return 1.0 if mu <= radius else 0.0
    # integrate over the landing's offset along the miss axis (x) and across it (y)
    def across(x):
        half = math.sqrt(max(0.0, radius * radius - x * x))
        return phi(half / sig) - phi(-half / sig)
    h = 2 * radius / STEPS
    return sum(across(-radius + (k + 0.5) * h) * math.exp(-((-radius + (k + 0.5) * h - mu) ** 2) / (2 * sig * sig))
               for k in range(STEPS)) * h / (sig * math.sqrt(2 * math.pi))


def table(aim="perfect"):
    return {g: {d: ttk(g, d, aim) for d in DISTS} for g in F.GUNS}


def best(t, d):
    got = {g: row[d] for g, row in t.items() if row[d] is not None}
    return min(got, key=got.get), got


def test_print_the_ttk_table():
    """Not an assertion: the numbers the game-designer reviews (pytest -s)."""
    for aim in ("perfect", "bot", "strafe"):
        for g, row in table(aim).items():
            print(aim, g, " ".join("-" if v is None else f"{v:.1f}" for v in row.values()))


@pytest.mark.parametrize("d,want", [(150, "blunderbuss"), (250, "blunderbuss"), (390, "volley"), (500, "volley"),
                                    (600, "volley"), (1000, "musket")])
def test_each_band_has_one_best_gun(d, want):
    """Done means 3: blunderbuss <= 250, volley 250-760, musket past 760."""
    got, ttks = best(table(), d)
    assert got == want, ttks


def test_the_musket_ties_or_wins_at_760():
    t = table()
    others = [row[760] for g, row in t.items() if g != "musket" and row[760] is not None]
    assert t["musket"][760] <= min(others) + 0.05, t


def test_no_gun_kills_under_a_second_and_the_musket_is_a_two_hit_kill():
    """Done means 4 (GD1b): perfect TTK >= 1.0 s everywhere; musket >= 2.0 s, 50 <= dmg < 100."""
    for g, row in table().items():
        assert all(v is None or v >= 1.0 - 1e-9 for v in row.values()), (g, row)
    assert all(v >= 2.0 - 1e-9 for v in table()["musket"].values())
    assert 50 <= F.GUNS["musket"]["dmg"] < F.HP


def test_the_volley_gun_sits_beside_not_under_at_500():
    """Done means 4 (GD2): the volley's TTK at 500 is 0-25 % under the runner-up."""
    got, ttks = best(table(), 500)
    assert got == "volley"
    runner = min(v for g, v in ttks.items() if g != "volley")
    assert 0 <= (runner - ttks["volley"]) / runner <= 0.25, ttks


@pytest.mark.parametrize("d,want", [(150, "blunderbuss"), (500, "volley")])
def test_bots_against_a_strafing_target(d, want):
    """Done means 5: bot aim (err 34) against a 250/s strafe: close is the blunderbuss, mid the volley gun."""
    got, ttks = best(table("strafe"), d)
    assert got == want, ttks


def test_the_brief_table_within_a_fifth_of_a_second():
    """Done means 7 (the review's check), perfect rows: every cell within 0.2 s of the brief's "after" table."""
    brief = {"musket": [2.0] * 7, "blunderbuss": [1.2, 1.2, 2.4, None, None, None, None],
             "volley": [1.8, 1.8, 1.8, 1.8, 1.8, 2.0, 2.6], "mortar": [4.0] * 5 + [None, None]}
    t = table()
    for g, cells in brief.items():
        for d, want in zip(DISTS, cells):
            have = t[g][d]
            assert (have is None) == (want is None) and (want is None or abs(have - want) <= 0.2), (g, d, have, want)


def test_mortar_range_stays_on_screen_and_out_of_the_musket_band():
    """Mortar range brief (feedback 2026-12-17, Done means 5): range 650 < VIEW (760) and < the musket's band start;
    the TTK row reads "-" at 760 and 1000, and the Armory text is built from GUNS."""
    m = F.GUNS["mortar"]
    assert m["range"] == 650
    assert m["range"] < F.VIEW and m["range"] < F.GUNS["musket"]["best"][0]
    row = table()["mortar"]
    print("mortar range", m["range"], "| perfect TTK", " ".join("-" if v is None else f"{v:.1f}" for v in row.values()))
    assert row[760] is None and row[1000] is None and all(row[d] is not None for d in DISTS if d <= 650)
    assert m["desc"] == F.gun_desc(m)
