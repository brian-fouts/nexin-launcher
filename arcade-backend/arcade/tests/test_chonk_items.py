"""Chonk Sticks inventory items, fog radii and the rockless map, checked by math only (docs/arcade/chonk-sticks.md
"Inventory items brief", Done means 1-11; tech C31/C36/C39). Formulas from the brief's "Fog" and "Value model"; no game
ticks, no simulated matches. The items are data in chonk.py (ITEMS, FOG_*); nothing in the game reads them yet.
Run with -s for the table. Pending owner Q3 (river walking) and Q4 (1v1/2v2 fog length): 1v1/2v2 rows are printed only,
and the fountain radius is a placeholder (60 / 90) in the Bouncy ray trace."""
import itertools
import math

import pytest

from arcade.games import chonk as ch
from arcade.tests import test_chonk_economy as ec
from arcade.tests import test_chonk_layout as lay

ITEMS = ch.ITEMS
PERMANENTS = [k for k, v in ITEMS.items() if v["kind"] == "permanent"]
CONSUMABLES = [k for k, v in ITEMS.items() if v["kind"] == "consumable"]
AIMS = ec.AIMS
BANDED = (3, 4, 5)  # team sizes the bands hold for (Q4: 1v1/2v2 printed only)
TABLE: list = []

# ---- model parameters (the brief's "Fog" and "Value model"; buyer's view) ----
CYC = ec.throw_cycle(ec.BASE, ec.BASE, 35)  # speed and length brief: the chain cycle at base (was THROW_CYCLE 3.1)
C0 = ch.BASE_R + ch.HOOK_R  # base corridor
T_TYP = ch.D_TYP / ch.HOOK_SPEED  # typical flight
STRIP_A = (ch.FIGHT_RANGE - ch.RIVER_W) * ch.H  # fight strip area (165k; the map strip, not the curve brief base hook)
TIP_DEPTH = 146  # mean hook-tip depth into the enemy bank (half the reach budget 292)
AGE_ERR, AGE_SHARE, FOG_ERR_CAP = 125, 0.5, 150  # fog aim error = min(cap, run speed x share x info age)
HITS_PER_KILL = 1.8
G_K = ch.TEAM_SHARE + ch.BOUNTY_BASE + ch.BOUNTY_PER_LEVEL * 8  # kill gold to the killer (e35ee13e: 192, was 136)
F_IN = 0.5  # Flare: share of the lit enemies that stay in the light
WALL_COVER, WALL_OWN_BOUNCE = 0.5, 0.25  # Wall: incoming throws it stops / own throws it bounces, behind it
TOTEM_IN, TOTEM_WOUNDED, TOTEM_USEFUL = 0.5, 1.5, 0.5  # time in radius, wounded allies, heal not wasted
K_RET = 0.25  # Backhook: an empty return meets a chonk that already dodged once
F_BOUNCE, BOUNCE_PATH = 0.10, 1.6  # Bouncy: share of throw cycles a bounce adds, its path x D_TYP
GRAPPLE_ANCHOR, GRAPPLE_REACT = 0.3, 0.4  # Grapple: an anchor in range, the player reacts in time
ARM_CHANCE = 0.2  # Arm: an ally within grab range and a seen enemy within throw range when it is up
MINE_FOOT = 3 * math.pi * (ITEMS["mines"]["params"]["trigger"] + ch.BASE_R) ** 2  # 3 mines' trigger area


def note(line):
    TABLE.append(line)


# ---- fog (Q2) ----
def p_point(e, e_fog=0.0):
    """P(hit) of a base throw at D_TYP (the brief's point formula)."""
    return C0 / (C0 + e + ch.BASE_SPEED * T_TYP + e_fog)


def fog_err(n, scout=1.0):
    """Aim error from stale information: n friendly throws a cycle each sweep 2 r L + pi r^2 of the fight strip."""
    r = ch.FOG_TIP_R
    sweep = 2 * r * TIP_DEPTH + math.pi * r * r
    lam = n * min(1.0, scout * sweep / STRIP_A) / CYC
    return min(FOG_ERR_CAP, AGE_ERR * AGE_SHARE / lam)


def fog_factor(n, e):
    return p_point(e) / p_point(e, fog_err(n))


# ---- match context ----
def match_progress(n, e, spend):
    """(share of the match gone, match length s, deaths per player per match) when a player has spent `spend` levels."""
    stretch = ec.ttk(ec.even(12), ec.even(12), e + fog_err(n)) / ec.ttk(ec.even(12), ec.even(12), e)
    rows = [ec.match_levels(n, w, lo, e, stretch) for w, lo in ec.SCORES]
    levels = sum(x for r in rows for x in r) / (2 * len(rows))
    deaths = sum(w + lo for w, lo in ec.SCORES) / (2 * len(ec.SCORES)) / n  # per player per match
    start = ch.START_GOLD / ch.SHOP_PRICE
    length = stretch * ec.KILLS * ec.ttk(ec.even(12), ec.even(12), e) / n
    return min(1.0, max(0.0, (spend - start) / (levels - start))), length, deaths


