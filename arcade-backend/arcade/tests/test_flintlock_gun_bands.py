"""Flintlock gun bands (docs/arcade/flintlock-flags.md, "Gun cooldown brief", Done means 3-5; feedback 89006b01).

Math only, no game ticks: time-to-kill (TTK) of a 100 HP standing gunner (R 18, 36 wide) from the numbers in GUNS,
with the brief's models. Hit chances are integrals (deterministic quadrature), not sampled.
- perfect: no aim error. Pellet i flies at -s + 2s(i+u)/n, u ~ U(0,1); a volley ball at U(-s, s); a shell lands on target.
- bot / strafe: aim error N(0, sigma) per axis, sigma = err x (0.5 + d / VIEW); strafe adds a miss of
  (1 - lead) x 250 x flight time across the line of fire. err and lead are the bot skill's row (BOT_SKILL).
TTK = (shots - 1) x reload; volley: (balls - 1) x every, plus (reload - every) for each new crank."""
import math

import pytest

from arcade.games import flintlock as F

DISTS = [150, 250, 390, 450, 500, 600, 680]  # up to the edge of the screen (owner 3e65ed4f)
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


def sigma_of(d, aim, skill="normal"):
    return F.BOT_SKILL[skill]["err"] * (0.5 + d / F.VIEW) if aim != "perfect" else 0.0


def miss_of(aim, flight, skill="normal"):
    return (1 - F.BOT_SKILL[skill]["lead"]) * F.SPEED * flight if aim == "strafe" else 0.0


def ttk(gun_id, d, aim="perfect"):
    """Seconds to kill at distance d (None: out of range)."""
    gun = F.GUNS[gun_id]
    if d > gun["range"]:
        return None
    sig = sigma_of(d, aim)
    kind = gun["kind"]
    if kind == "lob":
        flight = min(2.0, max(1.0, 1.0 + d / 900))
        mu = miss_of(aim, flight)
        inner, outer = gun["r"] + F.R, gun["frag_r"] + F.R
        dmg = gun["dmg"] * p_disc(inner, mu, sig) + gun["frag"] * (p_disc(outer, mu, sig) - p_disc(inner, mu, sig))
        return (math.ceil(F.HP / dmg - 1e-9) - 1) * gun["reload"]
    mu = miss_of(aim, d / gun["speed"])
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


@pytest.mark.parametrize("d,want", [(150, "blunderbuss"), (250, "blunderbuss"), (390, "volley"), (500, "musket"),
                                    (600, "musket"), (680, "musket")])
def test_each_band_has_one_best_gun(d, want):
    """Blunderbuss up to 250, volley 250-450, musket past 450: each has a band on screen."""
    got, ttks = best(table(), d)
    assert got == want, ttks


def test_the_volley_and_the_musket_tie_at_450_where_their_bands_meet():
    t = table()
    assert t["volley"][450] == pytest.approx(t["musket"][450], abs=0.05)
    assert F.GUNS["blunderbuss"]["best"] == (None, 250) and F.GUNS["volley"]["best"] == (250, 450)
    assert F.GUNS["musket"]["best"] == (450, None)


def test_the_start_gun_is_the_volley_gun_and_beats_the_old_one_at_most_distances_on_screen():
    assert F.START_GUN == "volley"
    g = F.Game({})
    g.add_player("a", "A")
    assert g.gunners["a"].gun == "volley"
    ds = range(20, 681, 20)
    assert sum(ttk("volley", d) <= ttk("musket", d) + 0.05 for d in ds) > len(ds) / 2


def test_no_gun_kills_under_a_second_and_the_musket_is_a_two_hit_kill():
    """Done means 4 (GD1b): perfect TTK >= 1.0 s everywhere; musket >= 2.0 s, 50 <= dmg < 100."""
    for g, row in table().items():
        assert all(v is None or v >= 1.0 - 1e-9 for v in row.values()), (g, row)
    assert all(v >= 2.0 - 1e-9 for v in table()["musket"].values())
    assert 50 <= F.GUNS["musket"]["dmg"] < F.HP


def test_bots_against_a_strafing_target_up_close():
    """Bot aim against a 250/s strafe: close is the blunderbuss."""
    got, ttks = best(table("strafe"), 150)
    assert got == "blunderbuss", ttks


def test_the_brief_table_within_a_tenth_of_a_second():
    """The plan's table (owner 3e65ed4f), perfect aim."""
    brief = {"musket": [2.0] * 7, "blunderbuss": [1.2, 1.2, 2.4, None, None, None, None],
             "volley": [1.8, 1.8, 1.8, 2.0, 2.2, 2.7, 4.9], "mortar": [4.0] * 6 + [None]}
    t = table()
    for g, cells in brief.items():
        for d, want in zip(DISTS, cells):
            have = t[g][d]
            assert (have is None) == (want is None) and (want is None or abs(have - want) <= 0.1), (g, d, have, want)


def hit_chance(skill, d, gun_id, v=F.SPEED):
    """Chance that one ball of a bot of `skill` hits a target crossing at `v`: the lead it leaves out, plus its aim
    error (and the volley gun's spread)."""
    gun = F.GUNS[gun_id]
    mu = (1 - F.BOT_SKILL[skill]["lead"]) * v * d / gun["speed"]
    s = math.radians(gun.get("spread", 0))
    sig = sigma_of(d, "strafe", skill)
    return mean_over(-s, s, lambda a: p_lateral(mu + d * math.tan(a), sig)) if s else p_lateral(mu, sig)


@pytest.mark.parametrize("d", [150, 250, 450, 680])
@pytest.mark.parametrize("gun", ["musket", "volley"])
@pytest.mark.parametrize("v", [0, F.SPEED, F.JUMP["v"]])
def test_easy_bots_hit_less_than_normal_less_than_hard(gun, d, v):
    easy, normal, hard = (hit_chance(k, d, gun, v) for k in ("easy", "normal", "hard"))
    assert 0 < easy < normal < hard <= 1


def test_mortar_range_stays_on_screen_and_never_beats_the_musket_in_the_open():
    """Mortar range brief (feedback 2026-12-17, Done means 5): range 650, on screen; no shell beyond it; never the best
    gun in the open (its band is a word, not a distance); the Armory text is built from GUNS."""
    m = F.GUNS["mortar"]
    assert m["range"] == 650
    assert m["range"] < F.BOT_SCREEN[0] < F.VIEW
    t = table()
    row = t["mortar"]
    assert all(row[d] is None or row[d] > t["musket"][d] for d in DISTS)
    print("mortar range", m["range"], "| perfect TTK", " ".join("-" if v is None else f"{v:.1f}" for v in row.values()))
    assert row[680] is None and all(row[d] is not None for d in DISTS if d <= 650)
    assert m["desc"] == F.gun_desc(m)
