"""Chonk Sticks: team hook-shot arena (docs/arcade/chonk-sticks.md).
Two teams of chonks on either bank of a river. Throw your hook-on-a-stick (click) to drag an enemy over to your
side and chomp them. Every kill makes you chonkier: bigger, longer hook, but slower. Bullseye (center hit) =
instant kill. Hook a teammate to rescue them, hook the river snacks for power-ups, and hooks that collide clang."""
import math

from . import route
from .base import BaseGame, Sightings, circle_rect_push, clamp, dist, num, r1, seg_circle_hit

# Owner 2026-12-12 (round 2 step 5): "we need to use the whole screen - not just a sliver. widen the map", "its too
# crowded, space things out more", "the river should be wider". The map is 2.66:1 (review 1: the play area is 2.94:1
# at 1280x720 and 2.41:1 at 1920x1080; the frontend draws the <= 10% left over as scenery). The bank is as deep as a
# chonk 0 walks in 4.0 s from its first slot (540) and H as tall as 2x today's walkable bank per chonk needs (612);
# the river takes the rest of the width (docs/arcade/chonk-sticks.md "Map rescale brief"). Every other position
# derives from W, H and RIVER_W.
RIVER_W = 548
BANK = 540
W, H = 2 * BANK + RIVER_W, 612
RIVER_L, RIVER_R = BANK, BANK + RIVER_W
BOT_MEMORY = 3.0  # s a bot remembers an enemy it lost sight of (owner 2026-12-11: bots aren't omniscient)
BOT_BLIND_HOOK = 0.015  # chance a tick a bot hooks at a remembered (unseen) enemy
# step 7 headshot brief (D4): chance a tick an off-cooldown bot throws at a dragged enemy in sight and range (headshot)
# or at a dragged ally whose dragger is an enemy (save). Formula in test_chonk_headshot.py: bot headshot share ~12%.
# Headshot tuning (revised for hook speed 1230): brief 0.02 / 0.03 (~13 usable ticks per drag). The one 60 bot-minute
# calibration pass measured 17.3% headshots (band 8-15%) and 4.2% saves (in band), so BOT_HEADSHOT was scaled once by
# 11 / 17.3 and rounded; then stop (docs/arcade/chonk-sticks.md "Headshot tuning build").
BOT_HEADSHOT = 0.013
BOT_SAVE = 0.03
# A returning hook with a chonk on it flies at this x its speed (empty and snack returns: full speed): drags last
# 0.75-1.09 s and a teammate within 0.43 x the remaining drag behind the victim can save them (headshot tuning brief).
DRAG_SPEED = 0.7
MID = (RIVER_L + RIVER_R) / 2
HP = 100
BASE_R, BASE_SPEED = 22, 125  # owner: "the characters move too fast. they should move at about half this pace"
LEVEL_R, LEVEL_SLOW = 3, 8  # per kill level: +3 body radius, -8 u/s run speed (chonk 6 = 77 u/s, 0.62x a chonk 0)
# economy model's typical throw distance (test_chonk_economy.py): a quarter of the way into the enemy bank
D_TYP = RIVER_W + BANK // 4
# base range: from your river edge, half way into the enemy bank (the fight strip is range - RIVER_W deep); no
# kill-level term (step 6 sells range as an upgrade). Hook speed: owner 2026-12-12 "the hook starts off too fast. it
# needs to be about half this speed at level 1 and then get faster through upgrades": half of 2460 (1.8 x D_TYP, typical
# flight 0.56 s); the shop's +7%/level takes it to 2952 at level 20.
HOOK_SPEED, HOOK_RANGE, HOOK_R, HOOK_CD = 1230, RIVER_W + BANK // 2, 13, 2.6
HOOK_DMG, CHOMP_DMG = 35, 30
BULLSEYE = 7  # hit within this of the center = instant kill
MAX_CHONK = 6
# owner 2026-12-11: "invincible for 5 seconds after spawning or until taking a non-shop action"
RESPAWN, SHIELD = 3.0, 5.0
BOT_SHIELD_IDLE = (1.0, 2.0)  # a freshly spawned bot stands this long (s) before moving or throwing (G4)
BOT_REACT = 0.29  # s: bots dodge / drop the spawn idle when an enemy hook is this far out in flight time
SNACK_LANE = 0.16  # the snack drifts between this fraction of H from either edge


def make_rocks(bank, h, river_w):
    """Left-bank rocks (x, y, w, h) from the map's size: two walls flush with the top and bottom edges near the river
    (the shade to duck behind) and two blocks in front of the stall with a lane between them (the cover pocket near the
    spawn slots). Every gap is 0 or >= a chonk-6 diameter + 8 (tests/test_chonk_layout.py)."""
    return [(round(x * bank), round(y * h), round(w * bank), round(hh * h)) for x, y, w, hh in _LAYOUT]


# fractions of (BANK, H, BANK, H): the layout scales with the map (C24)
_LAYOUT = [(0.74, 0.0, 0.085, 0.195), (0.74, 0.805, 0.085, 0.195), (0.33, 0.155, 0.11, 0.265), (0.33, 0.58, 0.11, 0.265)]
_LEFT = make_rocks(BANK, H, RIVER_W)
ROCKS = _LEFT + [(W - x - w, H - y - h, w, h) for x, y, w, h in _LEFT]
SNACKS = ["speed", "double", "big", "heal"]

# Economy + shop (docs/arcade/chonk-sticks.md "Economy + shop numbers"; unused until plan 2026-12-08 step 5).
# Bands checked by math in tests/test_chonk_economy.py.
SHOP_PRICE = 100  # gold per level, flat
SHOP_MAX_LEVEL = 20  # per stat
SHOP_STATS = ["hook_speed", "hitbox", "run_speed", "health", "damage", "armor", "hook_length"]
START_GOLD = 300
PASSIVE_GOLD = 1.0  # per second
TEAM_SHARE = 100  # each member of the killing team
BOUNTY_BASE, BOUNTY_PER_LEVEL = 20, 2  # killer: base + per level the victim bought
COMEBACK_STEP, COMEBACK_CAP = 0.15, 2.0  # trailing team's share x (1 + step x deficit), at most cap
COMEBACK_FROM = 2  # ... when trailing by at least this many kills ("Trailing by 2+")
# per bought level: hook speed and run speed are fractions of the base (run speed multiplies the chonk-level speed),
# hitbox px of hook radius, health max HP, damage fraction of hook + chomp, armor flat per hit
HOOK_SPEED_GAIN = 0.07
HITBOX_GAIN = 1.25
RUN_SPEED_GAIN = 0.045
HEALTH_GAIN = 4
DAMAGE_GAIN = 0.025
ARMOR_GAIN = 0.55
# round 2 step 6 (owner: "hook length needs to be an upgrade"): flat u of hook range per level. Owner 2026-12-12: "hook
# length should upgrade a lot faster. by level 5 i should be able to touch the far side from my far side. by level 10 i
# should be able to bounce my hook off of their back wall and into the river". A chonk 0 at its own back wall throws
# from its body edge (2 x BASE_R from the wall) and touches the far wall with the hook's edge: W - 2 x 22 - 13 = 1571.
# 155/level: level 5 = 1593 (touches it), level 10 = 2368 (bounces off their back wall and flies 797 back, to x 818:
# the middle of the river). tests/test_chonk_hook_length.py checks both. Kill levels add no range.
HOOK_LENGTH_GAIN = 155
OUTRANGED_BY = 1  # death tip "Out-ranged": the killer's hook length is at least this many levels above yours (one
# level is 155 u since owner 2026-12-12; it was 5 levels at 6 u each)
ARMOR_FLOOR = 0.4  # a hit never drops below this share of its raw damage
HOOK_R_CAP = 38  # hook radius incl. the big snack (step 6 fix round 3: was 40; hitbox 20 alone is 38)
BIG_SNACK_R = 13  # big snack adds this to the hook radius (was x2)
BULLSEYE_ARMOR = 0.025  # bullseye window x (1 - this x armor level)
# the shop (plan 2026-12-08 step 5): one stall per bank in the middle of its outer edge (Left team: left edge, Right
# team: right edge). Solid to walk into (hooks fly over it); usable only very close: your body within SHOP_REACH of it.
# Round 2 step 5 review 3: the solid rect is the stall's whole drawn footprint (the model's 36 u counter plus the
# baked sprite's 16 u that reaches behind it: arcade-frontend chonkStallLogic STALL_BACK), its back at the map edge, so
# nothing hangs off the map and the view needs no pad.
STALL_FOOT_W, STALL_BACK = 36, 16
SHOP_W, SHOP_H = STALL_FOOT_W + STALL_BACK, 60
SHOPS = [(0, H / 2 - SHOP_H / 2, SHOP_W, SHOP_H), (W - SHOP_W, H / 2 - SHOP_H / 2, SHOP_W, SHOP_H)]
SHOP_REACH = 24
STAT_LABELS = {"hook_speed": "Hook speed", "hitbox": "Hook size", "run_speed": "Run speed", "health": "Health",
               "damage": "Damage", "armor": "Armor", "hook_length": "Hook length"}
GOLD_SOURCES = ["start", "team", "comeback", "bounty", "passive"]
BOT_SHOP_AT = 3  # a bot walks to its shop once it can afford this many levels
FAR_HOOK = 0.8 * HOOK_RANGE  # a hit from farther than this counts as "hooked from far" (death tip)