def lives_used(n, e, spend):
    """Uses of a once-per-life consumable by the time a player has spent `spend` levels of gold: 1 + deaths so far."""
    frac, _, deaths = match_progress(n, e, spend)
    return 1 + deaths * frac


def uses_so_far(item, n, e, spend):
    """Once per life, but never more often than the item's recast cooldown allows (the Wall)."""
    uses = lives_used(n, e, spend)
    recast = ITEMS[item]["params"].get("recast")
    if recast:
        frac, length, _ = match_progress(n, e, spend)
        uses = min(uses, 1 + frac * length / recast)
    return uses


def ctx(n, e, spend):
    ef = fog_err(n)
    ref = ec.even(spend, ec.BALANCED)
    return {"n": n, "e": e, "E": e + ef, "P": p_point(e), "Pf": p_point(e, ef),
            "life": ec.ttk(ref, ref, e + ef), "S": spend}


# ---- per-item effects on the holder: off = more kills dealt, dfn = share of incoming hits avoided, hp = extra HP a life
def fx_flare(c):
    p = ITEMS["flare"]["params"]
    return {"off": min(1.0, p["secs"] / c["life"]) * F_IN * (c["P"] / c["Pf"] - 1)}


def fx_wall(c):
    p = ITEMS["wall"]["params"]
    share = min(1.0, p["secs"] / max(c["life"], p["recast"]))  # review 1: uptime limited by the recast
    return {"dfn": share * WALL_COVER, "off": -share * WALL_OWN_BOUNCE}


def fx_totem(c):
    p = ITEMS["totem"]["params"]
    team_hp = p["hps"] * p["secs"] * TOTEM_IN * TOTEM_WOUNDED * TOTEM_USEFUL
    return {"hp": team_hp / TOTEM_WOUNDED}  # the holder's share (one of the wounded)


def fx_backhook(c):
    return {"off": (1 - c["Pf"]) * K_RET * ch.CHOMP_DMG / (ch.HOOK_DMG + ch.CHOMP_DMG)}


BOUNCE_HITS_AT = 1  # balance brief 2026-12-17: a bounce shot's hit comes after about one bounce (x falloff^1)


def fx_bouncy(c):
    """F_BOUNCE of the throw cycles find a target only by a bounce (else no throw): they hit at P over the longer path
    (BOUNCE_PATH x D_TYP), for falloff^BOUNCE_HITS_AT of a hit's damage (2026-12-17: x0.75 a bounce). The longer tip
    path also scouts for the team (credited per holder)."""
    p_long = C0 / (C0 + c["E"] + ch.BASE_SPEED * BOUNCE_PATH * T_TYP)
    reach = F_BOUNCE * p_long / c["Pf"] * ITEMS["bouncy"]["params"]["falloff"] ** BOUNCE_HITS_AT
    base = ec.even(c["S"], ec.BALANCED)
    e_scout = c["e"] + fog_err(c["n"], 1 + F_BOUNCE / c["n"])
    scout = ec.rate(base, base, e_scout) / ec.rate(base, base, c["E"]) - 1
    return {"off": reach + scout}


def fx_grapple(c):
    cd = ITEMS["grapple"]["cd"]
    incoming = cd * c["Pf"] / CYC  # hits aimed at you per cooldown
    return {"dfn": min(1.0, incoming) * GRAPPLE_ANCHOR * GRAPPLE_REACT / incoming}


def fx_arm(c):
    p = ITEMS["arm"]
    dps = (p["params"]["dmg_thrown"] + p["params"]["dmg_landed"]) / p["cd"] * ARM_CHANCE
    return {"off": dps / ((ch.HOOK_DMG + ch.CHOMP_DMG) * c["Pf"] / CYC)}


GRAPPLE_PICK, BROKEN_DRAGS = 1 / 5, 0.05  # River brief: share of enemies with a Grapple; drags that stop mid-river


def water_walkers(c):
    """Enemy chonks a second that end up walking in the river (River brief): Grapple-to-fountain casts (pick share x
    1 per cooldown x anchor use) + broken drags."""
    grapple = GRAPPLE_PICK / ITEMS["grapple"]["cd"] * GRAPPLE_ANCHOR
    return grapple + BROKEN_DRAGS * c["Pf"] / CYC


def fx_mines(c):
    p = ITEMS["mines"]["params"]
    survivors = c["Pf"] / CYC * (1 - 1 / HITS_PER_KILL)  # chonks you drag over that live, a second
    p_trig = min(1.0, 2 * MINE_FOOT / STRIP_A)  # a survivor walking your strip crosses a trigger circle
    p_water = min(1.0, 2 * MINE_FOOT / (ch.RIVER_W * ch.H))  # a water walker crosses one (mines in the river)
    trig = min(p["live"] / p["refill"], survivors * p_trig + water_walkers(c) * p_water)
    return {"off": p["dmg"] * trig / ((ch.HOOK_DMG + ch.CHOMP_DMG) * c["Pf"] / CYC)}


