"""Chonk Sticks: team hook-shot arena (docs/arcade/chonk-sticks.md).
Two teams of chonks on either bank of a river. Throw your hook-on-a-stick (click) to drag an enemy over to your
side and chomp them. Every kill makes you chonkier: bigger, longer hook, but slower. Hook a teammate to rescue them, hook the river snacks for power-ups. Hooks pass through each other: only walls stop a hook."""
import json
import math
import zlib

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
BOT_SCOUT_HOOK = 0.01  # chance a tick a bot with no enemy seen or remembered throws a hook into the fog to scout (step 4)
# step 7 headshot brief (D4): chance a tick an off-cooldown bot throws at a dragged enemy in sight and range (headshot)
# (feedback c895240d: never at a dragged ally: a second hook on an ally an enemy drags denies them). BOT_SAVE: the
# rescue hook at a teammate stuck in the water (_bot_rescue). Formula in test_chonk_headshot.py: bot headshot share ~12%.
# Headshot tuning (revised for hook speed 1230): brief 0.02 / 0.03 (~13 usable ticks per drag). The one 60 bot-minute
# calibration pass measured 17.3% headshots (band 8-15%) and 4.2% saves (in band), so BOT_HEADSHOT was scaled once by
# 11 / 17.3 and rounded; then stop (docs/arcade/chonk-sticks.md "Headshot tuning build").
BOT_HEADSHOT = 0.013
BOT_SAVE = 0.03
# A returning hook with a chonk on it flies at this x its speed (empty and snack returns: full speed): drags last
# 0.75-1.09 s and a teammate within 0.43 x the remaining drag behind the victim can save them (headshot tuning brief).
DRAG_SPEED = 0.7
# Feedback 2026-12-19 step 17 (owner 9f9e2e5c "sometimes the return hook was too fast"): the 2 s drag cap is gone, a
# drag is always DRAG_SPEED x the hook's speed, never faster than the throw (game-designer formula check, CK5).
# ... and the bots' per-tick headshot / save chance scales by BOT_DRAG_REF / this drag's planned seconds, so the
# expected bot tries per drag stay at the calibrated 30 x 0.013 x 0.9 = 0.35 whatever the speed (headshot share ~11%).
BOT_DRAG_REF = 0.9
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
# Speed and length brief (step 3b, game-designer 2026-12-14; feedback a3cf3d67 + 2da98ab9; chain model): the hook
# comes back along its path, so a round trip is 2 x range / speed (+ chain paid out by walking / speed).
# Speed S(L) = 600 x 1.0744^L: L0 600 (about half the old start), L10 1230, L20 2521; every gain larger than the last.
# Length: L0 980, then gains x1.0941 a level from 170 (L1 1150 reaches the back line from the river edge, L5 2010
# bounces off the enemy back wall) up to L20 10090 = 4 x S20, so the fully levelled empty throw is home in 8 s.
# tests/test_chonk_hook_length.py checks both tables.
# Feedback 69ff784b (owner 2026-12-25): "hook length should be reduced by 10%" (every level, the table above x 0.9) and
# "max hook speed was a little much. lets reduce that by 10% also": L20 2521 -> 2269 with the start kept at 600, so
# S(L) = 600 x 1.06876^L (L10 1167). The fully levelled empty throw is still home in 8 s.
HOOK_SPEED_BASE, HOOK_SPEED_GROWTH = 600, 1.06876
HOOK_LENGTH = [882, 1035, 1206, 1386, 1584, 1809, 2043, 2304, 2592, 2907, 3249,
               3627, 4041, 4491, 4986, 5517, 6111, 6759, 7461, 8235, 9081]
HOOK_SPEEDS = [HOOK_SPEED_BASE * HOOK_SPEED_GROWTH ** lv for lv in range(21)]
# The fight strip's reach (map layout: from your river edge half way into the enemy bank). Bots hang around there and
# the Flare throws that far; it was the base hook range before the curve brief and stays the map's geometry.
FIGHT_RANGE = RIVER_W + BANK // 2
# HOOK_R 13 -> 18 (3b): a slow hook is easier to dodge; the bigger hook pays some of that back
HOOK_SPEED, HOOK_RANGE, HOOK_R = HOOK_SPEED_BASE, HOOK_LENGTH[0], 18
# feedback e35ee13e step 2 brief (owner: "the hook cooldown BEGINS after the hook returns"): nothing counts down while
# the hook is in play; when it is home the countdown is cooldown_after(seconds it was out): at least HOOK_CD, at most
# HOOK_CD_MAX, and throw to ready at least HOOK_CYCLE (keeps hook speed from being the only buy)
HOOK_CD, HOOK_CYCLE, HOOK_CD_MAX = 1.0, 3.3, 2.6
HOOK_DMG, CHOMP_DMG = 35, 30
# Feedback dd3e3793 (fb 2026-12-19 b step 13): a Backhook catch of a teammate an enemy damaged in the last DENY_WINDOW s
# who has no more HP than the Backhook's chomp would take is a deny (a team-kill: no gold, kill or level for anyone)
DENY_WINDOW = 3.0
MAX_CHONK = 6
# owner 2026-12-11: "invincible for 5 seconds after spawning or until taking a non-shop action"
RESPAWN, SHIELD = 3.0, 5.0
BOT_SHIELD_IDLE = (1.0, 2.0)  # a freshly spawned bot stands this long (s) before moving or throwing (G4)
BOT_REACT = 0.29  # s: bots dodge / drop the spawn idle when an enemy hook is this far out in flight time
# feedback e35ee13e step 7 (CTO A1): a bot whose hook drags an enemy makes room for its allies' headshot: it walks to
# its back strip and sideways out of every seen ally's line to the victim (BOT_ROOM_CLEAR off the line), goal
# recomputed every BOT_ROOM_EVERY s (<= 5 Hz). A dragged bot whose hook is ready hooks its dragger back when it sees
# it (owner: hooking back is the counter), BOT_HOOK_BACK a tick (a ~0.3 s reaction).
BOT_ROOM_EVERY, BOT_ROOM_CLEAR, BOT_HOOK_BACK = 0.2, 30.0, 0.1
# e35ee13e art review (step 1 pair look): a dragged thrower's hook whose chain lies within this of its dragger's chain
# is drawn as the head only (one clean chain, never two out of step on the same line)
ON_DRAGGER = 12.0
SNACK_LANE = 0.16  # (old up/down drift lane; kept for the layout test's reach check)
# D8 river snacks (feedback 213ba0d3, game-designer step-10 brief): spawn at the river's upstream map edge and float
# with the drawn current (+y) at SNACK_SPEED, passing through everything (only hooks take them); past the far edge gone.
# Spawn-to-spawn every SNACK_EVERY s (the first at SNACK_FIRST), at most SNACK_MAX on the river (another waits for a
# slot). Feedback fe4fb26a ("dial it back to 1 per minute", brief fb1219b step 11): 30 s, then one a minute, one at a
# time (a snack is on the river 14.4 s, so two never meet). No countdown and no spawn cue (no unrequested indicators).
SNACK_SPEED = 45.0
SNACK_EVERY = 60.0
SNACK_MAX = 1
SNACK_FIRST = 30.0
# Bots aim snack throws like a player (brief fb1219b step 11): the lead point's y gets a uniform +-BOT_SNACK_ERR offset,
# drawn once per throw decision (never per tick), so with the 36 u catch radius a bot hits ~80 % of snack throws.
BOT_SNACK_ERR = 45.0
HOOK_TIP_TEXT = "Hooked? Hook them back: you'll both be pulled to the middle."  # D2 [GD6], e35ee13e: the one-time HUD log line
SNACK_R = 18  # the snack's hook radius (hooked within SNACK_R + the hook's radius)


# Inventory step 4 (owner 2026-12-12, "Rockless map"): the rocks are gone. The only walls are placed Walls (plus the
# map edges and the stalls) and the fountain mid-river; every former rock consumer reads the live Wall list
# (Game._wrects). Kept as an empty constant so older imports still work.
ROCKS: list = []
SNACKS = ["speed", "double", "big", "heal"]

# Economy + shop (docs/arcade/chonk-sticks.md "Economy + shop numbers"; unused until plan 2026-12-08 step 5).
# Bands checked by math in tests/test_chonk_economy.py.
# owner 2026-12-25: "no one should have more than 1 thing maxed by the end of the game". Prices do it, income stays: a match
# pays 7,000-13,200 gold (live 3v3 / 5v5), one stat to 20 costs 8,420 and two 16,840 (was a flat 100: 2,000 a stat).
SHOP_PRICE, SHOP_PRICE_STEP = 250, 18  # gold for level 1, and how much more each next level of that stat costs
SHOP_MAX_LEVEL = 20  # per stat
SHOP_STATS = ["hook_speed", "hitbox", "run_speed", "health", "damage", "armor", "hook_length"]
START_GOLD = 300
PASSIVE_GOLD = 1.0  # per second
TEAM_SHARE = 140  # each member of the killing team (e35ee13e brief: 100 -> 140, the longer cycle never starves gold)
BOUNTY_BASE, BOUNTY_PER_100 = 28, 3  # killer: base + per 100 gold the victim put into levels (was per level, at 100 each)
COMEBACK_STEP, COMEBACK_CAP = 0.15, 2.0  # trailing team's share x (1 + step x deficit), at most cap
COMEBACK_FROM = 2  # ... when trailing by at least this many kills ("Trailing by 2+")
# per bought level: hook speed and run speed are fractions of the base (run speed multiplies the chonk-level speed),
# hitbox px of hook radius, health max HP, damage fraction of hook + chomp, armor flat per hit
HITBOX_GAIN = 1.25
RUN_SPEED_GAIN = 0.035  # 3c fix round 1 (game-designer): slow hooks made dodging the top stat at 0.045
HEALTH_GAIN = 4
DAMAGE_GAIN = 0.025
ARMOR_GAIN = 0.55
# Hook length: the HOOK_LENGTH table above (step 3 of the hook length plan replaced the flat 155 u a level). Kill
# levels add no range. Death tip "Out-ranged": only when the victim's range is shorter than the straight distance to
# the killer at the hit (past L4 everyone reaches everyone, so a level difference means nothing).
# Bots throw into the fog (scout / blind) only while their round trip is at most this (s): a long miss locks the hook
# out for up to 34 s. 4.0 (3b): L0/S0 is 3.3 s, so bots scout at the start and stop at ~2 levels each.
BOT_GUESS_TRIP = 4.0
ARMOR_FLOOR = 0.4  # a hit never drops below this share of its raw damage
HOOK_R_CAP = 43  # hook radius incl. the big snack (3b: HOOK_R 18 + hitbox 20 = 43; was 38)
BIG_SNACK_R = 13  # big snack adds this to the hook radius (was x2)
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
BOT_PERM_AFTER = len(SHOP_STATS)  # a bot starts saving for its permanent once it has bought this many levels
BOT_SHOP_AT = 1  # a bot walks to its shop once it can afford this many levels (about 300 gold a trip, as before)
FAR_HOOK = 0.8 * HOOK_RANGE  # a hit from farther than this counts as "hooked from far" (death tip)

# ---- Inventory items (inventory step 1: docs/arcade/chonk-sticks.md "Inventory items brief"). Step 2 wires them in
# (Game.buy_item / use_item / sell_item, EFFECTS below); the rocks stay until step 4. Checked by math in
# tests/test_chonk_items.py (value/payback, KD bands at 3v3-5v5, Bouncy ray trace). Pending owner Q3 (river walking) and
# Q4 (1v1/2v2 fog length): no fountain radius or river-walk number is set here.
INV_SLOTS = 6
SELL_BACK = 0.5  # sell refund = floor(SELL_BACK x price x charges_left / charges) (tech C34)
# fog (owner Q2): the enemy bank is fogged; it is lifted within these radii of a friendly hook tip (out and back) and
# of an ally standing on the enemy bank (2 x a chonk-6 diameter). Walls don't block sight.
FOG_TIP_R = 140
FOG_ALLY_R = 160
# owner Q4 (2026-12-13): a thrower shows (FOG_ALLY_R round it) this long after its hook leaves the fog; by the larger
# bank's seat count (game-designer Q4 reveal review: the full 1 s cancels the fog from 3v3 up, which the Flare is priced on)
FOG_THROW_REVEAL_BY_N = {1: 1.0, 2: 0.75, 3: 0.5, 4: 0.25, 5: 0.0}
KILL_LIMIT_BASE, KILL_LIMIT_PER_SEAT = 10, 10  # owner 2026-12-13: default kill limit 10 + 10 x team size (1v1 20, 5v5 60)
# bot item policy (brief G7, built in step 2): first shop 2 Flares, then one permanent (pid mod 5 over the five), then a
# Wall or Totem only while its item gold stays under this share of everything it has spent
BOT_ITEM_SHARE = 0.30
# id -> kind, price, charges per buy, stack cap per slot, cooldown s, effect key, one-line text (<= 200 B, tech C36),
# effect params. Placement ranges are from the user's centre; sides: "own" = own bank, "river", "enemy" = enemy bank.
# e35ee13e step 5 (orchestrator override: parity by price only): the price in 400-700 closest to parity. No price
# reaches the +0.05 rule in the runner style (+0.105 at 700), so 700 (tests/test_chonk_items.py)
BLOODLETTER_PRICE = 2500
ITEMS = {
    "flare": {
        "name": "Flare", "kind": "consumable", "price": 50, "charges": 1, "cap": 3, "cd": 1.0, "effect": "flare",  # 3c: was 80
        "text": "Throw at the cursor: lifts the fog in a 200 radius for 10 s (both teams see the flame).",
        "params": {"range": FIGHT_RANGE, "flight": 0.4, "sides": ("river", "enemy"), "radius": 200, "secs": 10.0,
                   "team_shared": True, "enemy_sees": True, "works_while_dead": True, "per_team": 2,
                   "reveals": ("chonk", "mine", "totem")},
    },
    "wall": {
        "name": "Wall", "kind": "consumable", "price": 85, "charges": 1, "cap": 1, "cd": 1.0, "effect": "wall",  # 3c: was 110
        "text": "Plant a palisade within 300: stops hooks and walkers. Gone after 10 enemy hook hits or 60 s. "
                "Ready again 4:30 after placing.",
        # recast: a per-player cooldown from placement that survives death (review 1: strong but rare); the smallest
        # value in 150-300 s that puts the Wall and its pairs in the KD band (tests/test_chonk_items.py)
        "params": {"recast": 270.0, "w": 24, "h": 120, "range": 300, "sides": ("own", "river"), "enemy_edge_gap": 20, "hits": 10,
                   "secs": 60.0, "blocks_walk": True, "blocks_hooks": True, "blocks_sight": False,
                   "per_player": 1, "per_team": 3, "min_gap": 2 * (BASE_R + LEVEL_R * MAX_CHONK) + 8},
    },
    "totem": {
        "name": "Healing totem", "kind": "consumable", "price": 30, "charges": 1, "cap": 2, "cd": 1.0, "effect": "totem",
        "text": "Plant within 250: heals every chonk within 110 (enemies too) 1.25 HP/s for 20 s. One enemy hook kills it.",
        "params": {"range": 250, "sides": ("own", "river"), "radius": 110, "hps": 1.25, "secs": 20.0, "body_r": 14,
                   "per_player": 1, "stacks": False, "killed_by": ("enemy_hook", "enemy_mine", "enemy_arm_landing"),
                   "own_hooks_pass": True},
    },
    "backhook": {
        "name": "Backhook", "kind": "permanent", "price": 1200, "charges": 1, "cap": 1, "cd": 0.0, "effect": "backhook",
        "text": "Your empty hook grabs the first chonk on its way back: an enemy is chomped and dragged, a teammate is rescued, or denied if an enemy just hit them and they're nearly dead.",
        "params": {"hook_dmg": 0.0, "headshot": False, "rescues": True, "per_throw": 1},
    },
    "bouncy": {
        "name": "Bouncy hook", "kind": "permanent", "price": 900, "charges": 1, "cap": 1, "cd": 0.0, "effect": "bouncy",
        "text": "Bounces add reach (+30/20/10%), up to 1.6x your range; each bounce hits 25% softer.",
        # balance brief 2026-12-17 (D7, f810388e "max length and lose effectiveness after each bounce"): bounce b adds
        # adds[b-1] x the throw's own range R (bounces 4-6 add nothing), the whole path <= cap_x x R (the 2800 floor is
        # gone: L0 1411, L20 14530 >= the plain L20 reach 9081), home after max_bounces; after b bounces the hook's
        # damage is x falloff^b (chomp unchanged). Plain hooks still bounce with no extra length.
        # owner 2026-12-13: every hook bounces off every wall; only Bouncy makes the bounces go further
        "params": {"adds": (0.3, 0.2, 0.1), "cap_x": 1.6, "max_bounces": 6, "falloff": 0.75},
    },
    "bloodletter": {
        "name": "Bloodletter", "kind": "permanent", "price": BLOODLETTER_PRICE, "charges": 1, "cap": 1, "cd": 0.0,
        "effect": "bloodletter",
        "text": "An enemy on your hook bleeds 2.4 HP per 100 it's dragged, all the way in, with no cap. Armor doesn't stop it.",
        # balance brief 2026-12-17 (D5, d3ff0928): flat (no armor, no damage stat), never on a teammate's rescue; a
        # bleed kill is the dragger's (K2 _credit, "bled out")
        # step 17 decision (docs/arcade/chonk-sticks.md "Bloodletter decision"): 1.5 / 100 u, cap 30, 400 g (parity)
        # feedback e35ee13e step 5 (brief docs/tech/chonk-fb-e35ee13e-economy.md + orchestrator override): it drains per
        # tick while the enemy is on the hook, 2.4 HP per 100 u dragged (0.024 x drag speed x dt), no cap; the hook hit
        # stays 35 (owner: "doesn't do nearly enough damage"); parity by price only (tests/test_chonk_items.py)
        "params": {"per_100": 2.4},
    },
    "grapple": {
        "name": "Grappling hook", "kind": "permanent", "price": 1500, "charges": 1, "cap": 1, "cd": 25.0, "effect": "grapple",
        "text": "Cast at the cursor (range 600): grabs a Wall or the fountain and pulls you to it. Ignores chonks.",
        "params": {"range": 600, "speed": 1600, "pull": 600, "reveals": True, "hook_while_pulled": False,
                   "ends_shield": True},
    },
    "arm": {
        "name": "Giant's Arm", "kind": "permanent", "price": 1200, "charges": 1, "cap": 1, "cd": 28.0, "effect": "arm",
        "text": "Grab a chonk within 100 and lob it onto a chonk within 650: 15 damage to each enemy (allies 0).",
        "params": {"grab": 100, "throw": 650, "flight": 0.6, "dmg_thrown": 15, "dmg_landed": 15, "ally_dmg": 0},
    },
    "mines": {
        "name": "Land mines", "kind": "permanent", "price": 700, "charges": 3, "cap": 3, "cd": 1.0, "effect": "mines",
        "text": "Up to 3 hidden mines within 250 on your side: 15 damage to enemies within 70. Each comes back in 20 s.",
        "params": {"range": 250, "sides": ("own", "river"), "body_r": 8, "live": 3, "apart": 44, "arm": 1.5, "trigger": 40,
                   "blast": 70, "dmg": 15, "refill": 20.0, "body_r": 14, "drags_trigger": True, "hooked": "disarmed",
                   "own_hook": "replant", "seen_within": 100, "tip_reveals": False},
    },
}

# ---- River (owner Q3, 2026-12-12: "it can walk in the river, it just cannot get out. it walks in the water or in land.
# not from water to land or from land to water"; docs/arcade/chonk-sticks.md "River brief"). DATA ONLY until step 4.
# Two walk surfaces split at the waterlines x = RIVER_L, RIVER_R; walking never crosses them. Only these move a chonk
# between surfaces. Water walk speed = land. Water chonks are seen by everyone and reveal nothing on the enemy bank.
SURFACE_MOVERS = ("drag", "arm", "grapple")
WATER_SPEED = 1.0  # x the land run speed
WATER_REVEALS = False  # a chonk in the river lifts no fog (the ally rule is "on the other side")
FOUNTAIN_R = 41  # 3c rounds 1-2: about r + HOOK_R 58 as before HOOK_R 18, and larger than a chonk 6 (40)
FOUNTAIN = (MID, H / 2, FOUNTAIN_R)  # hooks reflect off it (circle normal, a bounce); chonks can't walk into it
# Step 3a (HC12): the version of the rules a client must draw. Bump it with any change to what hooks reflect off
# (Game.reflectors) or how it is drawn, and ship arcade-backend and arcade-frontend in one deploy.sh call: a client
# whose CHONK_RULES_V (chonkStateLogic.ts) is older shows "reload" in the HUD message line.
RULES_V = 2  # 2: items live (inventory step 8): Walls placed by people and bots reflect hooks
FOUNTAIN_ANCHOR = "fountain"  # a grapple's anchor when it bit the fountain (else the Wall entity it holds)
PLACE_GAP = 2 * (BASE_R + LEVEL_R * MAX_CHONK) + 8  # 88: gaps between a Wall and the edges, stall, fountain, waterlines
# and other Walls are 0 or >= this, so a chonk-6 lane always stays open (on land and in the water)


def _rect_gap(a, b):
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    return math.hypot(max(bx - (ax + aw), ax - (bx + bw), 0), max(by - (ay + ah), ay - (by + bh), 0))


def _rect_circle_gap(rect, cx, cy, r):
    x, y, w, h = rect
    return math.hypot(max(x - cx, 0, cx - (x + w)), max(y - cy, 0, cy - (y + h))) - r


def item_spot_ok(item, team, cx, cy, x, y, walls=(), mines=()):
    """Is placing `item` (wall | mines | totem) centred at (x, y) by a caster at (cx, cy) legal? Pure geometry (River
    brief + Inventory items brief); step 2 calls it server-side. Own bank or river only (a land caster may place into
    the water), within the item's range, never inside the fountain, a Wall or the stall. A Wall keeps PLACE_GAP-or-0
    gaps to the map edges, stall, fountain, both waterlines and other Walls, and stays enemy_edge_gap off the enemy bank."""
    p = ITEMS[item]["params"]
    if not (math.isfinite(x) and math.isfinite(y)) or math.hypot(x - cx, y - cy) > p["range"]:
        return False
    fx, fy, fr = FOUNTAIN
    stall = SHOPS[team]
    if item == "wall":
        rect = (x - p["w"] / 2, y - p["h"] / 2, p["w"], p["h"])
        rx, ry, rw, rh = rect
        if rx < 0 or ry < 0 or rx + rw > W or ry + rh > H:
            return False
        if (team == 0 and rx + rw > RIVER_R - p["enemy_edge_gap"]) or (team == 1 and rx < RIVER_L + p["enemy_edge_gap"]):
            return False
        gaps = [rx, ry, W - rx - rw, H - ry - rh, _rect_gap(rect, stall), _rect_circle_gap(rect, fx, fy, fr)]
        for line in (RIVER_L, RIVER_R):
            gaps.append(max(rx - line, line - (rx + rw), 0))
        gaps += [_rect_gap(rect, wr) for wr in walls]
        if _rect_circle_gap(rect, fx, fy, fr) <= 0 or any(_rect_gap(rect, wr) <= 0 for wr in walls):
            return False
        if _rect_gap(rect, stall) < max(PLACE_GAP, SHOP_REACH):
            return False
        return all(g <= 0 or g >= PLACE_GAP for g in gaps)
    body = p["body_r"]
    if not (body <= x <= W - body and body <= y <= H - body):
        return False
    if (team == 0 and x > RIVER_R) or (team == 1 and x < RIVER_L):
        return False
    if math.hypot(x - fx, y - fy) < fr + body:
        return False
    if any(_rect_circle_gap(wr, x, y, body) < 0 for wr in list(walls) + [stall]):
        return False
    if item == "mines":
        return all(math.hypot(x - mx, y - my) >= p["apart"] for mx, my in mines)
    return True


def shop_price(lv):
    """Gold for the next level of a stat that is at level lv."""
    return SHOP_PRICE + SHOP_PRICE_STEP * lv


def shop_cost(lv):
    """Gold for levels 1..lv of one stat (any real lv: the balance formulas buy fractions)."""
    return SHOP_PRICE * lv + SHOP_PRICE_STEP * lv * (lv - 1) / 2


def comeback(deficit):
    """Team-share multiplier for a kill by a team trailing by `deficit` kills (Decision 6: from COMEBACK_FROM on)."""
    return min(COMEBACK_CAP, 1 + COMEBACK_STEP * deficit) if deficit >= COMEBACK_FROM else 1.0


def hook_range_at(lv):
    """The hook range at bought hook length level lv (0-20)."""
    return HOOK_LENGTH[max(0, min(SHOP_MAX_LEVEL, int(lv)))]


def hook_speed_at(lv):
    """S(L) = 600 x 1.06876^L (feedback 69ff784b); fractional levels for the economy model."""
    return HOOK_SPEED_BASE * HOOK_SPEED_GROWTH ** max(0.0, min(SHOP_MAX_LEVEL, lv))


REF_X = BANK // 2  # the reference throw (briefs): a team-0 chonk at x 270 (its bank's middle) throws right, empty


def round_trip(rng, sp, paid=0.0):
    """Seconds out and back, chain model (speed and length brief): the tip retraces its path, then any chain the
    thrower paid out by walking: (2 x range + paid) / speed."""
    return (2 * rng + paid) / sp


def cooldown_after(out):
    """e35ee13e: the hook countdown that starts when a hook that was in play `out` s is home."""
    return min(HOOK_CD_MAX, max(HOOK_CD, HOOK_CYCLE - out))


def drag_speed(sp, left=None):
    """A drag's speed for a hook of speed sp (step 17): DRAG_SPEED x sp whatever is `left` to go, never faster than
    the hook flew out; empty and snack returns fly at sp."""
    return DRAG_SPEED * sp