# ---- Inventory items (inventory step 1: docs/arcade/chonk-sticks.md "Inventory items brief"). DATA ONLY: nothing in
# the game reads these yet (step 2 wires them in; the rocks stay until step 4). Checked by math in
# tests/test_chonk_items.py (value/payback, KD bands at 3v3-5v5, Bouncy ray trace). Pending owner Q3 (river walking) and
# Q4 (1v1/2v2 fog length): no fountain radius or river-walk number is set here.
INV_SLOTS = 6
SELL_BACK = 0.5  # sell refund = floor(SELL_BACK x price x charges_left / charges) (tech C34)
# fog (owner Q2): the enemy bank is fogged; it is lifted within these radii of a friendly hook tip (out and back) and
# of an ally standing on the enemy bank (2 x a chonk-6 diameter). Walls don't block sight.
FOG_TIP_R = 140
FOG_ALLY_R = 160
# bot item policy (brief G7, built in step 2): first shop 2 Flares, then one permanent (pid mod 5 over the five), then a
# Wall or Totem only while its item gold stays under this share of everything it has spent
BOT_ITEM_SHARE = 0.30
# id -> kind, price, charges per buy, stack cap per slot, cooldown s, effect key, one-line text (<= 200 B, tech C36),
# effect params. Placement ranges are from the user's centre; sides: "own" = own bank, "river", "enemy" = enemy bank.
ITEMS = {
    "flare": {
        "kind": "consumable", "price": 80, "charges": 1, "cap": 3, "cd": 1.0, "effect": "flare",
        "text": "Throw at the cursor: lifts the fog in a 200 radius for 10 s (both teams see the flame).",
        "params": {"range": HOOK_RANGE, "flight": 0.4, "sides": ("river", "enemy"), "radius": 200, "secs": 10.0,
                   "team_shared": True, "enemy_sees": True, "works_while_dead": True, "per_team": 2,
                   "reveals": ("chonk", "mine", "totem")},
    },
    "wall": {
        "kind": "consumable", "price": 110, "charges": 1, "cap": 1, "cd": 1.0, "effect": "wall",
        "text": "Plant a palisade within 300: stops hooks and walkers. Gone after 10 enemy hook hits or 60 s. "
                "Ready again 4:10 after placing.",
        # recast: a per-player cooldown from placement that survives death (review 1: strong but rare); the smallest
        # value in 150-300 s that puts the Wall and its pairs in the KD band (tests/test_chonk_items.py)
        "params": {"recast": 250.0, "w": 24, "h": 120, "range": 300, "sides": ("own", "river"), "enemy_edge_gap": 20, "hits": 10,
                   "secs": 60.0, "blocks_walk": True, "blocks_hooks": True, "blocks_sight": False,
                   "per_player": 1, "per_team": 3, "min_gap": 2 * (BASE_R + LEVEL_R * MAX_CHONK) + 8},
    },
    "totem": {
        "kind": "consumable", "price": 30, "charges": 1, "cap": 2, "cd": 1.0, "effect": "totem",
        "text": "Plant within 250: heals every chonk within 110 (enemies too) 1.25 HP/s for 20 s. One enemy hook kills it.",
        "params": {"range": 250, "sides": ("own", "river"), "radius": 110, "hps": 1.25, "secs": 20.0, "body_r": 14,
                   "per_player": 1, "stacks": False, "killed_by": ("enemy_hook", "enemy_mine", "enemy_arm_landing"),
                   "own_hooks_pass": True},
    },
    "backhook": {
        "kind": "permanent", "price": 400, "charges": 1, "cap": 1, "cd": 0.0, "effect": "backhook",
        "text": "Your empty returning hook catches the first chonk it touches: drag + chomp, no hook damage.",
        "params": {"hook_dmg": 0.0, "bullseye": False, "headshot": False, "rescues": True, "per_throw": 1},
    },
    "bouncy": {
        "kind": "permanent", "price": 350, "charges": 1, "cap": 1, "cd": 0.0, "effect": "bouncy",
        "text": "Your hook bounces off every wall, x1.5 longer per bounce (max 2800, 5 bounces).",
        # x1.5 of the current range per bounce: 818 -> 1227 -> 1840 -> 2761 -> cap 2800 (the brief's 3 x base = 2454 with
        # 4 bounces misses the owner's back-wall shot from 120-250 off the back wall: ray trace in test_chonk_items.py)
        "params": {"grow": 1.5, "max_range": 2800, "max_bounces": 5},
    },
    "grapple": {
        "kind": "permanent", "price": 450, "charges": 1, "cap": 1, "cd": 25.0, "effect": "grapple",
        "text": "Cast at the cursor (range 600): grabs a Wall or the fountain and pulls you to it. Ignores chonks.",
        "params": {"range": 600, "speed": 1600, "pull": 600, "reveals": True, "hook_while_pulled": False,
                   "ends_shield": True},
    },
    "arm": {
        "kind": "permanent", "price": 400, "charges": 1, "cap": 1, "cd": 25.0, "effect": "arm",
        "text": "Grab a chonk within 100 and lob it onto a chonk within 650: 15 damage to each enemy (allies 0).",
        "params": {"grab": 100, "throw": 650, "flight": 0.6, "dmg_thrown": 15, "dmg_landed": 15, "ally_dmg": 0},
    },
    "mines": {
        "kind": "permanent", "price": 400, "charges": 3, "cap": 3, "cd": 1.0, "effect": "mines",
        "text": "Up to 3 hidden mines within 250 on your side: 15 damage to enemies within 70. Each comes back in 20 s.",
        "params": {"range": 250, "sides": ("own", "river"), "live": 3, "apart": 44, "arm": 1.5, "trigger": 40,
                   "blast": 70, "dmg": 15, "refill": 20.0, "drags_trigger": False, "hooked": "disarmed",
                   "own_hook": "replant", "seen_within": 100, "tip_reveals": False},
    },
}


def comeback(deficit):
    """Team-share multiplier for a kill by a team trailing by `deficit` kills (Decision 6: from COMEBACK_FROM on)."""
    return min(COMEBACK_CAP, 1 + COMEBACK_STEP * deficit) if deficit >= COMEBACK_FROM else 1.0


def stat_text(stat, lv):
    """What `stat` at bought level `lv` gives, in words (shop tooltip: now -> next)."""
    if stat == "hook_speed":
        return f"hook flies {round(HOOK_SPEED * (1 + HOOK_SPEED_GAIN * lv))}/s"
    if stat == "hitbox":
        return f"hook radius {HOOK_R + HITBOX_GAIN * lv:g}"
    if stat == "run_speed":
        return f"run speed +{round(100 * RUN_SPEED_GAIN * lv, 1):g}%"
    if stat == "health":
        return f"{HP + HEALTH_GAIN * lv} max health"
    if stat == "damage":
        m = 1 + DAMAGE_GAIN * lv
        return f"hook {HOOK_DMG * m:g}, chomp {CHOMP_DMG * m:g} damage"
    if stat == "armor":
        return f"-{round(ARMOR_GAIN * lv, 2):g} per hit, bullseyes {round(100 * BULLSEYE_ARMOR * lv, 1):g}% narrower"
    if stat == "hook_length":
        return f"{HOOK_RANGE + HOOK_LENGTH_GAIN * lv}"  # the tooltip: "Hook length · level 0/20", "Next level: 818 → 973"
    raise KeyError(stat)


def seg_rect_entry(x1, y1, x2, y2, rect):
    """Where the segment first enters the rectangle (x, y, w, h): (t 0..1, axis "x"|"y" of the side it hit), or None.
    Axis None = it starts inside. (Liang-Barsky, tech S4.)"""
    rx, ry, rw, rh = rect
    t0, t1, axis = 0.0, 1.0, None
    dx, dy = x2 - x1, y2 - y1
    for p, q, ax in ((-dx, x1 - rx, "x"), (dx, rx + rw - x1, "x"), (-dy, y1 - ry, "y"), (dy, ry + rh - y1, "y")):
        if p == 0:
            if q < 0:
                return None
        else:
            t = q / p
            if p < 0:
                if t > t0:
                    t0, axis = t, ax
            else:
                t1 = min(t1, t)
            if t0 > t1:
                return None
    return t0, axis


def strip(team):
    """The fight strip's x range on that team's bank, kept 30 off both ends: where a base hook reaches the enemy's river
    edge from (bots hang around here)."""
    depth = HOOK_RANGE - RIVER_W
    return (RIVER_L - depth + 30, RIVER_L - 30) if team == 0 else (RIVER_R + 30, RIVER_R + depth - 30)


GOAL_EDGE = round(H * 0.13)  # bots' river goals stay this far off the top and bottom edges (80 at H 612)
GOAL_LANE_GAP = 0.4  # share of a lane's height kept free between neighbouring lanes' goals


def goal_lane(k, n):
    """The y band (lo, hi) where the k-th of n chonks on a bank picks its "near the river" goals: the fight strip's
    height in n lanes, a gap between them (owner follow-up: bots clumped 3-4 together on the open banks)."""
    step = (H - 2 * GOAL_EDGE) / max(1, n)
    pad = step * GOAL_LANE_GAP / 2
    return GOAL_EDGE + step * k + pad, GOAL_EDGE + step * (k + 1) - pad


def bank_of(x):
    """Which bank a point is on (0 left, 1 right)."""
    return 0 if x < MID else 1