def bleed_per_drag(d):
    """Bloodletter: what a drag of d u bleeds (e35ee13e step 5: per_100 per 100 u pulled, no cap)."""
    return ITEMS["bloodletter"]["params"]["per_100"] * d / 100


def fx_bloodletter(c):
    """Every enemy hit is a drag (the chain home, about D_TYP): it bleeds bleed_per_drag(D_TYP) on top of the hook and
    the chomp (flat: armor and the damage stat don't change it), so kills come that much sooner."""
    b = ec.even(c["S"], ec.BALANCED)
    per_hit = ec.hit(ch.HOOK_DMG, b, b) + ec.hit(ch.CHOMP_DMG, b, b)
    return {"off": bleed_per_drag(ch.D_TYP) / per_hit}


FX = {"flare": fx_flare, "wall": fx_wall, "totem": fx_totem, "backhook": fx_backhook, "bouncy": fx_bouncy,
      "grapple": fx_grapple, "arm": fx_arm, "mines": fx_mines, "bloodletter": fx_bloodletter}


def cost_levels(items, c):
    """Price in levels: a permanent once, a consumable once per life so far (bought again after each death)."""
    return sum(ITEMS[i]["price"] / ch.SHOP_PRICE
               * (uses_so_far(i, c["n"], c["e"], c["S"]) if ITEMS[i]["kind"] == "consumable" else 1) for i in items)


def mods(items, c):
    off, keep, hp = 0.0, 1.0, 0.0
    for i in items:
        f = FX[i](c)
        off += f.get("off", 0.0)
        keep *= 1 - f.get("dfn", 0.0)
        hp += f.get("hp", 0.0)
    return off, keep, hp


def kd_items(items_a, items_b, n, e, spend, style=None):
    """A's kills per death at equal spend: each side's stats are an even spread of the six balanced stats (or of a
    build `style`'s stats) with what is left after its items; fog as extra aim error; items as off/dfn/hp factors."""
    c = ctx(n, e, spend)
    style = style or ec.BALANCED
    a = ec.even(max(0.0, spend - cost_levels(items_a, c)), style)
    b = ec.even(max(0.0, spend - cost_levels(items_b, c)), style)
    off_a, keep_a, hp_a = mods(items_a, c)
    off_b, keep_b, hp_b = mods(items_b, c)
    a_on_b = ec.ttk(a, b, c["E"]) / (1 + off_a) / keep_b * (1 + hp_b / ec.max_hp(b))
    b_on_a = ec.ttk(b, a, c["E"]) / (1 + off_b) / keep_a * (1 + hp_a / ec.max_hp(a))
    return b_on_a / a_on_b


# ---- per-use value of the consumables (payback) ----
def value_flare(n, e):
    p = ITEMS["flare"]["params"]
    d_hits = n * p["secs"] / CYC * F_IN * (p_point(e) - p_point(e, fog_err(n)))
    return d_hits / HITS_PER_KILL * G_K


def value_wall(n, e):
    p = ITEMS["wall"]["params"]
    pf = p_point(e, fog_err(n))
    saved = p["secs"] / CYC * WALL_COVER * pf
    lost = WALL_OWN_BOUNCE * (p["secs"] / CYC) * pf  # own throws bounced (one a throw cycle: e35ee13e brief 3)
    return (saved - lost) / HITS_PER_KILL * G_K


def value_totem(n, e):
    p = ITEMS["totem"]["params"]
    hp = p["hps"] * p["secs"] * TOTEM_IN * TOTEM_WOUNDED * TOTEM_USEFUL
    hits = hp / (ch.HOOK_DMG + ch.CHOMP_DMG)
    return hits / HITS_PER_KILL * G_K


VALUE = {"flare": value_flare, "wall": value_wall, "totem": value_totem}


# ==== Done means 1: the data ====
def test_item_data():
    assert len(ITEMS) == 9 and ch.INV_SLOTS == 6 and 0 < ch.SELL_BACK <= 0.5
    for k, v in ITEMS.items():
        assert v["kind"] in ("consumable", "permanent"), k
        assert v["price"] > 0 and v["charges"] >= 1 and v["cap"] >= 1 and v["cd"] >= 0, k
        assert v["effect"] == k and k in FX, k
        assert 0 < len(v["text"].encode()) <= 200, k  # C36
        if v["kind"] == "permanent":
            assert v["cap"] == 1 or k == "mines", k  # one per inventory (mines: 3 live)
    assert sum(len(v["text"].encode()) for v in ITEMS.values()) <= 9 * 200
    assert ch.FOG_TIP_R > 0 and ch.FOG_ALLY_R > 0
    w = ITEMS["wall"]
    recast = w["params"]["recast"]
    assert 150 <= recast <= 300 and w["cap"] == 1  # review 1: strong but rare, a second Wall would only wait
    assert f"Ready again {int(recast // 60)}:{int(recast % 60):02d} after placing" in w["text"]
    assert recast == 270 and "Ready again 4:30 after placing" in w["text"]  # e35ee13e brief 3
    assert ITEMS["arm"]["cd"] == 28.0
    t = ITEMS["totem"]["params"]
    assert t["hps"] * t["secs"] < ch.HP  # 20 s of healing stays under a full base bar
    b = ITEMS["bouncy"]["params"]
    assert b["adds"] == (0.3, 0.2, 0.1) and b["cap_x"] == 1.6 and b["max_bounces"] == 6 and b["falloff"] == 0.75
    assert "max_range" not in b  # the 2800 floor is gone
    bl = ITEMS["bloodletter"]
    assert bl["kind"] == "permanent" and bl["params"] == {"per_100": 2.4}  # e35ee13e step 5: no cap
    note("1  ITEMS: " + ", ".join(f"{k} {v['price']}g" for k, v in ITEMS.items())
         + f"; FOG_TIP_R {ch.FOG_TIP_R}, FOG_ALLY_R {ch.FOG_ALLY_R}")


