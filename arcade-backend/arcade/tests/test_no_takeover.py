"""Owner's hard rule (2026-12-25): "under no circumstances, in any game, should a bot ever automatically take control of
a human's decisions." One guard over every game in the catalog: people who idle, drop out or never come keep their seat,
no bot code runs it, not one of their choices changes, and their character does nothing: it deals no damage and takes no
step of its own, also while it is being hit. Bots play only as players of their own."""
import copy
import json
import math
import random
import re

import pytest

from arcade import catalog, room as room_mod

from arcade.games import fang, fang_targets as ft, fang_vampire, siege_field

from . import test_fang_forge as fo, test_fang_town as tn, test_fang_repair as rp, test_fang_sabotage as sab, test_fang_skills as sk
from .conftest import BOT, Clock, Sock, lineup, make_room, seat

SLUGS = sorted(catalog.GAMES)
SECONDS = 20  # of play; Een 40, so everybody's 25 s turn runs out
CONTAINERS = ("players", "chonks", "gunners", "skiffs", "hunters", "p", "seats", "soldiers")  # pid -> that player's record
# what a person decides: held keys, aim, orders, triggers, picks, spending (present keys only)
CHOICES = ("mx", "my", "ax", "ay", "tx", "ty", "goal", "route", "fire", "fire2", "tap", "drop", "want", "want_hook",
           "special", "gun", "spent", "built", "acts", "bought", "items_bought", "up", "inv", "lv", "upgrades",
           "sw", "keys", "strike", "target", "prey", "retreat", "act", "nest", "called", "shots", "items_used", "item_spent",
           "grapple", "jdir", "job", "leader", "rally", "carry", "cls", "owned", "upgraded", "paid", "parts")
BOT_CODE = re.compile(r"^_?bot(_|$)|^_brain$")
ACTIONS = re.compile(r"^_?(command|act|throw|fire|shoot|launch|lob|add_shot|stab|strike|engage|use|buy|sell|build|place|"
                     r"pay|beam|play|color|een|catch|draw_cmd|upgrade|jump|swap|select|drop_flag|boost|eat|order_mend|"
                      r"start_sabotage|claw|free_act|give_by_hand|unhand|order_forge|unsmith|forge_act|"
                     r"choose|plan_act|order_plan|vote|propose|switch_plan|target_act|set_target)(_|$)")
HELD = {  # what the one who drops out was holding or had ordered when the line went dead
    "bounty-hunters": [{"mx": 0, "my": 0, "gx": 800, "gy": 60, "ax": 800, "ay": 500}],
    "chonk-sticks": [{"mx": 0, "my": 0, "gx": 300, "gy": 80, "ax": 800, "ay": 300}],
    "capture-the-flag": [{"mx": 0, "my": 0, "go": [900, 500], "ax": 900, "ay": 500, "fire": True}],
    "skimmer-skirmish": [{"mx": 1, "my": 0, "ax": 900, "ay": 500, "fire": True, "fire2": True}],
    "nexin-nebula": [{"mx": 0, "my": 0}, {"mx": 1, "my": 0, "aim": 0.5, "fire": True}],
    "nexin-tanks": [{"n": 0, "k": [17, 17, 17]}],
    "nexin-siege": [{"n": 0, "k": [17] * 15, "a": [0.5] * 15}],
    "of-fire-and-fang": [{"t": "move", "dx": 1, "dy": 0}],
    "ice-shenanigans": [{"kx": 1, "ky": 0}],
    "polar-pickup": [{"kx": 1, "ky": 0}],
    "sugar-rush": [{"kx": 1, "ky": 0}],
}
MOVING = ("mx", "my", "kx", "ky", "tx", "ty", "goal", "route", "fire", "fire2", "tap", "drop", "want", "want_hook", "target")


def table(slug, swap=False):
    """A idles, B never comes, C drops out; bots beside them wherever the game has bots. `swap`: the teams change sides."""
    lobby = catalog.GAMES[slug].lobby
    if swap:
        return lineup(["b", BOT, BOT], ["a", "c", BOT])
    if slug == "skimmer-skirmish" or len(lobby["teams"]) == 2:
        return lineup(["a", "c", BOT], ["b", BOT, BOT])
    return lineup(["a", "b", "c"] + ([] if lobby["bots"] == "none" else [BOT]))


def record(g, pid):
    if hasattr(g, "by_pid"):  # Of Fire and Fang: the hero or vampire itself
        return vars(g.units[g.by_pid[pid]])
    if hasattr(g, "ship_of"):  # Nexin Nebula: their ship, or what is kept of it once they left the match
        s = g.ship_of(pid)
        return vars(s) if s else g.saved[pid]
    if pid in getattr(g, "saved", ()):  # Nexin Siege: who is gone took their soldier with them
        return vars(g.saved[pid])
    r = next(getattr(g, c) for c in CONTAINERS if isinstance(getattr(g, c, None), dict))[pid]
    return r if isinstance(r, dict) else vars(r)


def spot(g, pid):
    """Where a person's character is (None: the game has none)."""
    r = record(g, pid)
    if "tank" in r:  # Nexin Tanks: in their tank, or on foot in the holding cell
        return tuple((r["tank"] or r["foot"])[:2])
    return (r["x"], r["y"]) if "x" in r else None


def pushed(g, pid):
    """Something outside moves this character: a knockback, a hook's drag, or a death and respawn."""
    r = record(g, pid)
    if hasattr(g, "ship_of"):  # it coasts after they let go, and leaves with them; a docked one never moves
        return r.get("state") != "docked"
    knock = bool(hasattr(g, "gunners") and (r["kx"] or r["ky"] or r["air"]))
    return knock or bool(r.get("dragged_by")) or r.get("alive") is False or bool(r.get("pen"))


def choices(g, pid):
    r = record(g, pid)
    return copy.deepcopy({k: r[k] for k in CHOICES if k in r})


def spy_on_bots(g, people):
    """Every bot method of the game: (name, pid) for each call made for a person's seat."""
    caught = []

    def wrap(name, fn):
        def call(*args, **kw):
            who = args[0] if args else None
            pid = who if isinstance(who, str) else getattr(who, "pid", None)
            if pid in people:
                caught.append((name, pid))
            return fn(*args, **kw)
        return call
    for name in dir(type(g)):
        if BOT_CODE.match(name) and callable(getattr(g, name)):
            setattr(g, name, wrap(name, getattr(g, name)))
    return caught


def spy_on_damage(g, people):
    """Every blow landed in a person's name, by their own character (Fang's creatures, Castle's towers and Bling's
    grunts are units of their own): (attacker pid, victim)."""
    dealt = []

    def watch(name, by_i, who_i):
        real = getattr(g, name, None)
        if real is None:
            return

        def call(*args, **kw):
            by = args[by_i] if len(args) > by_i else None
            pid = getattr(by, "pid", None)
            if pid in people and by is not args[who_i] and (not hasattr(g, "by_pid") or g.by_pid.get(pid) == by.uid):
                dealt.append((pid, getattr(args[who_i], "pid", None)))
            return real(*args, **kw)
        setattr(g, name, call)
    watch("damage", 2, 0)  # Capture the Flag, Skimmer
    watch("_damage", 0, 1)  # Chonk Sticks (Bling's hits come from grunts, which have no pid)
    watch("_hit", 0, 1)  # Bounty Hunters
    watch("_hurt", 4, 0)  # Nexin Nebula
    watch("hurt", 2, 0)  # Of Fire and Fang
    return dealt


def spy_on_actions(g, people):
    """Every action started in a person's name, landed or not: a throw, shot, strike, item, purchase, build, card or
    order. Two ways: the game's action methods called for them, and anything new on the field that they own."""
    begun = []

    def wrap(name, fn):
        def call(*args, **kw):
            who = args[0] if args else None
            pid = who if isinstance(who, str) else getattr(who, "pid", None)
            # a person's enchanted creatures are left out until the owner has decided about the day-hunting wolf
            if pid in people and (isinstance(who, str) or not hasattr(g, "by_pid") or g.by_pid[pid] == who.uid):
                begun.append((name, pid))
            return fn(*args, **kw)
        return call
    for name in dir(type(g)):
        if name == "_strike" and hasattr(g, "skiffs"):
            continue  # Skimmer's names the ship that was hit first
        if name in ("_shoot", "_pay") and hasattr(g, "ship_of"):
            continue  # Nexin Nebula: every ship's guns each tick (`_fire`, `_beam` shoot), and income
        if ACTIONS.match(name) and callable(getattr(g, name)):
            setattr(g, name, wrap(name, getattr(g, name)))
    known = {}

    def look():
        for field, box in list(vars(g).items()):
            if field.startswith("_") or field in ("fx", "units") or not isinstance(box, (list, dict)):
                continue  # `units`: what a person's buildings and Garage turn out by themselves, by design
            for e in (box.values() if isinstance(box, dict) else box):
                pid = (e.get("o") or e.get("owner")) if isinstance(e, dict) else getattr(e, "owner", None)
                if isinstance(pid, str) and pid in people and id(e) not in known:
                    known[id(e)] = e  # (held, so its id is never used again)
                    begun.append((field, pid))
    look()
    return begun, look


def provoke(g, p):
    """A bot's blow on person p's character, for real, wherever p is. Kept alive, so it could answer."""
    foe = next((b for b in sorted(g.bots) if b != p), None)
    if foe is None:
        return
    if hasattr(g, "by_pid"):
        me = g.units[g.by_pid[p]]
        by = next((u for u in g.units.values() if u.pid in g.bots and u.side != me.side and u.alive), None)
        if me.alive and by is not None:
            by.x, by.y = me.x + 1.0, me.y
            me.hp = me.max
            g.hurt(me, 1.0, by)
        return
    if hasattr(g, "ship_of"):
        me = g.ship_of(p)
        by = me and next(s for s in g.ships if s.bot and s.team != me.team)
        if me and me.state != "dead":
            me.hull = me.hull_max
            g._hurt(me, 1.0, "light", by.team, by)
        return
    if hasattr(g, "soldiers"):  # Nexin Siege: a real shot
        me = g.soldiers.get(p)
        if me and me.alive:
            me.hp = 100
            g.field._hurt(me, siege_field.Shot(0, me.x - 1, me.y, 0.0, me.w, g.soldiers[foe].team, g.soldiers[foe]))
        return
    pool = next((getattr(g, c) for c in ("chonks", "gunners", "skiffs", "hunters") if hasattr(g, c)), None)
    if pool is None:
        return  # no character of their own that can be hit
    me = pool[p]
    foes = [pool[b] for b in g.bots if getattr(pool[b], "team", b) != getattr(me, "team", p) and pool[b].alive]
    if not me.alive or not foes:
        return
    me.hp, me.shield = max(me.hp, 60.0), 0.0
    if hasattr(g, "chonks"):
        g._damage(foes[0], me, 1.0)
    elif hasattr(g, "hunters"):
        me.hp = 1e6
        g._hit(foes[0], me)
    else:
        g.damage(me, 1.0, foes[0], "musket" if hasattr(g, "gunners") else "bolt")