def seg_hits_rect(x1, y1, x2, y2, rect):
    """Does the segment cross the rectangle (x, y, w, h)? (Liang-Barsky clipping.)"""
    rx, ry, rw, rh = rect
    t0, t1 = 0.0, 1.0
    dx, dy = x2 - x1, y2 - y1
    for p, q in ((-dx, x1 - rx), (dx, rx + rw - x1), (-dy, y1 - ry), (dy, ry + rh - y1)):
        if p == 0:
            if q < 0:
                return False
        else:
            t = q / p
            if p < 0:
                t0 = max(t0, t)
            else:
                t1 = min(t1, t)
            if t0 > t1:
                return False
    return True


def in_sight(x1, y1, x2, y2, r=0.0):
    """Owner: rocks make a fog of war: you see someone only if a straight line from you reaches them past every rock
    (any of their middle or either side, so a chonk half behind a rock is still seen)."""
    lo_x, hi_x, lo_y, hi_y = min(x1, x2) - r, max(x1, x2) + r, min(y1, y2) - r, max(y1, y2) + r
    # only rocks in the lines' bounding box can block them (the wide map's walls block often: C18 tick budget)
    rocks = [rc for rc in ROCKS if rc[0] <= hi_x and rc[0] + rc[2] >= lo_x and rc[1] <= hi_y and rc[1] + rc[3] >= lo_y]
    if not rocks:
        return True
    d = math.hypot(x2 - x1, y2 - y1) or 1
    px, py = -(y2 - y1) / d * r * 0.8, (x2 - x1) / d * r * 0.8
    return any(not any(seg_hits_rect(x1, y1, x2 + ox, y2 + oy, rc) for rc in rocks)
               for ox, oy in ((0, 0), (px, py), (-px, -py)))



def seg_rect_dist(ax, ay, bx, by, rect):
    """Shortest distance between the segment and the rectangle (x, y, w, h); 0 if they touch."""
    if seg_hits_rect(ax, ay, bx, by, rect):
        return 0.0
    rx, ry, rw, rh = rect
    dx, dy = bx - ax, by - ay
    ll = dx * dx + dy * dy or 1e-9
    d = min(stall_gap(ax, ay, rect), stall_gap(bx, by, rect))
    for cx, cy in ((rx, ry), (rx + rw, ry), (rx, ry + rh), (rx + rw, ry + rh)):
        t = clamp(((cx - ax) * dx + (cy - ay) * dy) / ll, 0.0, 1.0)
        d = min(d, dist(cx, cy, ax + dx * t, ay + dy * t))
    return d


def walk_path(x0, y0, x1, y1, r):
    """Waypoints from (x0, y0) to (x1, y1) for a chonk of radius r: straight if clear, else the shortest way through
    the corners of the rocks grown by r (a visibility graph; C17: with walls by the river one corner isn't always
    enough). At most 8 rocks, so 34 nodes: cheap enough per trip."""
    grown = [(x - r, y - r, w + 2 * r, h + 2 * r) for x, y, w, h in ROCKS]

    def clear(ax, ay, bx, by):
        return all(seg_rect_dist(ax, ay, bx, by, rc) >= r for rc in ROCKS)
    if clear(x0, y0, x1, y1):
        return [(x1, y1)]
    nodes = [(x0, y0), (x1, y1)]
    for x, y, w, h in grown:
        for px, py in ((x - 4, y - 4), (x + w + 4, y - 4), (x - 4, y + h + 4), (x + w + 4, y + h + 4)):
            if r <= px <= W - r and r <= py <= H - r:
                nodes.append((px, py))
    best, prev, todo = {0: 0.0}, {}, {0}
    while todo:
        i = min(todo, key=best.get)
        todo.discard(i)
        if i == 1:
            break
        for j in range(1, len(nodes)):
            d = best[i] + dist(*nodes[i], *nodes[j])
            if d < best.get(j, math.inf) and clear(*nodes[i], *nodes[j]):
                best[j], prev[j] = d, i
                todo.add(j)
    if 1 not in prev:
        return [(x1, y1)]
    out, i = [], 1
    while i != 0:
        out.append(nodes[i])
        i = prev[i]
    return out[::-1]


def stall_gap(x, y, rect):
    """Distance from (x, y) to the nearest point of rect (0 inside)."""
    sx, sy, sw, sh = rect
    return dist(x, y, clamp(x, sx, sx + sw), clamp(y, sy, sy + sh))


def _spot_ok(team, x, y, r):
    """A chonk of radius r fits at (x, y): on the field, on its own bank, clear of rocks and stalls (only this bank's:
    the river is wider than any chonk, so nothing on the far bank can touch it)."""
    lo, hi = (r, RIVER_L - r) if team == 0 else (RIVER_R + r, W - r)
    if not (lo <= x <= hi and r <= y <= H - r):
        return False
    lim = (r + 1) * (r + 1)
    for rx, ry, rx2, ry2 in _OBSTACLES[team]:  # (x0, y0, x1, y1): squared gap to each rect, no calls (import-time cost)
        dx = rx - x if x < rx else (x - rx2 if x > rx2 else 0)
        dy = ry - y if y < ry else (y - ry2 if y > ry2 else 0)
        if dx * dx + dy * dy < lim:
            return False
    return True


SPAWN_SLOTS = 10  # one team never has more than this many chonks
SPAWN_RADII = tuple(BASE_R + LEVEL_R * lv for lv in range(MAX_CHONK + 1))  # every chonk size there is
FALLBACK_GRID = 8  # px between fallback points
_OBSTACLES = [[(x, y, x + w, y + h) for x, y, w, h in ROCKS + SHOPS if bank_of(x + w / 2) == t] for t in (0, 1)]
_SLOTS: dict = {}
_FALLBACK: dict = {}


# spawn points keep out of this depth into each bank (from its river edge). It was the level-20 reach when hook length
# gave 6/level (938 + 38 - 22 - 548 = 406); since owner 2026-12-12 a level-5 hook crosses the whole map, so no spawn is
# out of reach and the 5 s spawn shield guards spawns. Kept at 406 so the spawn slots stay where they were.
MAX_REACH_DEPTH = 406


def _safe(x, r):
    """Left bank: a chonk of radius r centred at x is out of every hook's reach from the enemy river edge."""
    return x + r < RIVER_L - MAX_REACH_DEPTH


def _curve(r, d):
    """Left bank: points (about 4 px apart, free spots only) on the curve at gap d around the stall's open sides, in
    order along it: the top face from the outer edge, the corner arc, the front, the other arc, the bottom face back."""
    sx, sy, sw, sh = SHOPS[0]
    cy = sy + sh / 2
    pts = []
    for yy in range(-int(sh / 2 + d), int(sh / 2 + d) + 1, 4):
        ex = max(0.0, abs(yy) - sh / 2)
        face = [float(u) for u in range(r + 1, sw, 4)] if ex >= d else []
        for u in (face if yy < 0 else []) + [sw + math.sqrt(max(0.0, d * d - ex * ex))] + face[::-1] * (yy > 0):
            pts.append((u, cy + yy))
    return [p for p in pts if _safe(p[0], r) and _spot_ok(0, *p, r)]


def _apart(r, x, y, chosen):
    """(x, y) stays 2r + 2 from every chosen center (squared distances, no sqrt)."""
    lim = (2 * r + 2) ** 2
    return all((x - px) ** 2 + (y - py) ** 2 >= lim for px, py in chosen)


def _pack(r, pts):
    """Greedy: every point of pts that stays apart from the ones taken before it."""
    out: list = []
    for x, y in pts:
        if _apart(r, x, y, out):
            out.append((x, y))
    return out