# ==== Done means 2: fog factor ====
def test_fog_factor():
    for e in AIMS:
        row = {n: fog_factor(n, e) for n in ec.TEAM_SIZES}
        note(f"2  e={e}: fog TTK factor " + " ".join(f"{n}v{n} {v:.2f}" for n, v in row.items())
             + "  (1v1/2v2 printed only: Q4)")
        for n in BANDED:
            assert row[n] <= 1.8, (n, e)
        assert row[5] <= 1.5


# ==== Done means 3: consumables pay back in 1-3 uses ====


@pytest.mark.parametrize("item", CONSUMABLES)
def test_consumable_payback(item):
    parts = []
    for n in (3, 5):
        for e in AIMS:
            v = VALUE[item](n, e)
            pay = ITEMS[item]["price"] / v
            parts.append(f"{n}v{n} e={e} {v:.0f}g {pay:.1f}")
            assert 1.0 <= pay <= 3.0, (item, n, e, v, pay)
    note(f"3  {item} ({ITEMS[item]['price']}g): value per use, payback in uses: " + "; ".join(parts))


# ==== Done means 4: no uber item, no trap ====
COMBOS = [(i,) for i in ITEMS] + list(itertools.combinations(ITEMS, 2))
_KD: dict = {}


def kd_table(e):
    """Lowest and highest KD vs the even spread per item and pair, over 3v3-5v5 and spend 12 / 18."""
    if e not in _KD:
        worst = {}
        for n in BANDED:
            for spend in (12, 18):
                for combo in COMBOS:
                    v = kd_items(list(combo), [], n, e, spend)
                    lo, hi = worst.get(combo, (9.0, 0.0))
                    worst[combo] = (min(lo, v), max(hi, v))
        _KD[e] = worst
    return _KD[e]


@pytest.mark.parametrize("e", AIMS)
def test_items_kd_at_equal_spend(e):
    assert len(COMBOS) == 9 + 36
    worst = kd_table(e)
    note(f"4  e={e}: singles KD vs even (3v3-5v5, S 12/18): "
         + " ".join(f"{k} {worst[(k,)][0]:.2f}-{worst[(k,)][1]:.2f}" for k in ITEMS))
    pairs = {k: v for k, v in worst.items() if len(k) == 2 and "wall" not in k}
    lo_k, hi_k = min(pairs, key=lambda k: pairs[k][0]), max(pairs, key=lambda k: pairs[k][1])
    note(f"4  e={e}: 28 pairs without the Wall KD {pairs[lo_k][0]:.2f} ({'+'.join(lo_k)}) - "
         f"{pairs[hi_k][1]:.2f} ({'+'.join(hi_k)})")
    bad = {k: v for k, v in worst.items() if "wall" not in k and "bloodletter" not in k and (v[0] < 0.90 or v[1] > 1.10)}
    assert not bad, bad


# ==== balance brief 2026-12-17 (D5, D7): Bouncy and the Bloodletter priced inside KD 0.8-1.25, alone and in pairs ====
KD_BAND_1217 = (0.8, 1.25)
BUILD_STYLES = {  # the 5 build styles: an even spread over these stats
    "balanced": ec.BALANCED, "hook speed": ec.FIVE_PLUS_SPEED, "health stack": ["health", "armor"],
    "damage stack": ["damage", "hook_speed", "hitbox"], "runner": ["run_speed", "hook_speed", "hook_length"],
}


@pytest.mark.parametrize("item", ("bouncy", "bloodletter"))
def test_1217_items_in_kd_band(item):
    lo_b, hi_b = KD_BAND_1217
    rows = {}
    for e in AIMS:
        for k, v in kd_table(e).items():
            if item in k:
                lo, hi = rows.get(k, (9.0, 0.0))
                rows[k] = (min(lo, v[0]), max(hi, v[1]))
    lo_k, hi_k = min(rows, key=lambda k: rows[k][0]), max(rows, key=lambda k: rows[k][1])
    note(f"D  {item} {ITEMS[item]['price']}g: alone KD {rows[(item,)][0]:.2f}-{rows[(item,)][1]:.2f}, with each other "
         f"item {rows[lo_k][0]:.2f} ({'+'.join(lo_k)}) - {rows[hi_k][1]:.2f} ({'+'.join(hi_k)}) (band {lo_b}-{hi_b})")
    assert all(lo_b <= v[0] and v[1] <= hi_b for v in rows.values()), rows
    assert 350 <= ITEMS[item]["price"]