def bot_drag_chance(base, t_drag):
    """BOT_HEADSHOT / BOT_SAVE per tick for a drag planned to last t_drag s: base x BOT_DRAG_REF / t_drag."""
    return min(1.0, base * BOT_DRAG_REF / max(t_drag, 1 / 30))


def bouncy_cap(bz, rng):
    """Bouncy's cap on the whole path for a throw of range rng (balance brief 2026-12-17): cap_x x range."""
    return bz["cap_x"] * rng


def bouncy_range(bz, rng, nb):
    """Bouncy: the path length a throw of range rng may fly after nb bounces: rng + the first nb adds x rng, <= the cap."""
    return min(bouncy_cap(bz, rng), rng * (1 + sum(bz["adds"][:nb])))


def bouncy_falloff(bz, nb):
    """Bouncy: the hook damage factor after nb bounces (falloff^nb); 1 without Bouncy."""
    return bz["falloff"] ** nb if bz else 1.0


def trips():
    """trips[length level][speed level]: the round trip, 0.1 s (the brief's table; the shop tooltips mirror it)."""
    return [[round(round_trip(hook_range_at(a), hook_speed_at(b)), 1) for b in range(SHOP_MAX_LEVEL + 1)]
            for a in range(SHOP_MAX_LEVEL + 1)]


def stat_text(stat, lv):
    """What `stat` at bought level `lv` gives, in words (shop tooltip: now -> next)."""
    """What `stat` at bought level `lv` gives, in words (shop tooltip: now -> next)."""
    if stat == "hook_speed":
        return f"hook flies {round(hook_speed_at(lv))}/s"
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
        return f"-{round(ARMOR_GAIN * lv, 2):g} per hit"  # owner 9f9e2e5c: no centre-hit kill, so armor is just this
    if stat == "hook_length":
        rng = hook_range_at(lv)  # the tooltip adds the round trip: "23020 (14 map widths), 8.0 s out and back"
        return f"{rng} ({rng / W:.{0 if rng >= 10 * W else 1}f} map widths)"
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


def corners_meet_rect(P, rect):
    """CTO (G14 perf): may the smoothed chain of polyline P (thrower .. tip) meet the rectangle? smooth_chain draws
    every bend inside its corner's triangle (P[i - 1], P[i], P[i + 1]): its arc between points on its two links, the
    thrower's free arc between the hand and its way out; the rest is on the links. So when no triangle (no link, for
    two points) meets the rectangle, neither does the chain, and it needs no smoothing to be let through."""
    rx, ry, rw, rh = rect
    if (min(p[0] for p in P) > rx + rw or max(p[0] for p in P) < rx
            or min(p[1] for p in P) > ry + rh or max(p[1] for p in P) < ry):
        return False
    if len(P) < 3:
        return any(seg_rect_entry(*a, *b, rect) is not None for a, b in zip(P, P[1:]))
    mx, my = rx + rw / 2, ry + rh / 2
    for a, b, c in zip(P, P[1:], P[2:]):
        xs, ys = (a[0], b[0], c[0]), (a[1], b[1], c[1])
        if min(xs) > rx + rw or max(xs) < rx or min(ys) > ry + rh or max(ys) < ry:
            continue
        if any(seg_rect_entry(*u, *v, rect) is not None for u, v in ((a, b), (b, c), (c, a))):
            return True
        d1 = (b[0] - a[0]) * (my - a[1]) - (b[1] - a[1]) * (mx - a[0])  # the rectangle wholly inside the triangle
        d2 = (c[0] - b[0]) * (my - b[1]) - (c[1] - b[1]) * (mx - b[0])
        d3 = (a[0] - c[0]) * (my - c[1]) - (a[1] - c[1]) * (mx - c[0])
        if (d1 >= 0 and d2 >= 0 and d3 >= 0) or (d1 <= 0 and d2 <= 0 and d3 <= 0):
            return True
    return False


# ---- inventory engine (inventory step 2, tech C31-C40) ----
# Inventory step 8 shipped the bar, the shop's Items group and the item art: people's item commands (buy an item, use,
# sell) are accepted and bots buy and use items (brief G7). Off = refused / no bot items (tests use it; verifier
# 2026-12-14 on step 3a, feedback c99b14c3: a Wall nobody can see must never exist). Live items = ITEMS_LIVE or BOT_ITEMS.
BOT_ITEMS = True
ITEMS_LIVE = True
PERMANENTS = [k for k, v in ITEMS.items() if v["kind"] == "permanent"]
MAX_EFFECTS = 64  # Flares 4 + Walls 6 + Totems 10 + mines 30 = 50 at most (C32/C39)
BOUNCE_STEPS = 4  # wall hits a hook handles per tick
# CTO HL1: no legal throw meets the limit (L20 + Bouncy near-vertical ~59 bounces); BOUNCE_STEPS bounds the tick cost.
BOUNCE_LIMIT = 64
STUCK_MOVE, STUCK_BOUNCES = 2.0, 3  # a hook trapped in a Wall pocket (3 bounces in a row each < 2 u apart) goes home
# Chain model (step 3d, feedback 07d91207 + 2da98ab9, CTO HC1-HC8): a hook's chain is its tip's path (the throw point and
# every bounce) plus the chain its thrower paid out by walking since the throw. The tip comes home back along it.
PAYOUT_TURN = math.radians(10)  # HC1: while the walk heading stays within this, the last paid-out point moves
PAYOUT_STEP = 2.0  # u: a new paid-out point needs the thrower this far from the last one (no points for jitter)
WALK_POINTS = 96  # HC1: paid-out points per hook (+ BOUNCE_LIMIT 64 bounce points = 160); past it two merge
RETRACE_VERTS = 8  # HC2: a returning tip crosses at most this many chain points a tick
PAIR_PTS = 64  # e35ee13e M1: a mutual pair's shared path P has at most this many points (G14 cap)


def seg_dist(px, py, ax, ay, bx, by):
    """Distance from (px, py) to the segment a-b."""
    dx, dy = bx - ax, by - ay
    ll = dx * dx + dy * dy
    t = clamp(((px - ax) * dx + (py - ay) * dy) / ll, 0.0, 1.0) if ll > 1e-12 else 0.0
    return math.hypot(ax + dx * t - px, ay + dy * t - py)


def seg_cross(ax, ay, bx, by, cx, cy, dx, dy):
    """Where segment ab meets segment cd (touching counts), or None (parallel: None). Step 18 (owner 9f9e2e5c): the
    same arithmetic as chonkChainPath.ts segCross, so server and client cut loops at identical points."""
    rx, ry, sx, sy = bx - ax, by - ay, dx - cx, dy - cy
    den = rx * sy - ry * sx
    if den == 0:
        return None
    qx, qy = cx - ax, cy - ay
    tn, un = qx * sy - qy * sx, qx * ry - qy * rx
    if (tn < 0 or tn > den or un < 0 or un > den) if den > 0 else (tn > 0 or tn < den or un > 0 or un < den):
        return None
    t = tn / den
    return (ax + rx * t, ay + ry * t)


def cut_loops(pts, fixed=()):
    """Step 18 (owner 9f9e2e5c "hook chains look tangled. they should never cross over itself"): the polyline `pts`
    (thrower .. tip) with every loop cut out: walking from the thrower, a link that meets a later, non-adjacent link
    jumps straight to the farthest such meeting point. The result never crosses itself; its ends stay. Shared with
    chonkChainPath.ts cutLoops (chonkChainCut.fixture.json: identical points).
    Feedback 3100ff6d (owner: "if my hook hits the enemy wall and comes back, the optimization should never delete that
    bounce from the history ... the critical points will always be where the bounces happen"): a loop holding a point
    of `fixed` (the bounces) is never cut; the nearest loop past it that holds none may be. Only tangles go."""
    out = list(pts)
    i = 0
    while i < len(out) - 1:
        (ax, ay), (bx, by) = out[i], out[i + 1]
        top = len(out) - 2
        if fixed:  # (cutting at j drops points i + 1 .. j: only up to the first bounce past i; nearer may be a tangle)
            top = min(top, next((k for k in range(i + 1, len(out)) if out[k] in fixed), len(out)) - 1)
        for j in range(top, i + 1, -1):
            x = seg_cross(ax, ay, bx, by, *out[j], *out[j + 1])
            if x is not None:
                mid = [] if x == out[i] or x == out[j + 1] else [x]
                out[i + 1:j + 1] = mid
                break
        i += 1
    return out


# Step 14 (owner f4232132 "still allowing right angles ... the hooks should smooth out more"): every bend of the chain
# is a circular arc tangent to both its links, on the server and on the client (chonkChainPath.ts smoothChain: the same
# rule, chonkChainSmooth.fixture.json). The returning tip and a drag run along these arcs (_retrace), an enemy Wall cuts
# the arcs (_cut_chains) and the client draws them, so what is drawn is what is hit.
SMOOTH_R = 180.0  # u: the arc radius a bend aims for (a 90 deg bend: its arc 75 u inside the corner; e35ee13e step 8: was 120)
SMOOTH_GAP = 90.0  # u: an arc's middle at most this far inside its corner (a sharp bounce stays a U near the Wall; was 60)
SMOOTH_MIN_R = 18.0  # u: 2 link pitches (chonkChain.ts CHAIN_PITCH 9): the tightest bend wherever its links allow it
SMOOTH_KINK = math.cos(math.radians(10))  # a bend of at most this turn stays as it is (PAYOUT_TURN: walk jitter)
SMOOTH_FOLD = math.cos(math.radians(178))  # a hook sent straight back folds its chain: no arc fits, it stays a fold
SMOOTH_STEP = math.radians(15)  # an arc is drawn in pieces of at most this turn
SMOOTH_COS = [math.cos(k * SMOOTH_STEP) for k in range(13)]  # (12 pieces: 180 deg)
SMOOTH_PTS = 64  # G14: points an arc adds per chain at most (every bend a chord first, nearest the ends first)
SMOOTH_CLEAR = 0.49  # a bend's arc keeps to under half its distance from every other link: arcs never cross


def bend_tan(P, i):
    """tan of half the turn at point i of the polyline P (0: an end, a zero-length link, a kink or a fold)."""
    if i <= 0 or i >= len(P) - 1:
        return 0.0
    (ax, ay), (bx, by), (cx, cy) = P[i - 1], P[i], P[i + 1]
    ux, uy, qx, qy = bx - ax, by - ay, cx - bx, cy - by
    lu, lq = math.sqrt(ux * ux + uy * uy), math.sqrt(qx * qx + qy * qy)
    if lu <= 1e-9 or lq <= 1e-9:
        return 0.0
    c = (ux * qx + uy * qy) / (lu * lq)
    if c >= SMOOTH_KINK or c <= SMOOTH_FOLD:
        return 0.0
    return math.sqrt((1 - c) / (1 + c))


LINK_CELL = 64.0  # u: the grid link_boxes files the links in