def _build_slots(r):
    """Left-bank spawn slots for radius r from the real geometry (C7). First the band in front of the stall within
    SHOP_REACH (center gap r..r + SHOP_REACH), centers 2r + 2 apart: the slot touching the stall's front first, then the
    packing that fits the most, nearest first. Then spread along the back edge (u <= stall front + 2r) walking away
    from the stall, but never farther than r + SHOP_REACH + 2r + 8 from it (C7 bound), so a full team never stacks in
    one spot (G1). Built at import for every radius (C1): a handful of curves and shifts keeps it to a few ms."""
    stall = SHOPS[0]
    sx, sy, sw, sh = stall
    cy = sy + sh / 2

    def key(p):
        return stall_gap(*p, stall), abs(p[1] - cy)
    # three curves (touching, middle, the reach edge) and shifts along them find the same packings as every 3 px did
    # (r 22: 5 in reach, r 25-28: 4, r 31+: 2 with today's rocks) at a tenth of the cost (C1)
    curves = [_curve(r, r + 1 + i) for i in (0, 15, SHOP_REACH - 1.05)]  # (the reach edge, a hair inside: the
    # right bank is these turned, and float rounding must not put a slot out of reach)
    near = sorted((p for c in curves for p in c), key=key)
    best: list = []
    for start in ([], near[:1]):  # with and without the touching front slot forced first
        for curve in curves:
            for shift in range(0, r // 2 + 1, 2):
                chosen = _pack(r, start + curve[shift:] + near)
                touching = any(stall_gap(*p, stall) <= r + 1.5 for p in chosen)
                if touching and len(chosen) > len(best):
                    best = chosen
    out = sorted(best, key=key)
    far = 3 * r + SHOP_REACH + 8
    for k in range(0, int(sh / 2 + far) + 1, 4):
        if len(out) >= SPAWN_SLOTS:
            break
        for y in (cy - k, cy + k):
            for u in range(r + 1, int(sw + 2 * r) + 1, 4):
                if stall_gap(u, y, stall) <= far and _safe(u, r) and _apart(r, u, y, out) and _spot_ok(0, u, y, r):
                    out.append((u, y))
                    break
    return out




def _build_fallback(r):
    """Every free point on the left bank (FALLBACK_GRID px grid) out of every hook's reach, nearest to the stall first."""
    pts = [(x, y) for x in range(0, RIVER_L + 1, FALLBACK_GRID) for y in range(0, H + 1, FALLBACK_GRID)
           if _safe(x, r) and _spot_ok(0, x, y, r)]
    return sorted(pts, key=lambda p: stall_gap(p[0], p[1], SHOPS[0]))


def build_spawn_tables():
    """All 14 (team, radius) slot and fallback lists, once at import, i.e. at pod start before readiness (C1): no match,
    begin(), add_player or tick ever builds one. The map is symmetric under a half turn about its center (rocks and
    stalls), so the right bank is the left bank's points turned: (W - x, H - y)."""
    for r in SPAWN_RADII:
        slots, fb = _build_slots(r), _build_fallback(r)
        _SLOTS[(0, r)], _FALLBACK[(0, r)] = slots, fb
        turned = [(W - x, H - y) for x, y in slots]
        # float rounding in the turn can swap two equal gaps: keep "nearest first" exact on the right bank too
        n = sum(stall_gap(x, y, SHOPS[1]) <= r + SHOP_REACH for x, y in turned)
        _SLOTS[(1, r)] = sorted(turned[:n], key=lambda p: stall_gap(*p, SHOPS[1])) + turned[n:]
        _FALLBACK[(1, r)] = [(W - x, H - y) for x, y in fb]


def _bucket(r):
    """The precomputed radius for r: the smallest one >= r (bigger spacing never overlaps), else the biggest."""
    return next((b for b in SPAWN_RADII if b >= r), SPAWN_RADII[-1])


def spawn_slots(team, r):
    """Spawn slots for a chonk of radius r on that team's bank (precomputed, _build_slots)."""
    return _SLOTS[(team, _bucket(r))]


def spawn_fallback(team, r):
    """Every free point on your bank, nearest to the stall first: used only when every slot is taken."""
    return _FALLBACK[(team, _bucket(r))]


build_spawn_tables()


class Chonk:
    def __init__(self, pid, name, team, color):
        self.pid, self.name, self.team, self.color = pid, name, team, color
        self.x = self.y = 0.0
        self.route: list = []  # move orders (route.py): right-click, shift queues
        self.kx = self.ky = 0.0  # WASD as sent
        self.hp, self.alive, self.respawn, self.shield = HP, False, 0.0, 0.0
        self.level = 0
        self.kills = self.deaths = 0
        self.headshots = 0  # step 7: headshots thrown (MATCHLOG / summary count, C30)
        self.cd = 0.0
        self.mx = self.my = 0.0
        self.ax = self.ay = 0.0
        self.a = 0.0
        self.want_hook = False
        self.dragged_by = None
        self.buffs: dict = {}  # name -> seconds left (double = until used)
        self.ai = {"t": 0.0, "goal": None, "path": []}
        # economy (step 5): gold, bought levels per stat, gold earned per source and spent (logged for step 5b)
        self.gold = float(START_GOLD)
        self.up = {s: 0 for s in SHOP_STATS}
        self.earned = {k: 0.0 for k in GOLD_SOURCES}
        self.earned["start"] = float(START_GOLD)
        self.spent = 0
        self.life_hits = 0  # hook hits taken this life (death tip)
        self.last_hook = "hook"  # how the last hook that hit me flew: "hook" or "far" (death tip)
        self.last_out = 0.0  # how far that hook had flown (death tip "Out-ranged")

    @property
    def bought(self):
        return sum(self.up.values())

    @property
    def r(self):
        return BASE_R + LEVEL_R * self.level

    @property
    def speed(self):
        # run speed upgrades multiply the chonk-level speed, so a big chonk stays slow (Decision 2)
        s = (BASE_SPEED - LEVEL_SLOW * self.level) * (1 + RUN_SPEED_GAIN * self.up["run_speed"])
        return s * (1.5 if self.buffs.get("speed") else 1.0)

    @property
    def hook_range(self):
        return HOOK_RANGE + HOOK_LENGTH_GAIN * self.up["hook_length"]  # no kill-level term (step 6 sells range)

    @property
    def hook_speed(self):
        return HOOK_SPEED * (1 + HOOK_SPEED_GAIN * self.up["hook_speed"])

    @property
    def hook_r(self):
        r = HOOK_R + HITBOX_GAIN * self.up["hitbox"] + (BIG_SNACK_R if self.buffs.get("big") else 0)
        return min(HOOK_R_CAP, r)

    @property
    def max_hp(self):
        return HP + HEALTH_GAIN * self.up["health"]


class Game(BaseGame):
    MAX_BOTS = 9
    # owner 2026-12-12: "there are 2 teams. players must be able to sit on a spot on either team. the host can fill in
    # unfilled seats with bots before starting the game" + "teams must always be an even number of players": the lobby
    # is room.py's seat grid, and Start is refused until both banks have the same number of filled seats (C20)
    TEAM_SEATS = 5
    TEAM_NAMES = ("Left bank", "Right bank")
    EVEN_TEAMS = True
    _seat_team = None
    view_since = True  # view(pid, since): the board goes out only when it changed (tech C3, room.py)

    def __init__(self, settings, rng=None):
        super().__init__(settings, rng)
        self.limit = int(self.settings.get("kill_limit", 15) or 15)
        self.bounce = bool(self.settings.get("bounce", True))
        self.chonks: dict = {}
        self.hooks: list = []
        self.score = [0, 0]
        self.snack = None
        self.snack_timer = 10.0
        self.hid = 0
        self._roster = self._board_rows = None
        self._rv = self._bv = 0

    def add_player(self, pid, name):
        if pid in self.chonks:
            return True
        if len(self.chonks) >= 10:
            return False
        sizes = [sum(1 for c in self.chonks.values() if c.team == t) for t in (0, 1)]
        team = self._seat_team if self._seat_team in (0, 1) else 0 if sizes[0] <= sizes[1] else 1
        c = Chonk(pid, name, team, len(self.chonks))
        self.chonks[pid] = c
        self.names[pid] = name
        self._spawn(c)
        return True

    def seat(self, pid, name, team) -> bool:
        """A player from the lobby's seat on `team` (0 Left bank, 1 Right bank)."""
        self._seat_team = team
        try:
            return self.add_player(pid, name)
        finally:
            self._seat_team = None

    def add_bot(self, team=None):
        """A bot, on `team` when the host seated it there in the lobby, else on the smaller bank."""
        self._seat_team = team
        try:
            return super().add_bot()
        finally:
            self._seat_team = None

    def set_connected(self, pid, connected):
        """In play the seats never change (C21): a disconnected person's chonk is bot-driven (`driven`) until they come
        back (G5). Coming back clears whatever the bot was doing, so the person inherits no order, held move or hook
        (C22). The chonk stays a person in the summary and MATCHLOG."""
        was = self.connected.get(pid, True)
        super().set_connected(pid, connected)
        c = self.chonks.get(pid)
        if c is None or pid in self.bots:
            return
        if connected and not was:
            c.ai = {"t": 0.0, "goal": None, "path": [], "idle": None}
            c.route.clear()
            c.mx = c.my = c.kx = c.ky = 0.0
            c.want_hook = False
        elif not connected and was:
            c.route.clear()
            c.mx = c.my = c.kx = c.ky = 0.0
            c.want_hook = False
            c.ai["idle"] = 0.0  # a seat taken over mid-life doesn't stand still for the spawn idle (G4 is for spawns)

    def driven(self) -> list:
        """Chonks the bot code steers: the bots, plus people who are disconnected (C22)."""
        return [c for pid, c in self.chonks.items() if pid in self.bots or not self.connected.get(pid, True)]

    def command(self, pid, msg):
        c = self.chonks.get(pid)
        if not c:
            return
        if msg.get("act") == "buy":  # intent only: the server checks range, price, level cap and the slot (tech X2)
            self.buy(pid, msg.get("slot"))
            return
        if msg.get("act") == "stop":
            # owner: "the S key should clear the command queue and make the selected units stop". Stop is never a
            # move, whatever mx/my ride along (verifier 2026-12-12: {mx: 0, my: 1, act: "stop"} dropped the shield)
            c.route.clear()
            c.kx = c.ky = c.mx = c.my = 0.0
            c.ax, c.ay = num(msg.get("ax"), c.x, -500, W + 500), num(msg.get("ay"), c.y, -500, H + 500)
            return
        # the spawn shield ends on a move (WASD or right-click) or a hook throw; aim, Stop and zero WASD keep it (C10/C11)
        if num(msg.get("mx"), 0, -1, 1) or num(msg.get("my"), 0, -1, 1) or "gx" in msg or msg.get("act") == "hook":
            self._break_shield(c)
        # WASD (mx/my) wins and drops the move orders; a right-click (gx/gy) orders a move, shift (queue) adds it
        c.kx, c.ky = num(msg.get("mx"), 0, -1, 1), num(msg.get("my"), 0, -1, 1)
        c.mx, c.my = c.kx, c.ky
        if c.kx or c.ky:
            c.route.clear()
        if "gx" in msg:
            # nobody crosses the river: an order over the water stops at your own bank's edge
            gx = self._on_bank(bank_of(c.x), clamp(num(msg.get("gx"), c.x, -500, W + 500), c.r, W - c.r), c.r)
            route.order(c.route, gx, clamp(num(msg.get("gy"), c.y, -500, H + 500), c.r, H - c.r), bool(msg.get("queue")))
        c.ax, c.ay = num(msg.get("ax"), c.x, -500, W + 500), num(msg.get("ay"), c.y, -500, H + 500)
        if msg.get("act") == "hook":
            c.want_hook = True

    @staticmethod
    def _break_shield(c):
        """The one place the spawn shield ends early: a move order or a hook throw, from a person (command) or a bot (C10).
        Buying, Stop, aiming, being dragged or pushed never call it."""
        c.shield = 0.0

    # ---------------------------------------------------------------- shop
    @staticmethod
    def near_shop(c):
        """Body within SHOP_REACH of your own bank's stall (a dead chonk's position doesn't count)."""
        return c.alive and stall_gap(c.x, c.y, SHOPS[c.team]) <= c.r + SHOP_REACH

    @classmethod
    def can_shop(cls, c):
        """Owner 2026-12-11: "can shop while dead". Dead anywhere, or alive and within reach of your own stall (C8)."""
        return not c.alive or cls.near_shop(c)

    def buy(self, pid, slot) -> bool:
        """One level of `slot`. Every check is the server's (tech X2): slot whitelist, shop range, flat price, cap."""
        c = self.chonks.get(pid)
        if c is None or self.result or not isinstance(slot, str) or slot not in SHOP_STATS:
            return False
        if c.up[slot] >= SHOP_MAX_LEVEL or c.gold < SHOP_PRICE or not self.can_shop(c):
            return False
        c.gold -= SHOP_PRICE
        c.spent += SHOP_PRICE
        c.up[slot] += 1
        if slot == "health":
            c.hp += HEALTH_GAIN  # the new max HP comes with the HP to fill it
        self.emit("buy", pid=pid, slot=slot, lv=c.up[slot], who=c.name)
        return True

    def _earn(self, c, source, amount):
        c.gold += amount
        c.earned[source] += amount

    @staticmethod
    def hit_damage(raw, att, v):
        """A hook or chomp after damage upgrades and armor (armor never takes it below ARMOR_FLOOR of the raw hit)."""
        raw = raw * (1 + DAMAGE_GAIN * att.up["damage"])
        return max(raw - ARMOR_GAIN * v.up["armor"], ARMOR_FLOOR * raw)

    @staticmethod
    def bullseye_window(att, v):
        """Instant-kill window (px from the target's center): armor narrows it, the hook's size never widens it."""
        return (BULLSEYE + 2 * att.level) * (1 - BULLSEYE_ARMOR * v.up["armor"])

    @staticmethod
    def _on_bank(bank, x, r):
        """x kept on that bank, out of the river."""
        return min(x, RIVER_L - r) if bank == 0 else max(x, RIVER_R + r)

    def _spawn(self, c):
        """Owner 2026-12-11: "spawn next to the shop". First spawn slot (spawn_slots) free of other chonks, else the
        nearest free point to the stall on your bank (C7)."""
        r = c.r
        others = [o for o in self.chonks.values() if o is not c and o.alive]

        def free(x, y):
            return all(dist(x, y, o.x, o.y) >= r + o.r + 2 for o in others)
        x, y = next(((x, y) for x, y in spawn_slots(c.team, r) if free(x, y)), (None, None))
        if x is None:
            x, y = next(((x, y) for x, y in spawn_fallback(c.team, r) if free(x, y)), spawn_slots(c.team, r)[0])
        c.x, c.y = x, y
        c.hp, c.alive, c.shield, c.dragged_by = c.max_hp, True, SHIELD, None
        c.life_hits = 0
        c.ai["path"] = []
        c.ai["idle"] = None  # bots pick their after-spawn idle on their first shielded tick (G4)

    def _walk(self, c, nx, ny):
        r = c.r
        nx, ny = clamp(nx, r, W - r), clamp(ny, r, H - r)
        # owner: nobody crosses the river on foot. Only a hook takes you over, and then you're stuck on that bank until
        # you die (a teammate's hook can still drag you back)
        nx = self._on_bank(bank_of(c.x), nx, r)
        for rc in ROCKS + SHOPS:
            nx, ny, _ = circle_rect_push(nx, ny, r, rc)
        c.x, c.y = nx, ny

    # ---------------------------------------------------------------- simulation
    def step(self, dt):
        if self.result:
            return
        self.t += dt
        driven = self.driven()
        for c in driven:  # bots, and disconnected people's chonks (C22: through _bot, so through _break_shield)
            self._bot(c, dt)
        for c in self.chonks.values():  # people's move orders (bots steer themselves)
            if c not in driven and not (c.kx or c.ky):
                d = route.steer(c.route, c.x, c.y, 8)
                c.mx, c.my = d if d else (0.0, 0.0)
                if d and c.alive:  # following a move order is moving (an order given while down walks you on spawn)
                    self._break_shield(c)
        for c in self.chonks.values():
            self._earn(c, "passive", PASSIVE_GOLD * dt)
            c.cd = max(0.0, c.cd - dt)
            c.shield = max(0.0, c.shield - dt)
            for k in list(c.buffs):
                if k != "double":
                    c.buffs[k] -= dt
                    if c.buffs[k] <= 0:
                        del c.buffs[k]
            if not c.alive:
                c.respawn -= dt
                if c.respawn <= 0:
                    self._spawn(c)
                    self.emit("spawn", x=c.x, y=c.y)
                c.want_hook = False
                continue
            if c.dragged_by is None:
                m = math.hypot(c.mx, c.my)
                if m > 0:
                    self._walk(c, c.x + c.mx / m * c.speed * dt, c.y + c.my / m * c.speed * dt)
            c.a = math.atan2(c.ay - c.y, c.ax - c.x)
            if c.want_hook and c.cd <= 0 and c.dragged_by is None and not any(h["o"] == c.pid for h in self.hooks):
                self._throw(c)
            c.want_hook = False
        self._hooks(dt)
        self._snack(dt)
        for t in (0, 1):
            if self.score[t] >= self.limit:
                self.result = f"{'Left' if t == 0 else 'Right'} bank won {self.score[t]}-{self.score[1 - t]}"

    def _throw(self, c):
        c.cd = HOOK_CD
        self.hid += 1
        a = c.a
        self.hooks.append({"id": self.hid, "o": c.pid, "x": c.x + math.cos(a) * c.r, "y": c.y + math.sin(a) * c.r,
                           "vx": math.cos(a), "vy": math.sin(a), "out": 0.0, "range": c.hook_range, "sp": c.hook_speed,
                           "r": c.hook_r, "back": False, "cargo": None, "bounced": False,
                           "dbl": bool(c.buffs.pop("double", None))})
        self.emit("throw", x=c.x, y=c.y)

    def _wall(self, x1, y1, x2, y2):
        """The first wall the segment meets: rocks (segment vs rect) and the four map edges (tech S4).
        Returns (t 0..1, axis "x"|"y"|None) or None; axis None = it started inside a rock."""
        best = None
        for rc in ROCKS:
            e = seg_rect_entry(x1, y1, x2, y2, rc)
            if e is not None and (best is None or e[0] < best[0]):
                best = e
        dx, dy = x2 - x1, y2 - y1
        for v2, lim, d, v1, ax in ((x2, 0, dx, x1, "x"), (x2, W, dx, x1, "x"), (y2, 0, dy, y1, "y"), (y2, H, dy, y1, "y")):
            if d and ((lim == 0 and v2 < 0) or (lim != 0 and v2 > lim)):
                t = clamp((lim - v1) / d, 0.0, 1.0)
                if best is None or t < best[0]:
                    best = (t, ax)
        return best

    def _hooks(self, dt):
        keep = []
        for h in self.hooks:
            o = self.chonks.get(h["o"])
            if o is None or not o.alive:
                self._release(h)
                continue
            stepd = h["sp"] * dt
            if h.pop("hold", False):  # a headshot's first hook stays at the victim for this tick's state (both chains)
                keep.append(h)
                continue
            if h["back"]:
                # coming home: owner, "they should hit a person as they are moving *out* and ignore people as they are
                # going *in*": a returning hook checks nothing, it flies straight back through everyone
                if isinstance(h["cargo"], str):
                    stepd *= DRAG_SPEED
                d = dist(h["x"], h["y"], o.x, o.y)
                if d <= stepd + o.r:
                    self._land(h, o)
                    continue
                h["x"] += (o.x - h["x"]) / d * stepd
                h["y"] += (o.y - h["y"]) / d * stepd
                cargo = h["cargo"]
                if isinstance(cargo, str) and cargo in self.chonks:
                    v = self.chonks[cargo]
                    v.x, v.y = h["x"], h["y"]
                elif isinstance(cargo, dict):
                    cargo["x"], cargo["y"] = h["x"], h["y"]
                keep.append(h)
                continue
            # flying out: the step stops at the first wall, so nothing behind a rock is hit through it
            x1, y1 = h["x"], h["y"]
            x2, y2 = x1 + h["vx"] * stepd, y1 + h["vy"] * stepd
            wall = self._wall(x1, y1, x2, y2)
            if wall is not None:
                x2, y2 = x1 + (x2 - x1) * wall[0], y1 + (y2 - y1) * wall[0]
            h["out"] += stepd * (wall[0] if wall else 1.0)
            hit, best, close = None, 2.0, 99.0
            for c in self.chonks.values():
                if c is o or not c.alive:  # step 7: outgoing hooks hit dragged chonks too (headshot / save)
                    continue
                if c.team == o.team and c.dragged_by is not None and (dr := self.chonks.get(c.dragged_by)) \
                        and dr.team == o.team:  # case 4 (review of 1f332565): a teammate's rescue: fly through it
                    continue
                t = seg_circle_hit(x1, y1, x2, y2, c.x, c.y, c.r + h["r"])
                if t is not None and t < best:
                    best, hit = t, c
                    px, py = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t
                    # how close the line passes to the center = bullseye check
                    ux, uy = h["vx"], h["vy"]
                    close = abs((c.x - px) * uy - (c.y - py) * ux)
            if self.snack and hit is None:
                t = seg_circle_hit(x1, y1, x2, y2, self.snack["x"], self.snack["y"], 18 + h["r"])
                if t is not None:
                    h["cargo"], h["back"] = self.snack, True
                    self.snack = None
                    h["x"], h["y"] = x1 + (x2 - x1) * t, y1 + (y2 - y1) * t
                    self.emit("snag", x=h["x"], y=h["y"])
                    keep.append(h)
                    continue
            # hook vs hook
            clash = None
            for g in self.hooks:
                if g is h or g["back"] or self.chonks.get(g["o"]) is None:
                    continue
                if self.chonks[g["o"]].team != o.team and dist(x2, y2, g["x"], g["y"]) < h["r"] + g["r"]:
                    clash = g
                    break
            if clash:
                h["back"] = clash["back"] = True
                self.emit("clang", x=x2, y=y2)
                h["x"], h["y"] = x2, y2
                keep.append(h)
                continue
            if hit is not None and hit.dragged_by is not None:
                h["x"], h["y"] = x1 + (x2 - x1) * best, y1 + (y2 - y1) * best  # H2 stays at the victim this tick
                h["back"] = True
                self._second_hook(h, o, hit)
                keep.append(h)
                continue
            if hit is not None:
                h["x"], h["y"] = x1 + (x2 - x1) * best, y1 + (y2 - y1) * best
                h["back"], h["cargo"] = True, hit.pid
                hit.dragged_by = o.pid
                if hit.team != o.team:
                    if hit.shield > 0:
                        hit.dragged_by, h["cargo"] = None, None
                        self.emit("block", x=hit.x, y=hit.y)
                    elif close <= self.bullseye_window(o, hit):
                        self.emit("bullseye", x=hit.x, y=hit.y, by=o.name, v=hit.name)
                        self._damage(o, hit, 0, how="bullseye")
                    else:
                        hit.life_hits += 1
                        hit.last_hook = "far" if h["out"] > FAR_HOOK else "hook"
                        hit.last_out = h["out"]
                        self._damage(o, hit, HOOK_DMG * (2 if h["dbl"] else 1), how=hit.last_hook)
                        self.emit("hit", x=hit.x, y=hit.y)
                else:
                    self.emit("save", x=hit.x, y=hit.y)
                keep.append(h)
                continue
            h["x"], h["y"] = x2, y2
            if wall is not None:
                # owner: "hooks should bounce when they hit walls": rocks and all four edges, once (setting `bounce`)
                t, axis = wall
                if axis is not None and self.bounce and not h["bounced"]:
                    h["x"], h["y"] = h["x"] - h["vx"] * 0.5, h["y"] - h["vy"] * 0.5  # back off the face a hair
                    h["x"], h["y"] = clamp(h["x"], 0, W), clamp(h["y"], 0, H)
                    if axis == "x":
                        h["vx"] = -h["vx"]
                    else:
                        h["vy"] = -h["vy"]
                    h["bounced"] = True
                    self.emit("boing", x=h["x"], y=h["y"])
                else:
                    h["back"] = True
                    self.emit("thunk", x=h["x"], y=h["y"])
            elif h["out"] >= h["range"]:
                h["back"] = True
            keep.append(h)
        self.hooks = keep

    def _second_hook(self, h2, o2, v):
        """Step 7 (C28/C29): outgoing hook h2 (owner o2) reaches v, the cargo of another returning hook h1. In order:
        shield (enemy hook blocked) > HEADSHOT (o2 is v's enemy: instant kill, both hooks empty) > SAVE (o2 is v's ally,
        h1's owner v's enemy: h2 takes the cargo, h1 returns empty) > nothing (both allies: h2 returns empty)."""
        h1 = next((g for g in self.hooks if g is not h2 and g["cargo"] == v.pid), None)
        o1 = self.chonks.get(h1["o"]) if h1 else None
        h2["cargo"] = None
        if o2.team != v.team:
            if v.shield > 0:
                self.emit("block", x=v.x, y=v.y)
                return
            o2.headshots += 1
            fx = {"x": r1(v.x), "y": r1(v.y), "by": o2.name, "v": v.name}
            if o1 is not None and o1.team == o2.team:
                fx["with"] = o1.name
            if h1 is not None:
                fx["x1"], fx["y1"], fx["x2"], fx["y2"] = r1(h1["x"]), r1(h1["y"]), r1(h2["x"]), r1(h2["y"])
                h1["hold"] = True
            self.emit("headshot", **fx)
            # clears h1's cargo; the death plays where v was; a teammate's first hook gets the assist toast (no gold)
            self._damage(o2, v, 0, how="headshot", assist=o1.pid if o1 is not None and o1.team == o2.team else None)
        elif o1 is not None and o1.team != v.team:
            if h1 is not None:
                h1["cargo"] = None
            h2["cargo"] = v.pid
            v.dragged_by = o2.pid
            self.emit("save", x=v.x, y=v.y)

    def _release(self, h):
        cargo = h["cargo"]
        if isinstance(cargo, str) and cargo in self.chonks:
            self.chonks[cargo].dragged_by = None

    def _land(self, h, o):
        cargo = h["cargo"]
        if isinstance(cargo, dict):
            self._buff(o, cargo["kind"])
        elif isinstance(cargo, str) and cargo in self.chonks:
            v = self.chonks[cargo]
            v.dragged_by = None
            # drop them right in front of the thrower
            a = math.atan2(v.y - o.y, v.x - o.x) if (v.x, v.y) != (o.x, o.y) else 0.0
            v.x, v.y = o.x + math.cos(a) * (o.r + v.r + 2), o.y + math.sin(a) * (o.r + v.r + 2)
            v.x, v.y = clamp(v.x, v.r, W - v.r), clamp(v.y, v.r, H - v.r)
            v.x = self._on_bank(bank_of(o.x), v.x, v.r)  # landed on the thrower's bank, never in the river
            if v.alive and v.team != o.team and v.shield <= 0:  # C12: no chomp on a shielded chonk
                self.emit("chomp", x=v.x, y=v.y)
                self._damage(o, v, CHOMP_DMG, how="chomp")

    def _damage(self, att, v, raw, how="hook", assist=None):
        """`raw` before upgrades and armor; a bullseye kills outright (ignores health and armor, Decision 4)."""
        if not v.alive or v.shield > 0:  # C12: one guard, so every damage source respects the spawn shield
            return
        v.hp = 0 if how in ("bullseye", "headshot") else v.hp - self.hit_damage(raw, att, v)
        if v.hp <= 1e-9:
            v.alive, v.respawn, v.hp = False, RESPAWN, 0
            v.deaths += 1
            v.level = max(0, v.level - 1)
            v.buffs.clear()
            for h in self.hooks:  # a dead chonk's hook falls; a hook carrying them lets go
                if h["cargo"] == v.pid:
                    h["cargo"] = None
            v.dragged_by = None
            v.route.clear()  # an order from before dying never walks you (and drops your shield) on respawn
            v.kx = v.ky = v.mx = v.my = 0.0
            att.kills += 1
            att.level = min(MAX_CHONK, att.level + 1)
            gold = self._pay_kill(att, v)
            self.score[att.team] += 1
            extra = {"aid": assist} if assist else {}
            self.emit("kill", x=v.x, y=v.y, by=att.name, v=v.name, kid=att.pid, vid=v.pid, how=how,
                      tip=self.death_tip(att, v, how), **extra, **gold)

    def _pay_kill(self, att, v):
        """Decision 6: every member of the killing team gets the team share (x comeback when trailing by 2+), the killer
        the bounty (base + per level the victim bought). Returns the popup numbers."""
        mult = comeback(self.score[1 - att.team] - self.score[att.team])  # before this kill counts
        for m in self.chonks.values():
            if m.team == att.team:
                self._earn(m, "team", TEAM_SHARE)
                if mult > 1:
                    self._earn(m, "comeback", TEAM_SHARE * (mult - 1))
        bounty = BOUNTY_BASE + BOUNTY_PER_LEVEL * v.bought
        self._earn(att, "bounty", bounty)
        return {"tm": att.team, "share": round(TEAM_SHARE * mult), "cb": round(mult, 2), "bounty": bounty}

    @staticmethod
    def death_tip(att, v, how):
        """One line for the victim: the killer's top two bought stats, plus a counter when one applies."""
        if how == "headshot":  # step 7 brief: the tip names the counter
            return f"Headshot by {att.name}: Stay near a teammate who can save you."
        if how == "chomp":
            how = v.last_hook
        top = sorted((s for s in SHOP_STATS if att.up[s]), key=lambda s: -att.up[s])[:2]
        line = f"{att.name}: " + (", ".join(f"{STAT_LABELS[s]} {att.up[s]}" for s in top) if top else "no upgrades")
        if how == "bullseye":
            counter = "Armor narrows bullseyes"
        elif (att.up["hook_length"] - v.up["hook_length"] >= OUTRANGED_BY and v.last_out > v.hook_range):
            counter = "Out-ranged: Hook length reaches them, Run speed closes the gap"
        elif how == "far" and att.up["hook_speed"] > 0:
            counter = "Run speed dodges, hook speed catches"
        elif v.life_hits >= 2:
            counter = "Health soaks chip damage"
        else:
            counter = ""
        return f"{line}. {counter}" if counter else line

    def _buff(self, c, kind):
        if kind == "heal":
            c.hp = c.max_hp
        elif kind == "double":
            c.buffs["double"] = 1
        else:
            c.buffs[kind] = 8.0
        self.emit("snack", x=c.x, y=c.y, kind=kind, who=c.name)

    def _snack(self, dt):
        if self.snack is None:
            self.snack_timer -= dt
            if self.snack_timer <= 0:
                self.snack_timer = 14.0
                self.snack = {"x": MID, "y": self.rng.uniform(SNACK_LANE * H, (1 - SNACK_LANE) * H), "kind": self.rng.choice(SNACKS),
                              "dir": self.rng.choice((-1, 1))}
        else:
            s = self.snack
            s["y"] += s["dir"] * 60 * dt
            if s["y"] < SNACK_LANE * H or s["y"] > (1 - SNACK_LANE) * H:
                s["dir"] *= -1

    # ---------------------------------------------------------------- bots
    def _bot_shop(self, c):
        """Bots shop by the same rules as people (walk into range, flat price; Decision 7): once they can afford
        BOT_SHOP_AT levels and stand on their own bank they walk to the shop and buy the even spread (lowest stat first).
        True while on the way (ai["path"] holds the waypoints)."""
        ai = c.ai
        if self.can_shop(c):
            self._bot_buy(c)
            ai["path"] = []
            return False
        if not ai["path"]:
            room = len(SHOP_STATS) * SHOP_MAX_LEVEL - c.bought
            if bank_of(c.x) != c.team or room <= 0 or c.gold < SHOP_PRICE * min(BOT_SHOP_AT, room):
                return False
            ai["path"] = self._path_to_shop(c)
        while ai["path"] and dist(c.x, c.y, *ai["path"][0]) < 8:
            ai["path"].pop(0)
        if not ai["path"]:  # at the end of the path but not in range (pushed off): plan again next tick
            return False
        return True

    def _path_to_shop(self, c):
        """The shortest walk to the shop's front around the rocks (computed once per trip, not per tick)."""
        sx, sy, sw, sh = SHOPS[c.team]
        gx = sx + sw + c.r + 6 if c.team == 0 else sx - c.r - 6
        return walk_path(c.x, c.y, gx, sy + sh / 2, c.r)

    def _bot_buy(self, c):
        """One buy loop: the even spread (lowest stat first) while gold and range allow."""
        while self.buy(c.pid, min(SHOP_STATS, key=lambda s: (c.up[s], SHOP_STATS.index(s)))):
            pass

    def _bot(self, c, dt):
        if not c.alive:  # owner 2026-12-11: "can shop while dead"; bots too, one buy loop per tick (C9)
            self._bot_buy(c)
            return
        ai = c.ai
        if self._bot_shielded_idle(c, dt):
            return
        self._bot_act(c, dt)
        if c.mx or c.my or c.want_hook:  # same rule as people: moving or throwing ends the shield (C10)
            self._break_shield(c)

    def _bot_goal(self, c):
        """A point in c's fight strip, in c's lane: its place among its bank's chonks (fixed for the match, C21) picks
        the band, so a team spreads over the strip's height instead of clumping. Not inside a rock."""
        team = [p for p, o in self.chonks.items() if o.team == c.team]
        lo, hi = goal_lane(team.index(c.pid), len(team))
        near = strip(c.team)
        for _ in range(6):
            x, y = self.rng.uniform(*near), self.rng.uniform(lo, hi)
            if not any(rx - c.r < x < rx + rw + c.r and ry - c.r < y < ry + rh + c.r for rx, ry, rw, rh in ROCKS):
                break
        return x, y

    def _bot_shielded_idle(self, c, dt):
        """G4: a freshly shielded bot stands still for a random 1-2 s (it may still buy) so it doesn't drop its shield
        on its first tick; an enemy hook within BOT_REACT s of flight ends the wait. True while idling."""
        ai = c.ai
        if c.shield <= 0:
            return False
        if ai.get("idle") is None:
            ai["idle"] = self.rng.uniform(*BOT_SHIELD_IDLE)
        ai["idle"] -= dt
        threat = any(not h["back"] and (o := self.chonks.get(h["o"])) and o.team != c.team  # a hook it can see (a0d3260)
                     and dist(h["x"], h["y"], c.x, c.y) < BOT_REACT * h["sp"]
                     and (bank_of(h["x"]) == c.team or in_sight(c.x, c.y, h["x"], h["y"])) for h in self.hooks)
        if ai["idle"] <= 0 or threat:
            ai["idle"] = 0.0
            return False
        c.mx = c.my = 0.0
        c.want_hook = False
        if self.can_shop(c):
            self._bot_buy(c)
        return True

    def _bot_act(self, c, dt):
        ai = c.ai
        ai["t"] -= dt
        if self._bot_shop(c):
            gx, gy = ai["path"][0]
            m = dist(c.x, c.y, gx, gy) or 1
            c.mx, c.my = (gx - c.x) / m, (gy - c.y) / m
        elif ai["goal"] is None or ai["t"] <= 0 or dist(c.x, c.y, *ai["goal"]) < 30:
            # hang around near the river, where the hooking happens: each in its own lane of the strip (goal_lane)
            ai["goal"] = self._bot_goal(c)
            ai["t"] = self.rng.uniform(1.0, 2.5)
        if not ai["path"]:
            gx, gy = ai["goal"]
            m = dist(c.x, c.y, gx, gy) or 1
            c.mx, c.my = (gx - c.x) / m, (gy - c.y) / m
        # owner 2026-12-11: a bot sees what a player in its seat sees (the view's fog: its own bank, plus line of sight
        # past the rocks on the far bank) and remembers the rest from when it last saw it
        def sees(x, y, r=0.0):
            return bank_of(x) == c.team or in_sight(c.x, c.y, x, y, r)

        # dodge a hook coming at me (only one I can see)
        for h in self.hooks:
            o = self.chonks.get(h["o"])
            if (o and o.team != c.team and not h["back"] and dist(h["x"], h["y"], c.x, c.y) < BOT_REACT * h["sp"]
                    and sees(h["x"], h["y"])):
                c.mx, c.my = -h["vy"], h["vx"]
                break
        mem = ai.setdefault("mem", Sightings(BOT_MEMORY))
        enemies = []
        for e in self.chonks.values():
            if e.team == c.team:
                continue
            if not e.alive:
                mem.drop(e.pid)  # a death shows on the board
            elif sees(e.x, e.y, e.r):
                m2 = math.hypot(e.mx, e.my) or 1
                mem.saw(e.pid, self.t, e.x, e.y, e.mx / m2 * e.speed, e.my / m2 * e.speed, low=e.hp < 0.4 * e.max_hp)
                if e.dragged_by is None:
                    enemies.append(e)
        if self._bot_second_hook(c, sees):
            return
        if self.snack and self.rng.random() < 0.3 and dist(c.x, c.y, self.snack["x"], self.snack["y"]) < c.hook_range:
            c.ax, c.ay = self.snack["x"], self.snack["y"] + self.snack["dir"] * 40
            if c.cd <= 0 and self.rng.random() < 0.05:
                c.want_hook = True
            return
        if not enemies:
            # nobody in sight: look where one was last seen (heading on), and now and then throw a hook into the fog
            for key, m in mem.fresh(self.t):
                gx, gy = mem.guess(key, self.t)
                c.ax, c.ay = gx + self.rng.uniform(-45, 45), gy + self.rng.uniform(-45, 45)
                if dist(c.x, c.y, gx, gy) < c.hook_range and c.cd <= 0 and self.rng.random() < BOT_BLIND_HOOK:
                    c.want_hook = True
                break
            return
        # the nearest, and a low-health one (its bar shows) counts as nearer
        e = min(enemies, key=lambda e: dist(c.x, c.y, e.x, e.y) * (0.7 if e.hp < 0.4 * e.max_hp else 1.0))
        d = dist(c.x, c.y, e.x, e.y)
        lead = d / c.hook_speed
        m2 = math.hypot(e.mx, e.my) or 1
        wob = self.rng.uniform(-45, 45)
        c.ax = e.x + e.mx / m2 * e.speed * lead * 0.8 + wob
        c.ay = e.y + e.my / m2 * e.speed * lead * 0.8 + wob
        if d < c.hook_range + 40 and c.cd <= 0 and self.rng.random() < 0.06:
            c.want_hook = True

    def bot_second_targets(self, c, sees):
        """Step 7 (D4): dragged chonks c may throw a second hook at, as (victim, dragging hook, chance): an enemy in sight
        and not shielded (BOT_HEADSHOT), or an ally whose dragger is an enemy (BOT_SAVE). An ally dragged by an ally
        (case 4, nothing) is never a target. Only when c is off cooldown with no hook out."""
        if c.cd > 0 or any(h["o"] == c.pid for h in self.hooks):
            return []
        out = []
        for h in self.hooks:
            v = self.chonks.get(h["cargo"]) if isinstance(h["cargo"], str) else None
            o1 = self.chonks.get(h["o"])
            if v is None or o1 is None or v is c or not v.alive or dist(c.x, c.y, v.x, v.y) >= c.hook_range:
                continue
            if v.team != c.team:
                if v.shield <= 0 and sees(v.x, v.y, v.r):
                    out.append((v, h, BOT_HEADSHOT))
            elif o1.team != c.team and h.get("claim") is None:  # a teammate's save hook is already on its way
                out.append((v, h, BOT_SAVE))
        return out

    def drag_intercept(self, c, h):
        """Where and when c's hook meets the chonk h drags (headshot tuning brief): the smallest t > 0 with
        |P + V t - S| = u t (P victim, V drag velocity, S c, u c's hook speed), if it comes before the drag ends minus
        one tick and within c's range. Returns (x, y, t) or None."""
        v, o1 = self.chonks[h["cargo"]], self.chonks[h["o"]]
        d1 = dist(h["x"], h["y"], o1.x, o1.y) or 1
        sp = h["sp"] * DRAG_SPEED
        vx, vy = (o1.x - h["x"]) / d1 * sp, (o1.y - h["y"]) / d1 * sp
        dx, dy, u = v.x - c.x, v.y - c.y, c.hook_speed
        a, b, k = vx * vx + vy * vy - u * u, 2 * (dx * vx + dy * vy), dx * dx + dy * dy
        if abs(a) < 1e-9:
            ts = [-k / b] if b else []
        else:
            disc = b * b - 4 * a * k
            if disc < 0:
                return None
            r = math.sqrt(disc)
            ts = [(-b - r) / (2 * a), (-b + r) / (2 * a)]
        ts = [t for t in ts if t > 0]
        if not ts:
            return None
        t = min(ts)
        left = max(0.0, d1 - o1.r) / sp  # the drag lands when the hook reaches the dragger's body
        if t >= left - 1 / 30 or u * t > c.hook_range:
            return None
        return v.x + vx * t, v.y + vy * t, t

    def _bot_second_hook(self, c, sees):
        """Throws at one eligible dragged chonk with its per-tick chance, aimed at the intercept point (drag_intercept),
        plus the usual +-45 wobble; no throw when the hook can't get there before the drag ends."""
        for v, h, chance in self.bot_second_targets(c, sees):
            if self.rng.random() >= chance:
                continue
            hit = self.drag_intercept(c, h)
            if hit is None:
                continue
            wob = self.rng.uniform(-45, 45)
            c.ax, c.ay = hit[0] + wob, hit[1] + wob
            c.want_hook = True
            if v.team == c.team:  # claims the save: two allied save hooks would race and one comes back with nothing
                h["claim"] = c.pid
            return True
        return False

    # ---------------------------------------------------------------- view
    def _row(self, c, pid):
        """One chonk in the state message: only what moves or isn't at its default (tech C3)."""
        row = {"id": c.pid, "tm": c.team, "x": r1(c.x), "y": r1(c.y), "a": round(c.a, 2), "r": c.r, "hp": round(c.hp, 1),
               "mhp": c.max_hp}
        if c.level:
            row["lv"] = c.level
        if (sh := round(c.shield, 1)) > 0:
            row["sh"] = sh
        if c.dragged_by is not None:
            row["dr"] = True
        if c.buffs:
            row["bf"] = sorted(c.buffs)
        if c.pid == pid and c.route:
            row["q"] = route.view(c.route, r1)
        return row

    def _blocks(self):
        """The two blocks sent only on change, each with a version: the roster (id, name, bank, colour: fixed for a
        match) and the board ([id, kills, deaths, level, bought]: moves on a kill, a death or a buy)."""
        roster = [[c.pid, c.name, c.team, c.color] for c in self.chonks.values()]
        board = [[c.pid, c.kills, c.deaths, c.level, c.bought] for c in self.chonks.values()]
        if roster != self._roster:
            self._roster, self._rv = roster, self._rv + 1
        if board != self._board_rows:
            self._board_rows, self._bv = board, self._bv + 1
        return [self._rv, self._bv], roster, board

    def view(self, pid, since=None):
        me = self.chonks.get(pid)
        # fog of war (owner): your own bank is always in full view, and so are your teammates; on the enemy's bank you see
        # only what your character has a line of sight to past the rocks, and nothing at all while you're dead.
        # Watchers see everything.
        fog = me is not None

        def visible(x, y, r=0.0):
            if not fog or bank_of(x) == me.team:
                return True
            return me.alive and in_sight(me.x, me.y, x, y, r)

        def seen(c):
            return not fog or c.team == me.team or visible(c.x, c.y, c.r)

        def hook_seen(h):
            o = self.chonks.get(h["o"])
            return not fog or o is None or o.team == me.team or visible(h["x"], h["y"])
        # tech C3 (5v5 state <= 2.5 KB): a chonk row leaves out default values (no route, no shield, not dragged, no
        # buffs, level 0) and its name/colour (the roster has them); the roster with the fixed map (w, h, river, rocks,
        # limit) and the board go out only when they changed since this socket's last copy (`since` = the `bv` pair it
        # holds, room.py view_since). The client keeps the last ones (chonkStateLogic.ts keepBlocks).
        out = {
            "score": self.score,
            "chonks": [self._row(c, pid) for c in self.chonks.values() if c.alive and seen(c)],
            "hooks": [{"o": h["o"], "x": r1(h["x"]), "y": r1(h["y"]), "r": h["r"]} for h in self.hooks if hook_seen(h)],
            "snack": self.snack and {"x": r1(self.snack["x"]), "y": r1(self.snack["y"]), "k": self.snack["kind"]},
        }
        bv, roster, board = self._blocks()
        out["bv"] = bv
        rv0, bv0 = since if isinstance(since, list) and len(since) == 2 else (None, None)
        if rv0 != bv[0]:
            out.update({"w": W, "h": H, "river": [RIVER_L, RIVER_R], "rocks": ROCKS, "limit": self.limit, "roster": roster})
        if bv0 != bv[1]:
            out["board"] = board
        if me:
            out["me"] = {"id": me.pid, "tm": me.team, "alive": me.alive, "respawn": round(max(0, me.respawn), 1),
                         "cd": round(me.cd, 1), "range": me.hook_range, "x": r1(me.x), "y": r1(me.y),
                         "gold": int(me.gold), "up": me.up, "shop": self.can_shop(me)}
        return out

    def static(self):
        """Sent once per connection: the shops and every upgrade's text per level (tooltips come from the server)."""
        return {"shops": [list(r) for r in SHOPS], "price": SHOP_PRICE, "max": SHOP_MAX_LEVEL,
                "stats": {s: {"label": STAT_LABELS[s], "levels": [stat_text(s, lv) for lv in range(SHOP_MAX_LEVEL + 1)]}
                          for s in SHOP_STATS}}

    def summary(self):
        """Game-over screen: each team (winners first), every chonk's gold by source and levels per stat."""
        if not self.result:
            return None
        won = 0 if self.result.startswith("Left") else 1
        teams = []
        for t in (won, 1 - won):
            rows = [{"n": c.name, "bot": c.pid in self.bots, "k": c.kills, "d": c.deaths, "hs": c.headshots, "gold": round(sum(c.earned.values())),
                     **{f"g_{k}": round(c.earned[k]) for k in GOLD_SOURCES if k != "start"},
                     "spent": c.spent, **{f"u_{s}": c.up[s] for s in SHOP_STATS}}
                    for c in self.chonks.values() if c.team == t]
            rows.sort(key=lambda r: -r["k"])
            teams.append({"name": "Left bank" if t == 0 else "Right bank", "won": t == won, "note": f"{self.score[t]} kills",
                          "players": rows})
        return {"teams": teams,
                "cols": [["k", "Kills"], ["d", "Deaths"], ["hs", "Headshots"], ["gold", "Gold"], ["g_team", "Team share"], ["g_comeback", "Comeback"],
                         ["g_bounty", "Bounty"], ["g_passive", "Passive"], ["spent", "Spent"]]
                + [[f"u_{s}", STAT_LABELS[s]] for s in SHOP_STATS]}

    def match_log(self):
        """One record per finished match for the live economy review (plan step 5b): humans and bots per team,
        duration, final score; per chonk gold by source, spent and unspent, levels per stat. The room logs it as one
        JSON line (`MATCHLOG {...}`)."""
        return {"game": "chonk-sticks", "result": self.result, "duration": round(self.t, 1), "score": list(self.score),
                "limit": self.limit,
                "teams": [{"humans": sum(1 for c in self.chonks.values() if c.team == t and c.pid not in self.bots),
                           "bots": sum(1 for c in self.chonks.values() if c.team == t and c.pid in self.bots)} for t in (0, 1)],
                "players": [{"bot": c.pid in self.bots, "team": c.team, "kills": c.kills, "deaths": c.deaths, "headshots": c.headshots,
                             "gold": {k: round(v, 1) for k, v in c.earned.items()}, "spent": c.spent,
                             "unspent": round(c.gold, 1), "levels": dict(c.up)} for c in self.chonks.values()]}