def bloodletter_gaps(price=None):
    """Bloodletter alone minus the best other permanent, per build style (spend 18, 3v3-5v5, both aims)."""
    old = ITEMS["bloodletter"]["price"]
    if price is not None:
        ITEMS["bloodletter"]["price"] = price
    try:
        gaps = {}
        for style, stats in BUILD_STYLES.items():
            for n in BANDED:
                for e in AIMS:
                    kd = {i: kd_items([i], [], n, e, 18, stats) for i in PERMANENTS}
                    g = kd["bloodletter"] - max(v for i, v in kd.items() if i != "bloodletter")
                    lo, hi = gaps.get(style, (9.0, -9.0))
                    gaps[style] = (min(lo, g), max(hi, g))
        return gaps
    finally:
        ITEMS["bloodletter"]["price"] = old


def test_bloodletter_is_the_e35ee13e_step_5_drain():
    bl = ITEMS["bloodletter"]
    assert bl["params"] == {"per_100": 2.4} and "cap" not in bl["params"]
    assert "2.4 HP per 100" in bl["text"] and "no cap" in bl["text"] and "softer" not in bl["text"]
    assert ch.HOOK_DMG == 35  # orchestrator override: no Bloodletter hit nerf
    assert bleed_per_drag(ch.D_TYP) == pytest.approx(16.4, abs=0.1) and bleed_per_drag(2000) == pytest.approx(48.0)


def test_bloodletter_price_is_closest_to_parity_in_400_700():
    """Orchestrator override: parity by price only, the price in 400-700 (25 g steps) whose worst build-style gap is
    smallest; 700 if none reaches the +0.05 rule."""
    worst = {p: max(hi for _, hi in bloodletter_gaps(p).values()) for p in range(400, 725, 25)}
    best = min(worst, key=lambda p: (worst[p], -p))
    note("D  Bloodletter worst gap over the best other permanent by price: "
         + ", ".join(f"{p} {g:+.3f}" for p, g in worst.items() if p % 100 == 0 or p == best))
    assert ITEMS["bloodletter"]["price"] == ch.BLOODLETTER_PRICE == 700
    fits = [p for p, g in worst.items() if g <= 0.05]
    assert fits or best == 700
    assert worst[700] <= worst[best] + 0.002  # (700 is the closest, up to the model's flat top)


def test_bloodletter_parity_in_every_build_style():
    """e35ee13e step 5: minus the best other permanent <= +0.05 in every build style but the runner, whose drags are
    the longest for its damage (+0.11 at most: the owner wants the Bloodletter to hit hard)."""
    gaps = bloodletter_gaps()
    note("D  Bloodletter minus best other permanent (spend 18): " + ", ".join(f"{s} {lo:+.2f}..{hi:+.2f}" for s, (lo, hi) in gaps.items()))
    assert all(hi <= (0.11 if s == "runner" else 0.05) for s, (_, hi) in gaps.items()), gaps


@pytest.mark.parametrize("e", AIMS)
def test_wall_kd_at_equal_spend(e):
    worst = kd_table(e)
    walls = {k: v for k, v in worst.items() if "wall" in k and "bloodletter" not in k}  # (+ Bloodletter: its own band)
    note(f"4  e={e}: Wall (recast {ITEMS['wall']['params']['recast']:.0f} s) and its 8 pairs KD {min(v[0] for v in walls.values()):.2f}-"
         f"{max(v[1] for v in walls.values()):.2f} (band 0.90-1.10)")
    assert all(0.90 <= v[0] and v[1] <= 1.10 for v in walls.values()), walls


@pytest.mark.parametrize("e", AIMS)
def test_no_item_vs_35_percent_items(e):
    """The no-item build vs a build with about 35% of its gold in items (one permanent, then consumables): both ways."""
    out = []
    for n in BANDED:
        for spend in (12, 18):
            for perm in PERMANENTS:
                kit = [perm]
                c = ctx(n, e, spend)
                for extra in ("flare", "totem", "wall"):
                    if cost_levels(kit + [extra], c) <= 0.35 * spend:
                        kit.append(extra)
                share = cost_levels(kit, c) / spend
                v = kd_items(kit, [], n, e, spend)
                out.append(v)
                lo, hi = KD_BAND_1217 if perm == "bloodletter" else (0.85, 1.15)  # (balance brief 2026-12-17)
                assert lo <= v <= hi and lo <= 1 / v <= hi, (n, spend, kit, share, v)
    note(f"4  e={e}: 35%-items build vs no-item build KD {min(out):.2f}-{max(out):.2f} (band 0.85-1.15)")