@pytest.mark.asyncio
@pytest.mark.parametrize("slug,swap", [(s, False) for s in SLUGS] +
                         [(s, True) for s in SLUGS if len(catalog.GAMES[s].lobby["teams"]) == 2])
async def test_nobody_ever_plays_for_a_person(slug, swap):
    clock = Clock()
    r = make_room(slug, {"soldiers": 6} if slug == "nexin-siege" else {}, table(slug, swap), clock=clock, seed=5)
    await r.connect(Sock(), seat("a"))
    c = Sock()
    await r.connect(c, seat("c"))
    clock.t += room_mod.STARTING_SECONDS
    r.housekeep()
    g = r.game
    assert r.phase == "playing"
    people = {r.ords[w]: w for w in "abc"}
    nebula = slug in ("nexin-nebula", "nexin-siege")
    if slug == "nexin-siege":  # as Nebula, but the seat of who never came stays theirs, empty
        assert r.ords["b"] in g.saved and r.ords["b"] not in g.soldiers
        people.pop(r.ords["b"])
    elif nebula:  # no roster: who never came has no seat, and who is gone for good leaves it to a bot of its own
        assert g.names.keys() == {r.ords[w] for w in "ac"}
        people.pop(r.ords["b"])
        g.opened = True
    if slug == "nexin-tanks":  # everybody arrives in the main menu: put them in tanks of cities of their own
        for i, w in enumerate(sorted(people)):
            g.command(w, {"act": "start", "site": i})
    n_bots = len(g.bots)
    assert people.keys() <= g.names.keys() and not people.keys() & g.bots
    assert n_bots or catalog.GAMES[slug].lobby["bots"] == "none"
    caught, dealt = spy_on_bots(g, people), spy_on_damage(g, people)
    dt = 1 / g.TICK
    for _ in range(g.TICK // 2):
        r.tick(dt)
        for m in HELD.get(slug, []):
            await r.command(c, {"type": "input", **m})
    gone = r.ords["c"]
    begun, look = spy_on_actions(g, people)
    caught.clear()  # (a right-click walk of their own uses the shared path steering while they are here)
    await r.disconnect(c)
    left = record(g, gone)
    held = {k: left[k] for k in MOVING if left.get(k) and not (slug == "capture-the-flag" and k in ("kx", "ky"))}
    assert held == {}  # let go of everything (Capture the Flag's kx, ky are a knockback, not keys)
    before = {p: choices(g, p) for p in people}
    begun.clear()
    fx = []
    for i in range((40 if slug == "een" else SECONDS) * g.TICK):
        if i == 3 * g.TICK:
            dealt.clear()  # whatever C had in the air when the line went dead has landed
        spots = {p: (spot(g, p), pushed(g, p)) for p in people}  # before the blow: no sidestep from it either
        if i >= 3 * g.TICK and i % g.TICK == 0:
            for p in people:
                provoke(g, p)
        r.tick(dt)
        for p in people:
            was, push = spots[p]
            assert spot(g, p) == was or push or pushed(g, p) or i < 3 * g.TICK, (slug, people[p], was, spot(g, p))
        look()
        assert begun == [], (slug, [(what, people[p]) for what, p in begun])
        fx += g.fx
        g.fx = []
        assert not people.keys() & g.bots
        for p in people:
            now = choices(g, p)
            if nebula and p == gone and hasattr(g, "ship_of") and g.ship_of(p) is None:
                now = {k: v for k, v in now.items() if k in before[p]}
                assert now == {k: before[p][k] for k in now} and now, now
                continue
            assert now == before[p], (slug, people[p], {k: (before[p][k], now[k]) for k in now if now[k] != before[p][k]})
        if r.phase == "ended":
            break
    assert caught == [] and dealt == []
    assert len(g.bots) == n_bots + nebula  # no substitute was invented either
    if slug == "een":  # no card, colour, call or catch in a person's name
        assert not [e for e in fx if e["k"] in ("play", "color", "een") and e["who"] in people]
        assert not [e for e in fx if e["k"] == "caught" and e["by"] in people]
    # ... and it is theirs again at once, with nothing left over to undo
    kept = choices(g, gone)
    assert await r.connect(Sock(), seat("c")) == "player"
    assert g.connected[gone] is True and {k: v for k, v in choices(g, gone).items() if k in kept} == kept


def test_the_guard_covers_every_game():
    assert set(SLUGS) == set(catalog.GAMES)


@pytest.mark.parametrize("here", [True, False], ids=["idle", "away"])
@pytest.mark.parametrize("when", ["asleep", "day", "night"])
@pytest.mark.parametrize("side", [fang.HUMANS, fang.VAMPIRES])
def test_a_persons_fang_character_never_answers_a_blow(side, when, here):
    """The sleeping vampire that fought back by itself (cto, 2026-12-25): hit twice a second by an enemy at arm's
    length for 10 s, a person's hero or vampire stands where it is and strikes nobody."""
    g = fang.Game({}, random.Random(3))
    g.seat("me", "Me", side)
    g.seat("foe", "Foe", fang.VAMPIRES if side == fang.HUMANS else fang.HUMANS)
    g.begin()
    me, foe = (g.units[g.by_pid[p]] for p in ("me", "foe"))
    for u in [u for u in g.units.values() if u not in (me, foe)]:
        g.units.pop(u.uid)
    day = g.static()["day_s"]
    g.t = day + 10 if when == "night" else day / 2
    g.shaded = lambda *a, **k: True
    if side == fang.VAMPIRES:
        me.x, me.y = me.nest[:2] if when == "asleep" else g._walkable(me.nest[0] + 12, me.nest[1])
    g.step(0.05)
    if when == "asleep" and side == fang.VAMPIRES:
        assert me.state == fang_vampire.SLEEPING
    g.set_connected("me", here)
    dealt = spy_on_damage(g, {"me"})
    x, y = me.x, me.y
    for i in range(200):
        foe.x, foe.y, foe.hp, me.hp = me.x + 1.2, me.y, foe.max, me.max
        if i % 10 == 0:
            g.hurt(me, 2.0, foe)
        g.step(0.05)
        assert me.alive and me.target is None and me.act is None and math.dist((me.x, me.y), (x, y)) < 0.01, i
    assert dealt == []


# ---------------------------------------------------------- Of Fire and Fang: repairs and sabotage (RP steps 10 to 13)
def leave(g, pid, here):
    if not here:
        g.set_connected(pid, False)


@pytest.mark.parametrize("here", [True, False], ids=["idle", "away"])
@pytest.mark.parametrize("night", [False, True], ids=["day", "night"])
def test_nobody_orders_a_repair_for_a_person(night, here):
    """A village with a person in it and two bot teammates, a broken gate, a fallen brazier and three hurt walls that all
    of them know: for 60 s nobody gets the Repair order and nothing is mended. That order is the person's to give."""
    g = rp.game(bots=2)
    hurt = [rp.build(g, hp=0.4, i=i) for i in range(3)]
    broken = [rp.build(g, "gate", broken=True), rp.build(g, "brazier", broken=True)]
    g.res.update(wood=999, stone=999)
    if night:
        rp.clock(g, rp.FALL + 30)
    leave(g, "h0", here)
    begun, _ = spy_on_actions(g, {"h0"})
    orders, real = [], g.order_mend
    g.order_mend = lambda *a, **k: (orders.append(a), real(*a, **k))[1]
    g.vampire_bot = lambda u: None
    for _ in range(60 * g.TICK):
        g.step(rp.DT)
        g._side_sees_buildings(rp.H, only=[b for b in hurt + broken if b.bid in g.buildings], force=True)
    assert g.mend_list and not g.bot_village()
    assert orders == [] and begun == [] and not g.menders
    assert not any(u.mend or u.job and u.job[0] == "repair" for u in rp.workers(g))
    assert all(b.hp <= 0.4 * b.max for b in hurt) and all(b.broken for b in broken)


def test_a_repair_order_a_person_gave_carries_on_while_they_are_away():
    """As any order to villagers: those it was given to go on with it, nobody is added, no bot takes them off it."""
    g = rp.game(bots=2)
    for i in range(3):
        rp.build(g, hp=0.4, i=i)
    g.res.update(wood=999, stone=999)
    vs = rp.workers(g)[:2]
    rp.order(g, vs)
    g.set_connected("h0", False)
    was = len(g.mend_list)
    begun, _ = spy_on_actions(g, {"h0"})
    for _ in range(60 * g.TICK):
        g.step(rp.DT)
        g._side_sees_buildings(rp.H, only=list(g.buildings.values()), force=True)
        assert g.menders <= {v.uid for v in vs}
    assert all(v.mend and v.mend_by == "h0" for v in vs if v.alive) and len(g.mend_list) < was and begun == []


@pytest.mark.parametrize("here", [True, False], ids=["idle", "away"])
@pytest.mark.parametrize("kind", ["gate", "brazier"])
def test_a_persons_vampire_never_starts_a_sabotage(kind, here):
    """At night, right at a whole gate or brazier, also while it is struck."""
    g, b, u = sab.night_with(kind, vampires=1)
    assert g.sabotage_no(u, b.bid) is None  # it could
    leave(g, "v0", here)
    begun, _ = spy_on_actions(g, {"v0"})
    hero, at = g.units[g.by_pid["h0"]], (u.x, u.y)
    for i in range(20 * g.TICK):
        u.hp = u.max
        if i % g.TICK == 0:
            g.hurt(u, 1.0, hero)
        g.step(sab.DT)
        assert u.act is None and u.target is None and (u.x, u.y) == at
    assert begun == [] and not b.broken and g.sab_log == []


@pytest.mark.parametrize("hit", [False, True])
def test_a_channel_a_person_started_ends_and_no_other_begins_while_they_are_away(hit):
    """Like a feed: the one act they gave runs its course, or a blow ends it. Nothing starts over or goes on to the next."""
    g, b, u = sab.night_with("gate")
    sab.act(g, b)
    assert u.act[0] == "sabotage"
    g.set_connected("v0", False)
    assert u.act is not None
    begun, _ = spy_on_actions(g, {"v0"})
    if hit:
        g.hurt(u, 1.0, g.units[g.by_pid["h0"]])
        assert u.act is None
    for _ in range(10 * g.TICK):
        u.hp = u.max
        g.step(sab.DT)
    assert b.broken is not hit and u.act is None and begun == [] and len(g.sab_log) == (not hit)


def test_a_persons_sabotage_is_theirs_and_never_on_the_bots_count():
    g, b, u = sab.night_with("gate")
    assert g.sab_nights == {}
    sab.act(g, b)
    for _ in range(round(3.2 / sab.DT)):
        g.step(sab.DT)
    assert b.broken and g.sab_log[0][1] == u.uid and g.sab_tonight()["done"] == 0  # a person's isn't on the bots' count


# ------------------------------------------------------------ Of Fire and Fang: the forge (VS step 18)
@pytest.mark.parametrize("here", [True, False], ids=["idle", "away"])
@pytest.mark.parametrize("night", [False, True], ids=["day", "night"])
def test_nobody_builds_staffs_or_chooses_at_a_forge_for_a_person(night, here):
    """A person's village with two bot teammates and a forge nobody works, on Hard after a beast alarm: for 60 s it gets no
    smith, its choice stays, nothing is made, and no second one is built."""
    g = rp.game(bots=2, vampires=3, skill="hard")
    b = fo.forge(g)
    fo.choose(g, "axe")
    g.beast_alarm = True
    g.res.update(wood=999, stone=999)
    if night:
        rp.clock(g, rp.FALL + 30)
    else:
        rp.clock(g, 540 + 60)
    leave(g, "h0", here)
    begun, _ = spy_on_actions(g, {"h0"})
    g.vampire_bot = lambda u: None
    for _ in range(60 * g.TICK):
        g.step(rp.DT)
    assert g.smithies[b.bid].smith == 0 and g.forge_make == "axe" and sum(g.rack.values()) == 0 and begun == []
    assert not any(u.forge or u.job and u.job[0] == "forge" for u in rp.workers(g))
    assert sum(o.kind == "forge" for o in g.buildings.values()) == 1


def test_the_smith_a_person_named_stays_theirs_while_they_are_away():
    """Also while it rests: it works on, no bot replaces it, moves it or takes it to build; when it falls nobody follows."""
    g = rp.game(bots=2, vampires=3)
    b = fo.forge(g)
    v = fo.smith(g, b)
    g.res.update(wood=999, stone=999)
    g.set_connected("h0", False)
    begun, _ = spy_on_actions(g, {"h0"})
    g.vampire_bot = lambda u: None
    rested = 0
    for _ in range(60 * g.TICK):
        g.step(rp.DT)
        assert v.forge == b.bid and v.by_hand and g.smithies[b.bid].smith == v.uid
        rested += v.job[0] != "forge"
    assert g.rack["bow"] >= g.forge_cap() and rested and begun == []
    g.kill(v.uid)
    for _ in range(20 * g.TICK):
        g.step(rp.DT)
    assert g.smithies[b.bid].smith == 0


# ------------------------------------------------------------ Of Fire and Fang: the town plan (TP step 26, TP-R19)
@pytest.mark.parametrize("here", [True, False], ids=["idle", "away"])
def test_nobody_votes_on_the_town_plan_for_a_person(here):
    """A person with two Hard bot teammates and the vote of the start open: nobody picks for them, no bot picks or proposes,
    and with no vote at all it is the random default that comes, not a bot's wish."""
    g = rp.game(bots=2, vampires=3, skill="hard")
    leave(g, "h0", here)
    acts, _ = spy_on_actions(g, set(g.by_pid))
    g.vampire_bot = lambda u: None
    r, stood = g.town_round, set(g.buildings)
    g.res.update(wood=9999, stone=9999)
    while g.town_round is not None:
        assert g.town_round is r and r.picks == {} and g.town_plan == -1 and g.t < 31
        assert set(g.buildings) == stood  # no bot's site before the vote is over
        g.step(rp.DT)
    for _ in range(30 * g.TICK):
        g.step(rp.DT)
        assert g.town_plan == g.town_default and g.town_round is None and g.town_rounds == 1
    assert not [a for a in acts if a[0].lstrip("_").startswith(("plan_act", "vote", "propose"))]


@pytest.mark.parametrize("here", [True, False], ids=["idle", "away"])
@pytest.mark.parametrize("night", [False, True], ids=["day", "night"])
def test_no_bot_changes_a_persons_town_plan(night, here):
    """Their plan has gone off the offer and a dawn passes: it stays, no vote opens, nothing is proposed."""
    g = rp.game(bots=2, vampires=3, skill="hard")
    tn.decide(g, tn.T.FIRELIGHT)
    ver = g.town_ver
    leave(g, "h0", here)
    rp.clock(g, rp.FALL + 30 if night else 540 + 30)
    g.res["wood"] = 0
    acts, _ = spy_on_actions(g, set(g.by_pid))
    g.vampire_bot = lambda u: None
    g.town_dawn()
    assert tn.T.FIRELIGHT in g._town_scarce and (tn.T.FIRELIGHT, tn.T.OK) in g.town_offer
    for _ in range(60 * g.TICK):
        g.step(rp.DT)
    assert g.town_plan == tn.T.FIRELIGHT and g.town_ver == ver and g.town_round is None and g.town_rounds == 1
    assert not [a for a in acts if a[0].lstrip("_").startswith(("plan_act", "vote", "propose"))]


@pytest.mark.parametrize("here", [True, False], ids=["idle", "away"])
@pytest.mark.parametrize("night", [False, True], ids=["day", "night"])
def test_nobody_orders_the_plan_built_for_a_person(night, here):
    """TP-R19, 3 and 4: a plan in force, a hurt wall and stock for everything, a person and three Hard bots: for 60 s nobody
    gets the "Build the plan" order, and nobody mends, makes stone, builds a forge, tears down or cancels anything."""
    g = rp.game(bots=3, vampires=3, skill="hard")
    tn.decide(g, tn.T.STONE_RING)
    wall = rp.build(g, hp=0.4)
    rp.clock(g, rp.FALL + 30 if night else 60)
    g.day = 4  # stone is on the bots' list from day 3
    g.res.update(wood=9999, stone=9999)
    leave(g, "h0", here)
    acts, _ = spy_on_actions(g, set(g.by_pid))
    orders = []
    for name in ("order_plan", "order_mend", "order_forge", "cancel_site", "_tear_step"):
        real = getattr(g, name)
        setattr(g, name, lambda *a, _n=name, _r=real, **k: (orders.append(_n), _r(*a, **k))[1])
    g.vampire_bot = lambda u: None
    for _ in range(60 * g.TICK):
        g.step(rp.DT)
        g._side_sees_buildings(rp.H, only=[b for b in (wall,) if b.bid in g.buildings], force=True)
    assert g.town_plan == tn.T.STONE_RING and not g.bot_village() and not [a for a in acts if a[1] == "h0"]
    assert orders == [] and not g.planners and not g.plan_sites and g.plan_calcs == 0
    assert not any(u.plan or u.job and u.job[0] in ("plan", "repair", "forge", "teardown") for u in rp.workers(g))
    assert not any(b.kind == "forge" for b in g.buildings.values()) and wall.hp <= 0.4 * wall.max


@pytest.mark.parametrize("here", [True, False], ids=["idle", "away"])
def test_the_plan_order_a_person_gave_goes_on_with_exactly_those_villagers(here):
    """TP-R19, 3 and 7: they build on, nobody joins or is taken off, and what the person took down stays down."""
    g = rp.game(bots=3, vampires=3, skill="hard")
    tn.decide(g, tn.T.STONE_RING)
    rp.clock(g, 60)
    g.res.update(wood=9999, stone=9999)
    first = tn.P.ident(g.town_lays[0]["pieces"][0])
    g.town_out.add(first)
    g.town_ver += 1
    vs = rp.workers(g)[:2]
    hero = g.units[g.by_pid["h0"]]
    hero.x, hero.y = vs[0].x, vs[0].y
    g.command("h0", {"t": "cmd", "c": "plan", "v": [v.uid for v in vs]})
    leave(g, "h0", here)
    begun, _ = spy_on_actions(g, {"h0"})
    g.vampire_bot = lambda u: None
    for _ in range(60 * g.TICK):
        g.step(rp.DT)
        assert g.planners <= {v.uid for v in vs}
    assert all(v.plan and v.mend_by == "h0" and v.by_hand for v in vs if v.alive) and begun == []
    up = {tn.P.ident(p) for p in g.town_lays[0]["pieces"]} & {g._plan_ident(b.row()) for b in g.buildings.values()
                                                             if b.owner == "h0"}
    assert len(up) >= 3 and first not in {g._plan_ident(b.row()) for b in g.buildings.values()}


def bots_beside(skill="hard", night=False, here=True, plan=tn.T.STONE_RING, stock=9999, bots=3):
    """A person with three bot teammates, plan in force: (game, the buildings that stand)."""
    g = rp.game(bots=bots, vampires=3, skill=skill)
    tn.decide(g, plan)
    rp.clock(g, rp.FALL + 30 if night else 60)
    g.day = 4  # past every day a bot waits for: forge from 2, stone from 3
    g.res.update(wood=stock, stone=stock)
    leave(g, "h0", here)
    g.vampire_bot = lambda u: None
    return g, set(g.buildings)


def new_sites(g, was):
    return [b for b in g.buildings.values() if b.bid not in was]


@pytest.mark.parametrize("skill", ["easy", "normal", "hard"])
@pytest.mark.parametrize("plan", range(3))
@pytest.mark.parametrize("here", [True, False], ids=["idle", "away"])
@pytest.mark.parametrize("night", [False, True], ids=["day", "night"])
def test_all_a_bot_builds_beside_a_person_is_a_wooden_piece_of_their_plan(night, here, plan, skill):
    """TP-R19, 4, 5 and 8: with stock for everything, on day 4. Its own sites, two at a time at most (item 12; Easy one),
    all bots' together within the village's cap, with an unmarked villager; and by day there is something to look at."""
    g, was = bots_beside(skill, night, here, plan)
    lay = g.town_lays[plan]
    share = {tn.P.ident(p) for p in (lay["pieces"] if skill != "easy" else [lay["inner"][0], tn.P.BELL_PIECE]) if p[0] != "forge"}
    begun, _ = spy_on_actions(g, {"h0"})
    for _ in range(60 * g.TICK):
        g.step(rp.DT)
        own = [b.owner for b in new_sites(g, was) if not b.done]
        assert len(own) <= max(3, g._hand_cap()) and all(own.count(p) <= (1 if skill == "easy" else 2) for p in own)
        assert not any(u.by_hand for u in rp.workers(g) if u.leader is not None)
    new = new_sites(g, was)
    assert {b.owner for b in new} <= g.bots and {g._plan_ident(b.row()) for b in new} <= share
    assert not any(b.stone or b.kind == "forge" for b in g.buildings.values()) and not g._upgrading and begun == []
    assert bool(new) != night and was <= set(g.buildings)
    if not night:
        assert len(new) == 2 if skill == "easy" else len(new) > 3


@pytest.mark.parametrize("here", [True, False], ids=["idle", "away"])
def test_bots_never_finish_a_persons_town_beyond_wood(here):
    """The whole wood tier stands, a bot's own walls among it: no stone, no forge, no lost starter light, nothing at all."""
    g, _ = bots_beside(here=here)
    bot = next(p for p in g.bots if g._side_of(p) == fang.HUMANS)
    for p in g.town_lays[0]["pieces"]:
        if p[0] != "forge":
            assert g.place_building(p[0], *tn.P.spot(g, p), f=p[3], done=True, owner=bot) is not None
    lost = next(b for b in g.buildings.values() if b.kind == "torch" and b.owner is None and not g.is_hearth(b))
    g.destroy_building(lost.bid)
    g._side_sees_buildings(rp.H, force=True)
    was = set(g.buildings)
    for _ in range(60 * g.TICK):
        g.step(rp.DT)
    assert set(g.buildings) == was and not any(b.stone for b in g.buildings.values()) and not g._upgrading


@pytest.mark.parametrize("here", [True, False], ids=["idle", "away"])
@pytest.mark.parametrize("kind", ["gate", "tower", "brazier"])
def test_a_bot_leaves_the_person_the_price_of_a_tower(kind, here):
    """TP-R19, 6: the reserve + 40 wood + 10 stone + the price - 1 of either good: nothing is built; at the price, one piece."""
    from arcade.games.fang_village import BURN, COST
    for short in ("wood", "stone", None):
        g, _ = bots_beside(here=here, plan=tn.T.FIRELIGHT, bots=1)
        g.day = 1
        g.wall_first = lambda: False  # the plan's own order, not yet every hand to the wall (item 12)
        while (it := g.plan_next(None))[1] != kind:
            g.place_building(*it[1:4], f=it[5], done=True)
        wood, stone = g.plan_reserve()
        keep = {"wood": max(25, wood + BURN.get(kind, 0)) + 40, "stone": max(5, stone) + 10}
        full = {k: n + COST[kind].get(k, 0) for k, n in keep.items()}
        if short:
            if not COST[kind].get(short):
                continue
            full[short] -= 1
        was = set(g.buildings)
        x, y = g.storehouses()[0].door
        for u in g.units.values():  # nobody stands on the piece's spot
            if u.side == rp.H:
                u.x, u.y = g._walkable(x, y)
                u.job, u.carry = ("hold", u.x, u.y) if u.pid is None else None, None
        g._gather = lambda *a: None  # nobody brings anything in
        g.bot_arm = lambda u: None
        for _ in range(60 * g.TICK):
            g.res.update(full if set(g.buildings) == was else {})
            g.step(rp.DT)
            assert all(g.res[k] >= n for k, n in keep.items()), (short, g.res)
        new = new_sites(g, was)
        assert [b.kind for b in new] == ([] if short else [kind]), short


@pytest.mark.parametrize("here", [True, False], ids=["idle", "away"])
def test_bots_neither_put_back_what_the_person_removed_nor_touch_their_site(here):
    """TP-R19, 7."""
    g, _ = bots_beside(here=here)
    first, second, third = g.town_lays[0]["pieces"][:3]
    x, y = tn.P.spot(g, first)
    mine = g.place_building(second[0], *tn.P.spot(g, second), f=second[3], owner="h0")
    bots_ = g.place_building(first[0], x, y, f=first[3], done=True, owner=next(iter(g.bots)))
    g._person_removed(bots_)
    g.destroy_building(bots_.bid)
    g._side_sees_buildings(rp.H, force=True)
    for _ in range(60 * g.TICK):
        g.step(rp.DT)
    stand = {g._plan_ident(b.row()): b for b in g.buildings.values()}
    assert tn.P.ident(first) not in stand and tn.P.ident(third) in stand
    assert g.buildings.get(mine.bid) is mine and mine.owner == "h0" and mine.work == 0 and not mine.done


@pytest.mark.parametrize("here", [True, False], ids=["idle", "away"])
def test_no_bot_starts_a_site_while_a_vote_is_open(here):
    """Somebody else proposed; what a bot had begun it finishes."""
    g, was = bots_beside(here=here)
    for _ in range(20 * g.TICK):
        g.step(rp.DT)
    assert new_sites(g, was)
    g._town_open(1, 1)
    was = set(g.buildings)
    for _ in range(29 * g.TICK):
        g.step(rp.DT)
    assert g.town_round is not None and set(g.buildings) == was


def test_a_village_whose_persons_all_left_is_no_all_bot_village():
    """The bots go on inside the same limits, and at a dawn with their plan off the offer it stays."""
    g, was = bots_beside(here=False, plan=tn.T.FIRELIGHT)
    assert not g.bot_village() and g.bot_keep()["wood"] >= 25 + 40
    g.res["wood"] = 0
    g.town_dawn()
    assert g.town_plan == tn.T.FIRELIGHT and tn.T.FIRELIGHT in g._town_scarce


def test_a_bots_seat_can_neither_vote_nor_propose_beside_a_person():
    g = rp.game(bots=2)
    bot = next(p for p in g.bots if g._side_of(p) == fang.HUMANS)
    for here in (True, False):
        g.set_connected("h0", here)
        g.command(bot, tn.vote(g, 1))
        assert g.town_round.picks == {}
    tn.decide(g, 0)
    tn.ready(g, bot)
    g.command(bot, tn.propose(1))
    assert g.town_plan == 0 and g.town_round is None


# ------------------------------------------------- Of Fire and Fang: jobs given by hand and Free (VS step 17a)
def shared_village(marked):
    """A person and three bot teammates, on Hard: plenty of stock, a plan to build, a tower to man, a wall to mend,
    pikes to make and a nest to raid. `marked`: every villager got its job from the person."""
    g = rp.game(bots=3, skill="hard")
    g.res.update(wood=9999, stone=9999, food=9999, water=9999)
    rp.build(g, "tower")
    rp.build(g, hp=0.4)
    g.beast_alarm = True
    g.vampire_bot = lambda u: None
    folk = [u for u in g.units.values() if u.sk is not None]
    for v in folk:
        v.job = ("hold", v.x, v.y) if v.kind == fang.SOLDIER else ("gather", sk.node(g, "wood")["i"])
        if marked:
            g.give_by_hand("h0", v)
    return g, folk


def spy_on_bot_orders(g, folk):
    """Every way a villager's job, leader or order changes hands, seen from inside the bots' own think."""
    moved, real = [], g.hero_bot

    def look(v):
        return v.job, v.leader, v.errand, list(v.errands), v.mend, v.mend_by, v.by_hand, v.aside, v.post, v.uid in g._arming, \
            v.forge, v.plan

    def think(u, dt):
        was = {v.uid: look(v) for v in folk if v.alive}
        real(u, dt)
        moved.extend((u.pid, v.uid, was[v.uid], look(v)) for v in folk if v.uid in was and look(v) != was[v.uid])
    g.hero_bot = think
    return moved


@pytest.mark.parametrize("here", [True, False], ids=["idle", "away"])
@pytest.mark.parametrize("night", [False, True], ids=["day", "night"])
def test_no_bot_moves_a_villager_a_person_gave_a_job(night, here):
    """Nor sets one free: the marks and the jobs are the person's, also when they only sit there or their line is dead."""
    g, folk = shared_village(marked=True)
    if night:
        rp.clock(g, rp.FALL + 30)
    leave(g, "h0", here)
    begun, _ = spy_on_actions(g, {"h0"})
    moved = spy_on_bot_orders(g, folk)
    for _ in range(60 * g.TICK):
        g.step(rp.DT)
    assert moved == [] and begun == []
    assert all(v.by_hand for v in folk if v.alive) and any(v.alive for v in folk)


@pytest.mark.parametrize("here", [True, False, None], ids=["idle", "away", "fallen"])
@pytest.mark.parametrize("night", [False, True], ids=["day", "night"])
def test_no_bot_sets_a_target_or_takes_its_villagers(night, here):
    """ST-R2: the numbers a person set stay as they are and go on being filled; no bot sends the act, sets one, or moves a
    villager while a target holds it."""
    g, folk = shared_village(marked=False)
    if night:
        rp.clock(g, rp.FALL + 30)
    g.res.update(water=0, stone=60)
    for k, n in ((0, 1), (1, 9), (6, 400), (8, 200)):
        g._follow_t.clear()
        g.command("h0", {"t": "target", "k": k, "n": n})
    was = dict(g.targets), dict(g.target_by)
    assert was == ({0: 1, 1: g.vcap if g.vcap < 9 else 9, 6: 400, 8: 200}, dict.fromkeys((0, 1, 6, 8), "h0"))
    if here is None:
        g.kill(g.by_pid["h0"])
    else:
        leave(g, "h0", here)
    begun, _ = spy_on_actions(g, set(g.by_pid))
    moved, real, passes = [], g.hero_bot, g.tg_passes

    def think(u, dt):
        mine = {v.uid: (v.aim, v.job, v.leader, v.errand) for v in folk if v.alive and v.aim is not None}
        real(u, dt)
        moved.extend((u.pid, v.uid) for v in folk if v.uid in mine and mine[v.uid] != (v.aim, v.job, v.leader, v.errand))
    g.hero_bot = think
    held = 0
    for _ in range(60 * g.TICK):
        g.step(rp.DT)
        g.res["water"] = min(g.res["water"], 50)
        held += any(v.aim is not None for v in folk)
    assert (g.targets, g.target_by) == was and moved == [] and g.tg_passes - passes >= 55 and (held or night)
    assert not [a for a in begun if a[0].lstrip("_").startswith(("target_act", "set_target"))]
    for pid in g.bots:
        g.command(pid, {"t": "target", "k": 7, "n": 100})
    assert g.targets == was[0]


def test_the_bots_of_that_village_do_give_orders_to_the_others():
    """So the test above looks at something: without the marks they build and arm within the same minute. Never "Repair",
    that order stays the person's (`test_nobody_orders_a_repair_for_a_person`)."""
    g, folk = shared_village(marked=False)
    moved = spy_on_bot_orders(g, folk)
    for _ in range(60 * g.TICK):
        g.step(rp.DT)
    assert moved and not any(now[4] or now[6] for _, _, _, now in moved)


# ------------------------------------------------------------------------- soldiers beside people (Numbers ST, item 10f)
def soldiers_beside(who="active", skill="hard", targets=(), towers=1):
    """A person with three bots at second 60, plenty in stock, `towers` empty towers, every villager at the wood, the
    soldiers far off and by hand: (game, a bot's hero). `who`: the person is active, idle or gone, or there is none (None)."""
    g = rp.game(humans=0 if who is None else 1, bots=4 if who is None else 3, vampires=3, skill=skill)
    g.town_round = None
    for _ in range(towers):
        rp.build(g, "tower")
    rp.clock(g, 60.0)
    g._side_sees_buildings(rp.H, force=True)
    bot = next(u for u in g._players() if u.pid in g.bots and u.side == rp.H)
    for v in g._townspeople():
        if v.kind == fang.SOLDIER:
            v.x, v.y = g._walkable(bot.x + 9, bot.y + 9)
            v.job, v.by_hand = ("hold", v.x, v.y), True
        else:
            v.job, v.carry = ("gather", sk.node(g, "wood")["i"]), None
    for k, n in targets:
        g._follow_t.clear()
        g.command("h0", {"t": "target", "k": k, "n": n})
    if who == "gone":
        leave(g, "h0", False)
    g.res.update(wood=900, stone=900, food=900, water=900)
    return g, bot


def look(g, who="active", n=5):
    """n seconds of every bot's arming; an active person walks about meanwhile."""
    for i in range(n):
        g.t += 1.01
        g.tick_no += 20
        if who == "active":
            g.command("h0", {"t": "move", "dx": 1 - 2 * (i % 2), "dy": 0})
        for u in g._players():
            if u.pid in g.bots and u.side == rp.H:
                g.bot_arm(u)
    return {uid: a[0] for uid, a in g._arming.items()}


WHO = ["active", "idle", "gone"]
SET = {"no targets": (), "targets": ((ft.BOW, 2), (ft.PIKE, 1), (ft.STONE, 100))}


@pytest.mark.parametrize("targets", SET.values(), ids=SET)
@pytest.mark.parametrize("skill", ["normal", "hard"])
@pytest.mark.parametrize("who", WHO)
def test_no_bot_makes_pikes_against_a_beast_beside_people(who, skill, targets):
    g, bot = soldiers_beside(who, skill, targets, towers=0)
    was = {v.uid: (v.kind, v.w) for v in g._townspeople()}
    g.on_beast_blow(None)
    assert look(g, who, 20) == {} and not g.closers
    assert {v.uid: (v.kind, v.w) for v in g._townspeople()} == was


@pytest.mark.parametrize("targets", SET.values(), ids=SET)
@pytest.mark.parametrize("skill", ["normal", "hard"])
@pytest.mark.parametrize("who", WHO)
def test_a_raid_beside_people_goes_with_the_soldiers_there_are(who, skill, targets):
    """Two free ones: it sets out, an axe first. One: no raid that day. Nobody arms for it."""
    for free in (1, 2, 3):
        g, bot = soldiers_beside(who, skill, targets, towers=0)
        g.nest_known = lambda u: ((bot.x + 5, bot.y), 9)
        g._raid_time = lambda u, spot: (0.0, 99.0)
        party = []
        for i in range(free):
            v = g.spawn(fang.SOLDIER, rp.H, bot.x + 1 + i, bot.y)
            v.w, v.job = "axe" if i == 2 else "bow", ("hold", v.x, v.y)
            party.append(v)
        r = g._raid_start(bot)
        assert g._arming == {} and (r is None) == (free < 2)
        if r:
            assert r["soldiers"] == [v.uid for v in ([party[2], party[0]] if free == 3 else party)]


def test_a_village_only_bots_run_still_makes_two_pikes_and_two_axes():
    g, bot = soldiers_beside(None, towers=0)
    g.on_beast_blow(None)
    assert sorted(look(g, None).values()) == ["pike", "pike"]
    assert g.raid_axes(bot, []) and sorted(g._arming[u][0] for u in g._arming) == ["axe", "axe", "pike", "pike"]


@pytest.mark.parametrize("skill", ["normal", "hard"])
@pytest.mark.parametrize("who", WHO)
def test_an_empty_tower_gets_a_free_bow_else_one_worker_the_village_can_spare(who, skill):
    """No bow target. The free bow walks up and nobody arms; none free: one worker, once."""
    g, bot = soldiers_beside(who, skill)
    tower = next(b for b in g.buildings.values() if b.kind == "tower")
    bow = next(v for v in g._townspeople() if v.kind == fang.SOLDIER)
    bow.w, bow.by_hand = "bow", 0
    assert look(g, who) == {} and bow.job == ("hold", *tower.door)
    g, bot = soldiers_beside(who, skill)
    (uid, w), = look(g, who, 20).items()
    assert w == "bow" and g.units[uid].kind == fang.VILLAGER and g._arming[uid][2] == ("hold", *tower.door)


@pytest.mark.parametrize("who", WHO)
@pytest.mark.parametrize("food", ["berries", "hunt"])
def test_no_bot_arms_the_last_one_at_the_food_the_water_or_the_wood(food, who):
    """Nor anybody when as few gather as arming leaves (K). One more at the stone goes."""
    g, _ = soldiers_beside(who)
    herd = next(i for i in range(len(g.m["herds"])) if g.herd_alive(i))
    folk = [v for v in g._townspeople() if v.kind == fang.VILLAGER]
    extra = [g.spawn(fang.VILLAGER, rp.H, folk[0].x, folk[0].y) for _ in range(8)]
    for v, k in zip(folk + extra, [food, "water", "wood"] + ["stone"] * 99):
        v.job = ("hunt", herd, False) if k == "hunt" else ("gather", sk.node(g, k)["i"])
        v.by_hand = int(k == "stone")
    assert look(g, who, 20) == {}
    extra[-1].by_hand = 0
    assert look(g, who) == {extra[-1].uid: "bow"}

    g, _ = soldiers_beside(who)
    keep = g._town_count().keep
    folk = [v for v in g._townspeople() if v.kind == fang.VILLAGER]
    for v in folk[keep:]:
        g.units.pop(v.uid)
    assert look(g, who, 20) == {}
    v = g.spawn(fang.VILLAGER, rp.H, folk[0].x, folk[0].y)
    v.job = folk[0].job
    assert list(look(g, who).values()) == ["bow"]


@pytest.mark.parametrize("skill", ["normal", "hard"])
@pytest.mark.parametrize("who", WHO)
def test_with_a_bow_target_an_empty_tower_waits_for_one_of_its_bows(who, skill):
    n = sum(v.w == "bow" for v in soldiers_beside()[0]._townspeople())
    g, _ = soldiers_beside(who, skill, ((ft.BOW, n),))
    tower = next(b for b in g.buildings.values() if b.kind == "tower")
    sword = next(v for v in g._townspeople() if v.kind == fang.SOLDIER and v.w == "sword")
    sword.by_hand = 0
    assert look(g, who, 20) == {}
    bow = next(v for v in g._townspeople() if v.w == "bow")
    bow.by_hand = 0
    assert look(g, who) == {} and bow.job == ("hold", *tower.door)


@pytest.mark.parametrize("who", WHO)
@pytest.mark.parametrize("target", [False, True])
def test_a_sword_becomes_a_bow_only_while_swords_have_no_target(target, who):
    g, _ = soldiers_beside(who, targets=((ft.SWORD, 1),) if target else ())
    sword = next(v for v in g._townspeople() if v.kind == fang.SOLDIER and v.w == "sword")
    sword.by_hand = 0
    (uid, w), = look(g, who).items()
    assert w == "bow" and (uid == sword.uid) != target


def test_no_bot_arms_one_a_persons_target_holds():
    g, _ = soldiers_beside(targets=((ft.WOOD, 400),))
    for v in g._townspeople():
        v.aim = ft.WOOD if v.kind == fang.VILLAGER else None
    assert look(g, n=20) == {}


@pytest.mark.parametrize("ends", ["taken along", "falls"])
def test_bots_arm_one_worker_a_tower_and_day(ends):
    """The person takes the bowman along again and again, or he falls up there: one new soldier that day, one more the next."""
    g, _ = soldiers_beside()
    tower = next(b for b in g.buildings.values() if b.kind == "tower")
    hero = g.units[g.by_pid["h0"]]

    def bows():
        return sum(v.w == "bow" for v in g._townspeople())
    was = bows()
    for day in (1, 2):
        g.day = day
        for i in range(3):
            armed = look(g, "idle")
            assert list(armed.values()) == (["bow"] if i == 0 else []), (day, i)
            if i:
                continue
            v = g.units[next(iter(armed))]
            v.job = (*v.job[:3], g.t - 1)  # at the storehouse, the weapon in hand
            g._arm_step(v, True)
            assert v.kind == fang.SOLDIER and v.w == "bow" and bows() == was + day
            v.post, tower.post = tower.bid, v.uid
            assert look(g, "idle") == {}
            if ends == "falls":
                g.kill(v.uid)
                g._village_learns(v.uid)
                was -= 1
                tower.post = None
            else:
                v.post = tower.post = None
                v.leader, v.job = hero.uid, ("follow", hero.uid)
    free = next(v for v in g._townspeople() if v.w == "bow" and v.leader is None)
    free.by_hand = 0
    assert look(g, "idle") == {} and free.job == ("hold", *tower.door)  # a free bow at any time


@pytest.mark.parametrize("gone", ["posted", "on his way", "free", "tower", "storehouse"])
def test_a_loss_nobody_saw_changes_nothing_the_bots_do_at_a_tower(gone):
    """ST-R9: the same recruits, the same stock, until they know. Then the tower is empty."""
    def world(lost):
        g, _ = soldiers_beside()
        tower = next(b for b in g.buildings.values() if b.kind == "tower")
        bow = next(v for v in g._townspeople() if v.w == "bow")
        if gone in ("posted", "on his way", "free"):
            bow.by_hand = 0
        if gone == "posted":
            bow.post, tower.post = tower.bid, bow.uid
        if gone == "on his way":
            assert look(g) == {} and bow.job == ("hold", *tower.door)
        if lost and gone in ("posted", "on his way", "free"):
            for u in g.units.values():
                if u.side == rp.H and u is not bow:
                    u.x, u.y = g._walkable(g.m["village"]["x"], g.play[3] - 4 - u.uid % 5)
            g.kill(bow.uid, by=next(u for u in g.units.values() if u.kind == fang.VAMPIRE).uid)
            assert [f.uid for f in g.away] == [bow.uid]
        elif lost:
            b = tower if gone == "tower" else g.storehouses()[0]
            g.destroy_building(b.bid)
            assert g.lost_known(b.bid) is not None
        return g, bow, (len(look(g, n=10)), g.res)
    (a, _, told_a), (b, bow, told_b) = world(False), world(True)
    assert told_a == told_b and told_a[0] == (gone in ("tower", "storehouse"))
    if gone in ("posted", "on his way", "free"):
        b._village_learns(bow.uid)
        assert list(look(b).values()) == ["bow"]


# ------------------------------------------------------------------------------- raids beside people (Numbers ST, item 10g)
def raiders(skill="hard", bots=3, traces=((0, 1),), wood=900, close=True, speed=None):
    """An idle person and `bots` hero bots at home early on day 2, the wall closed, no tower, two axes by each bot. Every bot
    knows the traces: (which nest spot of the map it points at, straight, from 40 m; how many). (game, bots, the spots)."""
    from .test_fang_botplan import evidence_toward
    g = rp.game(bots=bots, vampires=3, skill=skill)
    if speed is not None:
        g.speed = speed
    g.town_round = None
    g.switch_plan(0)
    f = g._f()
    rp.clock(g, (fang.fang_maps.DAY_S + fang.fang_maps.NIGHT_S) * f + 60 * f)
    assert g.day == 2 and g.phase == "day"
    if close:
        close_line(g)
    g._side_sees_buildings(rp.H, force=True)
    bs = [u for u in g._players() if u.pid in g.bots and u.side == rp.H]
    vx, vy = rp.centre(g)
    for i, b in enumerate(bs):
        b.x, b.y = g._walkable(vx + 2 * i, vy)
        for _ in range(2):
            v = g.spawn(fang.SOLDIER, rp.H, b.x + 1, b.y + 1)
            v.w, v.job = "axe", ("hold", v.x, v.y)
    spots = [(float(s["x"]), float(s["y"])) for a in g.m["nest_areas"] for s in a["spots"]]
    for b in bs:
        for i, n in traces:
            evidence_toward(g, b.pid, *spots[i], n, kind=1)
    g.res.update(wood=wood, stone=900, food=900, water=900)
    g._raid_time = lambda u, spot: (0.0, 99.0)
    g.hero_bot = lambda u, dt: None
    return g, bs, spots


def close_line(g, but=0):
    line = [p for p in g.town_lays[0]["line"]]
    for p in line[:len(line) - but]:
        assert g.place_building(p[0], *tn.P.spot(g, p), f=p[3], done=True) is not None


def set_out(g, bs):
    return [b for b in bs if b.pid not in g.bot_raids and g._raid_start(b) is not None]


def come_home(g, b, met=False, done=True, fire=True):
    """b's raid is over: its spot burnt or searched to the end, a vampire seen there or not."""
    r = g.bot_raids[b.pid]
    r.update({"mode": "watch", "done": done}, **({"met": met} if "met" in r else {}))
    g._raid_end(b, r)
    b.x, b.y = g._walkable(*rp.centre(g))
    for i in r["soldiers"]:
        g.units[i].x, g.units[i].y = b.x + 1, b.y
    return r["spot"]


@pytest.mark.parametrize("skill,most", [("normal", 1), ("hard", 2)])
def test_one_raid_at_a_time_and_so_many_a_day(skill, most):
    """The one with the most health goes, whoever is asked first; Easy never."""
    g, bs, _ = raiders(skill, traces=((0, 2), (4, 2)))
    bs[0].hp, bs[2].hp = 50, 40
    for i in range(most):
        assert set_out(g, bs) == [bs[1]] and set_out(g, bs) == []
        come_home(g, bs[1])
    assert set_out(g, bs) == []
    g.day += 1
    g.trace_found = {k: (g.t, g.day) for k in g.trace_found}
    g.nest_empty.clear()
    assert set_out(g, bs) == [bs[1]]
    g, bs, _ = raiders("easy", traces=((0, 2),))
    assert set_out(g, bs) == []


@pytest.mark.parametrize("seen", [True, False])
def test_a_raid_whose_leader_fell_holds_the_others_only_that_day(seen):
    """Nobody reacts the moment he falls (ST-R9); the next day another goes by a fresh trace."""
    from .test_fang_botplan import evidence_toward
    g, bs, spots = raiders()
    (b,), = [set_out(g, bs)]
    b.x, b.y = g._walkable(b.x + 40, b.y) if not seen else (b.x, b.y)
    others = [o for o in bs if o is not b]
    g.kill(b.uid)
    if seen:
        g._village_learns(b.uid)
    assert not b.alive and set_out(g, others) == [] and b.pid in g.bot_raids
    g.day += 1
    for o in others:
        g.knowledge(o.pid).ev.clear()
        evidence_toward(g, o.pid, *spots[4], 1, kind=1)
    g.trace_found.clear()
    out = set_out(g, others)
    assert len(out) == 1 and set(g.bot_raids) == {out[0].pid}


def test_equal_health_the_nearest_goes_and_only_who_knows_a_trace():
    g, bs, spots = raiders()
    near = min(bs, key=lambda b: math.hypot(b.x - spots[0][0], b.y - spots[0][1]))
    g.knowledge(near.pid).ev.clear()
    other = min((b for b in bs if b is not near), key=lambda b: math.hypot(g.nest_known(b)[0][0] - b.x, g.nest_known(b)[0][1] - b.y))
    assert set_out(g, bs) == [other]
    g, bs, _ = raiders()
    for b in bs:
        b.x, b.y = b.x + 60, b.y  # out in the land, or straight from the last nest: not from there
    assert set_out(g, bs) == []


def test_no_raid_while_a_payable_piece_of_the_wall_is_missing():
    g, bs, _ = raiders(close=False)
    close_line(g, but=1)
    g._side_sees_buildings(rp.H, force=True)
    assert set_out(g, bs) == []
    g.res["wood"] = g.bot_keep()["wood"]  # nobody can pay it: by the storm's sum alone
    g.storm_ok = lambda u, party: False
    assert set_out(g, bs) == []
    g.storm_ok = lambda u, party: True
    (b,), = [set_out(g, bs)]
    assert not g.bot_raids[b.pid]["fire"]


def test_a_bot_alone_beside_people_raids_only_between_two_pieces():
    g, (b,), _ = raiders(bots=1)
    p = next(p for p in g.town_lays[0]["pieces"] if p[0] == "torch")
    site = g.place_building(p[0], *tn.P.spot(g, p), f=p[3], owner=b.pid)
    assert set_out(g, [b]) == []
    site.owner = "h0"
    assert set_out(g, [b]) == [b]


def test_a_trace_pays_for_two_spots_for_all_bots_and_wears_out():
    g, bs, spots = raiders()
    r = g.knowledge(bs[0].pid).ev[900]
    cone = spots_in_cone(r, spots)
    assert len(cone) > 2  # the third is never searched for this one
    first, second = cone[:2]
    (b,), = [set_out(g, bs)]
    assert come_home(g, b) == first
    known = {g.nest_known(b)[0] if g.nest_known(b) else None for b in bs}
    assert known == {second}  # for every bot, not only the one that was there
    g.nest_empty[second] = g.t
    assert all(g.nest_known(b) is None for b in bs)
    g.day += 1
    assert all(g.nest_known(b) is None for b in bs)
    g.day -= 1
    for b in bs:
        g.knowledge(b.pid).ev[950] = [950, *r[1:]]  # a fresh trace, found after that
    g.t += 1
    assert all(g.nest_known(b) == (second, 1) for b in bs)  # the first was raided today: tomorrow again
    g.bot_raided.clear()
    assert all(g.nest_known(b) == (first, 1) for b in bs)


def spots_in_cone(r, spots):
    from arcade.games.fang_botplan import _ang
    out = sorted((_ang(math.degrees(math.atan2(s[1] - r[2] / 10, s[0] - r[1] / 10)), r[4]), s) for s in spots)
    return [s for d, s in out if d <= 25]


def test_a_spot_where_they_met_a_vampire_or_never_finished_is_not_used_up():
    for met, done in ((True, True), (False, False)):
        g, bs, _ = raiders()
        (b,), = [set_out(g, bs)]
        spot = come_home(g, b, met=met, done=done)
        g.day += 1
        assert g.nest_empty == {} and g.nest_known(b)[0] == spot


def test_a_trace_found_in_night_1_counts_on_day_2_and_not_on_day_3():
    g, bs, _ = raiders()
    pid = bs[0].pid
    g.trace_found.clear()
    g.t, g.day, day2 = g.t - 100, 1, g.t
    g.trace_new(pid, 900)
    g.trace_new("h0", 901)
    assert list(g.trace_found) == [900]  # a person's finds stay the person's
    g.t, g.day = day2, 2
    assert g.nest_known(bs[0]) and g.nest_known(bs[1])
    g.day = 3
    assert g.nest_known(bs[0]) is None and g.nest_known(bs[1]) is None


def test_a_vampire_seen_at_its_spot_wears_out_the_same_way():
    g, bs, spots = raiders(traces=())
    g.knowledge(bs[0].pid).seen["x"] = {"t": g.t, "x": spots[2][0], "y": spots[2][1] + 1, "kind": fang.VAMPIRE}
    assert g.nest_known(bs[0]) == (spots[2], 2) and g.nest_known(bs[1]) is None
    g.nest_empty[spots[2]] = g.t + 1
    assert g.nest_known(bs[0]) is None
    g.nest_empty.clear()
    g.day += 2
    assert g.nest_known(bs[0]) is None


def test_the_fires_wood_is_looked_at_before_anybody_leaves():
    """One short of what stays, the next piece and the fire, and no storm by the sum: nobody leaves home."""
    g, bs, _ = raiders()
    g.storm_ok = lambda u, party: False
    need = g.bot_keep()["wood"] + g._next_price() + 20
    assert g._next_price() > 0
    g.res["wood"] = need - 1
    assert set_out(g, bs) == []
    g.res["wood"] = need
    (b,), = [set_out(g, bs)]
    assert g.bot_raids[b.pid]["fire"]


def test_the_party_only_knows_who_it_sees_at_the_spot():
    g, bs, _ = raiders()
    (b,), = [set_out(g, bs)]
    r = g.bot_raids[b.pid]
    v = next(u for u in g._players() if u.side == rp.V)
    v.x, v.y = r["spot"]
    r["mode"] = "watch"
    g.revealed = lambda a, c: False
    g.sees = lambda a, c: False
    g.raid_look(b)
    assert not r["met"]
    g.sees = lambda a, c: a is g.units[r["soldiers"][1]] and c is v
    r["mode"] = "go"
    g.raid_look(b)
    assert not r["met"]  # on the way is not at the spot
    r["mode"] = "watch"
    del g.hero_bot
    b.target = v.uid  # in the middle of the fight
    g.hero_bot(b, 0.05)
    assert r["met"]


def plain_nest_known(g, u):
    """What `nest_known` answers, worked out from scratch each time (as first built); touches nothing."""
    from arcade.games.fang_botplan import EV_CONE, _ang, clock_day
    k = g.knowledge(u.pid)
    everywhere = [(i, (float(s["x"]), float(s["y"]))) for i, a in enumerate(g.m["nest_areas"]) for s in a["spots"]]
    spots = [(a, s) for a, s in everywhere if not g.fire_known(u, s) and (s, g.day) not in g.bot_raided]
    beside = not g.bot_village()
    seen = [(math.hypot(e["x"] - s[0], e["y"] - s[1]), s) for e in k.seen.values() if e.get("kind") == fang.VAMPIRE for _, s in spots
            if not (beside and g._worn((e["t"], clock_day(e["t"], g.speed)), s))]
    seen = [x for x in seen if x[0] <= 8.0]
    if seen:
        return min(seen, key=lambda x: x[0])[1], 2
    count, miss = {}, {}
    for r in k.ev.values():
        def off(s):
            return _ang(math.degrees(math.atan2(s[1] - r[2] / 10, s[0] - r[1] / 10)), r[4])
        mine = {s for _, s in everywhere}
        if beside:
            found = g.trace_found.get(r[0], (g.t, g.day))
            mine = {s for _, s in sorted((off(s), s) for _, s in everywhere if off(s) <= EV_CONE)[:2] if not g._worn(found, s)}
        fit = [(off(s), a, s) for a, s in spots if s in mine and off(s) <= EV_CONE]
        if fit:
            area = min(fit)[1]
            count[area] = count.get(area, 0) + 1
            for d, a, s in fit:
                if a == area:
                    miss[s] = miss.get(s, 0.0) + d
    if not count:
        return None
    area = max(count, key=lambda a: (count[a], -a))
    return min((s for a, s in spots if a == area and s in miss), key=lambda s: miss[s]), count[area]


@pytest.mark.parametrize("beside", [True, False])
def test_the_kept_cones_answer_as_if_worked_out_each_time(beside):
    """Every bot, every tick of a stretch of play with traces coming and going, fires, searched spots, a vampire seen, a
    fallen hero and the days going by."""
    from .test_fang_botplan import evidence_toward
    g, bs, spots = raiders()
    if not beside:
        g.bots.add("h0")
    del g.hero_bot
    rng, answers = random.Random(7), set()
    for n in range(600):
        b = rng.choice(bs)
        ev = g.knowledge(b.pid).ev
        if n % 15 == 0:
            i = 1000 + n
            ev[i] = [i, rng.randrange(400, 1500), rng.randrange(500, 1400), n % 2, rng.uniform(-180, 180), g.t + rng.uniform(5, 200)]
        if n % 40 == 0:
            evidence_toward(g, b.pid, *rng.choice(spots), rng.randrange(1, 4))  # the same ids at another place
        if n % 70 == 35:
            s = rng.choice(spots)
            g.burnt[s], g.fire_no[s] = g.t + 20, g.t
            if n % 140 == 35:
                g.bot_fires.add((s, g.t))
            else:
                b.fires = {*(b.fires or ()), (s, g.t)}
        if n % 110 == 50:
            g.nest_empty[rng.choice(spots)] = g.t
        if n % 130 == 60:
            x, y = rng.choice(spots)
            g.knowledge(b.pid).seen["v"] = {"t": g.t, "x": x + 3, "y": y, "kind": fang.VAMPIRE}
        if n % 130 == 90:
            for o in bs:
                g.knowledge(o.pid).seen.pop("v", None)
        if n % 90 == 80:
            ev.pop(next(iter(ev), None), None)
        if n == 250:
            for o in bs:
                g.knowledge(o.pid).ev.clear()
        if n == 300:
            g.kill(bs[2].uid)
        if n in (400, 500):
            rp.clock(g, g.t + (200 if n == 400 else 330) * g._f())
        g.step(0.05)
        assert not g.result
        for o in bs:
            was = plain_nest_known(g, o)
            assert g.nest_known(o) == was, n
            answers.add(was)
    assert len(answers) > 8 and None in answers


def test_a_persons_own_fire_wears_no_trace_out():
    g, bs, _ = raiders()
    spot = g.nest_known(bs[0])[0]
    hero = g.units[g.by_pid["h0"]]
    hero.x, hero.y = spot
    assert g.start_burn(hero)
    g.t = hero.act[2]
    g.burn_tick(hero)
    assert g.burnt[spot] > g.t and g.nest_empty == {} and g.raids_out == (0, 0)


def persons_fire(g, spot, done=True):
    """The person stands at the nest and burns it, to the end or just begun."""
    hero = g.units[g.by_pid["h0"]]
    hero.x, hero.y = g._walkable(spot[0], spot[1] - 3)
    hero.path = []
    assert g.start_burn(hero)
    if done:
        g.t = hero.act[2]
        g.burn_tick(hero)
        assert g.burnt[spot] > g.t
    g.look_now()
    return hero


@pytest.mark.parametrize("done", [True, False])
def test_a_persons_fire_out_of_sight_changes_nothing_for_the_bots(done):
    """The news says a nest burns, not which."""
    plans = []
    for burn in (True, False):
        g, bs, spots = raiders(traces=((0, 2), (4, 2)))
        if burn:
            persons_fire(g, g.nest_known(bs[0])[0], done)
        else:
            g.look_now()
        assert not any(g.fire_known(b, s) for b in bs for s in spots)
        plans.append(([g.nest_known(b) for b in bs], [(b.pid, g.bot_raids[b.pid]["spot"]) for b in set_out(g, bs)]))
    assert plans[0] == plans[1] and plans[0][1]


@pytest.mark.parametrize("done", [True, False])
def test_who_saw_a_persons_fire_skips_that_nest_the_others_dont(done):
    g, bs, _ = raiders(traces=((0, 2), (4, 2)))
    first = g.nest_known(bs[0])[0]
    bs[0].x, bs[0].y = g._walkable(first[0], first[1] - 6)
    hero = persons_fire(g, first, done)
    assert g.nest_known(bs[0])[0] != first and all(g.nest_known(b)[0] == first for b in bs[1:])
    bs[0].x, bs[0].y = g._walkable(*rp.centre(g))
    g.look_now()
    assert g.nest_known(bs[0])[0] != first  # he remembers
    if not done:  # broken off out of his sight: he believes in it until its time is through
        end, hero.act = hero.act[2], None
        g.t = end + 0.1
        assert g.nest_known(bs[0])[0] == first
    else:
        g.burnt[first] = g.t  # dusk
        assert g.nest_known(bs[0])[0] == first


def test_a_fire_of_the_bots_own_raid_is_known_to_all_of_them():
    g, bs, _ = raiders()
    spot = g.nest_known(bs[0])[0]
    bs[0].x, bs[0].y = g._walkable(spot[0], spot[1] - 3)
    assert g.start_burn(bs[0])
    assert g.nest_known(bs[1])[0] == spot
    g.t = bs[0].act[2]
    g.burn_tick(bs[0])
    assert all(g.fire_known(b, spot) for b in bs) and all((g.nest_known(b) or [None])[0] != spot for b in bs)


@pytest.mark.parametrize("wood", [900, 0])
@pytest.mark.parametrize("done", [True, False])
def test_a_raid_that_finds_its_nest_burnt_by_a_person_turns_away_once(done, wood):
    g, bs, _ = raiders(traces=((0, 2), (4, 2)))
    (b,) = set_out(g, bs)
    r, spot = g.bot_raids[b.pid], g.bot_raids[b.pid]["spot"]
    persons_fire(g, spot, done)
    g.res["wood"] = wood
    ways, near = [], math.inf
    for _ in range(3000):
        if b.pid not in g.bot_raids:
            break
        g._raid_step(b, r)
        ways.append(b.dest)
        g.step(0.05)
        near = min(near, math.dist((b.x, b.y), spot))
    assert b.pid not in g.bot_raids and near < 60 and b.act is None
    assert r["mode"] == "go" and g.fire_known(b, spot) and len(set(ways)) <= 2  # one way there, no search, no storm
    assert spot not in g.nest_empty  # nobody looked for the vampire: the trace keeps its worth
    assert all((g.nest_known(o) or [None])[0] != spot for o in bs)  # nobody walks there again today
    b.x, b.y = g._walkable(*rp.centre(g))
    for i in r["soldiers"]:
        g.units[i].x, g.units[i].y = b.x + 1, b.y
    again = set_out(g, bs)
    assert all(g.bot_raids[o.pid]["spot"] != spot for o in again)
    if wood:
        assert len(again) == 1


def test_at_the_door_a_fire_is_known_whatever_hid_it():
    g, bs, _ = raiders()
    (b,) = set_out(g, bs)
    r, spot = g.bot_raids[b.pid], g.bot_raids[b.pid]["spot"]
    persons_fire(g, spot)
    b.fires = None
    b.x, b.y = g._walkable(spot[0], spot[1] - fang.fang_bots.DOOR_LIP - 1.0)
    assert g._raid_step(b, r) is False
    assert b.pid not in g.bot_raids and g.fire_known(b, spot) and b.act is None


def test_a_village_only_bots_run_raids_as_before():
    """All of them at once, and again the next day by the same trace."""
    g, bs, _ = raiders()
    g.bots.add("h0")
    assert g.bot_village() and set_out(g, bs) == bs
    spots = {come_home(g, b) for b in bs}
    assert len(spots) == 1 and g.nest_empty == {} and g.raids_out == (0, 0)
    g.day += 1
    assert g.nest_known(bs[0])[0] in spots


# --------------------------------------------------------------- the search on foot after the fire (item 10g point 7, check 18)
def searching(spot_i=6, away=None, mode="search", speed="fast"):
    """A hero bot at the entrance of a nest it just burnt, a vampire `away` from the spot (m east, or m east and north), out of everybody's sight."""
    g, bs, spots = raiders(speed=speed)
    (b,), = [set_out(g, bs)]
    r, spot = g.bot_raids[b.pid], spots[spot_i]
    for v in g._players():
        if v.side == rp.V:
            v.x, v.y, v.hp, v.max = 3.0, 3.0, 1e9, 1e9
    g.vampire_bot = lambda u, dt: None
    g.sees = lambda a, c: False
    if away is not None:
        sleeper = next(v for v in g._players() if v.side == rp.V)
        dx, dy = away if isinstance(away, tuple) else (away, 0.0)
        sleeper.x, sleeper.y = spot[0] + dx, spot[1] + dy
    b.x, b.y = g._walkable(spot[0], spot[1] - 6.4)
    g._halt(b)
    b.hp = b.max = 1e9
    r.update(spot=spot, mode=mode, t=g.t, vd=0)
    for i in r["soldiers"]:
        v = g.units[i]
        v.x, v.y = g._walkable(b.x, b.y - 12)
        if mode == "search":  # after the fire they wait out in the open
            v.leader, v.job = None, ("hold", v.x, v.y)
    del g.hero_bot
    return g, b, r, spot


def walk_it(g, b, until=lambda r: False):
    way, end = [], g.t + 30 * g._f()
    while b.pid in g.bot_raids and g.t < end and not until(g.bot_raids[b.pid]):
        g.step(0.05)
        way.append((round(b.x, 3), round(b.y, 3)))
    return way


def test_the_ways_file_is_of_this_map_and_every_spot_is_whole():
    """Stale: python -m arcade.tools.fang_ways. Of the map's spots at most 1 in 10 may never count as empty: none does."""
    from arcade.games import fang_search as fs
    for m in fang.fang_maps.MAPS.values():
        assert json.loads(fs.file_of(m["id"]).read_text())["src"] == fs.source_hash(m)
        spots = {(float(s["x"]), float(s["y"])) for a in m["nest_areas"] for s in a["spots"]}
        assert set(fs.ways(m)) == spots and all(w.whole for w in fs.ways(m).values())
    g, b, _, _ = searching()
    assert g.speed_of(b) * g._f() == pytest.approx(fs.HERO_SPEED)


@pytest.mark.parametrize("speed", ["fast", "normal"])
@pytest.mark.parametrize("i", range(9))
def test_the_search_touches_every_place_a_body_can_stand_in_time(i, speed):
    """4 m about the mouth and 5 m about the spot, beside the boulders too, in cells the path grid leaves out."""
    from arcade.games import fang_search as fs
    g, b, r, spot = searching(i, speed=speed)
    t = g.t
    way = walk_it(g, b)
    assert r["done"] and g.t - t <= 24 * g._f() and spot in g.nest_empty
    mouth = fs.mouth_of(g.nav, spot)
    n = [k / 2 for k in range(-22, 23)]
    want = [p for p in ((spot[0] + x, spot[1] + y) for x in n for y in n)
            if (math.dist(p, spot) <= 5 or math.dist(p, mouth) <= 4) and g._free(*p)]
    assert len(want) > 200 and want == [p for p in want if min(math.dist(p, q) for q in way) <= 1.5]


@pytest.mark.parametrize("spot_i,at", [(0, (1.5, -7.9)), (0, (2.5, 1.0)), (1, (2.5, 1.5)), (6, (3.0, -6.4))])
def test_a_vampire_at_the_mouth_or_beside_a_boulder_is_found(spot_i, at):
    """Seeds 23 and 18: in shade at the cave mouth, 7 m from the spot; in a boulder's cell 2.5 m from it."""
    g, b, r, spot = searching(spot_i, away=at)
    assert g._free(spot[0] + at[0], spot[1] + at[1])
    walk_it(g, b, until=lambda r: r["met"])
    assert r["met"]
    g._raid_end(b, r)
    assert g.nest_empty == {}


def test_the_way_is_the_same_while_the_nest_burns():
    """It is worked out from the bare map: no sun, no shade and no fire is asked, and the game only reads the file."""
    from arcade.games import fang_search as fs
    g, b, r, spot = searching(0)
    cold = fs.plan(g.nav, spot)
    g.burnt[spot] = g.t + 1e4
    g.shade = None
    burning = fs.plan(g.nav, spot)
    assert cold.strokes == burning.strokes and cold.whole and burning.whole
    assert [[(round(x, 2), round(y, 2)) for x, y in s] for s in burning.strokes] == fs.ways(g.m)[spot].strokes


def test_a_spot_with_a_place_he_cannot_touch_is_never_empty(monkeypatch):
    from arcade.games import fang_search as fs
    g, b, r, spot = searching()
    way = fs.ways(g.m)[spot]
    monkeypatch.setattr(fs, "ways", lambda m: {spot: fs.Way(way.strokes, [(1.0, 1.0)], way.length)})
    walk_it(g, b)
    assert not r["done"] and g.nest_empty == {}


@pytest.mark.parametrize("mode", ["search", "storm"])
def test_a_vampire_beside_the_nest_is_touched_on_the_second_round_and_the_trace_stays(mode):
    g, b, r, spot = searching(away=3.5, mode=mode)
    walk_it(g, b, until=lambda r: r["met"])
    assert r["met"]
    g._raid_end(b, r)
    assert g.nest_empty == {} and (spot, g.day) in g.bot_raided  # not again today, but tomorrow
    if mode == "storm":
        return  # the soldiers walk along there and may touch one farther off
    g, b, r, spot = searching(away=6.0)
    walk_it(g, b)
    assert not r["met"] and spot in g.nest_empty


def burn_it(g, spot):
    """The fire's end: its shade is gone, and it is the vampire's own nest, no place to sleep until dusk."""
    sleeper = next(v for v in g._players() if v.side == rp.V)
    g.burnt[spot], sleeper.nest = g.t + g.left, (*spot, 1.0)
    assert g.burnt_at(*spot) and g.nest_burnt(sleeper)
    return sleeper


@pytest.mark.parametrize("i", range(9))
def test_from_the_mouth_the_party_sees_who_lies_in_the_nest_it_burnt(i):
    """The fire takes the shade where the hero stands and looks in: no search, no touch needed, and never `empty`."""
    g, b, r, spot = searching(i, away=0.0, mode="burn")
    del g.sees
    sleeper = next(v for v in g._players() if v.side == rp.V)
    sleeper.x, sleeper.y = g._walkable(*spot)
    g._sight()
    assert not g.sees(b, sleeper) and (g.raid_look(b), r["met"])[1] is False
    burn_it(g, spot)
    g._sight()
    g.raid_look(b)
    assert g.sees(b, sleeper) and r["met"] is True
    r["done"] = True
    g._raid_end(b, r)
    assert g.nest_empty == {}


@pytest.mark.parametrize("i", range(9))
def test_the_search_goes_through_all_the_fire_laid_bare(i):
    """`burnt_at` is the one answer to how far that goes, doorway and all: the way comes by each place of it."""
    g, b, r, spot = searching(i)
    burn_it(g, spot)
    way = walk_it(g, b)
    n = [k / 4 for k in range(-32, 33)]
    bare = [p for p in ((spot[0] + x, spot[1] + y) for x in n for y in n) if g.burnt_at(*p) and g._free(*p)]
    assert r["done"] and spot in g.nest_empty and any(p[1] < spot[1] - 5 for p in bare)
    assert max(min(math.dist(p, q) for q in way) for p in bare) <= 1.5


@pytest.mark.parametrize("away, empty", [(None, True), (3.5, False), (6.0, True)])
def test_empty_or_open_goes_by_the_search_not_by_who_may_sleep_there(away, empty):
    g, b, r, spot = searching(away=away)
    burn_it(g, spot)
    walk_it(g, b)
    if not empty:
        g._raid_end(b, r)
    assert (spot in g.nest_empty) is empty and (spot, g.day) in g.bot_raided


def test_a_search_broken_off_leaves_the_spot_open():
    g, b, r, spot = searching()
    walk_it(g, b, until=lambda r: "walk" in r and len(r["walk"][0]) < 9)  # well on his way
    g.left = 1.0  # dusk is near: home
    g._raid_step(b, r)
    assert b.pid not in g.bot_raids and g.nest_empty == {} and (spot, g.day) in g.bot_raided
    g, b, r, spot = searching()
    g._goto = lambda *a, **k: None  # held up: the time runs out
    walk_it(g, b)
    assert b.pid not in g.bot_raids and not r["done"] and g.nest_empty == {}


@pytest.mark.parametrize("text,why", [
    (None, "missing"), ("", "broken"), ('{"src": 1', "broken"), ("[]", "broken"), ("{}", "broken"),
    ('{"src": "old", "ways": []}', "stale"), ('{"src": "SRC"}', "broken"), ('{"src": "SRC", "ways": [{"spot": 1}]}', "broken"),
    ('{"src": "SRC", "ways": [{"spot": [1, 2], "strokes": [[[1]]], "missed": [], "metres": 1}]}', "broken"),
    ('{"src": "SRC", "ways": [{"spot": [1, 2], "strokes": [], "missed": [], "metres": "x"}]}', "broken")])
def test_a_match_starts_without_a_good_ways_file(text, why, monkeypatch, tmp_path, caplog):
    from arcade.games import fang_search as fs
    m = fang.fang_maps.MAPS["fang-vale"]
    path = tmp_path / "ways.json"
    if text is not None:
        path.write_text(text.replace("SRC", fs.source_hash(m)))
    monkeypatch.setattr(fs, "file_of", lambda _: path)
    monkeypatch.setattr(fs, "_ways", {})
    for _ in range(2):
        assert rp.game(bots=1) and fs.ways(m) == {}
    assert [why in r.getMessage() for r in caplog.records if r.name == fs.__name__] == [True]  # one warning


@pytest.mark.parametrize("i", range(9))
def test_pulled_off_his_way_he_leaves_out_no_leg(i):
    """In the middle of any leg, 5 m aside: the search is broken off, or every place was touched all the same."""
    from arcade.games import fang_search as fs
    legs = sum(len(s) for s in fs.ways(fang.fang_maps.MAPS["fang-vale"])[searching(i)[3]].strokes)
    done = 0
    for leg in range(2, legs, 4):
        g, b, r, spot = searching(i)
        way = walk_it(g, b, until=lambda r: "walk" in r and r["path"] is not None and
                      sum(map(len, r["walk"])) <= legs - leg)
        way += [(b.x, b.y)] + [(b.x, b.y) for _ in range(6) if g.step(0.05) or True]  # on into the leg
        if b.pid in g.bot_raids:
            b.path, b.preq, b.dest = [g._walkable(spot[0], spot[1] - 11.4)], None, None  # as a fight does
            b.x, b.y = g._walkable(b.x, b.y - 5.0) if leg % 8 == 2 else (b.x, b.y)
        way += walk_it(g, b)
        if spot not in g.nest_empty:
            continue
        done += 1
        want = fs.places(g.nav, spot, fs.mouth_of(g.nav, spot))
        assert want == [p for p in want if min(math.dist(p, q) for q in way) <= 1.5], leg
    assert done  # he takes it up again and gets through


def test_a_search_never_ends_without_a_step(monkeypatch):
    """Called away 20 m off before his first step, or no way known for the spot: it isn't called empty."""
    from arcade.games import fang_search as fs
    g, b, r, spot = searching()
    b.x, b.y = g._walkable(spot[0], spot[1] - 20)
    g._goto = lambda *a, **k: None
    walk_it(g, b)
    assert not r["done"] and g.nest_empty == {}
    monkeypatch.setattr(fs, "ways", lambda m: {})
    g, b, r, spot = searching()
    t = g.t
    walk_it(g, b)
    assert not r["done"] and g.nest_empty == {} and g.t - t >= 24 * g._f()


def test_the_search_goes_the_same_way_whoever_hides_there():
    """Nothing tells of the vampire until the touch."""
    ways = []
    for away in (None, 3.5):
        g, b, r, _ = searching(away=away)
        ways.append(walk_it(g, b, until=lambda r: r["met"]))
    n = len(ways[1])
    assert n > 40 and ways[0][:n - 5] == ways[1][:n - 5]


def test_a_village_only_bots_run_watches_the_fire_as_before():
    g, bs, spots = raiders()
    g.bots.add("h0")
    set_out(g, bs)
    b = bs[0]
    r = g.bot_raids[b.pid]
    r["mode"], g.burnt[r["spot"]] = "burn", g.t + 99
    assert g._raid_step(b, r) and r["mode"] == "watch" and "walk" not in r