def link_boxes(P):
    """The broad phase of bend_reach's clearance scan (CTO: it checked every link for every bend, n^2): per link of P
    (start x, y, run x, y, length^2, box x0, x1, y0, y1), and a grid of LINK_CELL cells: per cell the links whose box
    touches it. Exact (the reach is the same as scanning every link): a link whose box is farther than
    t / SMOOTH_CLEAR from the bend cannot lower its reach. (chonkChainPath.ts linkBoxes prunes by blocks of links.)"""
    segs, grid, C = [], {}, LINK_CELL
    for k in range(len(P) - 1):
        (ax, ay), (bx, by) = P[k], P[k + 1]
        x0, x1 = (ax, bx) if ax < bx else (bx, ax)
        y0, y1 = (ay, by) if ay < by else (by, ay)
        segs.append((ax, ay, bx - ax, by - ay, (bx - ax) * (bx - ax) + (by - ay) * (by - ay), x0, x1, y0, y1))
        g0, g1, h0, h1 = int(x0 // C), int(x1 // C), int(y0 // C), int(y1 // C)
        for gx in range(g0, g1 + 1):
            for gy in range(h0, h1 + 1):
                key = (gx, gy)
                cell = grid.get(key)
                if cell is None:
                    grid[key] = [k]
                else:
                    cell.append(k)
    return segs, grid


def bend_reach(P, i, tq=None, free=False, hand=False, boxes=None):
    """Step 14: how far bend i's arc runs along each of its links (its tangent length; 0: no arc). At most SMOOTH_R x
    tan(turn / 2) (radius SMOOTH_R); a link between two bends is split between them in the ratio of their tan(turn / 2)
    (both arcs the same radius), an end link (the thrower's, the tip's) is all its bend's; under SMOOTH_CLEAR of the
    distance to every other link. The arc's radius is reach / tan(turn / 2). `free`: the way in (link i - 1) sets no
    limit (the thrower's bend: free_arc). `hand`: bend i is a point the thrower walked or threw from, not a bounce:
    no SMOOTH_GAP (art review round 2: that cap keeps a bounce's U near its Wall; at the hand it made a tight J).
    `boxes`: P's link_boxes (smooth_chain: every bend; None: one bend, a plain scan)."""
    w = bend_tan(P, i) if tq is None else tq[i]
    if w <= 0:
        return 0.0
    wa = bend_tan(P, i - 1) if tq is None else tq[i - 1]
    wb = bend_tan(P, i + 1) if tq is None else tq[i + 1]
    (ax, ay), (vx, vy), (bx, by) = P[i - 1], P[i], P[i + 1]
    lin, lout = math.sqrt((vx - ax) ** 2 + (vy - ay) ** 2), math.sqrt((bx - vx) ** 2 + (by - vy) ** 2)
    ch = 1 / math.sqrt(1 + w * w)  # cos of half the turn; the arc's middle is t tan(turn / 4) inside the corner
    t = min(SMOOTH_R * w, lout * w / (w + wb))
    if not hand:
        t = min(t, SMOOTH_GAP * (1 + ch) / (w * ch))
    if not free:
        t = min(t, lin * w / (w + wa))
    if boxes is None:  # one bend (_bend_ahead): a plain scan is cheaper than building the grid
        for k in range(len(P) - 1):
            if k == i - 1 or k == i:
                continue
            (cx, cy), (dx, dy) = P[k], P[k + 1]
            ex, ey = dx - cx, dy - cy
            l2 = ex * ex + ey * ey
            f = 0.0 if l2 <= 0 else max(0.0, min(1.0, ((vx - cx) * ex + (vy - cy) * ey) / l2))
            gx, gy = cx + ex * f - vx, cy + ey * f - vy
            g = SMOOTH_CLEAR * math.sqrt(gx * gx + gy * gy)
            if g < t:
                t = g
        return t
    segs, grid = boxes
    for k in (i - 2, i + 1):  # the neighbours' links first: they usually set the reach, so the grid query is smaller
        if 0 <= k < len(segs):
            cx, cy, ex, ey, l2 = segs[k][:5]
            f = 0.0 if l2 <= 0 else max(0.0, min(1.0, ((vx - cx) * ex + (vy - cy) * ey) / l2))
            gx, gy = cx + ex * f - vx, cy + ey * f - vy
            g = SMOOTH_CLEAR * math.sqrt(gx * gx + gy * gy)
            if g < t:
                t = g
    lim = t / SMOOTH_CLEAR + 1e-6
    for cx_ in range(int((vx - lim) // LINK_CELL), int((vx + lim) // LINK_CELL) + 1):
        for cy_ in range(int((vy - lim) // LINK_CELL), int((vy + lim) // LINK_CELL) + 1):
            for k in grid.get((cx_, cy_), ()):
                if i - 2 <= k <= i + 1:
                    continue
                cx, cy, ex, ey, l2, x0, x1, y0, y1 = segs[k]
                lim = t / SMOOTH_CLEAR + 1e-6
                if x0 > vx + lim or x1 < vx - lim or y0 > vy + lim or y1 < vy - lim:
                    continue
                f = 0.0 if l2 <= 0 else max(0.0, min(1.0, ((vx - cx) * ex + (vy - cy) * ey) / l2))
                gx, gy = cx + ex * f - vx, cy + ey * f - vy
                g = SMOOTH_CLEAR * math.sqrt(gx * gx + gy * gy)
                if g < t:
                    t = g
    return t


def bend_pieces(P, i):
    """The pieces bend i's arc is drawn in: one per SMOOTH_STEP of turn (1..12)."""
    (ax, ay), (vx, vy), (bx, by) = P[i - 1], P[i], P[i + 1]
    ux, uy, qx, qy = vx - ax, vy - ay, bx - vx, by - vy
    c = (ux * qx + uy * qy) / (math.sqrt(ux * ux + uy * uy) * math.sqrt(qx * qx + qy * qy))
    m = 1
    while m < 12 and c < SMOOTH_COS[m] - 1e-9:
        m += 1
    return m


def bend_arc(P, i, t):
    """Bend i's arc of reach t: (centre x, y, radius, turn, side (1 left, -1 right), its start (sx, sy) on the way
    in, the unit way in (ux, uy), the unit way out (qx, qy))."""
    (ax, ay), (vx, vy), (bx, by) = P[i - 1], P[i], P[i + 1]
    lin, lout = math.sqrt((vx - ax) ** 2 + (vy - ay) ** 2), math.sqrt((bx - vx) ** 2 + (by - vy) ** 2)
    ux, uy, qx, qy = (vx - ax) / lin, (vy - ay) / lin, (bx - vx) / lout, (by - vy) / lout
    cr = ux * qy - uy * qx
    side = 1.0 if cr >= 0 else -1.0
    th = math.atan2(abs(cr), ux * qx + uy * qy)
    r = t / math.tan(th / 2)
    sx, sy = vx - ux * t, vy - uy * t
    return sx - uy * side * r, sy + ux * side * r, r, th, side, (sx, sy), (ux, uy), (qx, qy)


# Step 14 art review round 1: the thrower's end. Walking off the throw line, the bend at the first point has a short
# way in (the hand's link grows from 0), so its arc (reach <= that link) was as tight as the link was short: the chain
# left the hand and turned 90 deg in a link. The hand is a free end: when the link to it is shorter than the arc wants,
# the arc runs from the hand itself onto the way out (free_arc), as wide as the bend's other limits allow.
# An outgoing tip leads its bends: a bend it passed d ago is rounded at most OUT_LEAD x d (the hook flies straight into
# what it bounces off; the arc grows behind it, ending at most at the tip), so nothing curls before the bounce.
OUT_LEAD = 1.0
# Feedback 3100ff6d (owner: "over the course of 2 seconds, a tangle should iron out. this is relative to the hook speed"):
# when _uncross cuts a tangle the client pulls the drawn chain onto the new one over iron_s (2 s at the base hook speed,
# shorter for faster hooks), never in a frame. The row says so (`ir`) for IRON_FLAG_S after the cut (snapshots may skip
# ticks). Bounces stay (cut_loops `fixed`).
IRON_S = 2.0
IRON_FLAG_S = 0.2


def iron_s(sp):
    """Seconds the client takes to iron a tangle out of a chain whose hook flies at sp: IRON_S x base / sp."""
    return round(IRON_S * HOOK_SPEED_BASE / max(sp, 1.0), 2)


def free_arc(P, T):
    """The thrower's end of P: the circle through the hand P[0] tangent to the way out of bend 1 at T along it:
    (centre x, y, radius, turn, side (1 left, -1 right), the hand, the end on the way out, the unit way at the hand),
    or None when the hand is on that line (straight)."""
    (hx, hy), (vx, vy), (bx, by) = P[0], P[1], P[2]
    lq = math.sqrt((bx - vx) ** 2 + (by - vy) ** 2)
    qx, qy = (bx - vx) / lq, (by - vy) / lq
    ex, ey = vx + qx * T, vy + qy * T
    dx, dy = hx - ex, hy - ey
    s = dx * -qy + dy * qx  # the hand's side of the way out's line
    if abs(s) <= 1e-9:
        return None
    sg = 1.0 if s > 0 else -1.0
    r = (dx * dx + dy * dy) / (2 * abs(s))
    cx, cy = ex - qy * sg * r, ey + qx * sg * r
    wx, wy, zx, zy = hx - cx, hy - cy, ex - cx, ey - cy
    th = math.atan2(abs(wx * zy - wy * zx), wx * zx + wy * zy)
    return cx, cy, r, th, sg, (hx, hy), (ex, ey), (-wy * sg / r, wx * sg / r)


def reacher(P, tq, out=False, hand=False):
    """Bend i's reach for smooth_chain, as a function of i (CTO: computed only for the bends that get points, so a long
    chain costs what its SMOOTH_PTS bends cost): reach(i) -> (t, T), T the thrower's bend's free arc (i == 1 only;
    0: none). `out`: an outgoing tip (OUT_LEAD x its lead past each bend). `hand`: P[1] is a hand point (bend_reach)."""
    n, bx = len(P), link_boxes(P)
    lead = None
    if out:
        lead, s = [0.0] * n, 0.0
        for i in range(n - 2, -1, -1):
            s += math.dist(P[i], P[i + 1])
            lead[i] = s

    def reach(i):
        t = bend_reach(P, i, tq, hand=hand and i == 1, boxes=bx) if tq[i] > 0 else 0.0
        if out:
            t = min(t, OUT_LEAD * lead[i])
        T = 0.0
        if i == 1 and n >= 3 and tq[1] > 0:
            T = bend_reach(P, 1, tq, free=True, hand=hand, boxes=bx)
            if out:
                T = min(T, OUT_LEAD * lead[1])
            if T <= math.dist(P[0], P[1]) + 1e-9:
                T = 0.0
            else:
                t = T
        return t, T

    return reach, bx


def chain_runs(pts, hand=False):
    """_retrace's chain, built once a call (CTO G14 perf): [the points deduped, their repeats, hand]."""
    P, k = [], []
    for p in pts:
        if P and p == P[-1]:
            k[-1] += 1
        else:
            P.append(p)
            k.append(1)
    return [P, k, hand]


def chain_runs_pop(runs):
    """The returning tip passed the chain's last point: drop it from chain_runs (a deduped point when its last repeat
    goes)."""
    if runs is None or not runs[0]:
        return
    P, k = runs[0], runs[1]
    k[-1] -= 1
    if k[-1] <= 0:
        P.pop()
        k.pop()


def dedupe(pts):
    """The points with each repeat of the one before it left out (no zero-length links)."""
    out = []
    for p in pts:
        if not out or p != out[-1]:
            out.append(p)
    return out


def bend_rounds(P, i, w, boxes):
    """Does bend i (tan of half its turn w) get an arc at all (its reach > 0, as bend_reach would find)? A bend that
    turns, unless another link runs through its corner (reach 0). Cheap: only the links filed in the corner's grid
    cell (link_boxes; a link through the corner has a box holding it)."""
    if w <= 0:
        return False
    vx, vy = P[i]
    segs, grid = boxes
    for k in grid.get((int(vx // LINK_CELL), int(vy // LINK_CELL)), ()):
        if k == i - 1 or k == i:
            continue
        cx, cy, ex, ey, l2, x0, x1, y0, y1 = segs[k]
        if x0 > vx or x1 < vx or y0 > vy or y1 < vy:
            continue
        f = 0.0 if l2 <= 0 else max(0.0, min(1.0, ((vx - cx) * ex + (vy - cy) * ey) / l2))
        px, py = cx + ex * f - vx, cy + ey * f - vy
        if not SMOOTH_CLEAR * math.sqrt(px * px + py * py) > 0:
            return False
    return True


def smooth_plan(P, out=False, hand=False, lazy=False, hid=()):
    """smooth_chain's budget: per bend of P (deduped, >= 3 points) the points its arc is drawn with (got, 0: a corner),
    its reach t and the thrower's bend's free arc T. `lazy` (_cut_chains, CTO): reaches left None, for bend_points to
    compute only for the bends it needs (bend_rounds says which get an arc). `hid`: links hidden by the fog (an
    enemy's row, bg): a bend at a fog cut stays a corner (chonkChainPath.ts round). Returns [got, t, T, reach]."""
    n = len(P)
    tq = [bend_tan(P, i) for i in range(n)]
    reach, boxes = reacher(P, tq, out, hand)
    order, lo, hi = [], 1, n - 2
    while lo <= hi:
        order.append(hi)
        hi -= 1
        if lo <= hi:
            order.append(lo)
            lo += 1
    got, budget, t, T = [0] * n, SMOOTH_PTS, [None if lazy else 0.0] * n, None if lazy else 0.0
    for i in order:
        if budget < 1:
            break
        if hid and (i - 1 in hid or i in hid):
            continue
        if lazy:
            rounds = bend_rounds(P, i, tq[i], boxes)
        else:
            t[i], Ti = reach(i)
            if i == 1:
                T = Ti
            rounds = t[i] > 0
        if rounds:
            got[i], budget = 1, budget - 1
    for i in order:
        if budget <= 0:
            break
        if got[i]:
            want = bend_pieces(P, i)
            if want > 1:
                more = min(want - 1, budget)
                got[i], budget = got[i] + more, budget - more
    return [got, t, T, reach]


def bend_points(P, i, plan):
    """The points bend i is drawn with (thrower to tip), from smooth_plan: its corner when it got none."""
    got, t, T, reach = plan
    m = got[i]
    if not m:
        return [P[i]]
    if t[i] is None:  # (lazy plan: its reach now)
        t[i], Ti = reach(i)
        if i == 1:
            plan[2] = T = Ti
    out = []
    if i == 1 and T > 0:  # the thrower's bend from the hand (free_arc)
        fa = free_arc(P, T)
        if fa is not None:
            cx, cy, r, th, side, _, (ex, ey), _ = fa
            d = th / m
            cd, sd = math.cos(d), math.sin(d) * side
            wx, wy = P[0][0] - cx, P[0][1] - cy
            for _ in range(1, m):
                wx, wy = wx * cd - wy * sd, wx * sd + wy * cd
                out.append((cx + wx, cy + wy))
            out.append((ex, ey))
            return out
    cx, cy, r, th, side, (sx, sy), _, (qx, qy) = bend_arc(P, i, t[i])
    out.append((sx, sy))
    d = th / m
    cd, sd = math.cos(d), math.sin(d) * side
    wx, wy = sx - cx, sy - cy
    for _ in range(1, m):
        wx, wy = wx * cd - wy * sd, wx * sd + wy * cd
        out.append((cx + wx, cy + wy))
    out.append((P[i][0] + qx * t[i], P[i][1] + qy * t[i]))
    return out


def smooth_chain(pts, out=False, hand=False, hid=()):
    """Step 14: the chain polyline `pts` (thrower .. tip, no loops: cut_loops) with every bend an arc (bend_reach),
    in pieces of at most SMOOTH_STEP; at most SMOOTH_PTS points added (each bend a chord first, then its pieces; the
    bends nearest the tip and the thrower first). The ends stay. The thrower's bend runs from the hand when its link is
    short (free_arc); `out`: the tip is going out (OUT_LEAD); `hand`: the first point after the thrower is one it
    walked or threw from (Game._hand: row hw), not a bounce; `hid`: the fog's hidden links of the deduped points (an
    enemy's row: smooth_plan). Shared with chonkChainPath.ts smoothChain (and ChainPath, for hid)."""
    P = dedupe(pts)
    n = len(P)
    if n < 3:
        return list(P)
    plan = smooth_plan(P, out, hand, hid=set(hid))
    res = [P[0]]
    for i in range(1, n - 1):
        for x, y in bend_points(P, i, plan):
            px, py = res[-1]
            if abs(x - px) > 1e-6 or abs(y - py) > 1e-6:
                res.append((x, y))
    x, y = P[-1]
    px, py = res[-1]
    if abs(x - px) > 1e-6 or abs(y - py) > 1e-6:
        res.append((x, y))
    res[-1] = P[-1]  # (the ends stay exactly)
    return res


def smooth_cut(pts, rect, out=False, hand=False):
    """Where smooth_chain(pts, out, hand), followed from the tip, first enters the rectangle: (x, y), or None. CTO (G14
    perf): only the bends whose corner triangle (corners_meet_rect) meets it are drawn; the rest of the chain lies in
    the other triangles, which miss it. Same point as walking the whole smooth_chain (to 1e-6 u)."""
    P = dedupe(pts)
    n = len(P)
    if n < 3:
        segs = list(zip(P[::-1], P[-2::-1]))
    else:
        plan = smooth_plan(P, out, hand, lazy=True)
        segs, prev = [], P[-1]
        for i in range(n - 2, 0, -1):
            if not corners_meet_rect(P[i - 1:i + 2], rect):
                prev = None  # (the links on both sides of this corner miss the rectangle too)
                continue
            q = bend_points(P, i, plan)[::-1]
            k0 = len(segs)
            if prev is not None:
                segs.append((prev, q[0]))
            segs += list(zip(q, q[1:]))
            prev = q[-1]
            if any(seg_rect_entry(*a, *b, rect) is not None for a, b in segs[k0:]):
                break
        else:
            if prev is not None:
                segs.append((prev, P[0]))
    for (ax, ay), (bx, by) in segs:
        e = seg_rect_entry(ax, ay, bx, by, rect)
        if e is not None:
            return ax + (bx - ax) * e[0], ay + (by - ay) * e[0]
    return None


BOT_ITEM_EVERY = 0.5  # s between a bot's item decisions, staggered by join order (C35)
BOT_FLARE_EVERY = 10.0  # a bot lights at most one Flare per this many s (G7)
BOT_BOUNCY_AIM = 0.2  # share of a Bouncy bot's blind throws aimed off the top/bottom edge (G7)


def side_of(team, x):
    """Where x lies for that team: "own" bank, "river" or "enemy" bank."""
    if RIVER_L <= x <= RIVER_R:
        return "river"
    return "own" if bank_of(x) == team else "enemy"


def rect_gap(a, b):
    """(gap, overlap) between two rects (x, y, w, h): their shortest distance, and whether they share area."""
    dx = max(b[0] - (a[0] + a[2]), a[0] - (b[0] + b[2]), 0.0)
    dy = max(b[1] - (a[1] + a[3]), a[1] - (b[1] + b[3]), 0.0)
    over = min(a[0] + a[2], b[0] + b[2]) > max(a[0], b[0]) and min(a[1] + a[3], b[1] + b[3]) > max(a[1], b[1])
    return math.hypot(dx, dy), over


def first_wall(x1, y1, x2, y2, rects):
    """The first wall the segment meets among `rects` (segment vs rect) and the four map edges (tech S4): (t 0..1,
    axis "x"|"y"|None, index into rects or -1 for an edge), or None. Axis None = it started inside a rect."""
    best = None
    for i, rc in enumerate(rects):
        e = seg_rect_entry(x1, y1, x2, y2, rc)
        if e is not None and (best is None or e[0] < best[0]):
            best = (e[0], e[1], i)
    dx, dy = x2 - x1, y2 - y1
    for v2, lim, d, v1, ax in ((x2, 0, dx, x1, "x"), (x2, W, dx, x1, "x"), (y2, 0, dy, y1, "y"), (y2, H, dy, y1, "y")):
        if d and ((lim == 0 and v2 < 0) or (lim != 0 and v2 > lim)):
            t = clamp((lim - v1) / d, 0.0, 1.0)
            if best is None or t < best[0]:
                best = (t, ax, -1)
    return best


def strip(team):
    """The fight strip's x range on that team's bank, kept 30 off both ends: where a base hook reaches the enemy's river
    edge from (bots hang around here)."""
    depth = FIGHT_RANGE - RIVER_W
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


# ---- surfaces (owner Q3, inventory step 4): every chonk walks on one surface, a bank or the river, and walking never
# crosses a waterline; only SURFACE_MOVERS (a drag's end, a Giant's Arm landing, a grapple's pull) and a respawn change it
RIVER = 2  # Chonk.surface: 0 left bank, 1 right bank, RIVER the water


def surface_at(x):
    """The surface under a centre at x: the river between the waterlines (inclusive), else that bank."""
    return RIVER if RIVER_L <= x <= RIVER_R else bank_of(x)


def out_of_fountain(x, y, r):
    """A circle of radius r pushed out of the fountain (circle-circle, along the centre line)."""
    fx, fy, fr = FOUNTAIN
    dx, dy = x - fx, y - fy
    lim = fr + r
    d2 = dx * dx + dy * dy
    if d2 >= lim * lim:
        return x, y
    d = math.sqrt(d2)
    if d < 1e-9:
        dx, dy, d = 0.0, (1.0 if y >= fy else -1.0), 1.0
    return fx + dx / d * lim, fy + dy / d * lim


def on_surface(s, x, y, r):
    """(x, y) kept on surface s for a body of radius r: a bank's side of its waterline, or the water between both
    waterlines and outside the fountain."""
    if s == RIVER:
        return out_of_fountain(clamp(x, RIVER_L + r, RIVER_R - r), y, r)
    return (min(x, RIVER_L - r) if s == 0 else max(x, RIVER_R + r)), y


def fountain_hit(x1, y1, x2, y2, hr, circle=FOUNTAIN):
    """Where along the segment (t 0..1) a hook of radius hr moving x1,y1 -> x2,y2 meets the fountain (or another
    `circle` (x, y, r)), or None. A hook that starts touching it counts only while it moves inward (a hook leaving the
    stone never sticks to it)."""
    fx, fy, fr = circle
    lim = fr + hr
    if (x1 - fx) ** 2 + (y1 - fy) ** 2 <= lim * lim:
        return 0.0 if (x2 - x1) * (x1 - fx) + (y2 - y1) * (y1 - fy) < 0 else None
    return seg_circle_hit(x1, y1, x2, y2, fx, fy, lim)


def reflect(vx, vy, nx, ny):
    """v' = v - 2 (v.n) n: a mirror off the surface with unit normal n."""
    k = 2 * (vx * nx + vy * ny)
    return vx - k * nx, vy - k * ny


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


def walk_path(x0, y0, x1, y1, r, rects=None):
    """Waypoints from (x0, y0) to (x1, y1) for a chonk of radius r: straight if clear, else the shortest way through
    the corners of the rocks (and placed Walls, `rects`) grown by r (a visibility graph; C17: with walls by the river
    one corner isn't always enough). At most 8 rocks + 6 Walls, so 58 nodes: cheap enough per trip."""
    rects = [] if rects is None else rects
    grown = [(x - r, y - r, w + 2 * r, h + 2 * r) for x, y, w, h in rects]

    def clear(ax, ay, bx, by):
        return all(seg_rect_dist(ax, ay, bx, by, rc) >= r for rc in rects)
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
_OBSTACLES = [[(x, y, x + w, y + h) for x, y, w, h in SHOPS if bank_of(x + w / 2) == t] for t in (0, 1)]  # no rocks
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
        self.team_killed = 0  # D3: deaths to a teammate (a death, never anyone's kill)
        self.hook_tip = False  # D2: the one-time "your hook still works" line went out
        self.headshots = 0  # step 7: headshots thrown (MATCHLOG / summary count, C30)
        self.cd = 0.0
        self.hook_t0 = None  # e35ee13e: when the hook in play was thrown (its countdown is set when it is home)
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
        self.last_dbl = False  # that hook carried the double snack (death tip)
        self.last_out = 0.0  # how far that hook had flown
        self.last_d = 0.0  # how far its thrower stood (death tip "Out-ranged": farther than my range)
        # inventory (inventory step 2): INV_SLOTS slots of {"item", "n" charges (mines: ready), "cd" s} or None; kept on
        # death. `mods` = the permanent items' effects, recomputed only when the inventory changes (C32).
        self.inv: list = [None] * INV_SLOTS
        self.mods: dict = {}
        self.recast: dict = {}  # item -> s until it can be used again (Wall): per player, survives death and selling
        self.refills: list = []  # s until each used mine comes back
        self.grapple = None  # {"x", "y", "vx", "vy", "out", "st": fly|pull|back, "w": the Wall it holds}
        self.thrown = None  # Giant's Arm flight: {"t", "T", "fx", "fy", "tx", "ty", "onto", "by"}
        self.used_tick = -1  # one item use per chonk per tick (C33)
        self.items_bought: dict = {}
        self.items_used: dict = {}
        self.item_spent = 0
        self.hit_t, self.hit_by = -99.0, None  # last enemy hook hit (bots' Wall rule)
        self.hit_dir = (0.0, 0.0)  # where that hook came from (unit vector, -its velocity): all a player sees of it (C37)
        self.harm_t = -99.0  # last damage of any kind from an enemy (hook, chomp, bleed, mine, Giant's Arm): the deny
        self.shown_until = -99.0  # Q4: the enemy sees round this chonk until then (its hook just left the fog)

    @property
    def bought(self):
        return sum(self.up.values())

    @property
    def surface(self):
        """0 / 1 a bank, RIVER the water (owner Q3). Read off the position: _walk never crosses a waterline and every
        SURFACE_MOVER ends in _settle, which puts the whole body on one side, so the centre always tells (a respawn is
        on your own bank)."""
        return surface_at(self.x)

    @property
    def r(self):
        return BASE_R + LEVEL_R * self.level

    @property
    def speed(self):
        # run speed upgrades multiply the chonk-level speed, so a big chonk stays slow (Decision 2)
        s = (BASE_SPEED - LEVEL_SLOW * self.level) * (1 + RUN_SPEED_GAIN * self.up["run_speed"])
        s *= WATER_SPEED if self.surface == RIVER else 1.0
        return s * (1.5 if self.buffs.get("speed") else 1.0)

    @property
    def hook_range(self):
        return hook_range_at(self.up["hook_length"])  # no kill-level term (step 6 sells range)

    @property
    def hook_speed(self):
        return hook_speed_at(self.up["hook_speed"])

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
    LOADING_ACTS = ("items",)  # the item catalog may be asked for while the match loads (verifier 2026-12-20)
    _seat_team = None
    view_since = True  # view(pid, since): the board goes out only when it changed (tech C3, room.py)

    def __init__(self, settings, rng=None):
        super().__init__(settings, rng)
        # owner 2026-12-13: the default is 10 + 10 x team size (KILL_LIMIT_BASE + KILL_LIMIT_PER_SEAT x the larger bank's
        # seats, bots included): 1v1 20 ... 4v4 50, 5v5 60. A host's kill_limit (> 0) wins; 0 or none = that default.
        self.kill_limit = int(num(self.settings.get("kill_limit"), 0, 0, 999) or 0)
        self.chonks: dict = {}
        self.hooks: list = []
        self.score = [0, 0]
        self.snacks: list = []  # D8: up to SNACK_MAX floating down the river, oldest first
        self.snack_timer = SNACK_FIRST
        self.hid = 0
        self.ticks = 0
        self.effects: list = []  # timed and placed item entities: flare, wall, totem, mine (C32)
        self._wall_fx: list = []  # the live Walls and their rects: rebuilt when one comes or goes
        self._wrects: list = []
        self._refl: list = self._reflectors()  # HC11: what hooks reflect off (rebuilt with the Walls)
        self._lit: list = []  # landed Flares (sees)
        self._fog_v = 0  # bumped at the end of every tick: the reveal sources are gathered once per tick per team
        self._rev_v, self._rev = -1, ([], [])
        self._want_items: set = set()  # players whose next view carries the item catalog (C36)
        self._roster = self._board_rows = None
        self._rv = self._bv = 0
        self._hpass = 0  # _hooks passes
        self.pair_guard = 0  # e35ee13e M3: mutual pairs ended by the time guard, not a meet (the soak keeps it 0)

    @property
    def snack(self):
        """The oldest snack on the river (or None): tests and tools set it to None to clear the river, or to a dict."""
        return self.snacks[0] if self.snacks else None

    @snack.setter
    def snack(self, s):
        self.snacks = [] if s is None else [s]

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
        if msg.get("act") in ("use", "sell") or (msg.get("act") == "buy" and "item" in msg):
            if not ITEMS_LIVE:  # no item a player can't see (c99b14c3): refused, nothing changes
                return
        if msg.get("act") == "buy":  # intent only: the server checks range, price, level cap and the slot (tech X2)
            if "item" in msg:
                self.buy_item(pid, msg.get("item"))
            else:
                self.buy(pid, msg.get("slot"))
            return
        if msg.get("act") == "use":  # an inventory slot (C33: validated in use_item)
            self.use_item(pid, msg.get("slot"), msg)
            return
        if msg.get("act") == "sell":
            self.sell_item(pid, msg.get("slot"))
            return
        if msg.get("act") == "items":  # C36: the item catalog goes out once, in this player's next view
            self._want_items.add(pid)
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
            # nobody walks off their surface (owner Q3): an order onto the other one stops at the nearest edge point
            gx, gy = on_surface(c.surface, clamp(num(msg.get("gx"), c.x, -500, W + 500), c.r, W - c.r),
                                clamp(num(msg.get("gy"), c.y, -500, H + 500), c.r, H - c.r), c.r)
            route.order(c.route, gx, gy, bool(msg.get("queue")))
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
        """One level of `slot`. Every check is the server's (tech X2): slot whitelist, shop range, price, cap."""
        c = self.chonks.get(pid)
        if c is None or self.result or not isinstance(slot, str) or slot not in SHOP_STATS:
            return False
        price = shop_price(c.up[slot])
        if c.up[slot] >= SHOP_MAX_LEVEL or c.gold < price or not self.can_shop(c):
            return False
        c.gold -= price
        c.spent += price
        c.up[slot] += 1
        if slot == "health":
            c.hp += HEALTH_GAIN  # the new max HP comes with the HP to fill it
        self.emit("buy", pid=pid, slot=slot, lv=c.up[slot], who=c.name, tm=c.team)
        return True

    # ---------------------------------------------------------------- inventory (inventory step 2, tech C31-C36)
    # One generic engine: buy / use / sell read ITEMS and call EFFECTS (end of this file); none of them names an item.
    def buy_item(self, pid, item) -> bool:
        """One buy of `item` into a slot: the same item stacks in its one slot up to its cap (a permanent never twice);
        otherwise the first empty slot. Shop rules as for stats: can_shop, price, not after the match (X2, C33)."""
        c = self.chonks.get(pid)
        if c is None or self.result or not isinstance(item, str) or item not in ITEMS or not self.can_shop(c):
            return False
        it = ITEMS[item]
        if c.gold < it["price"]:
            return False
        held = next((s for s in c.inv if s and s["item"] == item), None)
        if held is not None:
            if it["kind"] == "permanent" or held["n"] + it["charges"] > it["cap"]:
                return False
            held["n"] += it["charges"]
        else:
            if None not in c.inv:
                return False  # "Inventory full"
            c.inv[c.inv.index(None)] = {"item": item, "n": it["charges"], "cd": 0.0}
        c.gold -= it["price"]
        c.spent += it["price"]
        c.item_spent += it["price"]
        c.items_bought[item] = c.items_bought.get(item, 0) + 1
        self._inv_changed(c)
        self.emit("item", pid=pid, item=item, who=c.name, tm=c.team)
        return True

    @staticmethod
    def sell_value(s):
        """C34: floor(SELL_BACK x price x charges_left / charges) for a consumable; a permanent sells for SELL_BACK x
        price whatever it has ready."""
        it = ITEMS[s["item"]]
        share = s["n"] / it["charges"] if it["kind"] == "consumable" else 1.0
        return math.floor(SELL_BACK * it["price"] * share)

    @staticmethod
    def _slot_ok(slot):
        return type(slot) is int and 0 <= slot < INV_SLOTS  # an int, not a bool (C33)

    def sell_item(self, pid, slot) -> bool:
        c = self.chonks.get(pid)
        if c is None or self.result or not self._slot_ok(slot) or c.inv[slot] is None or not self.can_shop(c):
            return False
        s = c.inv[slot]
        refund = self.sell_value(s)
        c.inv[slot] = None
        c.gold += refund
        c.spent -= refund
        c.item_spent -= refund
        self._inv_changed(c)
        return True

    def _inv_changed(self, c):
        """C32: the permanent effects, recomputed only here. An item that left takes its live things with it (selling
        Land mines removes your mines and their refills; selling the Grappling hook drops the grapple)."""
        mods = {}
        held = set()
        for s in c.inv:
            if s is None:
                continue
            held.add(s["item"])
            mod = EFFECTS[ITEMS[s["item"]]["effect"]].get("mods")
            if mod:
                mods[ITEMS[s["item"]]["effect"]] = mod(ITEMS[s["item"]]["params"])
        c.mods = mods
        if "mines" not in held:
            c.refills = []
            for e in [e for e in self.effects if e["k"] == "mine" and e["o"] == c.pid]:
                self._fx_remove(e, refill=False)
        if "grapple" not in held:
            c.grapple = None

    def use_item(self, pid, slot, msg=None) -> bool:
        """`{act: "use", slot, tx, ty}` (Giant's Arm also `px, py`: the grab cursor). Server checks (C33): slot, an
        item there, alive, not dragged or in flight, cooldown and recast, charges, at most one use a tick, not after
        the match; the target is clamped to the item's range. A use ends the spawn shield (C10)."""
        c = self.chonks.get(pid)
        msg = msg if isinstance(msg, dict) else {}
        if c is None or self.result or not self._slot_ok(slot) or c.inv[slot] is None:
            return False
        s = c.inv[slot]
        it = ITEMS[s["item"]]
        use = EFFECTS[it["effect"]].get("use")
        if (use is None or not c.alive or c.thrown or c.dragged_by is not None or c.used_tick == self.ticks
                or s["cd"] > 0 or c.recast.get(s["item"], 0) > 0):
            return False
        charged = it["kind"] == "consumable" or "refill" in it["params"]
        if charged and s["n"] <= 0:
            return False
        if not use(self, c, it["params"], msg):
            return False
        c.used_tick = self.ticks
        s["cd"] = it["cd"]
        if "recast" in it["params"]:
            c.recast[s["item"]] = it["params"]["recast"]
        if charged:
            s["n"] -= 1
            if it["kind"] == "consumable" and s["n"] <= 0:
                c.inv[slot] = None
                self._inv_changed(c)
        c.items_used[s["item"]] = c.items_used.get(s["item"], 0) + 1
        self._break_shield(c)
        return True

    @staticmethod
    def _target(c, msg, rng):
        """The cursor (`tx, ty`, else the aim) clamped to `rng` from the user's centre and to the map (C33)."""
        tx, ty = num(msg.get("tx"), c.ax, -500, W + 500), num(msg.get("ty"), c.ay, -500, H + 500)
        d = dist(c.x, c.y, tx, ty)
        if d > rng:
            tx, ty = c.x + (tx - c.x) / d * rng, c.y + (ty - c.y) / d * rng
        return clamp(tx, 0, W), clamp(ty, 0, H)

    def _add_fx(self, e) -> bool:
        if len(self.effects) >= MAX_EFFECTS:
            return False
        self.effects.append(e)
        if e["k"] == "wall":
            self._walls_changed()
            self._cut_chains(e)
        return True

    def _fx_remove(self, e, refill=True):
        """Take an entity out of play. A mine that goes (blast, hooked away, match end) starts its owner's refill."""
        if e not in self.effects:
            return
        self.effects.remove(e)
        if e["k"] == "wall":
            self._walls_changed()
        elif e["k"] == "mine" and refill:
            o = self.chonks.get(e["o"])
            if o is not None and any(s and s["item"] == "mines" for s in o.inv):
                o.refills.append(ITEMS["mines"]["params"]["refill"])
        elif e["k"] == "flare" and e in self._lit:
            self._lit.remove(e)

    def _walls_changed(self):
        self._wall_fx = [e for e in self.effects if e["k"] == "wall"]
        self._wrects = [e["rect"] for e in self._wall_fx]
        self._refl = self._reflectors()

    def _reflectors(self):
        """See reflectors(). In the order a tie is broken (the first listed wins an equal t): Walls, edges, fountain."""
        return ([("wall", *rc, i) for i, rc in enumerate(self._wrects)] + [("edges", 0, 0, W, H)]
                + [("fountain", *FOUNTAIN)])

    def reflectors(self):
        """HC11 (step 3a): everything a hook reflects off, the only source of reflections (_wall reads nothing else),
        each one drawn by the client from the view: ("wall", x, y, w, h, i) = a live Wall (fx_on rows, i into
        _wall_fx), ("edges", 0, 0, W, H) = the map's four edges (static block w, h), ("fountain", x, y, r) (static
        block "fountain"). Spawn shields don't reflect: a shielded chonk sends the hook home (event "block", its ring
        drawn from the row's sh). Any change here bumps RULES_V (HC12)."""
        return self._refl

    def _oldest(self, k, cap, **match):
        """Drop the oldest of kind k matching `match` while there are `cap` or more (a new one replaces it)."""
        mine = [e for e in self.effects if e["k"] == k and all(e[m] == v for m, v in match.items())]
        for e in mine[:max(0, len(mine) - cap + 1)]:
            self._fx_remove(e)

    def wall_ok(self, team, rect) -> bool:
        """A Wall rect may stand here (Wall params): on the map, own bank or river and >= enemy_edge_gap off the enemy
        river edge; gaps to the map edges, both waterlines, the fountain and other Walls 0 or >= min_gap (never on the
        fountain); never touching or near your stall
        (its SHOP_REACH band), on a spawn slot, a chonk, a mine or a totem."""
        p = ITEMS["wall"]["params"]
        x, y, w, h = rect
        if x < 0 or y < 0 or x + w > W or y + h > H:
            return False
        if team == 0 and x + w > RIVER_R - p["enemy_edge_gap"] or team == 1 and x < RIVER_L + p["enemy_edge_gap"]:
            return False
        gap = p["min_gap"]
        fg = _rect_circle_gap(rect, *FOUNTAIN)  # never on the fountain, and a chonk-6 lane past it (River brief)
        if fg <= 0:
            return False
        for g in (x, y, W - x - w, H - y - h, fg, *(max(x - ln, ln - (x + w), 0) for ln in (RIVER_L, RIVER_R))):
            if 0.5 < g < gap:
                return False
        for rc in self._wrects:
            d, over = rect_gap(rect, rc)
            if over or 0.5 < d < gap:
                return False
        if rect_gap(rect, SHOPS[team])[0] < gap:
            return False
        for c in self.chonks.values():
            if c.alive and stall_gap(c.x, c.y, rect) < c.r:
                return False
        for e in self.effects:
            if e["k"] in ("mine", "totem") and stall_gap(e["x"], e["y"], rect) < e["r"]:
                return False
        return all(stall_gap(sx, sy, rect) >= r for r in SPAWN_RADII for sx, sy in spawn_slots(team, r))

    def _spot_free(self, x, y, r, sides=None, team=None) -> bool:
        """A circle of radius r at (x, y) is on the map, out of the fountain, Walls and stalls (and on an allowed side)."""
        if not (0 <= x <= W and 0 <= y <= H):
            return False
        if sides is not None and side_of(team, x) not in sides:
            return False
        fx, fy, fr = FOUNTAIN
        if (x - fx) ** 2 + (y - fy) ** 2 < (fr + r) ** 2:
            return False
        return all(stall_gap(x, y, rc) >= r for rc in self._wrects + SHOPS)

    # -- effects (EFFECTS registry: one function each, called by use_item)
    def _use_flare(self, c, p, msg):
        tx, ty = self._target(c, msg, p["range"])
        if side_of(c.team, tx) not in p["sides"]:
            return False
        self._oldest("flare", p["per_team"], tm=c.team)
        # C40: who saw the thrower at the throw, per team (sees is team-shared: any chonk of the team will do). The
        # thrower's hand (ox, oy) goes to an enemy only if it saw the throw, never because the spot is lit later.
        oseen = tuple(any(self.sees(v, c.x, c.y, c.r) for v in self.chonks.values() if v.team == t) for t in (0, 1))
        return self._add_fx({"k": "flare", "tm": c.team, "o": c.pid, "x": tx, "y": ty, "r": p["radius"],
                             "land": p["flight"], "t": p["flight"] + p["secs"], "ox": c.x, "oy": c.y, "oseen": oseen})

    def _use_wall(self, c, p, msg):
        tx, ty = self._target(c, msg, p["range"])
        ty = clamp(ty, p["h"] / 2, H - p["h"] / 2)
        tx = clamp(tx, p["w"] / 2, W - p["w"] / 2)
        rect = (tx - p["w"] / 2, ty - p["h"] / 2, p["w"], p["h"])
        if side_of(c.team, tx) not in p["sides"] or not self.wall_ok(c.team, rect):
            return False
        self._oldest("wall", p["per_player"], o=c.pid)
        self._oldest("wall", p["per_team"], tm=c.team)
        return self._add_fx({"k": "wall", "tm": c.team, "o": c.pid, "x": tx, "y": ty, "rect": rect, "hits": p["hits"],
                             "t": p["secs"]})

    def _use_totem(self, c, p, msg):
        tx, ty = self._target(c, msg, p["range"])
        if not self._spot_free(tx, ty, p["body_r"], p["sides"], c.team):
            return False
        self._oldest("totem", p["per_player"], o=c.pid)
        return self._add_fx({"k": "totem", "tm": c.team, "o": c.pid, "x": tx, "y": ty, "r": p["body_r"],
                             "t": p["secs"]})

    def mine_refusal(self, c, p, tx, ty):
        """Why a mine can't go at (tx, ty), or None (feedback 2026-12-19 step 16, owner 9f9e2e5c "bombs didn't get put in
        the right place"; CK2): the spot is the click itself, never moved. Only what `c` may know decides: its own
        team's mines and chonks, and enemy ones it sees (a fogged enemy mine or chonk never gives a distinct reply)."""
        br = p["body_r"]
        if dist(c.x, c.y, tx, ty) > p["range"]:
            return f"Too far: mines go within {p['range']} of you."
        if not self._spot_free(tx, ty, br, p["sides"], c.team):
            return "Mines go on your bank or the river, clear of the fountain, walls and stalls."
        if sum(1 for e in self.effects if e["k"] == "mine" and e["o"] == c.pid) >= p["live"]:
            return "All your mines are out."  # (never happens: 3 charges)
        if stall_gap(tx, ty, SHOPS[c.team]) < br + SHOP_REACH:
            return "Not next to your shop."
        if any(dist(tx, ty, sx, sy) < BASE_R + br for sx, sy in spawn_slots(c.team, BASE_R)):
            return "Not on a spawn point."
        if any(e["k"] == "mine" and dist(tx, ty, e["x"], e["y"]) < p["apart"] and self.sees_fx(c, e) for e in self.effects):
            return "Too close to another mine."
        if any(o.alive and dist(tx, ty, o.x, o.y) < o.r + br and (o.team == c.team or self.sees(c, o.x, o.y, o.r))
               for o in self.chonks.values()):
            return "Not under a chonk."
        return None

    def _use_mine(self, c, p, msg):
        """A mine exactly where the cursor is, or nothing (no charge spent) and the reason in the user's HUD (fx
        `nouse`, to that player only)."""
        tx, ty = num(msg.get("tx"), c.ax, -1.0, W + 1.0), num(msg.get("ty"), c.ay, -1.0, H + 1.0)
        why = self.mine_refusal(c, p, tx, ty)
        if why is not None:
            if c.pid not in self.bots:
                self.emit("nouse", to=c.pid, why=why)
            return False
        return self._add_fx({"k": "mine", "tm": c.team, "o": c.pid, "x": tx, "y": ty, "r": p["body_r"], "arm": p["arm"]})

    def _use_grapple(self, c, p, msg):
        if c.grapple is not None:
            return False
        tx, ty = self._target(c, msg, p["range"])
        d = dist(c.x, c.y, tx, ty)
        vx, vy = ((tx - c.x) / d, (ty - c.y) / d) if d > 1 else (math.cos(c.a), math.sin(c.a))
        c.grapple = {"x": c.x, "y": c.y, "vx": vx, "vy": vy, "out": 0.0, "st": "fly", "w": None}
        return True

    def _use_arm(self, c, p, msg):
        """Grab the chonk nearest the grab cursor (px, py; default the cursor) within `grab` (body edge to body edge),
        throw it onto the chonk nearest the cursor within `throw` (centre to centre). Shielded enemies can't be grabbed."""
        tx, ty = num(msg.get("tx"), c.ax, -500, W + 500), num(msg.get("ty"), c.ay, -500, H + 500)
        px, py = num(msg.get("px"), tx, -500, W + 500), num(msg.get("py"), ty, -500, H + 500)
        live = [o for o in self.chonks.values() if o is not c and o.alive and o.thrown is None]
        grab = [o for o in live if dist(c.x, c.y, o.x, o.y) - c.r - o.r <= p["grab"]
                and not (o.team != c.team and o.shield > 0) and self.pair_of(o) is None]  # e35ee13e M4: not a pair
        if not grab:
            return False
        g = min(grab, key=lambda o: dist(px, py, o.x, o.y))
        onto = [o for o in live if o is not g and dist(c.x, c.y, o.x, o.y) <= p["throw"]]
        if not onto:
            return False
        t = min(onto, key=lambda o: dist(tx, ty, o.x, o.y))
        for h in self.hooks:  # grabbing a dragged chonk frees the hook
            if h["cargo"] == g.pid:
                h["cargo"] = None
        g.dragged_by, g.grapple = None, None
        g.route.clear()
        g.kx = g.ky = g.mx = g.my = 0.0
        g.thrown = {"t": p["flight"], "T": p["flight"], "fx": g.x, "fy": g.y, "tx": t.x, "ty": t.y, "onto": t.pid,
                    "by": c.pid}
        self.emit("arm", x=r1(g.x), y=r1(g.y), by=c.name, v=g.name)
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
    def _on_bank(bank, x, r):
        """x kept on that bank, out of the river."""
        return min(x, RIVER_L - r) if bank == 0 else max(x, RIVER_R + r)

    def _spawn(self, c):
        """Owner 2026-12-11: "spawn next to the shop". First spawn slot (spawn_slots) free of other chonks, else the
        nearest free point to the stall on your bank (C7)."""
        r = c.r
        for h in [h for h in self.hooks if h["o"] == c.pid]:  # HC5: a respawn (a teleport) releases the hook
            self._release(h)
            self.hooks.remove(h)
        others = [o for o in self.chonks.values() if o is not c and o.alive]

        def free(x, y):
            return (all(dist(x, y, o.x, o.y) >= r + o.r + 2 for o in others)
                    and all(stall_gap(x, y, rc) >= r for rc in self._wrects))
        x, y = next(((x, y) for x, y in spawn_slots(c.team, r) if free(x, y)), (None, None))
        if x is None:
            x, y = next(((x, y) for x, y in spawn_fallback(c.team, r) if free(x, y)), spawn_slots(c.team, r)[0])
        c.x, c.y = x, y
        c.hp, c.alive, c.shield, c.dragged_by = c.max_hp, True, SHIELD, None
        c.life_hits = 0
        c.last_dbl = False
        c.harm_t = -99.0
        c.ai["path"] = []
        c.ai["idle"] = None  # bots pick their after-spawn idle on their first shielded tick (G4)

    def _walk(self, c, nx, ny, cross=False):
        """A step to (nx, ny): on the map, on c's surface (owner Q3: never from water to land or land to water; a bank
        chonk stays on its side of the waterline, a river chonk between both and out of the fountain), pushed out of
        Walls and stalls. `cross` (a grapple's pull only) skips the surface rule; the fountain still blocks it."""
        r = c.r
        nx, ny = clamp(nx, r, W - r), clamp(ny, r, H - r)
        if cross:
            nx, ny = out_of_fountain(nx, ny, r)
        else:
            nx, ny = on_surface(c.surface, nx, ny, r)
        for rc in SHOPS + self._wrects:
            nx, ny, _ = circle_rect_push(nx, ny, r, rc)
        if not cross:  # a Wall across a waterline never pushes you over it
            nx, ny = on_surface(c.surface, nx, ny, r)
        c.x, c.y = nx, ny

    def _settle(self, c, s=None):
        """A SURFACE_MOVER put c down (a drag's end, a dropped drag, a landing, the end of a pull): c's surface becomes
        `s` (default: the surface under its centre), and c is pushed onto it, out of the fountain, Walls and stalls."""
        s = surface_at(c.x) if s is None else s
        r = c.r
        x, y = on_surface(s, clamp(c.x, r, W - r), clamp(c.y, r, H - r), r)
        for rc in SHOPS + self._wrects:
            x, y, _ = circle_rect_push(x, y, r, rc)
        c.x, c.y = on_surface(s, clamp(x, r, W - r), clamp(y, r, H - r), r)

    # ---------------------------------------------------------------- simulation
    def step(self, dt):
        if self.result:
            return
        self.t += dt
        self.ticks += 1
        driven = self.driven()
        for c in driven:  # bots, and disconnected people's chonks (C22: through _bot, so through _break_shield)
            self._bot(c, dt)
        for c in self.chonks.values():  # people's move orders (bots steer themselves)
            if c not in driven and not (c.kx or c.ky):
                d = route.steer(c.route, c.x, c.y, 8)
                c.mx, c.my = d if d else (0.0, 0.0)
                if d and c.alive:  # following a move order is moving (an order given while down walks you on spawn)
                    self._break_shield(c)
        busy = {h["o"] for h in self.hooks}
        for c in self.chonks.values():
            self._earn(c, "passive", PASSIVE_GOLD * dt)
            if c.pid not in busy:  # C1e: the one rule: no countdown while a hook of c's is in play
                c.cd = max(0.0, c.cd - dt)
            c.shield = max(0.0, c.shield - dt)
            for k in list(c.buffs):
                if k != "double":
                    c.buffs[k] -= dt
                    if c.buffs[k] <= 0:
                        del c.buffs[k]
            self._item_timers(c, dt)
            if not c.alive:
                c.respawn -= dt
                if c.respawn <= 0:
                    self._spawn(c)
                    self.emit("spawn", x=c.x, y=c.y)
                c.want_hook = False
                continue
            if c.thrown is not None:  # Giant's Arm: in flight, no input
                c.want_hook = False
                continue
            pulled = c.grapple is not None and c.grapple["st"] == "pull"
            if c.dragged_by is None and not pulled:
                m = math.hypot(c.mx, c.my)
                if m > 0:
                    self._walk(c, c.x + c.mx / m * c.speed * dt, c.y + c.my / m * c.speed * dt)
            c.a = math.atan2(c.ay - c.y, c.ax - c.x)
            # D2 (b66ce248): a dragged chonk throws too, from where it is being dragged (K1: _drags_back keeps drags
            # acyclic)
            if c.want_hook and c.cd <= 0 and not pulled and c.pid not in busy:
                self._throw(c)
                busy.add(c.pid)
            c.want_hook = False
        self._grapples(dt)
        self._throws(dt)
        self._hooks(dt)
        self._hooks_home()
        self._effects(dt)
        self._snack(dt)
        self._hook_tips()
        for t in (0, 1):
            if self.score[t] >= self.limit:
                self.result = f"{'Left' if t == 0 else 'Right'} bank won {self.score[t]}-{self.score[1 - t]}"
        if self.result:  # the match ending removes every placed thing (mines, Walls, Flares, totems)
            self.effects, self._lit = [], []
            self._walls_changed()
        self._fog_v += 1  # everything moved: the next sees() (this tick's views, next tick's bots) gathers again

    @staticmethod
    def _item_timers(c, dt):
        """Slot cooldowns, recasts (they run while dead) and mine refills."""
        for s in c.inv:
            if s is not None and s["cd"] > 0:
                s["cd"] = max(0.0, s["cd"] - dt)
        for k in [k for k, v in c.recast.items() if v > 0]:
            c.recast[k] = max(0.0, c.recast[k] - dt)
        if c.refills:
            left = []
            for t in c.refills:
                t -= dt
                if t <= 0:
                    s = next((s for s in c.inv if s and s["item"] == "mines"), None)
                    if s is not None:
                        s["n"] = min(ITEMS["mines"]["cap"], s["n"] + 1)
                else:
                    left.append(t)
            c.refills = left

    def _grapples(self, dt):
        """Grappling hook: flies (ignores chonks and hooks), attaches to a live Wall or the fountain, then pulls its
        caster with _walk's pushes (across waterlines: a SURFACE_MOVER) so the pull never ends inside anything; where it
        ends sets the caster's surface (the fountain: the water; a bank Wall: that bank). Cancelled when the caster is
        hooked or dies, or the Wall breaks (settled where it is); a miss flies to its range and comes back."""
        p = ITEMS["grapple"]["params"]
        for c in self.chonks.values():
            g = c.grapple
            if g is None:
                continue
            if not c.alive or c.dragged_by is not None or c.thrown is not None:
                c.grapple = None
                continue
            if g["st"] == "fly":
                step = p["speed"] * dt
                x2, y2 = g["x"] + g["vx"] * step, g["y"] + g["vy"] * step
                best = None
                for w in self._wall_fx:
                    e = seg_rect_entry(g["x"], g["y"], x2, y2, w["rect"])
                    if e is not None and (best is None or e[0] < best[0]):
                        best = (e[0], w)
                tf = fountain_hit(g["x"], g["y"], x2, y2, 0.0)
                if tf is not None and (best is None or tf < best[0]):
                    best = (tf, FOUNTAIN_ANCHOR)
                if best is not None:
                    g["x"], g["y"] = g["x"] + (x2 - g["x"]) * best[0], g["y"] + (y2 - g["y"]) * best[0]
                    g["st"], g["w"] = "pull", best[1]
                    if best[1] is FOUNTAIN_ANCHOR:  # the bite on the rim (step 3b fx): lodged about as long as the pull
                        secs = max(0.0, dist(c.x, c.y, g["x"], g["y"]) - c.r) / p["pull"] + 0.25
                        self.emit("bite", x=r1(g["x"]), y=r1(g["y"]), r=HOOK_R, s=round(secs, 2), o=c.pid)
                    else:
                        self.emit("grapple", x=r1(g["x"]), y=r1(g["y"]))
                    continue
                g["x"], g["y"], g["out"] = x2, y2, g["out"] + step
                if g["out"] >= p["range"] or not (0 <= x2 <= W and 0 <= y2 <= H):
                    g["st"] = "back"
            elif g["st"] == "back":
                d = dist(g["x"], g["y"], c.x, c.y)
                step = p["speed"] * dt
                if d <= step + c.r:
                    c.grapple = None
                else:
                    g["x"] += (c.x - g["x"]) / d * step
                    g["y"] += (c.y - g["y"]) / d * step
            else:  # pull
                if g["w"] is not FOUNTAIN_ANCHOR and g["w"] not in self._wall_fx:
                    c.grapple = None  # the Wall broke mid-pull: you stay where you are (maybe in the water)
                    self._settle(c)
                    continue
                d = dist(c.x, c.y, g["x"], g["y"])
                step = min(p["pull"] * dt, d)
                if d < 1:
                    c.grapple = None
                    self._settle(c)
                    continue
                x0, y0 = c.x, c.y
                self._walk(c, c.x + (g["x"] - c.x) / d * step, c.y + (g["y"] - c.y) / d * step, cross=True)
                if dist(x0, y0, c.x, c.y) < 0.25 * step:  # stopped against the Wall or the fountain
                    c.grapple = None
                    self._settle(c)

    def _throws(self, dt):
        """Giant's Arm flights: a lob from where it was grabbed to the target chonk (followed while it moves); it lands
        on the nearest free spot next to the target (either bank or the river edge: no _on_bank) and stays there as
        after a drag. Damage through _damage (kill credit to the thrower): the thrown chonk if it is the thrower's
        enemy, the chonk landed on if it is."""
        p = ITEMS["arm"]["params"]
        for c in self.chonks.values():
            th = c.thrown
            if th is None:
                continue
            if not c.alive:
                c.thrown = None
                continue
            onto = self.chonks.get(th["onto"])
            if onto is not None and onto.alive:
                th["tx"], th["ty"] = onto.x, onto.y
            th["t"] -= dt
            k = clamp(1 - th["t"] / th["T"], 0.0, 1.0)
            c.x, c.y = th["fx"] + (th["tx"] - th["fx"]) * k, th["fy"] + (th["ty"] - th["fy"]) * k
            if th["t"] > 0:
                continue
            c.thrown = None
            near_r = onto.r if onto is not None and onto.alive else 0
            c.x, c.y = self._free_spot(th["tx"], th["ty"], near_r, c.r, c)
            self._settle(c)  # a landing (a SURFACE_MOVER): on whatever surface it came down on
            att = self.chonks.get(th["by"])
            self.emit("land", x=r1(c.x), y=r1(c.y))
            if att is None:
                continue
            for e in [e for e in self.effects if e["k"] == "totem" and e["tm"] != att.team
                      and dist(e["x"], e["y"], c.x, c.y) <= e["r"] + c.r]:
                self._fx_remove(e)  # an enemy Giant's Arm landing kills a totem
            if c.team != att.team:
                self._damage(att, c, p["dmg_thrown"], how="arm")
            if onto is not None and onto.alive and onto.team != att.team:
                self._damage(att, onto, p["dmg_landed"], how="arm")

    def _free_spot(self, x, y, near_r, r, me):
        """The first free spot for a circle of radius r on rings around (x, y), starting just outside near_r: on the map,
        out of the fountain, Walls and stalls and off every other live chonk."""
        for k in range(8):
            d = near_r + r + 2 + k * r if near_r or k else 0.0
            for i in range(16 if d else 1):
                a = i * math.pi / 8
                px, py = x + math.cos(a) * d, y + math.sin(a) * d
                if not (r <= px <= W - r and r <= py <= H - r) or not self._spot_free(px, py, r):
                    continue
                if all(o is me or not o.alive or o.thrown is not None or dist(px, py, o.x, o.y) >= o.r + r + 1
                       for o in self.chonks.values()):
                    return px, py
        return clamp(x, r, W - r), clamp(y, r, H - r)

    def _effects(self, dt):
        """One pass over the placed things (C32): timers, Flare landings, totem heals, mine arming and blasts."""
        heal = {}
        for e in list(self.effects):
            if e not in self.effects:
                continue  # removed by a blast earlier in this pass
            if "t" in e:
                e["t"] -= dt
                if e["t"] <= 0:
                    self._fx_remove(e)
                    continue
            k = e["k"]
            if k == "flare" and e["land"] > 0:
                e["land"] -= dt
                if e["land"] <= 0:
                    self._lit.append(e)
                    rad2 = e["r"] * e["r"]  # step 8 (G6): the thrower's team reads "Flare: revealed N chonks" in the HUD
                    n = sum(1 for o in self.chonks.values() if o.alive and o.team != e["tm"]
                            and (o.x - e["x"]) ** 2 + (o.y - e["y"]) ** 2 <= rad2)
                    self.emit("flare", x=r1(e["x"]), y=r1(e["y"]), tm=e["tm"], n=n)
            elif k == "totem":
                p = ITEMS["totem"]["params"]
                for c in self.chonks.values():  # totems don't stack: one heal per chonk a tick
                    if c.alive and c.pid not in heal and dist(c.x, c.y, e["x"], e["y"]) <= p["radius"]:
                        heal[c.pid] = c
            elif k == "mine" and e.get("carry") is None:
                if e["arm"] > 0:
                    e["arm"] -= dt
                    continue
                p = ITEMS["mines"]["params"]
                for c in self.chonks.values():
                    # step 16 (owner 9f9e2e5c "when a hooked enemy crosses a mine, it explodes"): an enemy the mine's
                    # team drags sets it off too, at most one mine a drag (35 + 15 + 30 = 80 < 100: never a sure kill)
                    if (c.team != e["tm"] and c.alive and c.thrown is None
                            and dist(c.x, c.y, e["x"], e["y"]) <= p["trigger"] + c.r
                            and (c.dragged_by is None or self._drag_may_mine(c, e["tm"], p))):
                        self._blast(e, p)
                        break
        hps = ITEMS["totem"]["params"]["hps"]
        for c in heal.values():
            c.hp = min(c.max_hp, c.hp + hps * dt)

    def _drag_may_mine(self, c, team, p) -> bool:
        """Dragged c sets off a `team` mine when `team` drags it (not a rescue) and this drag hasn't set one off yet:
        marks the drag (the hook carrying c). Only called for a dragged chonk already inside a mine's trigger."""
        if not p["drags_trigger"]:
            return False
        dr = self.chonks.get(c.dragged_by)
        if dr is None or dr.team != team:
            return False
        h = next((h for h in self.hooks if h.get("cargo") == c.pid), None)
        if h is None or h.get("mined"):
            return False
        h["mined"] = True
        return True

    def _blast(self, e, p):
        """A mine goes off: damage to every enemy whose body is within the blast (never allies or the owner; the spawn
        shield blocks it in _damage), enemy totems in it break."""
        self._fx_remove(e)
        self.emit("mine", x=r1(e["x"]), y=r1(e["y"]))
        att = self.chonks.get(e["o"])
        for t in [t for t in self.effects if t["k"] == "totem" and t["tm"] != e["tm"]
                  and dist(t["x"], t["y"], e["x"], e["y"]) <= p["blast"] + t["r"]]:
            self._fx_remove(t)
        if att is None:
            return
        for c in list(self.chonks.values()):
            if c.team != e["tm"] and c.alive and dist(c.x, c.y, e["x"], e["y"]) - c.r <= p["blast"]:
                self._damage(att, c, p["dmg"], how="mine")

    @staticmethod
    def bot_may_guess(c):
        """Curve brief: a bot throws into the fog (scout / blind) only while its reference round trip is <= BOT_GUESS_TRIP."""
        return round_trip(c.hook_range, c.hook_speed) <= BOT_GUESS_TRIP

    def _hooks_home(self):
        """C1e: a chonk whose hook left play this tick (landed, met its mate, cut home, dropped when its thrower died,
        any way) gets its countdown now: cooldown_after(the seconds it was out)."""
        busy = None
        for c in self.chonks.values():
            if c.hook_t0 is None:
                continue
            if busy is None:
                busy = {h["o"] for h in self.hooks}
            if c.pid not in busy:
                c.cd = cooldown_after(self.t - c.hook_t0)
                c.hook_t0 = None

    def _throw(self, c):
        c.cd = HOOK_CD_MAX  # (not ready while out; the real countdown is set when the hook is home)
        c.hook_t0 = self.t
        self.hid += 1
        a = c.a
        bz = c.mods.get("bouncy")  # Bouncy at the throw: its bounces add reach (bouncy_range) and soften the hook
        self.hooks.append({"id": self.hid, "o": c.pid, "x": c.x + math.cos(a) * c.r, "y": c.y + math.sin(a) * c.r,
                           "vx": math.cos(a), "vy": math.sin(a), "out": 0.0, "range": c.hook_range, "sp": c.hook_speed,
                           "r": c.hook_r, "back": False, "cargo": None, "bounced": False, "nb": 0, "bz": bz,
                           "r0": c.hook_range, "caught": False, "tiny": 0,
                           "dbl": bool(c.buffs.pop("double", None)),
                           # feedback 94dd9664: the head's direction, as thrown, on the first leg (`la`) and on the leg
                           # that starts at each bounce point (`legs`): head_angle
                           "la": a, "legs": {},
                           # the chain (step 3d, HC1): `path` = the throw point (the thrower's centre) and every bounce,
                           # `walk` = the throw point and the paid-out points, each with running lengths from the throw
                           # point (`lp`, `lw`); `ri` = the chain point a returning tip heads for (chain_point)
                           "path": [(c.x, c.y)], "lp": [0.0], "walk": [(c.x, c.y)], "lw": [0.0], "ri": 0})
        self.emit("throw", x=c.x, y=c.y)

    def _wall(self, x1, y1, x2, y2, hr=0.0):
        """The first reflector (reflectors(), HC11) the segment meets: a placed Wall (segment vs rect), a map edge (tech
        S4) or the fountain (a hook of radius hr vs its circle). Returns (t 0..1, axis "x"|"y"|"f" (a circle)|None, the
        Wall entity for a Wall, the circle (x, y, r) for "f", else None) or None; axis None = it started inside a rect."""
        best = None
        dx, dy = x2 - x1, y2 - y1
        for rf in self._refl:
            kind = rf[0]
            if kind == "wall":
                e = seg_rect_entry(x1, y1, x2, y2, rf[1:5])
                if e is not None and (best is None or e[0] < best[0]):
                    best = (e[0], e[1], self._wall_fx[rf[5]])
            elif kind == "edges":
                _, ex0, ey0, ex1, ey1 = rf
                for lim, d, v1, v2, ax, low in ((ex0, dx, x1, x2, "x", True), (ex1, dx, x1, x2, "x", False),
                                                (ey0, dy, y1, y2, "y", True), (ey1, dy, y1, y2, "y", False)):
                    if d and (v2 < lim if low else v2 > lim):
                        t = clamp((lim - v1) / d, 0.0, 1.0)
                        if best is None or t < best[0]:
                            best = (t, ax, None)
            else:  # "fountain"
                t = fountain_hit(x1, y1, x2, y2, hr, rf[1:4])
                if t is not None and (best is None or t < best[0]):
                    best = (t, "f", rf[1:4])
        return best

    def _hooks(self, dt):
        keep = []
        self._hpass += 1  # (a pair moves once a pass, whichever half comes first)
        for h in self.hooks:
            if h.get("_gone"):  # a mutual pair met earlier this tick (its other half came first)
                continue
            o = self.chonks.get(h["o"])
            if o is None or not o.alive:
                if h.get("pair") is not None:
                    self._unpair(h["pair"])
                self._release(h)
                continue
            pr = h.get("pair")
            if pr is not None:  # e35ee13e M1: both halves move together, once a tick, along the shared path
                if pr["pass"] != self._hpass:
                    pr["pass"] = self._hpass
                    self._pair_step(pr, dt)
                if not h.get("_gone"):
                    keep.append(h)
                continue
            stepd = h["sp"] * dt
            if h.pop("hold", False):  # a headshot's first hook stays at the victim for this tick's state (both chains)
                keep.append(h)
                continue
            self.ensure_chain(h, o)
            if not h.get("st"):
                self._pay_out(h, o)
            if h["back"]:
                # coming home: owner, "they should hit a person as they are moving *out* and ignore people as they are
                # going *in*": a returning hook checks nothing, it flies back through everyone. Step 3d (2da98ab9): it
                # comes back along its chain, every bounce in reverse, then the chain its thrower paid out; a chonk on
                # it is dragged along the same path. Backhook: an empty return catches the first chonk it touches
                # (once a throw). After an enemy Wall cut the chain (`st`, G3) it flies straight home.
                if isinstance(h["cargo"], str):
                    if h.get("dsp") is None:
                        self._start_drag(h, o)
                    stepd = h["dsp"] * dt
                bh = h["cargo"] is None and not h.get("caught") and o.mods.get("backhook")
                if h.get("st"):
                    d = dist(h["x"], h["y"], o.x, o.y)
                    if bh and self._backhook(h, o, min(stepd, d)):
                        keep.append(h)
                        continue
                    if d <= stepd + o.r:
                        self._land(h, o)
                        continue
                    h["x"] += (o.x - h["x"]) / d * stepd
                    h["y"] += (o.y - h["y"]) / d * stepd
                else:
                    left = self.chain_left(h, o)
                    home = left <= stepd + o.r
                    if self._retrace(h, o, max(0.0, left - o.r) if home else stepd, bh):
                        keep.append(h)
                        continue
                    if home:
                        self._land(h, o)
                        continue
                cargo = h["cargo"]
                if isinstance(cargo, str) and cargo in self.chonks:
                    v = self.chonks[cargo]
                    v.x, v.y = h["x"], h["y"]
                elif isinstance(cargo, dict):
                    cargo["x"], cargo["y"] = h["x"], h["y"]
                keep.append(h)
                continue
            self._hook_out(h, o, stepd)
            if not h.get("lf") and surface_at(h["x"]) != o.team:
                # owner Q4: the hook left its thrower's bank (the enemy's fog) -> the thrower shows for a moment
                h["lf"] = True
                if surface_at(o.x) == o.team and (secs := self.throw_reveal_s()) > 0:
                    o.shown_until = self.t + secs
            keep.append(h)
        self.hooks = keep = [h for h in keep if not h.get("_gone")]
        for h in keep:
            o = self.chonks.get(h["o"])
            if o is not None and h.get("pair") is None:
                self._uncross(h, o)
        for h in keep:  # B1: after every move and every drag end this tick: an ended drag has no cargo, so no bleed
            o = self.chonks.get(h["o"])
            if o is not None and o.alive and h["cargo"] is not None:
                self._bleed(h, o, dt)

    def _uncross(self, h, o):
        """Step 18 (CK4): the laid chain never crosses itself. Each tick only the links that moved are checked (the
        thrower's two, the tip's; all after a walk merge): O(points). On a crossing the whole chain goes through
        cut_loops and is stored again as the thrown path with nothing paid out, so the tip comes home, a drag runs and
        an enemy Wall cuts along exactly what is drawn."""
        if h.get("st"):
            return
        self.ensure_chain(h, o)
        pts = [(o.x, o.y)] + self.chain_pts(h) + [(h["x"], h["y"])]
        n = len(pts)
        if n < 4:
            h.pop("_merged", None)
            return
        moved = range(n - 1) if h.pop("_merged", False) else (0, 1, n - 2)
        hit = False
        bnc = h.get("bnc")
        if bnc:  # 3100ff6d: nb[k] = bounces among points 0 .. k - 1; a crossing whose loop holds one is no tangle
            nb = [0]
            for p in pts:
                nb.append(nb[-1] + (p in bnc))
        for a in moved:
            (ax, ay), (bx, by) = pts[a], pts[a + 1]
            lo, hi = min(ax, bx), max(ax, bx)
            lo2, hi2 = min(ay, by), max(ay, by)
            for b in range(n - 1):
                if abs(a - b) < 2 or bnc and nb[max(a, b) + 1] - nb[min(a, b) + 1]:
                    continue
                (cx, cy), (dx, dy) = pts[b], pts[b + 1]
                if max(cx, dx) < lo or min(cx, dx) > hi or max(cy, dy) < lo2 or min(cy, dy) > hi2:
                    continue
                if seg_cross(ax, ay, bx, by, cx, cy, dx, dy) is not None:
                    hit = True
                    break
            if hit:
                break
        if not hit:
            return
        mid = cut_loops(pts, h.get("bnc", ()))[1:-1] or [(o.x, o.y)]
        if len(mid) + 2 == n and mid == pts[1:-1]:
            return  # (3100ff6d: every crossing holds a bounce: nothing is a tangle, the chain stays as laid)
        h["ir_t"] = self.t  # 3100ff6d: the client irons the drawn chain out over iron_s (row `ir`)
        lp = [0.0]
        for (px, py), (qx, qy) in zip(mid, mid[1:]):
            lp.append(lp[-1] + dist(px, py, qx, qy))
        h.update({"path": mid, "lp": lp, "walk": [mid[0]], "lw": [0.0], "ri": 0})
        h.pop("_cv", None)
        h.pop("arc", None)

    def team_size(self):
        """The larger bank's seat count (bots included), at least 1."""
        n = [0, 0]
        for c in self.chonks.values():
            n[c.team] += 1
        return max(1, *n)

    @property
    def limit(self):
        """Team kills to win: the host's kill_limit, else KILL_LIMIT_BASE + KILL_LIMIT_PER_SEAT x team_size()."""
        return self.kill_limit or KILL_LIMIT_BASE + KILL_LIMIT_PER_SEAT * self.team_size()

    @limit.setter
    def limit(self, n):  # (tests and tools: same as a host's kill_limit)
        self.kill_limit = int(n)

    def throw_reveal_s(self):
        """Owner Q4: how long a thrower shows once its hook leaves the fog (FOG_THROW_REVEAL_BY_N by the larger bank)."""
        return FOG_THROW_REVEAL_BY_N[min(self.team_size(), max(FOG_THROW_REVEAL_BY_N))]

    def _backhook(self, h, o, stepd):
        """Backhook on a straight return (after a Wall cut): the return step's segment toward the thrower."""
        d = dist(h["x"], h["y"], o.x, o.y) or 1
        x1, y1 = h["x"], h["y"]
        x2, y2 = x1 + (o.x - x1) / d * stepd, y1 + (o.y - y1) / d * stepd
        hit = self._backhook_hit(h, o, x1, y1, x2, y2)
        if hit is None:
            return False
        h["x"], h["y"] = x1 + (x2 - x1) * hit[0], y1 + (y2 - y1) * hit[0]
        self._backhook_take(h, o, hit[1])
        return True

    def _backhook_hit(self, h, o, x1, y1, x2, y2):
        """Backhook: a return step's segment against every chonk (same seg_circle_hit as outgoing): (t, chonk) or None.
        Dragged and thrown chonks are skipped; a shielded enemy isn't caught, nor o's draggers further up (K1: no
        cycles). e35ee13e: the enemy dragging o is caught: a mutual pair (_backhook_take)."""
        hit, best = None, 2.0
        up = self.draggers(o)
        for c in self.chonks.values():
            if (c is o or not c.alive or c.dragged_by is not None or c.thrown is not None
                    or (c.team != o.team and c.shield > 0)
                    or c.pid in up and not (c.pid == o.dragged_by and c.team != o.team)):
                continue
            t = seg_circle_hit(x1, y1, x2, y2, c.x, c.y, c.r + h["r"])
            if t is not None and t < best:
                best, hit = t, c
        return None if hit is None else (best, hit)

    @staticmethod
    def _came_from(h):
        """The way back along a hook's last flight (-its velocity), a unit vector: where a hit chonk sees it come from."""
        vx, vy = h.get("vx", 0.0), h.get("vy", 0.0)
        d = math.hypot(vx, vy)
        return (-vx / d, -vy / d) if d > 1e-9 else (0.0, 0.0)

    def may_deny(self, o, v):
        """Step 13 (dd3e3793): o's Backhook catch of teammate v denies them when an enemy damaged v in the last
        DENY_WINDOW s and v has no more HP than the chomp o's Backhook would deal (hit_damage: o's damage, v's armor).
        Never a shielded chonk. Server state only, the same rule for bots."""
        return (v.team == o.team and v.alive and v.shield <= 0 and self.t - v.harm_t <= DENY_WINDOW + 1e-9
                and v.hp <= self.hit_damage(CHOMP_DMG, o, v))

    def _backhook_take(self, h, o, hit):
        """Enemy = drag + chomp (and bleed) at the catch, no hook damage, no headshot; teammate = rescue drag, or a
        deny (may_deny): their death through _credit's team-kill path, the hook flies on home empty."""
        if self.may_deny(o, hit):
            h["caught"] = True
            self._credit(o, hit, "deny")
            return
        mutual = hit.pid == o.dragged_by and hit.team != o.team  # e35ee13e: the enemy dragging o
        h["cargo"], h["caught"] = hit.pid, True
        hit.dragged_by, hit.grapple = o.pid, None
        self._start_drag(h, o)
        self.emit("backhook", x=r1(hit.x), y=r1(hit.y), by=o.name, v=hit.name)
        if hit.team != o.team:
            hit.hit_t, hit.hit_by, hit.hit_dir = self.t, o.pid, self._came_from(h)
            self._catch(h, o, hit, hook=False)
            if mutual and hit.alive and h["cargo"] == hit.pid:
                self._pair(h, o, hit)

    def _start_drag(self, h, o):
        """G2: at a catch, the drag's speed (drag_speed: DRAG_SPEED x the hook's speed) and its planned seconds, which
        scale the bots' headshot and save chances (bot_drag_chance). The path left is the chain back to the thrower
        (step 3d); chain the thrower pays out after the catch adds its own length at that speed."""
        self.ensure_chain(h, o)
        left = max(0.0, (dist(h["x"], h["y"], o.x, o.y) if h.get("st") else self.chain_left(h, o)) - o.r)
        h["dsp"] = drag_speed(h["sp"], left)
        h["tdrag"] = left / h["dsp"]
        h["left"] = left  # the chain left at the catch: the Bloodletter's bleed (step 12)

    # ---- the chain (step 3d: feedback 07d91207 + 2da98ab9, CTO HC1-HC5, game-designer G1/G3)
    @staticmethod
    def ensure_chain(h, o):
        """A hook made without a chain (tests, tools) gets one laid from its thrower's spot now."""
        if "walk" not in h:
            h.update({"path": [(o.x, o.y)], "lp": [0.0], "walk": [(o.x, o.y)], "lw": [0.0], "ri": 0})

    @staticmethod
    def chain_point(h, i):
        """The i-th point on a returning tip's way home: the path's points newest first (the last bounce .. the throw
        point), then the paid-out points oldest first. i == chain_len(h) is the thrower itself."""
        n = len(h["path"])
        return h["path"][n - 1 - i] if i < n else h["walk"][i - n + 1]

    @staticmethod
    def chain_len(h):
        return len(h["path"]) + len(h["walk"]) - 1

    def chain_left(self, h, o):
        """The chain between the tip and the thrower (u), from the running lengths: O(1) (HC2)."""
        i, n, walk = h["ri"], len(h["path"]), h["walk"]
        tail = h["lw"][-1] + dist(walk[-1][0], walk[-1][1], o.x, o.y)
        if i >= self.chain_len(h):
            return dist(h["x"], h["y"], o.x, o.y)
        px, py = self.chain_point(h, i)
        rest = h["lp"][n - 1 - i] + tail if i < n else tail - h["lw"][i - n + 1]
        return dist(h["x"], h["y"], px, py) + rest

    def _pay_out(self, h, o):
        """HC1: the thrower's moves while its hook is out pay out chain behind it. While the walk heading stays within
        PAYOUT_TURN of the last paid-out segment the last point moves (a straight walk = 1 point); a sharper turn adds a
        point. Past WALK_POINTS the two segments that bend least merge (only where the merged one crosses no Wall).
        Walking never changes where the tip goes (G1): it only lengthens the way home."""
        walk, lw = h["walk"], h["lw"]
        lx, ly = walk[-1]
        d = dist(lx, ly, o.x, o.y)
        if d < 0.5:
            return
        if len(walk) >= 2:
            px, py = walk[-2]
            a1 = math.atan2(ly - py, lx - px)
            a2 = math.atan2(o.y - ly, o.x - lx)
            turn = abs((a2 - a1 + math.pi) % (2 * math.pi) - math.pi)
            if turn <= PAYOUT_TURN or d < PAYOUT_STEP:
                if turn <= PAYOUT_TURN:  # the straight run grows: the last point moves to the thrower
                    walk[-1] = (o.x, o.y)
                    lw[-1] = lw[-2] + dist(px, py, o.x, o.y)
                return
        elif d < PAYOUT_STEP:
            return
        walk.append((o.x, o.y))
        lw.append(lw[-1] + d)
        if len(walk) - 1 > WALK_POINTS:
            self._merge_walk(h)

    def _merge_walk(self, h):
        """HC1 cap: drop the paid-out point that bends the chain least (its distance off the line between its
        neighbours), only if that merged segment crosses no Wall and the returning tip hasn't reached it; the running
        lengths after it are re-summed (<= WALK_POINTS: only when the cap is hit)."""
        walk, lw = h["walk"], h["lw"]
        first = max(1, h["ri"] - len(h["path"]) + 2)  # paid-out points the returning tip is still heading for are kept
        best, j = None, None
        for k in range(first, len(walk) - 1):
            (ax, ay), (bx, by), (cx, cy) = walk[k - 1], walk[k], walk[k + 1]
            dev = abs((cx - ax) * (ay - by) - (ax - bx) * (cy - ay)) / (dist(ax, ay, cx, cy) or 1.0)
            if (best is None or dev < best) and first_wall(ax, ay, cx, cy, self._wrects) is None:
                best, j = dev, k
        if j is None:  # nothing may merge (every pair is split by a Wall): the oldest the tip isn't heading for goes
            if first >= len(walk) - 1:
                return
            j = first
        h["_merged"] = True  # step 18: the shortcut may cross the chain (_uncross checks it all)
        del walk[j]
        del lw[j]
        for k in range(j, len(walk)):
            lw[k] = lw[k - 1] + dist(walk[k - 1][0], walk[k - 1][1], walk[k][0], walk[k][1])

    def _cut_chains(self, w):
        """G3 (CTO HC4): an enemy Wall placed across a laid chain cuts it where the chain, followed from the tip, first
        meets the Wall. The hook flies straight home from where its head is (`st`); a chonk on it is released where it
        stands, beyond the cut (a free spot, HC3) and it's a save ("save" with cut=1: SAVED in the HUD message line). A
        Wall of the thrower's own team lets the chain through."""
        rect = w["rect"]
        for h in list(self.hooks):
            o = self.chonks.get(h["o"])
            pr = h.get("pair")
            if pr is not None:  # M4: every Wall is an enemy's to one half: one across P ends both
                if o is not None and h["o"] == pr["a"]:
                    raw = dedupe([(o.x, o.y)] + self.chain_pts(h) + [(h["x"], h["y"])])
                    if corners_meet_rect(raw, rect) and smooth_cut(raw, rect, out=False, hand=False) is not None:
                        self._pair_cut(pr, w)
                continue
            if o is None or h.get("st") or o.team == w["tm"]:
                continue
            self.ensure_chain(h, o)
            raw = dedupe([(o.x, o.y)] + self.chain_pts(h) + [(h["x"], h["y"])])
            if not corners_meet_rect(raw, rect):  # (CTO: the chain cannot reach the Wall: nothing to smooth)
                continue
            # from the tip, every bend on its arc (step 14: where the chain is drawn, and where the tip comes home)
            cut = smooth_cut(raw, rect, out=not h["back"], hand=self._hand(h, o))
            if cut is not None:
                self._cut(h, o, w, *cut)

    def _cut(self, h, o, w, cx, cy):
        """Art-director fix round 1 (no teleports, 3f): nothing jumps to the cut. The head flies straight home from where
        it is; a carried chonk is released where it stands (the far side of the cut: it rides the tip), on a free spot."""
        cargo = h["cargo"]
        h["back"], h["st"] = True, True
        self._aim_straight(h, o)
        h.pop("dsp", None)
        h.pop("arc", None)
        h.pop("_cv", None)  # this tick's built chain is stale
        if isinstance(cargo, str) and cargo in self.chonks:
            v = self.chonks[cargo]
            h["cargo"], v.dragged_by = None, None
            self._put_down(v)
            by = self.chonks.get(w.get("o"))
            self.emit("save", x=r1(v.x), y=r1(v.y), v=v.name, by=by.name if by else "", cut=1)
        else:
            self.emit("cut", x=r1(cx), y=r1(cy))

    def _put_down(self, v, s=None):
        """HC3: a dragged chonk's drag ended (landing, a Wall cut): onto its surface and out of the fountain, Walls and
        stalls; if that still leaves it in one (a body wider than the gap it was dragged through), the nearest free
        spot."""
        self._settle(v, s)
        if not self._spot_free(v.x, v.y, v.r):
            v.x, v.y = self._free_spot(v.x, v.y, 0, v.r, v)
            self._settle(v)

    def _retrace(self, h, o, stepd, backhook=False):
        """HC2: moves a returning tip `stepd` back along its chain toward the thrower, crossing at most RETRACE_VERTS
        chain points (O(points crossed), no path search). Step 14: a bend is gone round on its arc (bend_reach, the
        same arc the client draws): the tip runs straight to where the arc starts, round it (`arc`, kept until it is
        round) and on along the next link. With `backhook` each piece of the move is checked for a chonk to catch
        first; True if it caught one (the tip stops there)."""
        x, y = h["x"], h["y"]
        n, crossed = self.chain_len(h), 0
        runs = None  # [thrower] + chain_pts, deduped, with repeats: built once a call (CTO), shortened as points pass
        while stepd > 1e-9 and crossed < RETRACE_VERTS:
            arc = h.get("arc")
            if arc is not None:  # round the bend: the angle left falls to 0, in pieces of at most SMOOTH_STEP
                cx, cy, r, phi, side, wx, wy = arc["c"]
                turn = min(phi, stepd / r, SMOOTH_STEP)
                phi -= turn
                if phi <= 1e-9:
                    nx, ny = cx + wx, cy + wy
                else:
                    a = side * phi
                    ca, sa = math.cos(a), math.sin(a)
                    nx, ny = cx + wx * ca - wy * sa, cy + wx * sa + wy * ca
                if backhook and (hit := self._backhook_hit(h, o, x, y, nx, ny)) is not None:
                    h["x"], h["y"] = x + (nx - x) * hit[0], y + (ny - y) * hit[0]
                    self._backhook_take(h, o, hit[1])
                    return True
                x, y = nx, ny
                stepd -= turn * r
                if phi <= 1e-9:
                    del h["arc"]
                    h["ri"] += 1
                    crossed += 1
                    chain_runs_pop(runs)
                else:
                    arc["c"] = (cx, cy, r, phi, side, wx, wy)
                continue
            i = h["ri"]
            tx, ty = self.chain_point(h, i) if i < n else (o.x, o.y)
            d = dist(x, y, tx, ty)
            ahead = 0.0  # the straight run to where the bend's arc starts
            arc = None
            if i < n and d > 1e-9:
                if runs is None:
                    runs = chain_runs([(o.x, o.y)] + self.chain_pts(h), self._hand(h, o))
                arc = self._bend_ahead(h, o, x, y, d, stepd, runs)
                if arc is not None:
                    ahead = max(0.0, d - arc["t"])
            mv = min(d if arc is None else ahead, stepd)
            nx, ny = (x + (tx - x) / d * mv, y + (ty - y) / d * mv) if d > 0 else (x, y)
            if backhook and mv > 0 and (hit := self._backhook_hit(h, o, x, y, nx, ny)) is not None:
                h["x"], h["y"] = x + (nx - x) * hit[0], y + (ny - y) * hit[0]
                self._backhook_take(h, o, hit[1])
                return True
            x, y = nx, ny
            stepd -= mv
            if arc is not None:
                if mv >= ahead - 1e-9:  # at the arc's start: round it from here
                    h["arc"] = arc
                    arc["half"] = arc["c"][3] / 2  # (the arc's middle, where it passes its bounce: head_angle)
                continue
            if i >= n:
                break
            if mv >= d:
                h["ri"] = i + 1
                crossed += 1
                chain_runs_pop(runs)
        h["x"], h["y"] = x, y
        return False

    def _bend_ahead(self, h, o, x, y, d, stepd, runs=None):
        """Step 14: the arc of the bend a returning tip at (x, y), d from it, heads for, if the tip reaches the arc's
        start this step: {"t": its reach, "c": (centre x, y, radius, turn left, side, start - centre x, y)}; else None
        (a kink or a fold, or still too far: nothing computed). The bend is the polyline [thrower] + chain + [tip]'s
        last but one point, so the arc is the one the client draws from the same points. `runs`: _retrace's
        chain_runs of [thrower] + chain_pts (built here when not given)."""
        if runs is None:
            runs = chain_runs([(o.x, o.y)] + self.chain_pts(h), self._hand(h, o))
        P, hand = runs[0], runs[2]
        tip = P[-1] != (x, y)
        if tip:
            P.append((x, y))  # (borrowed: taken off again below)
        try:
            return self._bend_arc_ahead(P, hand, d, stepd)
        finally:
            if tip:
                P.pop()

    @staticmethod
    def _bend_arc_ahead(P, hand, d, stepd):
        i = len(P) - 2
        w = bend_tan(P, i) if i >= 1 else 0.0
        if w <= 0 or d - (SMOOTH_R * w if i == 1 else min(SMOOTH_R * w, dist(*P[i - 1], *P[i]))) > stepd:
            return None  # (cheap: no arc reached this step)
        if i == 1:  # the thrower's bend: from the hand when its link is short (free_arc, as drawn)
            T = min(bend_reach(P, 1, free=True, hand=hand), d)
            if d - T <= stepd and T > dist(*P[0], *P[1]) + 1e-9 and (fa := free_arc(P, T)) is not None:
                cx, cy, r, th, side, (hx, hy), _, u = fa
                return {"t": T, "c": (cx, cy, r, th, side, hx - cx, hy - cy), "u": u}
        t = bend_reach(P, i, hand=i == 1 and hand)
        if t <= 1e-9 or d - t > stepd:
            return None
        t = min(t, d)
        cx, cy, r, th, side, (sx, sy), u, _ = bend_arc(P, i, t)
        return {"t": t, "c": (cx, cy, r, th, side, sx - cx, sy - cy), "u": u}

    def _hand(self, h, o):
        """Art review round 2: is the chain's first point after the thrower one it walked or threw from (not a bounce)?
        Only a thrower still on its throw spot, with nothing paid out, has a bounce there (dedupe drops the spot)."""
        walk = h.get("walk")
        return bool(walk) and (len(walk) >= 2 or (o.x, o.y) != tuple(walk[0]))

    def chain_pts(self, h, o=None):
        """The chain from the thrower's end to the tip, both ends left out (the thrower is its chonk row, the tip the
        hook's x, y): the paid-out points newest first, then the throw point and the bounces (the ones the returning tip
        hasn't passed). Empty after a Wall cut (a straight chain)."""
        if h.get("st"):
            return []
        pr = h.get("pair")
        if pr is not None:  # M6: both halves are drawn on the shared path, each from its own thrower
            mid = self.pair_chain(pr)
            return list(mid) if h["o"] == pr["a"] else mid[::-1]
        n, i = len(h["path"]), h["ri"]
        if i < n:  # tip on the thrown path: every paid-out point, then the path up to where the tip is
            pts = h["walk"][:0:-1] + h["path"][:n - i]
        else:
            pts = h["walk"][:i - n:-1]
        arc = h.get("arc")
        if arc is not None and pts:  # step 14: the tip is rounding this bend: its corner is where the arc left meets
            cx, cy, r, phi, _, wx, wy = arc["c"]  # the way in (the arc left is this corner's arc, so it is drawn so)
            k = r * math.tan(phi / 2)
            pts[-1] = (cx + wx + arc["u"][0] * k, cy + wy + arc["u"][1] * k)
        return pts

    def head_angle(self, h, o):
        """Feedback 94dd9664 (owner: "on the return, the hook should be pointed in the same direction as it went when it
        went out ... when it bounces, the hook turns to be oriented like it was first thrown from the bounce point"):
        the direction the hook flew out along the leg its tip is on now: the leg from the last bounce still between
        the thrower and the tip, or the throw itself. Walking never turns it. O(points)."""
        legs = h.get("legs")
        if legs:
            arc = h.get("arc")
            if arc is not None and arc["c"][3] > arc.get("half", 0.0):  # rounding a bend home, not yet at its bounce
                p = self.chain_point(h, h["ri"])
                if p in legs:
                    return legs[p]
            for p in reversed(self.chain_pts(h)):
                if p in legs:
                    return legs[p]
        a = h.get("la")
        return a if a is not None else math.atan2(h.get("vy", 0.0), h.get("vx", 1.0))

    @staticmethod
    def _aim_straight(h, o):
        """A cut chain is one straight line home: its head points as if thrown along it from the thrower."""
        h["la"], h["legs"] = math.atan2(h["y"] - o.y, h["x"] - o.x), {}

    def _hook_out(self, h, o, stepd):
        """One tick of an outgoing hook. The step stops at the first wall, so nothing behind a rock or Wall is hit through
        it. Owner 2026-12-13: every hook bounces off every wall, always (no setting); the bounces add length only with
        Bouncy (bouncy_range: +30/20/10% of the throw's range, <= 1.6x, home after 6). Up to BOUNCE_STEPS walls a tick."""
        bz = h.get("bz")
        for _ in range(BOUNCE_STEPS):
            x1, y1 = h["x"], h["y"]
            x2, y2 = x1 + h["vx"] * stepd, y1 + h["vy"] * stepd
            wall = self._wall(x1, y1, x2, y2, h["r"])
            if wall is not None:
                x2, y2 = x1 + (x2 - x1) * wall[0], y1 + (y2 - y1) * wall[0]
            moved = stepd * (wall[0] if wall else 1.0)
            h["out"] += moved
            if self._hook_hits(h, o, x1, y1, x2, y2):
                return
            h["x"], h["y"] = x2, y2
            if wall is None:
                if h["out"] >= h["range"]:
                    h["back"] = True
                return
            t, axis, wfx = wall
            # each enemy hook throw wears a Wall down once (owner: "survives 10 hits from enemy hooks"; verifier
            # 2026-12-14: a hook bouncing back onto the same Wall counted twice): the Walls this throw hit ride on it
            hit_walls = h.setdefault("wh", set())
            if axis != "f" and wfx is not None and wfx["tm"] != o.team and id(wfx) not in hit_walls:
                hit_walls.add(id(wfx))
                wfx["hits"] -= 1
                if wfx["hits"] <= 0:
                    self._fx_remove(wfx)
                    self.emit("wall_down", x=r1(wfx["x"]), y=r1(wfx["y"]))
            if axis is not None and h.get("nb", 0) < (bz["max_bounces"] if bz else BOUNCE_LIMIT):
                # (Bouncy, K5: at most max_bounces; the next wall sends it home)
                # owner: "hooks should bounce when they hit walls": Walls, all four edges and the fountain
                if axis == "f":  # owner: "at an angle that makes sense for circle based collisions": v' = v - 2(v.n)n
                    fx, fy, fr = wfx  # (the reflector's circle)
                    nd = dist(h["x"], h["y"], fx, fy) or 1.0
                    nx, ny = (h["x"] - fx) / nd, (h["y"] - fy) / nd
                    h["vx"], h["vy"] = reflect(h["vx"], h["vy"], nx, ny)
                    h["x"], h["y"] = fx + nx * (fr + h["r"] + 0.5), fy + ny * (fr + h["r"] + 0.5)  # off the stone a hair
                    self.emit("spark", x=h["x"], y=h["y"], dx=h["vx"], dy=h["vy"])
                else:
                    h["x"], h["y"] = h["x"] - h["vx"] * 0.5, h["y"] - h["vy"] * 0.5  # back off the face a hair
                    h["x"], h["y"] = clamp(h["x"], 0, W), clamp(h["y"], 0, H)
                    if axis == "x":
                        h["vx"] = -h["vx"]
                    else:
                        h["vy"] = -h["vy"]
                    self.emit("boing", x=h["x"], y=h["y"])
                h["bounced"] = True
                h["nb"] = h.get("nb", 0) + 1
                px, py = h["path"][-1]
                h["path"].append((h["x"], h["y"]))  # HC1: bounce points are exact and never merge
                h.setdefault("bnc", set()).add((h["x"], h["y"]))  # 3100ff6d: fixed control points (cut_loops, _cap_path)
                h.setdefault("legs", {})[(h["x"], h["y"])] = math.atan2(h["vy"], h["vx"])
                h["lp"].append(h["lp"][-1] + dist(px, py, h["x"], h["y"]))
                h["tiny"] = h.get("tiny", 0) + 1 if moved < STUCK_MOVE else 0
                if h["tiny"] >= STUCK_BOUNCES:  # trapped (HL1): home
                    h["back"] = True
                    return
                if bz:
                    h["range"] = bouncy_range(bz, h["r0"], h["nb"])
                stepd -= moved
                if stepd <= 0.5:
                    return
                continue
            h["back"] = True
            self.emit("thunk", x=h["x"], y=h["y"])
            return

    def _hook_hits(self, h, o, x1, y1, x2, y2):
        """What the outgoing segment meets first: a chonk (hit / block / save / headshot), a totem or mine
        (C: hooked like a chonk circle), the snack. Hooks pass through hooks (feedback e35ee13e step 4: only walls stop
        a hook). True if the hook's tick ends here."""
        hit, best, hfx = None, 2.0, None
        up = self.draggers(o)  # K1: o's own dragger(s), when o threw while being dragged
        for c in self.chonks.values():
            if c is o or not c.alive or c.thrown is not None:  # step 7: outgoing hooks hit dragged chonks too
                continue
            if c.team == o.team and c.dragged_by is not None and (dr := self.chonks.get(c.dragged_by)) \
                    and dr.team == o.team:  # case 4 (review of 1f332565): a teammate's rescue: fly through it
                continue
            if c.team == o.team and c.pid in up:  # K1: a teammate dragging me (a rescue): fly through it
                continue
            t = seg_circle_hit(x1, y1, x2, y2, c.x, c.y, c.r + h["r"])
            if t is not None and t < best:
                best, hit = t, c
        for e in self.effects:
            if e["k"] == "mine" and e.get("carry") is None or e["k"] == "totem" and e["tm"] != o.team:
                t = seg_circle_hit(x1, y1, x2, y2, e["x"], e["y"], e["r"] + h["r"])
                if t is not None and t < best:
                    best, hit, hfx = t, None, e
        if self.snacks and hit is None and hfx is None:
            st, sn = None, None
            for cand in self.snacks:  # D8: the first snack along the segment
                t = seg_circle_hit(x1, y1, x2, y2, cand["x"], cand["y"], SNACK_R + h["r"])
                if t is not None and (st is None or t < st):
                    st, sn = t, cand
            if sn is not None:
                h["cargo"], h["back"], h["caught"] = sn, True, True
                self.snacks.remove(sn)
                h["x"], h["y"] = x1 + (x2 - x1) * st, y1 + (y2 - y1) * st
                self.emit("snag", x=h["x"], y=h["y"])
                return True
        if hfx is not None:
            h["x"], h["y"] = x1 + (x2 - x1) * best, y1 + (y2 - y1) * best
            h["back"], h["caught"] = True, True
            if hfx["k"] == "totem":  # one enemy hook kills it; the hook returns empty
                self._fx_remove(hfx)
                self.emit("totem_down", x=r1(hfx["x"]), y=r1(hfx["y"]))
            else:  # a mine rides home as cargo: an enemy's is disarmed on landing, a teammate's is planted again
                h["cargo"], hfx["carry"] = hfx, h["id"]
                self.emit("snag", x=h["x"], y=h["y"])
            return True
        if hit is None:
            return False
        h["x"], h["y"] = x1 + (x2 - x1) * best, y1 + (y2 - y1) * best
        h["back"], h["caught"] = True, True
        hit.grapple = None  # being hooked cancels a grapple
        if hit.dragged_by is not None:
            self._second_hook(h, o, hit)
            return True
        if hit.team != o.team and hit.shield > 0:
            self._plain_hit(h, o, hit)  # blocked: no damage, no hook
            return True
        # e35ee13e (owner: "if you get hit by a hook, then you are hooked. period"): an enemy hit always hooks. The
        # enemy dragging me = a mutual pair (_pair); one further up my drag chain = a catch that first releases the drag
        # that would close a loop (M5: before any dragged_by write)
        mutual = hit.pid == o.dragged_by
        if hit.pid in up and not mutual:
            self._break_loop(o, hit)
        h["cargo"] = hit.pid
        hit.dragged_by = o.pid
        self._start_drag(h, o)
        if hit.team != o.team:
            self._catch(h, o, hit)
            if mutual and hit.alive and h["cargo"] == hit.pid:
                self._pair(h, o, hit)
        else:
            self.emit("save", x=hit.x, y=hit.y)
        return True

    def _plain_hit(self, h, o, hit):
        """An outgoing hook's hit on enemy `hit`: blocked by a shield, else hook damage, wherever it lands on the body
        (owner 9f9e2e5c: no instant kill for a centre hit; deleted). The drag (if any) is the caller's; K1 calls
        this alone for a hit on the thrower's own dragger. Returns the HP it took."""
        if hit.shield > 0:
            self.emit("block", x=hit.x, y=hit.y)
            return 0.0
        hit.hit_t, hit.hit_by, hit.hit_dir = self.t, o.pid, self._came_from(h)
        soft = bouncy_falloff(h.get("bz"), h.get("nb", 0))  # Bouncy: x0.75 per bounce
        hit.life_hits += 1
        hit.last_hook = "far" if h["out"] > FAR_HOOK else "hook"
        hit.last_out = h["out"]
        hit.last_d = dist(o.x, o.y, hit.x, hit.y)
        hit.last_dbl = bool(h["dbl"])
        hp = hit.hp
        self._damage(o, hit, HOOK_DMG * soft * (2 if h["dbl"] else 1), how=hit.last_hook)
        self.emit("hit", x=hit.x, y=hit.y)
        return hp - hit.hp

    def _catch(self, h, o, v, hook=True):
        """Feedback f086372b (fb 2026-12-19 b step 12): a catch's damage lands at the catch, in this order: the hook
        (35 x m, x2 with the double snack, x Bouncy falloff; not for a Backhook), then the chomp (30 x m, never
        doubled). Both go through hit_damage (armor per hit). The hit that crosses 0 gets the kill (its `how`).
        Nothing at the drop. One `chomp` event with the total (`n`): one number per catch. The Bloodletter's bleed is
        per tick of the drag (_bleed, e35ee13e step 5), never in `n`."""
        x, y, hp0 = r1(v.x), r1(v.y), v.hp
        if hook:
            self._plain_hit(h, o, v)
        else:
            v.last_dbl = False
        if v.alive:
            self._damage(o, v, CHOMP_DMG, how="chomp")
        self.emit("chomp", x=x, y=y, n=round(hp0 - max(0.0, v.hp)))

    def _bleed(self, h, o, dt):
        """e35ee13e B1: one tick of the Bloodletter. An enemy chonk on o's hook (a drag or either half of a mutual
        pair) loses per_100 / 100 x the drag speed x dt HP: 2.4 HP per 100 u pulled, no cap, no armor, no damage stat.
        Checks alive + spawn shield itself (it bypasses _damage), stamps harm_t, and the tick it crosses 0 calls
        _credit(o, v, "bleed") once (the death clears the cargo, so no second credit). No event: the drain is the
        `hp` every state message already carries (B2)."""
        bl = o.mods.get("bloodletter")
        v = self.chonks.get(h["cargo"]) if bl and isinstance(h["cargo"], str) else None
        if v is None or not v.alive or v.team == o.team or v.shield > 0:
            return
        v.hp -= bl["per_100"] / 100.0 * (h.get("dsp") or drag_speed(h["sp"])) * dt
        v.harm_t = self.t
        if v.hp <= 1e-9:
            self._credit(o, v, "bleed")

    def draggers(self, c):
        """K1: the chonks up c's drag chain (c's dragger, its dragger, ...), as pids. A drag of any of them by c would
        close a cycle, so a hook c threw while dragged never drags them (_hook_hits, _second_hook, the Backhook).
        Bounded by the chonk count (no cycle can exist, but a loop guard costs nothing)."""
        up, d = set(), c.dragged_by
        while d is not None and d != c.pid and d not in up and len(up) < len(self.chonks):  # M2: stops at c's mate
            up.add(d)
            nxt = self.chonks.get(d)
            d = nxt.dragged_by if nxt is not None else None
        return up

    def _second_hook(self, h2, o2, v):
        """Step 7 (C28/C29): outgoing hook h2 (owner o2) reaches v, the cargo of another returning hook h1. In order:
        shield (enemy hook blocked) > HEADSHOT (o2 is v's enemy: instant kill, both hooks empty) > DENY (o2 is v's ally,
        h1's owner v's enemy; feedback c895240d, owner: "it is treated like a headshot where they die immediately. it
        says Denied! and it doesn't count as a kill for either team": always, no may_deny gate; both hooks empty, the
        death plays where v was, _credit's team-kill path) > nothing (both allies: h2 returns empty)."""
        h1 = next((g for g in self.hooks if g is not h2 and g["cargo"] == v.pid), None)
        o1 = self.chonks.get(h1["o"]) if h1 else None
        h2["cargo"] = None
        if o2.team != v.team:
            if v.shield > 0:
                self.emit("block", x=v.x, y=v.y)
                return
        if h1 is not None and h1.get("pair") is not None:  # e35ee13e M4: a headshot or save ends v's pair first
            self._unpair(h1["pair"])
        if o2.team != v.team:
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
                h1["hold"] = True  # (like a headshot: the enemy's chain still reaches the victim this tick)
            self._credit(o2, v, "deny")  # clears h1's cargo; no kill, gold or level for anyone

    # ---- mutual pairs (feedback e35ee13e, CTO M1-M7): A hooks B, B's hook catches A back
    def pair_of(self, c):
        """The mutual pair c is half of (as a thrower or as cargo), or None. O(hooks)."""
        for h in self.hooks:
            pr = h.get("pair")
            if pr is not None and c.pid in (pr["a"], pr["b"]):
                return pr
        return None

    def _break_loop(self, o, x):
        """M5: o's hook is catching x, a chonk further up o's drag chain (x drags .. drags o). x's own drag of the next
        chonk down that chain would close a loop: it is released here, before any dragged_by is written; that chonk
        is put down where it is and x's hook flies home empty."""
        cur = o
        while cur is not None and cur.dragged_by is not None and cur.dragged_by != x.pid:
            cur = self.chonks.get(cur.dragged_by)
        if cur is None or cur.dragged_by != x.pid:
            return
        for g in self.hooks:
            if g["cargo"] == cur.pid:
                g["cargo"] = None
        cur.dragged_by = None
        self._put_down(cur)

    def _cap_path(self, P, fixed=()):
        """M1: at most PAIR_PTS points; past it the inner point that bends least goes (only where the shortcut crosses
        no Wall; else the first inner one). Only at a pair's start. 3100ff6d: a bounce (`fixed`) never goes; with only
        bounces left inside, the path keeps them all."""
        P = list(P)
        while len(P) > PAIR_PTS:
            best, j = None, None
            free = [k for k in range(1, len(P) - 1) if P[k] not in fixed]
            for k in free:
                (ax, ay), (bx, by), (cx, cy) = P[k - 1], P[k], P[k + 1]
                dev = abs((cx - ax) * (ay - by) - (ax - bx) * (cy - ay)) / (dist(ax, ay, cx, cy) or 1.0)
                if (best is None or dev < best) and first_wall(ax, ay, cx, cy, self._wrects) is None:
                    best, j = dev, k
            if j is None:
                if not free:
                    break
                j = free[0]
            del P[j]
        return P

    def _pair(self, h2, b, a):
        """M1: b's hook h2 has just caught a, the enemy whose hook h1 drags b. From now on both are on the hook: one
        shared path P (a's spot, h1's chain, b's spot; running lengths L built once here) and two places on it, s_a from
        0 and s_b from len(P). Each tick a moves dsp2 x dt toward b (pulled by b's hook) and b dsp1 x dt toward a
        (_pair_step); they stop where their bodies touch. Neither walks or throws (both are dragged, both hooks out)."""
        h1 = next((g for g in self.hooks if g is not h2 and g["cargo"] == b.pid and g["o"] == a.pid), None)
        if h1 is None:  # (can't happen: b.dragged_by == a means a's hook carries b; never leave a cycle unflagged)
            h2["cargo"], a.dragged_by = None, None
            return
        self.ensure_chain(h1, a)
        P = dedupe([(a.x, a.y)] + ([] if h1.get("st") else self.chain_pts(h1)) + [(b.x, b.y)])
        if len(P) < 2:
            P = [(a.x, a.y), (b.x, b.y)]
        P = self._cap_path(P, h1.get("bnc", ()))
        L = [0.0]
        for (px, py), (qx, qy) in zip(P, P[1:]):
            L.append(L[-1] + dist(px, py, qx, qy))
        d1 = h1.get("dsp") or drag_speed(h1["sp"])
        d2 = drag_speed(h2["sp"])
        assert d1 > 0 and d2 > 0  # M3: the gap falls every tick
        T = L[-1]
        pr = {"P": P, "L": L, "s": [0.0, T], "j": [0, len(P) - 2], "a": a.pid, "b": b.pid, "h": (h1, h2),
              "dsp": (d1, d2), "t": 0.0, "max": T / (d1 + d2) + 1.0, "pass": self._hpass, "_sl": None}
        t_meet = max(0.0, T - a.r - b.r) / (d1 + d2)
        for h, m, d in ((h1, h2, d1), (h2, h1, d2)):
            h["mate"], h["pair"], h["back"], h["dsp"], h["tdrag"] = m["id"], pr, True, d, t_meet
            for k in ("st", "arc", "_cv"):
                h.pop(k, None)
        h1["x"], h1["y"] = b.x, b.y
        h2["x"], h2["y"] = a.x, a.y
        # h2 now runs along h1's chain the other way: its legs start at b and at h1's bounces, pointing toward a
        fixed = h1.get("bnc", ())
        h2["la"] = math.atan2(P[-2][1] - P[-1][1], P[-2][0] - P[-1][0])
        h2["legs"] = {p: math.atan2(q[1] - p[1], q[0] - p[0]) for q, p in zip(P, P[1:-1]) if p in fixed}
        if T - a.r - b.r <= 1.0:
            self._pair_end(pr)

    @staticmethod
    def _pair_at(pr, k):
        """The point at s[k] on P; the segment index j[k] only moves forward (a) or back (b): O(points crossed)."""
        P, L, s = pr["P"], pr["L"], pr["s"][k]
        j = pr["j"][k]
        if k == 0:
            while j < len(P) - 2 and L[j + 1] < s:
                j += 1
        else:
            while j > 0 and L[j] > s:
                j -= 1
        pr["j"][k] = j
        seg = L[j + 1] - L[j]
        f = 0.0 if seg <= 1e-9 else min(1.0, max(0.0, (s - L[j]) / seg))
        (px, py), (qx, qy) = P[j], P[j + 1]
        return px + (qx - px) * f, py + (qy - py) * f

    def _pair_place(self, pr):
        a, b = self.chonks[pr["a"]], self.chonks[pr["b"]]
        h1, h2 = pr["h"]
        a.x, a.y = self._pair_at(pr, 0)
        b.x, b.y = self._pair_at(pr, 1)
        h1["x"], h1["y"] = b.x, b.y
        h2["x"], h2["y"] = a.x, a.y
        pr["_sl"] = None

    def _pair_step(self, pr, dt):
        """M1/M3: one tick of a pair. The gap along P falls by (dsp1 + dsp2) x dt; at rA + rB (+1 u) they meet. The
        guard ends a pair that outlived len(P) / (dsp1 + dsp2) + 1 s the same way (counted in pair_guard)."""
        a, b = self.chonks[pr["a"]], self.chonks[pr["b"]]
        d1, d2 = pr["dsp"]
        s = pr["s"]
        pr["t"] += dt
        touch = a.r + b.r
        gap = s[1] - s[0]
        if gap - (d1 + d2) * dt <= touch + 1.0:
            ex = max(0.0, gap - touch)
            s[0] += ex * d2 / (d1 + d2)
            s[1] -= ex * d1 / (d1 + d2)
            self._pair_place(pr)
            self._pair_end(pr)
            return
        s[0] += d2 * dt
        s[1] -= d1 * dt
        self._pair_place(pr)
        if pr["t"] > pr["max"]:
            self.pair_guard += 1
            self._pair_end(pr)

    def _pair_end(self, pr):
        """M3: the meet. Both are put down where they are, both hooks are gone this tick (no cargo, nothing at the
        drop), dragged_by cleared on both."""
        h1, h2 = pr["h"]
        for h in (h1, h2):
            h["cargo"] = None
            h["_gone"] = True
            h.pop("pair", None)
            h.pop("mate", None)
        for pid in (pr["a"], pr["b"]):
            c = self.chonks.get(pid)
            if c is not None:
                c.dragged_by = None
                if c.alive:
                    self._put_down(c)

    def pair_chain(self, pr):
        """M6: P between the two chonks (both ends left out), a's end first: built once a tick per pair."""
        sl = pr["_sl"]
        if sl is None or sl[0] != self.ticks:
            self._pair_at(pr, 0)
            self._pair_at(pr, 1)
            ja, jb = pr["j"]
            sl = pr["_sl"] = (self.ticks, pr["P"][ja + 1:jb + 1])
        return sl[1]

    def _relay(self, h, pts):
        """M4: a hook that leaves its pair gets the chain pts (its thrower .. its tip) as a thrown path, nothing paid
        out: it carries on home (a drag, or empty) along exactly what was drawn."""
        pts = dedupe(pts)
        path = pts[:-1] or pts[:1]
        lp = [0.0]
        for (px, py), (qx, qy) in zip(path, path[1:]):
            lp.append(lp[-1] + dist(px, py, qx, qy))
        h.update({"path": path, "lp": lp, "walk": [path[0]], "lw": [0.0], "ri": 0, "x": pts[-1][0], "y": pts[-1][1]})
        for k in ("st", "arc", "_cv", "pair", "mate"):
            h.pop(k, None)

    def _unpair(self, pr):
        """M4: one half ends early (a death, a save, a headshot, a thrower gone): both hooks leave the pair, each with
        its chain re-laid from P between the two chonks now; what each carries is the caller's (the other half goes on
        as an ordinary drag, or flies home empty)."""
        h1, h2 = pr["h"]
        a, b = self.chonks.get(pr["a"]), self.chonks.get(pr["b"])
        mid = self.pair_chain(pr)
        pa, pb = (a.x, a.y), (b.x, b.y)
        if h1.get("pair") is pr:
            self._relay(h1, [pa] + mid + [pb])
        if h2.get("pair") is pr:
            self._relay(h2, [pb] + mid[::-1] + [pa])

    def _pair_cut(self, pr, w):
        """M4 (G3): an enemy Wall across P ends both halves: both chonks put down where they are, both hooks fly
        straight home empty. The placer's teammate is saved (SAVED, cut=1)."""
        h1, h2 = pr["h"]
        by = self.chonks.get(w.get("o"))
        saved = None
        for h in (h1, h2):
            v = self.chonks.get(h["cargo"]) if isinstance(h["cargo"], str) else None
            h.update({"cargo": None, "back": True, "st": True})
            if (o := self.chonks.get(h["o"])) is not None:
                self._aim_straight(h, o)
            for k in ("pair", "mate", "dsp", "arc", "_cv"):
                h.pop(k, None)
            if v is not None:
                v.dragged_by = None
                self._put_down(v)
                if v.team == w["tm"]:
                    saved = v
        if saved is not None:
            self.emit("save", x=r1(saved.x), y=r1(saved.y), v=saved.name, by=by.name if by else "", cut=1)

    def _release(self, h):
        """The hook's owner is gone: a dragged chonk drops where it is (a drag that stops mid-river leaves it in the
        water: River brief), a carried mine where it is."""
        cargo = h["cargo"]
        if isinstance(cargo, str) and cargo in self.chonks:
            v = self.chonks[cargo]
            v.dragged_by = None
            if v.alive:
                self._put_down(v)
        elif isinstance(cargo, dict) and cargo.get("k") == "mine":  # dropped where it is, arming again
            cargo["carry"], cargo["arm"] = None, ITEMS["mines"]["params"]["arm"]

    def _land(self, h, o):
        cargo = h["cargo"]
        if isinstance(cargo, dict) and cargo.get("k") == "mine":
            # Land mines: an enemy's hooked mine is disarmed (its owner's refill starts); a teammate's is planted again
            # at the hooker's feet and arms again
            if cargo not in self.effects:
                return
            if cargo["tm"] != o.team:
                self._fx_remove(cargo)
                self.emit("disarm", x=r1(o.x), y=r1(o.y))
            else:
                cargo["carry"], cargo["arm"] = None, ITEMS["mines"]["params"]["arm"]
                cargo["x"], cargo["y"] = h["x"], h["y"]
        elif isinstance(cargo, dict):
            self._buff(o, cargo["kind"])
        elif isinstance(cargo, str) and cargo in self.chonks:
            v = self.chonks[cargo]  # step 12: all the damage was at the catch; the drop is silent
            v.dragged_by = None
            # drop them right in front of the thrower
            a = math.atan2(v.y - o.y, v.x - o.x) if (v.x, v.y) != (o.x, o.y) else 0.0
            v.x, v.y = o.x + math.cos(a) * (o.r + v.r + 2), o.y + math.sin(a) * (o.r + v.r + 2)
            # a drag ends where its thrower stands (River brief): on the thrower's surface, so a thrower in the water
            # drags you into the water; never inside the fountain, a Wall or a stall (HC3)
            self._put_down(v, surface_at(o.x))

    def _damage(self, att, v, raw, how="hook", assist=None):
        """`raw` before upgrades and armor; a headshot kills outright (ignores health and armor)."""
        if not v.alive or v.shield > 0:  # C12: one guard, so every damage source respects the spawn shield
            return
        if att.team != v.team:
            v.harm_t = self.t  # step 13: any enemy damage opens the deny window (hit_t stays the hook-only stamp)
        v.hp = 0 if how == "headshot" else v.hp - self.hit_damage(raw, att, v)
        if v.hp <= 1e-9:
            self._credit(att, v, how, assist)

    def _credit(self, att, v, how, assist=None):
        """K2: the one place a death is counted, for every death path (hook, far hook, chomp, headshot incl. an
        enemy dragged by the killer's teammate, mine, Giant's Arm, and later the Bloodletter's bleed): the victim's death,
        then the killer's kill, level, team score, gold and the feed line. D3: a team-kill (att is v's teammate) is the
        victim's death and a feed line (`tk`: 1) but no kill, level, score or gold for anyone."""
        if (pr := self.pair_of(v)) is not None:  # e35ee13e M4: a paired chonk's death ends the pair first
            self._unpair(pr)
        on_enemy_hook = v.dragged_by is not None and (dr := self.chonks.get(v.dragged_by)) is not None and dr.team != v.team
        v.alive, v.respawn, v.hp = False, RESPAWN, 0
        v.deaths += 1
        v.level = max(0, v.level - 1)
        v.buffs.clear()
        for h in self.hooks:  # a dead chonk's hook falls; a hook carrying them lets go
            if h["cargo"] == v.pid:
                h["cargo"] = None
        v.dragged_by = None
        v.grapple = v.thrown = None
        v.route.clear()  # an order from before dying never walks you (and drops your shield) on respawn
        v.kx = v.ky = v.mx = v.my = 0.0
        if att.team == v.team:
            v.team_killed += 1
            if how == "deny" and on_enemy_hook:  # c895240d: a teammate's second hook on an enemy's catch
                tip = f"Denied by {att.name}: their hook hit you on an enemy's hook, so nobody scores."
            elif how == "deny":
                tip = f"Denied by {att.name}: an enemy had just hit you and you were nearly dead, so they get no gold for you."
            else:
                tip = f"Killed by your teammate {att.name}"
            self.emit("kill", x=v.x, y=v.y, by=att.name, v=v.name, kid=att.pid, vid=v.pid, how=how, tk=1, tip=tip)
            return
        att.kills += 1
        att.level = min(MAX_CHONK, att.level + 1)
        gold = self._pay_kill(att, v)
        self.score[att.team] += 1
        extra = {"aid": assist} if assist else {}
        self.emit("kill", x=v.x, y=v.y, by=att.name, v=v.name, kid=att.pid, vid=v.pid, how=how,
                  tip=self.death_tip(att, v, how), **extra, **gold)

    def _pay_kill(self, att, v):
        """Decision 6: every member of the killing team gets the team share (x comeback when trailing by 2+), the killer
        the bounty (base + per 100 gold the victim put into levels). Returns the popup numbers."""
        mult = comeback(self.score[1 - att.team] - self.score[att.team])  # before this kill counts
        for m in self.chonks.values():
            if m.team == att.team:
                self._earn(m, "team", TEAM_SHARE)
                if mult > 1:
                    self._earn(m, "comeback", TEAM_SHARE * (mult - 1))
        bounty = BOUNTY_BASE + int(BOUNTY_PER_100 * sum(map(shop_cost, v.up.values())) // 100)
        self._earn(att, "bounty", bounty)
        return {"tm": att.team, "share": round(TEAM_SHARE * mult), "cb": round(mult, 2), "bounty": bounty}

    @staticmethod
    def death_tip(att, v, how):
        """One line for the victim: the killer's top two bought stats, plus a counter when one applies."""
        if how == "headshot":  # step 7 brief: the tip names the counter
            return f"Headshot by {att.name}: a second hook on a dragged chonk kills outright: a Wall across the chain ends the drag."
        if how == "bleed":  # e35ee13e brief 6: the drain runs all the drag, so the counter is ending the drag
            return f"Bled out by {att.name}'s Bloodletter: a Wall cut stops the bleeding."
        if how == "mine":  # inventory brief: the death tip names the counter
            return f"Mine by {att.name}: Mines hide in the fog: a Flare shows them, a hook disarms them."
        if how == "chomp":
            how = v.last_hook
        if v.last_dbl and how in ("hook", "far"):  # step 12 brief: one double-snack catch can kill: the tip names it
            return f"Double-snack catch by {att.name}: the snack doubles the hook; hook the snacks first"
        top = sorted((s for s in SHOP_STATS if att.up[s]), key=lambda s: -att.up[s])[:2]
        line = f"{att.name}: " + (", ".join(f"{STAT_LABELS[s]} {att.up[s]}" for s in top) if top else "no upgrades")
        if v.last_d > v.hook_range:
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
        """D8 (213ba0d3): snacks spawn at the river's upstream map edge (y = -SNACK_R, mid-river) and float with the
        current (+y) at SNACK_SPEED: no collisions (they pass through the fountain, Walls and chonks; only a hook takes
        one), never turn back, and past the far edge they are gone. Spawn-to-spawn every SNACK_EVERY s, at most
        SNACK_MAX on the river: a due snack waits for a free slot."""
        for sn in self.snacks:
            sn["y"] += SNACK_SPEED * dt
        if self.snacks and self.snacks[0]["y"] > H + SNACK_R:
            self.snacks = [sn for sn in self.snacks if sn["y"] <= H + SNACK_R]
        self.snack_timer -= dt
        if self.snack_timer <= 0:
            if len(self.snacks) < SNACK_MAX:
                self.snack_timer += SNACK_EVERY  # spawn-to-spawn, no drift
                self.snacks.append({"x": MID, "y": -SNACK_R, "kind": self.rng.choice(SNACKS)})
            else:
                self.snack_timer = 0.0  # due: waits for a free slot

    def _hook_tips(self):
        """D2 [GD6]: the first time a person is dragged by an enemy with their hook ready (off cooldown, none out), their
        HUD log says HOOK_TIP_TEXT, once a match. Only to them (`to`: room.py sends it to that socket alone)."""
        for c in self.chonks.values():
            if (c.dragged_by is None or c.hook_tip or not c.alive or c.cd > 0 or c.pid in self.bots
                    or (dr := self.chonks.get(c.dragged_by)) is None or dr.team == c.team
                    or any(h["o"] == c.pid for h in self.hooks)):
                continue
            c.hook_tip = True
            self.emit("hooktip", to=c.pid, text=HOOK_TIP_TEXT)

    # ---------------------------------------------------------------- bots
    def _bot_shop(self, c):
        """Bots shop by the same rules as people (walk into range, same prices; Decision 7): once they can afford
        BOT_SHOP_AT levels and stand on their own bank they walk to the shop and buy the even spread (lowest stat first).
        True while on the way (ai["path"] holds the waypoints)."""
        ai = c.ai
        if self.can_shop(c):
            self._bot_buy(c)
            ai["path"] = []
            return False
        if not ai["path"]:
            low = min(c.up.values())
            want = self._bot_saving(c)  # saving for a permanent: go when it's affordable
            need = ITEMS[want]["price"] if want else BOT_SHOP_AT * shop_price(low) if low < SHOP_MAX_LEVEL else 0
            if c.surface != c.team or not need or c.gold < need:  # stranded (river / enemy bank): no trip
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
        return walk_path(c.x, c.y, gx, sy + sh / 2, c.r, self._wrects)

    def _bot_buy(self, c):
        """One buy loop: items first by the bot policy (BOT_ITEMS), then the even spread (lowest stat first) while gold
        and range allow. While saving for its permanent a bot buys no stats."""
        if BOT_ITEMS:
            self._bot_buy_items(c)
        while not self._bot_saving(c) and self.buy(c.pid, min(SHOP_STATS, key=lambda s: (c.up[s], SHOP_STATS.index(s)))):
            pass

    @staticmethod
    def _bot_perm(c):
        """The one permanent this bot carries: join order mod the permanents, so every item shows up (brief G7)."""
        return PERMANENTS[c.color % len(PERMANENTS)]

    def _bot_saving(self, c):
        """The permanent a bot still saves for (after its first two Flares and BOT_PERM_AFTER levels), or None."""
        if not BOT_ITEMS or not c.items_bought.get("flare") or c.bought < BOT_PERM_AFTER:
            return None
        perm = self._bot_perm(c)
        return None if c.items_bought.get(perm) else perm

    def _bot_buy_items(self, c):
        """Brief G7: first shop two Flares, then its permanent, then a Wall or Totem only while item gold stays within
        BOT_ITEM_SHARE of everything it has spent."""
        if not c.items_bought.get("flare"):
            self.buy_item(c.pid, "flare")
            self.buy_item(c.pid, "flare")
            return
        perm = self._bot_perm(c)
        if not c.items_bought.get(perm):
            if c.bought >= BOT_PERM_AFTER:
                self.buy_item(c.pid, perm)
            return
        for item in ("wall", "totem"):
            price = ITEMS[item]["price"]
            if (not any(s and s["item"] == item for s in c.inv)
                    and c.item_spent + price <= BOT_ITEM_SHARE * (c.spent + price)):
                self.buy_item(c.pid, item)

    def _bot_items(self, c, dt, enemies, mem):
        """Brief G7 item use, every BOT_ITEM_EVERY s staggered by join order (C35), only on what the bot sees or
        remembers: a Flare at a remembered enemy it can't see now (<= 1 per BOT_FLARE_EVERY s); a Wall toward the
        enemy that hooked it in the last 3 s; a totem when <= 60% HP with no enemy seen within 300; the grapple to a
        Wall when an enemy hook it can see is close; Giant's Arm: a healthy adjacent ally onto a seen enemy; mines:
        keep three placed in its fight strip."""
        ai = c.ai
        if "it" not in ai:
            ai["it"] = (c.color % 15) / 30
        ai["it"] -= dt
        if ai["it"] > 0:
            return
        ai["it"] = BOT_ITEM_EVERY
        slots = {s["item"]: i for i, s in enumerate(c.inv) if s}
        seen = {e.pid for e in enemies}

        def use(item, tx, ty, **kw):
            return item in slots and self.use_item(c.pid, slots[item], {"tx": tx, "ty": ty, **kw})
        if "grapple" in slots and c.surface == RIVER and c.hp < 0.5 * c.max_hp and c.grapple is None:
            # River brief: a water bot below half health grapples out to a bank Wall in range (its own bank first)
            rng = ITEMS["grapple"]["params"]["range"]
            banks = [w for w in self._wall_fx if surface_at(w["x"]) != RIVER and dist(c.x, c.y, w["x"], w["y"]) < rng]
            if banks:
                w = min(banks, key=lambda w: (surface_at(w["x"]) != c.team, dist(c.x, c.y, w["x"], w["y"])))
                if use("grapple", w["x"], w["y"]):
                    return
        if "flare" in slots and self.t - ai.get("flare_t", -99.0) >= BOT_FLARE_EVERY:
            for key, m in mem.fresh(self.t):
                if key not in seen:
                    gx, gy = mem.guess(key, self.t)
                    if use("flare", gx, gy):
                        ai["flare_t"] = self.t
                        return
        if "wall" in slots and self.t - c.hit_t < 3 and (c.hit_dir[0] or c.hit_dir[1]):
            # C37: toward where the hook came from (what a player sees), never the attacker's live position
            ux, uy = c.hit_dir
            for k in (70, 100):
                if use("wall", c.x + ux * k, c.y + uy * k):
                    return
        if "totem" in slots and c.hp <= 0.6 * c.max_hp and not any(dist(c.x, c.y, e.x, e.y) < 300 for e in enemies):
            if use("totem", c.x, c.y):
                return
        if "grapple" in slots and self._wall_fx and any(
                not h["back"] and (o := self.chonks.get(h["o"])) and o.team != c.team
                and dist(h["x"], h["y"], c.x, c.y) < BOT_REACT * h["sp"] and self.sees(c, h["x"], h["y"]) for h in self.hooks):
            w = min(self._wall_fx, key=lambda w: dist(c.x, c.y, w["x"], w["y"]))
            if dist(c.x, c.y, w["x"], w["y"]) < ITEMS["grapple"]["params"]["range"] and use("grapple", w["x"], w["y"]):
                return
        if "arm" in slots and enemies:
            p = ITEMS["arm"]["params"]
            ally = next((a for a in self.chonks.values() if a.team == c.team and a is not c and a.alive
                         and a.thrown is None and a.hp >= 0.6 * a.max_hp
                         and dist(c.x, c.y, a.x, a.y) - c.r - a.r <= p["grab"]), None)
            e = min(enemies, key=lambda e: dist(c.x, c.y, e.x, e.y))
            if ally is not None and dist(c.x, c.y, e.x, e.y) <= p["throw"] and use("arm", e.x, e.y, px=ally.x, py=ally.y):
                return
        if "mines" in slots:
            lo, hi = strip(c.team)
            mx, my = self.rng.uniform(lo, hi), self.rng.uniform(c.y - 200, c.y + 200)
            reach = ITEMS["mines"]["params"]["range"] - 1  # mines land at the click (step 16): the bot aims in range
            d = dist(c.x, c.y, mx, my)
            if d > reach:
                mx, my = c.x + (mx - c.x) / d * reach, c.y + (my - c.y) / d * reach
            use("mines", clamp(mx, 0, W), clamp(my, 0, H))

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
        """A point on c's own surface (River brief: a land bot never targets water, a water bot stays in water), in c's
        lane: its place among its bank's chonks (fixed for the match, C21) picks the y band, so a team spreads over the
        strip's height instead of clumping. On its bank: the fight strip; stranded on the enemy bank: next to the river
        (where a rescue hook reaches); in the river: anywhere in the water. Never inside a Wall or the fountain."""
        team = [p for p, o in self.chonks.items() if o.team == c.team]
        lo, hi = goal_lane(team.index(c.pid), len(team))
        r = c.r
        if c.surface == c.team:
            near = strip(c.team)
        elif c.surface == RIVER:
            near = (RIVER_L + r, RIVER_R - r)
        else:
            near = (RIVER_R + r, RIVER_R + r + 60) if c.team == 0 else (RIVER_L - r - 60, RIVER_L - r)
        fx, fy, fr = FOUNTAIN
        for _ in range(6):
            x, y = self.rng.uniform(*near), self.rng.uniform(lo, hi)
            if not any(rx - r < x < rx + rw + r and ry - r < y < ry + rh + r for rx, ry, rw, rh in self._wrects) \
                    and (x - fx) ** 2 + (y - fy) ** 2 >= (fr + r + 4) ** 2:
                break
        return on_surface(c.surface, x, y, r)

    @staticmethod
    def bot_via(c, gx, gy):
        """Where a water bot heads to reach (gx, gy) round the fountain: the goal if the straight line clears the stone
        by its body, else a point beside the stone on the line's side (re-aimed every tick, so it walks round it)."""
        fx, fy, fr = FOUNTAIN
        dx, dy = gx - c.x, gy - c.y
        ll = dx * dx + dy * dy
        if ll < 1e-9:
            return gx, gy
        t = clamp(((fx - c.x) * dx + (fy - c.y) * dy) / ll, 0.0, 1.0)
        px, py = c.x + dx * t, c.y + dy * t
        clear = fr + c.r + 2
        if (px - fx) ** 2 + (py - fy) ** 2 >= clear * clear:
            return gx, gy
        nx, ny = px - fx, py - fy
        n = math.hypot(nx, ny)
        if n < 1e-6:  # dead centre: go round on the side the bot already leans to
            nx, ny, n = -dy, dx, math.sqrt(ll)
            if (c.y - fy) * ny + (c.x - fx) * nx < 0:
                nx, ny = -nx, -ny
        k = fr + c.r + 16
        return fx + nx / n * k, fy + ny / n * k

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
                     and self.sees(c, h["x"], h["y"]) for h in self.hooks)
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
        elif (ai["goal"] is None or ai["t"] <= 0 or dist(c.x, c.y, *ai["goal"]) < 30
              or ai.get("gs", c.surface) != c.surface):
            # hang around near the river, where the hooking happens: each in its own lane of the strip (goal_lane), on
            # the surface it stands on (a new one when a drag, throw or grapple moved it)
            ai["goal"], ai["gs"] = self._bot_goal(c), c.surface
            ai["t"] = self.rng.uniform(1.0, 2.5)
        if not ai["path"]:
            gx, gy = ai["goal"]
            if c.surface == RIVER:  # bots path in the water round the fountain
                gx, gy = self.bot_via(c, gx, gy)
            m = dist(c.x, c.y, gx, gy) or 1
            c.mx, c.my = (gx - c.x) / m, (gy - c.y) / m
        # owner 2026-12-11: a bot sees what a player in its seat sees (the view's fog: the one `sees`, C37) and
        # remembers the rest from when it last saw it
        def sees(x, y, r=0.0):
            return self.sees(c, x, y, r)

        # dodge a hook coming at me (only one I can see)
        dodging = False
        for h in self.hooks:
            o = self.chonks.get(h["o"])
            if (o and o.team != c.team and not h["back"] and dist(h["x"], h["y"], c.x, c.y) < BOT_REACT * h["sp"]
                    and sees(h["x"], h["y"])):
                c.mx, c.my = -h["vy"], h["vx"]
                dodging = True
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
        if enemies and c.surface == c.team and not ai["path"]:
            # Q4 reveal review: the nearest enemy I can see is out of reach: walk straight at it (the waterline stops
            # me), holding that goal a moment so the lane goal doesn't pull me back
            e = min(enemies, key=lambda e: dist(c.x, c.y, e.x, e.y))
            if dist(c.x, c.y, e.x, e.y) > c.hook_range:
                ai["goal"], ai["gs"], ai["t"] = on_surface(c.surface, e.x, e.y, c.r), c.surface, 0.6
                if not dodging:
                    gx, gy = ai["goal"]
                    m = dist(c.x, c.y, gx, gy) or 1
                    c.mx, c.my = (gx - c.x) / m, (gy - c.y) / m
        if self._bot_hook_back(c, sees):
            return
        if not dodging:
            self._bot_make_room(c, dt, sees)
        if BOT_ITEMS and any(c.inv):
            self._bot_items(c, dt, enemies, mem)
        if self._bot_second_hook(c, sees):
            return
        sn = min(self.snacks, key=lambda q: dist(c.x, c.y, q["x"], q["y"])) if self.snacks else None
        if sn and self.rng.random() < 0.3 and dist(c.x, c.y, sn["x"], sn["y"]) < c.hook_range:
            if ai.get("snk") is not sn:  # aim error: once per throw decision at this snack, never re-drawn per tick
                ai["snk"], ai["snk_e"] = sn, self.rng.uniform(-BOT_SNACK_ERR, BOT_SNACK_ERR)
            c.ax = sn["x"]
            c.ay = sn["y"] + SNACK_SPEED * dist(c.x, c.y, sn["x"], sn["y"]) / c.hook_speed + ai["snk_e"]  # lead it
            if c.cd <= 0 and self.rng.random() < 0.05:
                c.want_hook = True
                ai["snk"] = None  # the next try at it draws a new error, like a player's next throw
            return
        if not enemies:
            if self._bot_rescue(c):
                return
            # nobody in sight: look where one was last seen (heading on), and now and then throw a hook into the fog
            for key, m in mem.fresh(self.t):
                gx, gy = mem.guess(key, self.t)
                c.ax, c.ay = gx + self.rng.uniform(-45, 45), gy + self.rng.uniform(-45, 45)
                if (dist(c.x, c.y, gx, gy) < c.hook_range and c.cd <= 0 and self.bot_may_guess(c)
                        and self.rng.random() < BOT_BLIND_HOOK):
                    c.want_hook = True
                    if c.mods.get("bouncy") and self.rng.random() < BOT_BOUNCY_AIM:  # off the nearer top/bottom edge
                        c.ay = -c.ay if c.ay < H / 2 else 2 * H - c.ay
                break
            else:  # nothing remembered: a scouting throw into the fog (a hook's tip lifts it, as for a person)
                if (c.cd <= 0 and self.bot_may_guess(c) and not any(h["o"] == c.pid for h in self.hooks)
                        and self.rng.random() < BOT_SCOUT_HOOK):
                    d = self.rng.uniform(60, max(60.0, c.hook_range - 60))
                    ang = self.rng.uniform(-0.6, 0.6) + (0.0 if c.team == 0 else math.pi)
                    c.ax, c.ay = c.x + math.cos(ang) * d, clamp(c.y + math.sin(ang) * d, 0, H)
                    c.want_hook = True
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

    @staticmethod
    def bot_back_x(c):
        """e35ee13e A1: the back edge of c's fight strip, where a bot making room stops backing off."""
        lo, hi = strip(c.team)
        return lo if c.team == 0 else hi

    def bot_room_goal(self, c, v, sees):
        """e35ee13e A1: where c (dragging enemy v) walks to make room: back toward bot_back_x, and away from every
        ally it sees whose straight line to v passes within c.r + HOOK_R + BOT_ROOM_CLEAR of it. O(allies)."""
        bx = self.bot_back_x(c)
        gx = bx if (c.x - bx) * (1 if c.team == 0 else -1) > 0 else c.x
        gy = c.y
        clear = c.r + HOOK_R + BOT_ROOM_CLEAR
        for a in self.chonks.values():
            if a is c or a.team != c.team or not a.alive or not sees(a.x, a.y, a.r):
                continue
            sx, sy = v.x - a.x, v.y - a.y
            ll = sx * sx + sy * sy
            t = clamp(((c.x - a.x) * sx + (c.y - a.y) * sy) / ll, 0.0, 1.0) if ll > 1e-9 else 0.0
            px, py = a.x + sx * t, a.y + sy * t
            d = dist(c.x, c.y, px, py)
            if d >= clear or t <= 0.0 or t >= 1.0:
                continue
            if d > 1e-6:
                nx, ny = (c.x - px) / d, (c.y - py) / d
            else:  # dead on the line: step off it on the side with more room
                n = math.sqrt(ll)
                nx, ny = -sy / n, sx / n
                if (c.y + ny * clear < c.r) or (c.y + ny * clear > H - c.r):
                    nx, ny = -nx, -ny
            gx += nx * (clear - d + 20)
            gy += ny * (clear - d + 20)
        return on_surface(c.surface, gx, clamp(gy, c.r, H - c.r), c.r)

    def _bot_make_room(self, c, dt, sees):
        """A1: while c's hook drags an enemy it sees (not a mutual pair: a paired chonk can't walk), steer to
        bot_room_goal, recomputed every BOT_ROOM_EVERY s and walked straight in between (no per-tick path search)."""
        ai = c.ai
        h = next((h for h in self.hooks if h["o"] == c.pid and isinstance(h.get("cargo"), str)), None)
        v = self.chonks.get(h["cargo"]) if h is not None else None
        if v is None or v.team == c.team or h.get("pair") is not None or c.surface != c.team \
                or not sees(v.x, v.y, v.r):
            ai.pop("room", None)
            return False
        ai["room_t"] = ai.get("room_t", 0.0) - dt
        if ai.get("room") is None or ai["room_t"] <= 0:
            ai["room"], ai["room_t"] = self.bot_room_goal(c, v, sees), BOT_ROOM_EVERY
        gx, gy = ai["room"]
        m = dist(c.x, c.y, gx, gy)
        c.mx, c.my = ((gx - c.x) / m, (gy - c.y) / m) if m > 4 else (0.0, 0.0)
        ai["goal"], ai["gs"], ai["t"] = (gx, gy), c.surface, 0.5  # (the lane goal waits until the drag is home)
        return True

    def _bot_hook_back(self, c, sees):
        """e35ee13e step 7: c is dragged by an enemy it sees, its hook ready and home: BOT_HOOK_BACK a tick it throws
        at the dragger (the usual +-45 wobble), which makes a mutual pair when it lands."""
        dr = self.chonks.get(c.dragged_by) if c.dragged_by is not None else None
        if (dr is None or dr.team == c.team or not dr.alive or c.cd > 0 or any(h["o"] == c.pid for h in self.hooks)
                or self.pair_of(c) is not None or not sees(dr.x, dr.y, dr.r) or not self.bot_reaches(c, dr)
                or self.rng.random() >= BOT_HOOK_BACK):
            return False
        wob = self.rng.uniform(-45, 45)
        c.ax, c.ay = self.bot_lead(c, dr)
        c.ax, c.ay = c.ax + wob, c.ay + wob
        c.want_hook = True
        return True

    @staticmethod
    def bot_reaches(c, e):
        """c's hook can still reach e walking away from it at its seen pace: d / (1 - v / u) <= c's range (a dragger
        backing off can outrun a throw made too early: the bot waits until the drag has brought it close enough)."""
        v = e.speed if (e.mx or e.my) else 0.0
        u = c.hook_speed
        return v < u and dist(c.x, c.y, e.x, e.y) / (1 - v / u) <= c.hook_range

    @staticmethod
    def bot_lead(c, e):
        """Where c aims at e: e's spot plus its seen walk over the hook's flight (the 0.8 lead the bots use)."""
        lead = dist(c.x, c.y, e.x, e.y) / c.hook_speed
        m = math.hypot(e.mx, e.my) or 1
        return e.x + e.mx / m * e.speed * lead * 0.8, e.y + e.my / m * e.speed * lead * 0.8

    def _bot_rescue(self, c):
        """River brief: with no enemy in sight, a bot on its own bank throws a rescue hook at a teammate stuck in the
        water within its range (BOT_SAVE odds a tick); the drag ends next to the bot, on its bank."""
        if c.surface != c.team or c.cd > 0 or any(h["o"] == c.pid for h in self.hooks):
            return False
        for a in self.chonks.values():
            if (a.team == c.team and a is not c and a.alive and a.surface == RIVER and a.dragged_by is None
                    and a.thrown is None and a.grapple is None and dist(c.x, c.y, a.x, a.y) < c.hook_range):
                if self.rng.random() >= BOT_SAVE:
                    return False
                c.ax, c.ay = a.x, a.y
                c.want_hook = True
                return True
        return False

    def bot_second_targets(self, c, sees):
        """Step 7 (D4): dragged chonks c may throw a second hook at, as (victim, dragging hook, chance): an enemy in sight
        and not shielded (BOT_HEADSHOT). An ally is never a target: on an enemy's hook a second hook denies them
        (feedback c895240d), on an ally's it flies through (case 4). Only when c is off cooldown with no hook out."""
        if c.cd > 0 or any(h["o"] == c.pid for h in self.hooks):
            return []
        out = []
        for h in self.hooks:
            v = self.chonks.get(h["cargo"]) if isinstance(h["cargo"], str) else None
            o1 = self.chonks.get(h["o"])
            if v is None or o1 is None or v is c or not v.alive or dist(c.x, c.y, v.x, v.y) >= c.hook_range:
                continue
            if v.team != c.team and v.shield <= 0 and sees(v.x, v.y, v.r):
                out.append((v, h, bot_drag_chance(BOT_HEADSHOT, h.get("tdrag", BOT_DRAG_REF))))
        return out

    def drag_intercept(self, c, h):
        """Where and when c's hook meets the chonk h drags (headshot tuning brief): the smallest t > 0 with
        |P + V t - S| = u t (P victim, V drag velocity, S c, u c's hook speed), if it comes before the drag ends minus
        one tick and within c's range. Returns (x, y, t) or None."""
        v, o1 = self.chonks[h["cargo"]], self.chonks[h["o"]]
        sp = h.get("dsp") or h["sp"] * DRAG_SPEED
        pr = h.get("pair")
        if pr is not None:  # e35ee13e: a paired chonk heads along P for the meet
            self._pair_at(pr, 0)
            self._pair_at(pr, 1)
            k = 0 if v.pid == pr["a"] else 1
            j = pr["j"][k]
            tx, ty = pr["P"][j + 1] if k == 0 else pr["P"][j]
            if (tx, ty) == (v.x, v.y):
                tx, ty = o1.x, o1.y
            left = max(0.0, pr["s"][1] - pr["s"][0] - v.r - o1.r) / sum(pr["dsp"])
        else:
            # the drag runs along the chain (step 3d): its velocity heads for the next chain point, it ends at the
            # chain's end
            self.ensure_chain(h, o1)
            i = h["ri"]
            tx, ty = self.chain_point(h, i) if not h.get("st") and i < self.chain_len(h) else (o1.x, o1.y)
            d1 = self.chain_left(h, o1) if not h.get("st") else dist(h["x"], h["y"], o1.x, o1.y)
            left = max(0.0, d1 - o1.r) / sp  # the drag lands when the hook reaches the dragger's body
        dt = dist(h["x"], h["y"], tx, ty) or 1
        vx, vy = (tx - h["x"]) / dt * sp, (ty - h["y"]) / dt * sp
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
            return True
        return False

    # ---------------------------------------------------------------- vision (C37: one function for players and bots)
    # C47: per-tick events obey the fog like the view. Kill feed lines stay public but lose a hidden spot; the Flare's
    # flame is seen by both teams (enemy_sees); buys and items go to the buyer's team only.
    FX_PUBLIC_FEED = ("kill", "save", "headshot")
    FX_TEAM_ONLY = ("buy", "item")
    FX_BOTH_SEE = ("flare",)
    # every position-like key a public feed line may carry (headshot: the two hook tips x1,y1,x2,y2): all dropped in fog
    FX_POS_KEYS = frozenset(("x", "y", "x1", "y1", "x2", "y2", "dx", "dy"))

    def fx_visible(self, pid, e) -> bool:
        v = self.chonks.get(pid) if pid is not None else None
        if v is None:
            return True  # watchers see everything
        k = e.get("k")
        if k in self.FX_TEAM_ONLY:
            return e.get("tm") == v.team
        if k in self.FX_PUBLIC_FEED or k in self.FX_BOTH_SEE:
            return True
        return self._fx_seen(v, e)

    def fx_strip(self, pid, e) -> dict:
        v = self.chonks.get(pid) if pid is not None else None
        if v is None or e.get("k") not in self.FX_PUBLIC_FEED or self._fx_seen(v, e):
            return e
        return {k: val for k, val in e.items() if k not in self.FX_POS_KEYS}

    def _fx_seen(self, v, e) -> bool:
        x, y = e.get("x"), e.get("y")
        if not isinstance(x, (int, float)) or not isinstance(y, (int, float)):
            return True
        return side_of(v.team, x) != "enemy" or self.sees(v, x, y)

    def sees(self, viewer, x, y, r=0.0) -> bool:
        """What the chonk `viewer` (None = a watcher) sees (owner Q2 fog, inventory step 4): its own bank and the river
        always; the enemy bank only within FOG_ALLY_R of a teammate standing on it (water chonks reveal nothing,
        WATER_REVEALS), FOG_TIP_R of a team hook's tip (out and back) or grapple tip, or a landed Flare its team may see
        (lit), plus FOG_ALLY_R round an enemy for throw_reveal_s() after its hook left its bank (owner Q4).
        Walls don't block sight. Team-shared, so a dead viewer still sees what its team reveals. Used by view()
        and by every bot decision (_bot_act, _bot_shielded_idle, dodging, items), so bots see exactly what a player in
        that seat sees (C37). (x, y, r): a circle, seen if any of it is inside a reveal."""
        if viewer is None or not (x > RIVER_R if viewer.team == 0 else x < RIVER_L):
            return True
        for sx, sy, sr in self.reveals(viewer.team):
            if (x - sx) ** 2 + (y - sy) ** 2 <= (sr + r) ** 2:
                return True
        return bool(self._lit) and self.lit(viewer, x, y, r)

    def reveals(self, team):
        """The team's moving reveal circles (x, y, radius) on the enemy bank, gathered once per tick for both teams
        (C37/C38: O(chonks + hooks) per tick, then O(sources) per sees())."""
        if self._rev_v != self._fog_v:
            out = ([], [])
            for c in self.chonks.values():
                if c.alive and c.thrown is None and (c.x > RIVER_R if c.team == 0 else c.x < RIVER_L):
                    out[c.team].append((c.x, c.y, FOG_ALLY_R))
                if c.alive and self.t < c.shown_until:  # Q4: a thrower whose hook just left the fog, to the enemy
                    out[1 - c.team].append((c.x, c.y, FOG_ALLY_R))
                g = c.grapple
                if g is not None and ITEMS["grapple"]["params"]["reveals"]:
                    out[c.team].append((g["x"], g["y"], FOG_TIP_R))
            for h in self.hooks:
                o = self.chonks.get(h["o"])
                if o is not None:
                    out[o.team].append((h["x"], h["y"], FOG_TIP_R))
            self._rev_v, self._rev = self._fog_v, out
        return self._rev[team]

    def lit(self, viewer, x, y, r=0.0) -> bool:
        """(x, y, r) lies in a landed Flare the viewer's team may see (squared distances, O(flares): C38)."""
        p = ITEMS["flare"]["params"]
        if not viewer.alive and not p["works_while_dead"]:
            return False
        for f in self._lit:
            if (f["tm"] == viewer.team or p["enemy_sees"]) and (x - f["x"]) ** 2 + (y - f["y"]) ** 2 <= (f["r"] + r) ** 2:
                return True
        return False

    def sees_fx(self, viewer, e) -> bool:
        """Whether a placed thing shows for `viewer`: its own team's always; an enemy Flare when `enemy_sees` or in
        sight; an enemy Wall or totem like any object (sees); an enemy mine only inside a Flare it may see or within
        `seen_within` of one of its live chonks (hook tips don't reveal mines)."""
        if viewer is None or e["tm"] == viewer.team:
            return True
        k = e["k"]
        if k == "flare":
            return ITEMS["flare"]["params"]["enemy_sees"] or self.sees(viewer, e["x"], e["y"])
        if k == "wall":
            x, y, w, h = e["rect"]
            return self.sees(viewer, e["x"], e["y"], max(w, h) / 2)
        if k == "totem":
            return self.sees(viewer, e["x"], e["y"], e["r"])
        p = ITEMS["mines"]["params"]
        if self._lit and self.lit(viewer, e["x"], e["y"], e["r"]):
            return True
        lim = p["seen_within"] ** 2
        return any(c.team == viewer.team and c.alive and (c.x - e["x"]) ** 2 + (c.y - e["y"]) ** 2 <= lim
                   for c in self.chonks.values())

    def fx_on(self, viewer):
        """C36: the placed things `viewer` sees, as short int rows [kind, team, x, y, n, t_left_tenths]: n = a Flare's
        radius (0 while it flies), a Wall's hits left, a totem's body radius, a mine's 1 armed / 0 arming. A Flare in
        flight adds ox, oy (the thrower's hand, art step 5: the stick arcs from it) for its own team, or an enemy whose
        team saw the thrower at the throw (e["oseen"], C40: a reveal on that spot mid-flight never gives it away)."""
        out = []
        for e in self.effects:
            if not self.sees_fx(viewer, e):
                continue
            k = e["k"]
            n = (e["r"] if e["land"] <= 0 else 0) if k == "flare" else e["hits"] if k == "wall" else \
                e["r"] if k == "totem" else int(e["arm"] <= 0)
            row = [k, e["tm"], round(e["x"]), round(e["y"]), n, math.ceil(10 * e.get("t", 0))]
            if k == "flare" and e["land"] > 0 and "ox" in e and (
                    viewer is None or viewer.team == e["tm"] or e.get("oseen", (False, False))[viewer.team]):
                row += [round(e["ox"]), round(e["oy"])]
            out.append(row)
        return out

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
            row["dr"] = c.dragged_by  # feedback 330f12c7: the hook (by thrower id) whose tip it rides on the client
        if c.buffs:
            row["bf"] = sorted(c.buffs)
        if c.pid == pid and c.route:
            row["q"] = route.view(c.route, r1)
        if c.thrown is not None:
            row["th"] = round(c.thrown["t"], 1)
        if self.t < c.shown_until:  # owner Q4: its hook just left the fog; the enemy's client lifts its fog round it
            row["rv"] = 1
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
        # fog of war (owner Q2): your own bank and the river are always in full view, and so are your teammates; on the
        # enemy's bank you see only what your team reveals (sees). Watchers see everything.
        fog = me is not None

        def visible(x, y, r=0.0):
            return self.sees(me, x, y, r)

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
            "hooks": [self._hook_row(h, me if fog else None) for h in self.hooks if hook_seen(h)],
            # D8: every snack on the river; `snack` (the oldest) stays for clients that draw one until they read `snacks`
            "snack": self.snack and {"x": r1(self.snack["x"]), "y": r1(self.snack["y"]), "k": self.snack["kind"]},
        }
        if len(self.snacks) > 1:
            out["snacks"] = [{"x": r1(q["x"]), "y": r1(q["y"]), "k": q["kind"]} for q in self.snacks]
        fx_on = self.fx_on(me)
        if fx_on:
            out["fx_on"] = fx_on
        grapples = [[c.pid, r1(c.grapple["x"]), r1(c.grapple["y"]), c.grapple["st"][0]] for c in self.chonks.values()
                    if c.grapple is not None and (not fog or c.team == me.team or visible(c.grapple["x"], c.grapple["y"]))]
        if grapples:
            out["grapples"] = grapples
        bv, roster, board = self._blocks()
        out["bv"] = bv
        rv0, bv0 = since if isinstance(since, list) and len(since) == 2 else (None, None)
        if rv0 != bv[0]:
            # no rocks since inventory step 4 ("rocks": [] for older clients); the live Walls go out every tick in fx_on
            out.update({"w": W, "h": H, "river": [RIVER_L, RIVER_R], "rocks": [], "fountain": list(FOUNTAIN), "rules_v": RULES_V,
                        "limit": self.limit, "roster": roster})
        if bv0 != bv[1]:
            out["board"] = board
        if pid in self._want_items:
            self._want_items.discard(pid)
            out["items"], out["items_v"] = ITEM_CATALOG, ITEMS_VERSION
        if me:
            out["me"] = {"id": me.pid, "tm": me.team, "alive": me.alive, "respawn": round(max(0, me.respawn), 1),
                         "cd": round(me.cd, 1), "range": me.hook_range, "x": r1(me.x), "y": r1(me.y),
                         "gold": int(me.gold), "up": me.up, "shop": self.can_shop(me), "sf": me.surface,
                         "inv": [self._inv_row(me, s) if s else 0 for s in me.inv]}
        return out

    @staticmethod
    def _inv_row(me, s):
        """One slot of `me.inv` (C36): [item, charges, cd_tenths], Land mines also the next refill's tenths while one
        runs (step 8: the slot's refill sweep)."""
        row = [s["item"], s["n"], math.ceil(10 * max(s["cd"], me.recast.get(s["item"], 0.0)))]
        if s["item"] == "mines" and me.refills:
            row.append(math.ceil(10 * min(me.refills)))
        return row

    def _hook_row(self, h, me=None):
        """A hook in the view. `b` = its chain (step 3d, HC6-HC8) as a flat int list [x, y, ...] from the thrower's end
        to the tip's, both ends left out (the thrower is its chonk row, the tip x, y): the paid-out chain newest first,
        the throw point, then the bounces the tip hasn't come back past. Built once per hook per tick (int-rounded).
        An enemy viewer (`me`, fog on) gets only the parts it may see (HC7): the chain is cut where it enters the fog,
        and `bg` lists the hidden links of the polyline [thrower] + b + [tip] (link j joins its points j and j + 1)."""
        row = {"o": h["o"], "x": r1(h["x"]), "y": r1(h["y"]), "r": h["r"]}
        o = self.chonks.get(h["o"])
        if o is None:
            return row
        if o.mods.get("backhook"):
            row["bh"] = 1  # step 7 E: the thrower owns Backhook, its hook head is drawn with the reverse barb
        self.ensure_chain(h, o)
        c = h.get("_cv")
        if c is None or c[0] != self.ticks:
            pts = []
            for x, y in [(o.x, o.y)] + self.row_chain(h, o) + [(h["x"], h["y"])]:
                p = (round(x), round(y))
                if not pts or p != pts[-1]:
                    pts.append(p)
            if len(pts) < 2:
                pts.append(pts[0])
            walk = h.get("walk") or [(o.x, o.y)]  # (hw: as _hand, on the rounded points the client gets)
            hw = len(pts) > 2 and self._hand(h, o) and (len(walk) >= 2 or pts[0] != (round(walk[0][0]), round(walk[0][1])))
            hw = hw and o.dragged_by is None  # (a dragged thrower's row chain starts past its throw point: row_chain)
            bnc = {(round(x), round(y)) for x, y in h.get("bnc", ())}  # 3100ff6d: the bounces still on the chain
            c = h["_cv"] = (self.ticks, pts, [v for p in pts[1:-1] for v in p], {}, hw, self.rides_dragger(h, o, pts),
                            [p for p in pts[1:-1] if p in bnc], round(math.degrees(self.head_angle(h, o))))
        row["ha"] = c[7]  # feedback 94dd9664: the head's direction (deg), as thrown on this leg
        if me is not None and o.team != me.team:
            key = (me.team, me.alive)
            if key not in c[3]:
                c[3][key] = self._fog_cut(me, c[1])
            b, bg = c[3][key]
            if b:
                row["b"] = b
            if bg:
                row["bg"] = bg
        elif c[2]:
            row["b"] = c[2]
        if c[6] and (rb := row.get("b")):  # 3100ff6d: which of the row's b points are bounces (fixed points the client
            fixed = set(c[6])  # never cuts), as runs [first, count, ...] of b point indices (mostly one run: compact)
            bn = []
            for k in range(len(rb) // 2):
                if (rb[2 * k], rb[2 * k + 1]) in fixed:
                    if bn and bn[-2] + bn[-1] == k:
                        bn[-1] += 1
                    else:
                        bn += [k, 1]
            if bn:
                row["bn"] = bn
        if self.t - h.get("ir_t", -99.0) <= IRON_FLAG_S:
            row["ir"] = iron_s(h["sp"])  # 3100ff6d: the server cut a tangle: the client irons it out over this (s)
        if c[5]:
            row["ov"] = 1  # e35ee13e art review: its chain lies on its dragger's chain: the client draws the head only
        rb = row.get("b")
        # art review round 2: the chain's first point is the hand's (no SMOOTH_GAP there), not a bounce; a fog-cut row
        # (an enemy's view) too while it keeps link 0 and that point (CTO: the enemy placing the Wall sees what is cut)
        if c[4] and rb and (rb is c[2] or (not row.get("bg") or row["bg"][0] != 0) and tuple(rb[:2]) == c[1][1]):
            row["hw"] = 1
        return row

    def row_chain(self, h, o):
        """The chain a view row sends (chain_pts), except for a thrower being dragged that isn't paired: its paid-out
        points and its throw point are left out, so the row's chain runs from the thrower straight on to the bounces
        and the tip (e35ee13e art review: no doubled chain trailing behind a dragged thrower toward its throw spot).
        Drawing only: the server's chain (cuts, the return) is unchanged."""
        if o.dragged_by is None or h.get("pair") is not None or h.get("st"):
            return self.chain_pts(h)
        n, i = len(h["path"]), h["ri"]
        return list(h["path"][1:n - i]) if i < n else []

    def rides_dragger(self, h, o, pts):
        """e35ee13e art review (one clean chain): h's row chain `pts` (thrower .. tip) lies on the chain of the hook
        dragging its thrower o, so only one of them is drawn: the second half of a mutual pair (both run along P), or a
        dragged thrower's hook flying back along its dragger's chain (every point of it within ON_DRAGGER u of that
        chain). O(points of both chains), only for a dragged thrower."""
        pr = h.get("pair")
        if pr is not None:
            return h["o"] == pr["b"]
        if o.dragged_by is None or isinstance(h.get("cargo"), str):
            # feedback 330f12c7 (owner: "when you hook a player, they must be attached to the very end of the hook"):
            # a hook carrying a chonk always draws its own chain to its catch; hidden, the catch showed riding the
            # dragger's chain partway along it
            return False
        g = next((q for q in self.hooks if q.get("cargo") == o.pid), None)
        d = self.chonks.get(g["o"]) if g is not None else None
        if d is None:
            return False
        G = [(d.x, d.y)] + self.chain_pts(g) + [(g["x"], g["y"])]
        return all(min(seg_dist(px, py, *G[k], *G[k + 1]) for k in range(len(G) - 1)) <= ON_DRAGGER
                   for px, py in pts) if len(G) > 1 else False

    def _fog_cut(self, me, pts):
        """HC7: the chain polyline `pts` (thrower .. tip, int points) as `me`'s team may see it: links on its own bank
        and the river side are kept whole; a link into the enemy bank keeps only the parts inside a reveal (sees: the
        team's reveal circles and the Flares it may see), cut at their edges. Returns (b, bg) in the _hook_row form."""
        fog_x = RIVER_R if me.team == 0 else RIVER_L
        sign = 1 if me.team == 0 else -1  # in the fog when sign x (x - fog_x) > 0
        circles = list(self.reveals(me.team))
        if self._lit:
            fp = ITEMS["flare"]["params"]
            if me.alive or fp["works_while_dead"]:
                circles += [(f["x"], f["y"], f["r"]) for f in self._lit if f["tm"] == me.team or fp["enemy_sees"]]
        pieces, cur, eps = [], None, 1e-6
        head = tail = False  # the first piece starts at the thrower / the last ends at the tip
        for k, ((ax, ay), (bx, by)) in enumerate(zip(pts, pts[1:])):
            if sign * (ax - fog_x) <= 0 and sign * (bx - fog_x) <= 0:
                spans = [(0.0, 1.0)]
            else:
                spans = self._seen_spans(ax, ay, bx, by, fog_x, sign, circles)
            if cur is not None and (not spans or spans[0][0] > eps):
                pieces.append(cur)
                cur = None
            for t0, t1 in spans:
                if cur is None:
                    cur = [(ax, ay) if t0 <= eps else (round(ax + (bx - ax) * t0), round(ay + (by - ay) * t0))]
                    if k == 0 and t0 <= eps:
                        head = True
                if t1 >= 1 - eps:
                    cur.append((bx, by))
                else:
                    p = (round(ax + (bx - ax) * t1), round(ay + (by - ay) * t1))
                    if p != cur[-1]:
                        cur.append(p)
                    pieces.append(cur)
                    cur = None
        if cur is not None:
            pieces.append(cur)
            tail = True
        if head:
            pieces[0] = pieces[0][1:]
        if tail:
            pieces[-1] = pieces[-1][:-1]
        b, bg, n = [], [], 0  # n = points in b so far; b's i-th point is point i + 1 of [thrower] + b + [tip]
        for j, pc in enumerate(pieces):
            if pc and (j > 0 or not head):
                bg.append(n)  # the link into this piece is hidden
            elif not pc and (j > 0 or not head):  # a piece that was only the tip: the link into the tip is hidden
                bg.append(n)
            for x, y in pc:
                b += (x, y)
                n += 1
        if not tail and (not bg or bg[-1] != n):
            bg.append(n)
        return b, bg

    @staticmethod
    def _seen_spans(ax, ay, bx, by, fog_x, sign, circles):
        """The parts (t0, t1) of the link a -> b that are seen: its own side of the fog line, or inside a circle."""
        dx, dy = bx - ax, by - ay
        spans = []
        da, db = sign * (ax - fog_x), sign * (bx - fog_x)
        if da <= 0 or db <= 0:  # the part on the clear side of the fog line
            if da <= 0 and db <= 0:
                return [(0.0, 1.0)]
            tc = da / (da - db)
            spans.append((0.0, tc) if da <= 0 else (tc, 1.0))
        lo_x, hi_x, lo_y, hi_y = min(ax, bx), max(ax, bx), min(ay, by), max(ay, by)
        a = dx * dx + dy * dy
        for sx, sy, sr in circles:
            if sx + sr < lo_x or sx - sr > hi_x or sy + sr < lo_y or sy - sr > hi_y:
                continue
            fx, fy = ax - sx, ay - sy
            if a == 0:
                if fx * fx + fy * fy <= sr * sr:
                    return [(0.0, 1.0)]
                continue
            b = 2 * (fx * dx + fy * dy)
            c = fx * fx + fy * fy - sr * sr
            disc = b * b - 4 * a * c
            if disc <= 0:
                continue
            q = math.sqrt(disc)
            t0, t1 = max(0.0, (-b - q) / (2 * a)), min(1.0, (-b + q) / (2 * a))
            if t0 < t1:
                spans.append((t0, t1))
        spans.sort()
        merged = []
        for t0, t1 in spans:
            if merged and t0 <= merged[-1][1]:
                merged[-1] = (merged[-1][0], max(merged[-1][1], t1))
            else:
                merged.append((t0, t1))
        return merged

    def static(self):
        """Sent once per connection: the shops and every upgrade's text per level (tooltips come from the server)."""
        return {"shops": [list(r) for r in SHOPS], "price": SHOP_PRICE, "prices": [shop_price(lv) for lv in range(SHOP_MAX_LEVEL)], "max": SHOP_MAX_LEVEL,
                "stats": {s: {"label": STAT_LABELS[s], "levels": [stat_text(s, lv) for lv in range(SHOP_MAX_LEVEL + 1)]}
                          for s in SHOP_STATS},
                # inventory (C36): the item catalog's version only; the client asks for the catalog ({act: "items"})
                # when its cached copy has another version (the full text would push the join message past 8 KB)
                "slots": INV_SLOTS, "items_v": ITEMS_VERSION,
                # the round trip's inputs (chonkShopLogic.roundTrip mirrors round_trip: 2 x len / sp): the shop tooltips
                # of hook length and hook speed add it at your other level (the 21 x 21 table would push the join
                # message past 8 KB)
                "hook": {"len": HOOK_LENGTH, "sp": [round(v, 1) for v in HOOK_SPEEDS], "w": W}}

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
                    | {"items": item_list(c.items_bought), "it": [[k, c.items_bought[k]] for k in ITEMS if c.items_bought.get(k)]}
                    for c in self.chonks.values() if c.team == t]
            rows.sort(key=lambda r: -r["k"])
            teams.append({"name": "Left bank" if t == 0 else "Right bank", "won": t == won, "note": f"{self.score[t]} kills",
                          "players": rows})
        return {"teams": teams, "dense": 1,  # feedback 69ff784b: one line a player, so the card never scrolls
                "cols": [["k", "Kills"], ["d", "Deaths"], ["hs", "Headshots"], ["gold", "Gold"], ["g_team", "Team share"], ["g_comeback", "Comeback"],
                         ["g_bounty", "Bounty"], ["g_passive", "Passive"], ["spent", "Spent"]]
                + [[f"u_{s}", STAT_LABELS[s]] for s in SHOP_STATS] + [["items", "Items"]]}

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
                             "unspent": round(c.gold, 1), "levels": dict(c.up), "items_bought": dict(c.items_bought),
                             "items_used": dict(c.items_used)} for c in self.chonks.values()]}


def item_list(bought: dict) -> str:
    """The game-over screen's Items cell (step 8): what a chonk bought, in shop order, e.g. "Flare x3, Wall" ("-": none)."""
    return ", ".join(ITEMS[k]["name"] + (f" x{bought[k]}" if bought[k] > 1 else "") for k in ITEMS if bought.get(k)) or "-"


# C36: what the client shows per item (tooltip, shop cell, bar tile), sent on request and cached by version
ITEM_CATALOG = {k: {"name": v["name"], "kind": v["kind"], "price": v["price"], "charges": v["charges"], "cap": v["cap"], "cd": v["cd"],
                    "text": v["text"]} for k, v in ITEMS.items()}
ITEMS_VERSION = format(zlib.crc32(json.dumps(ITEM_CATALOG, sort_keys=True).encode()), "08x")

# C31: an item's effect is one entry here: `use(game, chonk, params, msg) -> bool` for anything cast from its slot,
# `mods(params) -> dict` for a passive permanent (cached in Chonk.mods). Adding an item = one ITEMS row + one entry.
EFFECTS = {
    "flare": {"use": Game._use_flare},
    "wall": {"use": Game._use_wall},
    "totem": {"use": Game._use_totem},
    "backhook": {"mods": dict},
    "bouncy": {"mods": dict},
    "bloodletter": {"mods": dict},
    "grapple": {"use": Game._use_grapple},
    "arm": {"use": Game._use_arm},
    "mines": {"use": Game._use_mine},
}