# ==== Done means 5: no one-hook kill ====
def test_no_hook_kill_without_a_mine():
    """Game-designer ruling (step 16, owner 9f9e2e5c): a hook alone never kills; dragging an enemy over your own mine
    is a set-up play, so hook + drag-mine + chomp may kill at high damage (printed), but never at base damage."""
    top = ec.build(damage=ch.SHOP_MAX_LEVEL)
    base = ec.hit(ch.HOOK_DMG, top, ec.BASE) + ec.hit(ch.CHOMP_DMG, top, ec.BASE)
    # Backhook adds no hook damage and is a separate throw, the Arm is its own action on a cooldown
    same_drag = {"backhook": ITEMS["backhook"]["params"]["hook_dmg"], "arm": 0.0}
    worst = base + sum(same_drag.values())
    arm = ec.hit(ITEMS["arm"]["params"]["dmg_thrown"] + ITEMS["arm"]["params"]["dmg_landed"], top, ec.BASE)
    mine = ec.hit(ITEMS["mines"]["params"]["dmg"] * ITEMS["mines"]["params"]["live"], top, ec.BASE)
    combo = base + ec.hit(ITEMS["mines"]["params"]["dmg"], top, ec.BASE)
    note(f"5  max hook + chomp {base:.1f} + same-drag item damage {sum(same_drag.values()):.0f} = {worst:.1f} "
         f"(< {ch.HP}); Arm at damage 20 {arm:.0f}, all 3 mines at once {mine:.1f}; drag-mine combo at damage 20 "
         f"{combo:.1f} (printed only)")
    assert base < ch.HP and arm < ch.HP and mine < ch.HP and worst < ch.HP
    assert ch.HOOK_DMG + ITEMS["mines"]["params"]["dmg"] + ch.CHOMP_DMG < ch.HP


# ==== Done means 6: item gold share for the bot buy policy ====
def bot_items_gold(lives, gold):
    """Bot policy (brief G7 + BOT_ITEM_SHARE): first shop 2 Flares, then one permanent (pid mod 5 over the five, so
    the mean price), then a Wall or a Totem each life while item gold stays under BOT_ITEM_SHARE of its spend."""
    perm = sum(ITEMS[p]["price"] for p in PERMANENTS) / len(PERMANENTS)
    small = (ITEMS["wall"]["price"] + ITEMS["totem"]["price"]) / 2
    core = 2 * ITEMS["flare"]["price"] + perm
    return core + min(small * max(0.0, lives - 1), max(0.0, ch.BOT_ITEM_SHARE * gold - core))


@pytest.mark.parametrize("e", AIMS)
def test_item_gold_share(e):
    for n in (3, 5):
        stretch = ec.ttk(ec.even(12), ec.even(12), e + fog_err(n)) / ec.ttk(ec.even(12), ec.even(12), e)
        shares, golds = [], []
        for w, lo in ec.SCORES:
            for lv, deaths in zip(ec.match_levels(n, w, lo, e, stretch), (lo / n, w / n)):
                gold = lv * ch.SHOP_PRICE
                shares.append(bot_items_gold(deaths + 1, gold) / gold)
                golds.append(gold)
        avg = sum(golds) / len(golds)
        afford = math.floor(0.35 * avg / min(ITEMS[p]["price"] for p in PERMANENTS))
        note(f"6  e={e} {n}v{n}: bot item gold share {100 * min(shares):.0f}-{100 * max(shares):.0f}% "
             f"(avg gold {avg:.0f}); permanents in a 35% item budget: {afford}")
        assert all(0.15 <= s <= 0.35 for s in shares), shares
        if n == 5:
            assert afford <= 2


# ==== Done means 7: Flare area ====
def test_flare_area():
    p = ITEMS["flare"]["params"]
    share = math.pi * p["radius"] ** 2 / (ch.BANK * ch.H)
    note(f"7  Flare r {p['radius']}: {100 * share:.0f}% of a bank at most, {p['per_team']} per team, {p['secs']} s")
    assert p["radius"] <= 300 and share <= 0.40 and p["per_team"] == 2 and p["secs"] == 10
    assert p["range"] <= ch.HOOK_RANGE and set(p["sides"]) <= {"river", "enemy"}


# ==== Done means 8: Bouncy back-wall shot (unfolded ray trace on the rockless map) ====
def _first_contact(x0, y0, dx, dy, cx, cy, rad):
    """Distance along the unit ray from (x0, y0) to its first point within rad of (cx, cy), or None."""
    fx, fy = x0 - cx, y0 - cy
    b = fx * dx + fy * dy
    c = fx * fx + fy * fy - rad * rad
    disc = b * b - c
    if disc < 0:
        return None
    t = -b - math.sqrt(disc)
    return t if t >= 0 else (0.0 if c <= 0 else None)


OFFSETS = [k / 10 for k in range(-9, 10)]  # aim points across the hit corridor (x its half width)


def bouncy_shot(x0, y0, xt, yt, fountain_r, rng0=ch.HOOK_RANGE):
    """A throw from (x0, y0) on the left bank that bounces off the left (own back) wall, then the right (enemy back)
    wall, and hits the enemy at (xt, yt) from behind, with Bouncy's range rule. Walls are mirrors, so the path is a
    straight line to an image of the target at x = xt - 2W in the plane unfolded across x = 0 and x = -W (and across
    y = 0, y = H for top/bottom bounces). rng0: the throw's range. Returns (path length, bounces) of the shortest one
    found, or None."""
    p = ITEMS["bouncy"]["params"]
    W, H = ch.W, ch.H
    hit_r = ch.BASE_R + ch.HOOK_R
    fr = fountain_r + ch.HOOK_R
    ys = [yt + 2 * j * H for j in range(-2, 3)] + [-yt + 2 * j * H for j in range(-2, 3)]
    # every image of the real target and the fountain the unfolded line can meet (legs 2 and 3)
    targets = [(x, y) for x in (-xt, xt - 2 * W) for y in ys]
    fountains = [(x, ch.H / 2 + j * H) for x in (-ch.MID, ch.MID - 2 * W) for j in range(-4, 5)]
    best = None
    for ty in ys:
        tx = xt - 2 * W
        for off in OFFSETS:
            dx, dy = tx - x0, ty - y0
            d = math.hypot(dx, dy)
            ux, uy = dx / d, dy / d
            ax, ay = tx - uy * off * hit_r, ty + ux * off * hit_r  # aim across the corridor
            dx, dy = ax - x0, ay - y0
            d = math.hypot(dx, dy)
            ux, uy = dx / d, dy / d
            sx, sy = x0 + ux * ch.BASE_R, y0 + uy * ch.BASE_R  # the hook leaves the body edge
            t_hit = _first_contact(sx, sy, ux, uy, tx, ty, hit_r)
            if t_hit is None:
                continue
            if any((t := _first_contact(sx, sy, ux, uy, cx, cy, hit_r)) is not None and t < t_hit - 1e-6
                   for cx, cy in targets if (cx, cy) != (tx, ty)):
                continue  # meets the enemy earlier (from the front)
            if any((t := _first_contact(sx, sy, ux, uy, cx, cy, fr)) is not None and t < t_hit for cx, cy in fountains):
                continue  # blocked by the fountain (a reflection there is another shot; not needed here)
            walls = [(0 - sx) / ux, (-W - sx) / ux]
            if uy:
                ex, ey = sx + ux * t_hit, sy + uy * t_hit
                lo, hi = sorted((sy, ey))
                walls += [(j * H - sy) / uy for j in range(math.floor(lo / H) + 1, math.floor(hi / H) + 1)]
            walls = sorted(t for t in walls if 0 <= t <= t_hit)
            rng, ok = float(rng0), len(walls) < p["max_bounces"]  # (the 6th bounce sends it home)
            for i, t in enumerate(walls):  # every wall bounces; the first 3 add length (balance brief 2026-12-17)
                if t > rng:
                    ok = False
                    break
                rng = ch.bouncy_range(p, rng0, i + 1)
            if ok and t_hit <= rng and (best is None or t_hit < best[0]):
                best = (t_hit, len(walls))
    return best


def back_wall_level(fountain_r):
    """The lowest hook length level from which every spot up to 250 off the own back wall (x0 23-250, 6 heights) has a
    Bouncy shot at an enemy mid-bank (balance brief 2026-12-17: the 2800 floor is gone, so short hooks can't), with the
    worst path and the bounces used there; None if not even at max level."""
    xt = ch.RIVER_R + ch.BANK / 2  # an enemy mid-bank
    heights = (ch.H / 4, ch.H / 2, 3 * ch.H / 4)
    for lv in range(ch.SHOP_MAX_LEVEL + 1):
        rng0, worst, bounces, ok = ch.hook_range_at(lv), 0.0, set(), True
        for x0 in list(range(ch.BASE_R + 1, 250, 19)) + [250]:
            for y0 in (ch.BASE_R + 20, ch.H / 4, ch.H / 2, ch.H / 2 + 40, 3 * ch.H / 4, ch.H - ch.BASE_R - 20):
                shots = [s for s in (bouncy_shot(x0, y0, xt, yt, fountain_r, rng0) for yt in heights) if s]
                if not shots:
                    ok = False
                    break
                worst = max(worst, *(s[0] for s in shots))
                bounces |= {s[1] for s in shots}
            if not ok:
                break
        if ok:
            return lv, rng0, worst, bounces
    return None


@pytest.mark.parametrize("fountain_r", (ch.FOUNTAIN_R, 60, 90))
def test_bouncy_back_wall_shot(fountain_r):
    found = back_wall_level(fountain_r)
    assert found is not None  # the extreme hook still makes it
    lv, rng0, worst, bounces = found
    p = ITEMS["bouncy"]["params"]
    note(f"8  fountain r {fountain_r}: a back-wall shot at an enemy mid-bank from every spot <= 250 off the back wall "
         f"from hook length {lv} (range {rng0:.0f}, cap {ch.bouncy_cap(p, rng0):.0f}); longest path {worst:.0f}, "
         f"bounces {sorted(bounces)}")
    assert worst <= ch.bouncy_cap(p, rng0) and max(bounces) < p["max_bounces"]
    assert ch.HOOK_RANGE < ch.W  # without Bouncy a base hook can't even cross the map


# ==== Done means 9: levels per match, fog-stretched ====
@pytest.mark.parametrize("e", AIMS)
def test_levels_per_match_with_fog(e):
    for n in BANDED:
        stretch = ec.ttk(ec.even(12), ec.even(12), e + fog_err(n)) / ec.ttk(ec.even(12), ec.even(12), e)
        levels = [x for w, lo in ec.SCORES for x in ec.match_levels(n, w, lo, e, stretch)]
        note(f"9  e={e} {n}v{n}: match x{stretch:.2f} (fog), {min(levels):.1f}-{max(levels):.1f} levels")
        assert all(20 <= x <= 35 for x in levels), (n, levels)  # e35ee13e brief: longer matches, 20-35


# ==== Done means 10: the rockless map ====
@pytest.fixture
def rockless(monkeypatch):
    slots, fallback = dict(ch._SLOTS), dict(ch._FALLBACK)
    monkeypatch.setattr(ch, "ROCKS", [])
    monkeypatch.setattr(ch, "_OBSTACLES", [[(x, y, x + w, y + h) for x, y, w, h in ch.SHOPS if ch.bank_of(x + w / 2) == t]
                                           for t in (0, 1)])
    ch._SLOTS.clear()
    ch._FALLBACK.clear()
    ch.build_spawn_tables()
    yield
    ch._SLOTS.clear()
    ch._FALLBACK.clear()
    ch._SLOTS.update(slots)
    ch._FALLBACK.update(fallback)


def wall_rect_ok(rect, team, r):
    """A Wall's legality (brief): own bank or river, >= enemy_edge_gap from the enemy river edge, on the field, gaps to
    the edges / stall 0 or >= min_gap, clear of the stall's SHOP_REACH band and the spawn slots."""
    p = ITEMS["wall"]["params"]
    x, y, w, h = rect
    if x < 0 or y < 0 or y + h > ch.H or x + w > ch.RIVER_R - p["enemy_edge_gap"]:
        return False
    for g in (x, y, ch.H - y - h):
        if 0 < g < p["min_gap"]:
            return False
    sg = lay.rect_gap(rect, ch.SHOPS[team])
    if sg < max(p["min_gap"], ch.SHOP_REACH + 2 * r):
        return False
    return all(ch.stall_gap(sx, sy, rect) >= r for sx, sy in ch.spawn_slots(team, r))


def sheltered(px, py, rect):
    """The Wall hides a chonk centred at (px, py) from at least half of the enemy river edge."""
    n = lay.SOURCES
    hid = sum(ch.seg_hits_rect(ch.RIVER_R, ch.H * (k + 0.5) / n, px, py, rect) for k in range(n))
    return hid >= n / 2


@pytest.mark.parametrize("r,limit", [(lay.R0, 1.0), (lay.R6, 2.5)])
def test_rockless_wall_from_every_spawn(rockless, r, limit):
    p = ITEMS["wall"]["params"]
    worst = 0.0
    for sx, sy in ch.spawn_slots(0, r)[:ch.Game.TEAM_SEATS]:
        best = math.inf
        for px in range(r, ch.RIVER_L - r, 10):
            for py in range(r, ch.H - r + 1, 10):
                d = math.hypot(px - sx, py - sy)
                if d >= best or not ch._spot_ok(0, px, py, r):
                    continue
                wx = px + r + 4  # the Wall's near face 4 in front of the body (toward the river)
                for wy in (py - p["h"] / 2, 0, ch.H - p["h"]):
                    rect = (wx, wy, p["w"], p["h"])
                    if math.hypot(wx + p["w"] / 2 - px, wy + p["h"] / 2 - py) <= p["range"] \
                            and wall_rect_ok(rect, 0, r) and sheltered(px, py, rect):
                        best = d
                        break
        worst = max(worst, best / lay.speed(r))
    note(f"10 rockless r {r}: worst spawn slot to a spot behind a legal Wall {worst:.2f} s (<= {limit})")
    assert worst <= limit


def test_rockless_spawns_walks_and_shop_paths(rockless):
    assert ch.ROCKS == []
    for r in ch.SPAWN_RADII:
        lay.test_full_team_respawns_at_once(r)
        lay.test_slot_ring_and_walk_out_lanes_are_rock_free(r)
    for r, lo, hi in ((lay.R0, 2.0, 4.0), (lay.R6, 0.0, 6.0)):
        start = ch.spawn_slots(0, r)[0]
        d = min(ch.dist(*start, ch.RIVER_L - r, gy) for gy in range(r, ch.H - r + 1, 5))  # no rocks: straight
        note(f"10 rockless r {r}: first slot to the river edge {d:.0f} u = {d / lay.speed(r):.2f} s (band {lo}-{hi})")
        assert lo <= d / lay.speed(r) <= hi
    for r in (lay.R0, lay.R6):
        lay.test_path_to_shop_from_a_start_grid(r)
    note("10 rockless: full-team respawns, walk-out lanes and paths to the shop pass for every chonk size")


def test_zz_print_table():
    for line in TABLE:
        print(line)
