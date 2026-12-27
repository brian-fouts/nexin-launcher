"""Of Fire and Fang step 8: creatures, evidence, nest raids (mixin for fang.Game).

- Wild bears, boars and wolves at the map's dens (N2: 2V + 2, bear : boar : wolf = 1 : 1 : 2).
- The ritual (N7, cto S2 row "ritual"): a vampire at night spends blood and channels 3 s on a wild creature in reach;
  success = min(base + 0.04 (L - 3), 0.98) x the share of the channel finished without moving or being hit. A failed
  ritual spends the blood, and the creature fights (bear, boar) or flees (wolf).
- Control (cto S2 row "creature control"): by day the owner vampire's player moves its enchanted creatures, strikes
  with them, and has bears / boars batter walls and gates (N5: bear x1.0, boar x1.5, wolf never); an idle wolf hunts
  lone villagers. By night they follow their vampire and join its fight.
- Evidence (N11): each human player's eyes find evidence in sight (range, light, LOS); it is theirs from then on
  (`Knowledge.ev`), with a direction toward the vampire's nest (+-20 degrees) and a place, never before (K2).
- Nest raids (N9): in its own nest a vampire takes x0.5 damage; a sleeping vampire wakes when struck and fights back,
  but never follows a foe out of its nest's shade.
"""

import math
import random

from .fang_vampire import ATTACKING, BUILDING_MULT, LEASH_R, MELEE_R, SLEEPING
from . import fang_maps
from .perception import SECTORS, sector

# N5 (HP, dps, x on buildings), N7 (blood, base odds, tier = the lowest level), N11 (sight by day through it).
# Speeds are not in the tables (flagged for the game-designer): a wolf outruns a worker (3 m/s), a bear does not.
SPECIES = {
    "bear": {"hp": 200.0, "dps": 10.0, "bmult": 1.0, "cost": 25, "p": 0.90, "tier": 1, "sight": fang_maps.RADII["eye_bear"], "speed": 3.3},
    "boar": {"hp": 120.0, "dps": 8.0, "bmult": 1.5, "cost": 25, "p": 0.85, "tier": 1, "sight": fang_maps.RADII["eye_boar"], "speed": 4.2},
    "wolf": {"hp": 60.0, "dps": 7.0, "bmult": 0.0, "cost": 20, "p": 0.70, "tier": 2, "sight": fang_maps.RADII["eye_wolf"], "speed": 5.0},
}
VIEW_KIND = {"bear": 7, "boar": 8, "wolf": 9}  # a creature row's kind code in the view (the species, never the owner)
DEN_ORDER = ("bear", "wolf", "boar", "wolf")  # N2: 1 : 1 : 2, the first four cover every species
RITUAL_S = 3.0  # N7 channel (x the speed factor)
RITUAL_R = 4.0  # a creature this close is in reach (not in the tables: two body lengths)
RITUAL_CD = 10.0  # s between two rituals (cto S2 cooldown; not in the tables)
RITUAL_STEP = 0.04  # N6 / N7: odds per level above 3
RITUAL_MAX = 0.98
RITUAL = 34  # the vampire's view state while it channels
CAP_BASE, CAP_HIGH = 2, 3  # N2: 2 per vampire, 3 at level 6+ or when H / V >= 3
CAP_LEVEL, CAP_RATIO = 6, 3.0
ENCHANT_SEE_R = 10.0  # K2: a human eye sees an enchanted creature's look only this close (art: a material swap)
LONE_R = 10.0  # a villager with no other human this close is alone (wolf hunts)
HUNT_GIVE_UP = 60.0  # m: a wolf lets go of prey this far off
ANGER_S = 4.0  # x f: a bear / boar that fought off a ritual fights that vampire this long, then roams its den (R2b)
FOLLOW_R = 5.0  # night: a creature keeps this close to its vampire
DEN_R = 12.0  # wild creatures roam this far round their den
WANDER_MULT = 0.5  # wild creatures amble
FLEE_M = 30.0  # a wolf that shook off a ritual runs this far
FLEE_MIN_M = 25.0  # ... to a reachable cell at least this far (straight line) from where it stood
FLEE_STOP = 1.5  # ... done this close to it
FLEE_EXPANSIONS = 2500  # the flee search's bound (cells)
FLEE_GIVEUP_S = 25.0  # ... and given up after this (x f): never a creature stuck running at a rock all day
NEST_HOLD_R = 8.0  # N9: a vampire's own nest = its shade within this of the nest spot
NEST_DMG = 0.5  # N9: damage taken in its own nest
EVIDENCE_ERR = 20.0  # N11: +- degrees on the direction


def ritual_odds(species, level, share=1.0):
    """N7: min(base + 0.04 (L - 3), 0.98) x the share of the channel finished uninterrupted (0..1)."""
    s = SPECIES[species]
    return min(s["p"] + RITUAL_STEP * (level - 3), RITUAL_MAX) * max(0.0, min(1.0, share))


def evidence_dir(true_deg, uid):
    """N11: the true bearing to the nest +- 20 degrees, fixed per body (its own seed: never the match rng)."""
    return round(true_deg + random.Random(uid * 1000003 + 17).uniform(-EVIDENCE_ERR, EVIDENCE_ERR))


class CreatureRules:
    """Mixin for fang.Game (needs the VampireCore / Perception helpers)."""

    # ------------------------------------------------------------------------------------------- start
    def _creatures_begin(self, h, v):
        """N2: 2V + 2 wild creatures at the map's dens (placed by index, no rng: seeded runs keep their draws)."""
        self.hv_ratio = h / max(1, v)
        self.creature_n = self.wild_creature_count(v)
        for i in range(self.creature_n):
            if self._den_creature(i) is None:
                return

    def _den_creature(self, i):
        """The i-th den creature (species DEN_ORDER[i % 4]) at its den; None with no dens or past the wild cap."""
        dens = self.m.get("dens", [])
        sub = DEN_ORDER[i % len(DEN_ORDER)]
        of = [d for d in dens if d["kind"] == sub] or dens
        if not of:
            return None
        d = of[(i // len(DEN_ORDER)) % len(of)]
        a = 2.4 * i
        x, y = self._walkable(d["x"] + 3.0 * math.cos(a), d["y"] + 3.0 * math.sin(a))
        u = self.spawn(self.CREATURE, self.WILD_SIDE, x, y, sub=sub)
        if u is not None:
            u.home = (float(d["x"]), float(d["y"]), DEN_R)
            u.wait = 1.0 + i
        return u

    def creatures_dawn(self):
        """Game-designer review: at dawn (after the herds' regrowth) the dens refill to the match's creature count,
        enchanted creatures counting, species by DEN_ORDER (the missing ones of the 1 : 1 : 2 mix come back)."""
        alive = {}
        for c in self.units.values():
            if c.kind == self.CREATURE and c.alive:
                alive[c.sub] = alive.get(c.sub, 0) + 1
        for i in range(getattr(self, "creature_n", 0)):
            sub = DEN_ORDER[i % len(DEN_ORDER)]
            if alive.get(sub, 0) > 0:
                alive[sub] -= 1
                continue
            if self._den_creature(i) is None:
                return

    def wild_creature_count(self, v):
        """N2: 2V + 2, but never into the herds' room under the cto wild cap (30, herds + creatures): the herds keep
        their start size plus one dawn's regrowth (never starve the economy). Trims 6v6 to 8, 5v5 to 11."""
        from .fang_village import herd_regrowth
        herds = self.herds()
        room = self.MAX_WILD - sum(len([a for a in h if a.alive]) + herd_regrowth(len([a for a in h if a.alive]))
                                   for h in herds)
        return max(0, min(2 * v + 2, room))

    def creature_cap(self, v):
        """N2: 2 per vampire, 3 at level 6+ or when H / V >= 3 (the module cap, 3, and 18 in all hold too)."""
        return CAP_HIGH if v.level >= CAP_LEVEL or getattr(self, "hv_ratio", 1.0) >= CAP_RATIO else CAP_BASE

    def my_creatures(self, pid):
        return [c for c in self.units.values() if c.kind == self.CREATURE and c.alive and
                c.side == self.VAMPIRES_SIDE and c.pid == pid]

    def creature_sight(self, c):
        return SPECIES[c.sub]["sight"] if c.sub in SPECIES else fang_maps.RADII["sight_wild"]

    # ------------------------------------------------------------------------------------------- the ritual
    def start_ritual(self, u, tg=None):
        """S2 ritual: vampire; night; creature tier <= level; blood >= cost; a wild creature in reach it sees;
        cooldown; under its creature cap; not busy. Every bad case is a no-op."""
        if u.kind != self.VAMPIRE or not self.night() or u.act is not None or self.t < u.ritual_cd:
            return False
        c = self._ritual_target(u, tg)
        if c is None:
            return False
        s = SPECIES[c.sub]
        if s["tier"] > u.level or u.hp < s["cost"] or len(self.my_creatures(u.pid)) >= self.creature_cap(u):
            return False
        f = self._f()
        u.hp -= s["cost"]  # N7: spent up front (a failure spends it too)
        u.act = ("ritual", c.uid, self.t + RITUAL_S * f, self.t)
        u.ritual_cd = self.t + RITUAL_CD * f
        u.target = None
        u.mx = u.my = 0.0
        u.state = RITUAL
        u.a = math.degrees(math.atan2(c.y - u.y, c.x - u.x))
        c.held = u.act[2]
        c.mx = c.my = 0.0
        c.target = None
        return True

    def _ritual_target(self, u, tg):
        def ok(c):
            return c is not None and c.alive and c.kind == self.CREATURE and c.side == self.WILD_SIDE and \
                c.sub in SPECIES and c.held <= self.t and self._visible_to(u, c.uid) and \
                math.hypot(c.x - u.x, c.y - u.y) <= RITUAL_R
        if tg is not None:
            if not isinstance(tg, int) or isinstance(tg, bool):
                return None
            c = self.units.get(tg)
            return c if ok(c) else None
        near = [c for c in self.near(u.x, u.y, RITUAL_R) if ok(c)]
        return min(near, key=lambda c: math.hypot(c.x - u.x, c.y - u.y)) if near else None

    def ritual_tick(self, u):
        """The channel: the vampire stands still; at the end the full share rolls."""
        c = self.units.get(u.act[1])
        if c is None or not c.alive or c.side != self.WILD_SIDE:
            u.act = None
            u.state = 0
            return
        u.mx = u.my = 0.0
        u.state = RITUAL
        if self.t >= u.act[2]:
            self.end_ritual(u, 1.0)

    def break_ritual(self, u):
        """A move or a hit ends the channel early: it rolls on the share done (N7)."""
        _, _, end, start = u.act
        self.end_ritual(u, (self.t - start) / max(1e-9, end - start))

    def end_ritual(self, u, share):
        c = self.units.get(u.act[1])
        u.act = None
        u.state = 0
        if c is None or not c.alive or c.side != self.WILD_SIDE:
            return
        c.held = 0.0
        ok = self.rng.random() < ritual_odds(c.sub, u.level, share)
        if ok and len(self.my_creatures(u.pid)) < self.creature_cap(u):
            c.side, c.pid = self.VAMPIRES_SIDE, u.pid
            c.target = c.prey = c.flee = None
            c.mult = 1.0
            c.wait = 0.0
        else:
            ok = False
            if c.sub == "wolf":
                self.flee_from(c, u.x, u.y)
            else:
                c.target = u.uid  # it fights the one who tried
                c.next_strike = self.t + 1.0 * self._f()
                c.anger = (u.uid, self.t + ANGER_S * self._f())  # step 11 R2b: for ANGER_S, then back to its den
        if u.pid is not None:
            self.emit("enchant", side=self.VAMPIRES_SIDE, to=u.pid, ok=int(ok), s=c.sub)

    # ------------------------------------------------------------------------------------------- control (S2)
    def controlled(self, pid, u, cuid):
        """S2 creature control: the owner vampire's player only; day; the creature alive and enchanted."""
        if u.kind != self.VAMPIRE or self.night() or not isinstance(cuid, int) or isinstance(cuid, bool):
            return None
        c = self.units.get(cuid)
        if c is None or not c.alive or c.kind != self.CREATURE or c.side != self.VAMPIRES_SIDE or c.pid != pid:
            return None
        return c

    def creature_command(self, c, t, msg):
        if t == "stop":
            c.mx = c.my = 0.0
            c.target = c.prey = None
        elif t == "move":
            dx, dy = self._num(msg.get("dx")), self._num(msg.get("dy"))
            n = math.hypot(dx, dy)
            if n > 1:
                dx, dy = dx / n, dy / n
            if dx or dy:
                c.target = c.prey = None  # walking off lets go
            c.mx, c.my = dx, dy
        elif t == "attack":
            tg, bid = msg.get("tg"), msg.get("b")
            if tg is None and bid is None and not self.engage(c):
                b = self._wall_in_reach(c)
                if b is not None and c.target != ("b", b.bid):  # pressed again: the wind-up goes on
                    self.engage(c, bid=b.bid)
            else:
                self.engage(c, tg, bid)

    @staticmethod
    def _num(v):
        if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v:
            return 0.0
        try:
            return max(-1.0, min(1.0, float(v)))
        except OverflowError:  # a whole number no float can hold
            return 0.0

    def batters(self, c, b):
        """A creature may batter this building: a bear or boar (N5), a wall or gate (step 8) its side knows."""
        return c.kind == self.CREATURE and SPECIES.get(c.sub, {}).get("bmult", 0) > 0 and b.kind in ("wall", "gate")

    def _wall_in_reach(self, c):
        best = None
        for bid in self.vknown:
            b = self.buildings.get(bid)
            if b is None or not b.solid or not self.batters(c, b):
                continue
            d = self._rect_dist(b, c.x, c.y)
            if d <= MELEE_R and (best is None or d < best[0]):
                best = (d, b)
        return best[1] if best else None

    def building_mult(self, u):
        if u.kind == self.CREATURE:
            return SPECIES.get(u.sub, {}).get("bmult", 0.0)
        return BUILDING_MULT

    def creature_dmg(self, u):
        return SPECIES.get(u.sub, SPECIES["wolf"])["dps"]

    # ------------------------------------------------------------------------------------------- the tick
    def creature_ai(self, u, dt):
        """Every creature, every tick (before `_move`): held by a ritual, fighting, fleeing, roaming (wild); following
        its vampire (night); the player's input or a wolf's hunt (day)."""
        if u.held > self.t:
            u.mx = u.my = 0.0
            return
        if self.pair is not None and self.pair_creature(u):
            return  # VB4: one of the two at the wall
        anger = getattr(u, "anger", None)
        if anger is not None and (u.target != anger[0] or self.t >= anger[1]):
            u.anger = None
            if u.target == anger[0]:  # R2b: the anger of a failed ritual is spent: it lets that vampire go
                u.target = None
                u.path, u.preq, u.dest = [], None, None
                u.mx = u.my = 0.0
                if u.state == ATTACKING:
                    u.state = 0
        if u.target is not None:
            u.mult = 1.0
            return  # `_strike` closes in
        if u.side == self.WILD_SIDE:
            if u.flee is not None:
                u.mult = 1.0
                if math.hypot(u.flee[0] - u.x, u.flee[1] - u.y) <= FLEE_STOP or self.t >= u.flee_until:
                    u.flee = None
                    u.path, u.preq, u.dest = [], None, None
                    u.mx = u.my = 0.0
                    u.home = (u.x, u.y, DEN_R)
                else:
                    self._goto(u, *u.flee, layer="o", repath=2.0)  # pathed round rocks and trees (never a straight line)
                return
            u.mult = WANDER_MULT
            self._wander(u, dt)
            return
        u.mult = 1.0
        owner = self.units.get(self.by_pid.get(u.pid)) if u.pid in self.by_pid else None
        if owner is None or not owner.alive:
            if self.night() or u.pid in self.bots:
                u.mx = u.my = 0.0  # no vampire to follow: it stays where it is
            return
        if self.night():
            u.prey = None
            if u.pid in self.bots and self.siege_creature(u, owner):
                return  # step 11: a bot's bear / boar sent at a wall or gate at night (siege)
            if u.pid in self.bots and self.feinting(owner):
                self._halt(u)  # step 11: it waits in the dark while its vampire shows itself at the rim
                return
            tg = owner.target
            if tg is not None and not isinstance(tg, tuple) and tg in self.units and \
                    self.night_creature_may_join(u, tg) and self.engage(u, tg):
                return  # step 11: only on a lone human (never a group); buildings and beasts as built
            if math.hypot(owner.x - u.x, owner.y - u.y) > FOLLOW_R:
                self._creature_steer(u, (owner.x, owner.y), FOLLOW_R)
                if u.pid in self.bots:
                    self.night_follow_dark(u)  # step 11: a bot's creature never follows into the light it knows
            else:
                u.mx = u.my = 0.0
            return
        if u.sub == "wolf":
            self._wolf_hunt(u)
        elif u.pid in self.bots:
            self.bot_creature(u, owner)  # step 9: a bot's bear / boar batters a wall or gate the coven knows

    def flee_spot(self, c, ax, ay):
        """Where a creature runs from a threat at ax, ay: a cell it can walk to (bounded breadth-first search over the
        nav, gates shut), about FLEE_M away, the one whose bearing is nearest straight away from the threat; else the
        farthest it reached. None when it stands on no walkable cell."""
        from collections import deque
        nav = self.nav
        start = nav.cell_of(*self._walkable(c.x, c.y))
        if start < 0:
            return None
        away = math.atan2(c.y - ay, c.x - ax)
        seen = {start}
        q = deque([start])
        best = far = None
        n = 0
        while q and n < FLEE_EXPANSIONS:
            k = q.popleft()
            n += 1
            x, y = nav.center(k)
            d = math.hypot(x - c.x, y - c.y)
            if far is None or d > far[0]:
                far = (d, k)
            if d >= FLEE_MIN_M:
                off = abs((math.atan2(y - c.y, x - c.x) - away + math.pi) % (2 * math.pi) - math.pi)
                if best is None or (off, -d) < best[0]:
                    best = ((off, -d), k)
                continue  # far enough: no need to search past it
            j, i = divmod(k, nav.w)
            for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ni, nj = i + di, j + dj
                if 0 <= ni < nav.w and 0 <= nj < nav.h:
                    nk = nj * nav.w + ni
                    if nk not in seen and nav.walk[nk] and not nav.vgate[nk]:
                        seen.add(nk)
                        q.append(nk)
        pick = best[1] if best is not None else (far[1] if far is not None and far[1] != start else None)
        return nav.center(pick) if pick is not None else None

    def flee_from(self, c, ax, ay):
        """A wild creature runs off from ax, ay (a wolf that shook off a ritual, or was struck): to a reachable spot
        about FLEE_M away, pathed round rocks and trees; it gives up after FLEE_GIVEUP_S (x f)."""
        k = self.nav.cell_of(c.x, c.y)
        if k < 0 or not self.nav.walk[k]:  # wedged on a cell no path starts from: onto the nearest walkable one first
            near = self.nav.cells_near(c.x, c.y, 6)
            if near:
                c.x, c.y = self.nav.center(min(near, key=lambda q: math.hypot(self.nav.center(q)[0] - c.x,
                                                                               self.nav.center(q)[1] - c.y)))
        spot = self.flee_spot(c, ax, ay)
        c.flee = spot
        c.path, c.preq, c.dest = [], None, None
        c.flee_until = self.t + FLEE_GIVEUP_S * self._f()

    def _creature_steer(self, u, goal, stop):
        dx, dy = goal[0] - u.x, goal[1] - u.y
        d = math.hypot(dx, dy)
        if d <= stop:
            u.mx = u.my = 0.0
            return True
        u.mx, u.my = dx / d, dy / d
        return False

    def lone(self, v):
        for o in self.near(v.x, v.y, LONE_R):
            if o is not v and o.alive and o.side == self.HUMANS_SIDE and math.hypot(o.x - v.x, o.y - v.y) <= LONE_R:
                return False
        return True

    def _wolf_hunt(self, u):
        """Day: an idle wolf (no input from its player) hunts the nearest lone villager it sees, then strikes. One kill
        a day (game-designer): after it the wolf goes back to its vampire's nest area (or stays by the body) to dusk."""
        if u.kill_day == self.day:
            u.prey = None  # done hunting today: a player's wolf stays by the body unless steered, a bot's goes home
            owner = self.creature_owner(u)
            nest = owner.nest if owner is not None and owner.nest else None
            if u.pid in self.bots and nest is not None:
                if math.hypot(nest[0] - u.x, nest[1] - u.y) > NEST_HOLD_R / 2:
                    self._goto(u, nest[0], nest[1], layer="o", repath=2.0)  # pathed: round rocks and trees
                else:
                    self._halt(u)
            return
        if u.prey is not None:
            v = self.units.get(u.prey)
            if v is None or not v.alive or v.uid not in self.seen[self.VAMPIRES_SIDE] or \
                    math.hypot(v.x - u.x, v.y - u.y) > HUNT_GIVE_UP:
                u.prey = None
                u.mx = u.my = 0.0
                return
            if math.hypot(v.x - u.x, v.y - u.y) <= LEASH_R and self.engage(u, v.uid):
                u.prey = None
                return
            self._creature_steer(u, (v.x, v.y), 0.5)
            return
        if u.mx or u.my or (self.tick_no + u.uid) % 5:
            return  # the player is moving it, or not its look-round tick
        r = self.creature_sight(u)
        best = None
        for v in self.near(u.x, u.y, r):
            if v.alive and v.kind == self.VILLAGER and v.side == self.HUMANS_SIDE and self.sees(u, v):
                d = math.hypot(v.x - u.x, v.y - u.y)
                if (best is None or d < best[0]) and self.lone(v):
                    best = (d, v)
        if best is not None:
            u.prey = best[1].uid

    def creatures_phase(self, was, now):
        """The control switch: at nightfall and at its end every enchanted creature stops and drops what it did,
        so the night's follow / the day's player input start clean."""
        if (was == "night") == (now == "night"):
            return
        self.pair_over()
        for c in self.units.values():
            if c.kind == self.CREATURE and c.alive and c.side == self.VAMPIRES_SIDE:
                c.mx = c.my = 0.0
                c.target = c.prey = None

    # ------------------------------------------------------------------------------------------- hits
    def on_hurt(self, t, by, dmg):
        """Before a hit lands: nest raids (x0.5, wake; bots fight), a broken ritual, creatures answering a blow.
        Returns the damage to apply."""
        if t.kind == self.VAMPIRE:
            if self.in_own_nest(t):
                dmg *= NEST_DMG
            if t.act is not None and t.act[0] == "ritual":
                self.break_ritual(t)
            if t.state == SLEEPING and by is not None and by.alive:
                t.state = 0  # N9 default: it wakes; a bot's fights, only inside its nest's shade (`_strike`)
                t.raided = self.day  # step 9: it knows its nest was found (bot day plans)
                if t.pid is not None and t.pid not in self.bots:
                    t.waker = by.uid  # owner's hard rule 2026-12-25: a person's is only woken; striking back is their choice
                elif t.target is None:
                    t.target = by.uid
                    t.next_strike = self.t + 1.0 * self._f()
                if t.pid is not None:
                    self.emit("raid", side=self.VAMPIRES_SIDE, to=t.pid)
                if by.side == self.HUMANS_SIDE and self.in_own_nest(t):
                    self.log_nest_found(t, by)  # step 9: the results story
        elif t.kind == self.CREATURE and by is not None and by.alive and t.target is None and t.held <= self.t:
            if t.side == self.WILD_SIDE and t.sub == "wolf":
                self.flee_from(t, by.x, by.y)
            elif by.side != t.side:
                t.target = by.uid
                t.next_strike = self.t + 1.0 * self._f()
        return dmg

    def raider_near(self, v):
        """The one who woke v is still near and seen: v stays awake (the terms on which `_strike` keeps a target)."""
        by = self.units.get(v.waker)
        if by is not None and by.alive and math.hypot(by.x - v.x, by.y - v.y) <= LEASH_R and \
                (self.sees(v, by) or self.revealed(v, by)):
            return True
        v.waker = None
        return False

    def in_own_nest(self, v, known=False):
        """N9: inside its own nest = within NEST_HOLD_R of its spot and in shade (by day; any time at night).
        A burnt one is no nest until dusk, not in the thicket round it either (`known`: as far as v knows)."""
        if not v.nest or math.hypot(v.nest[0] - v.x, v.nest[1] - v.y) > NEST_HOLD_R or self.nest_burnt(v, known):
            return False
        return self.night() or self.shaded(v.x, v.y)

    def holds_nest(self, v, x, y):
        """N9: by day a vampire in its nest never follows a foe out of the nest's shade."""
        if self.night() or not v.nest or not self.in_own_nest(v, known=True):
            return False
        return math.hypot(v.nest[0] - x, v.nest[1] - y) > NEST_HOLD_R or not self.shaded(x, y)

    def creature_owner(self, c):
        """The vampire an enchanted creature serves (its kills leave evidence toward that vampire's nest)."""
        if c is None or c.kind != self.CREATURE or c.side != self.VAMPIRES_SIDE:
            return None
        v = self.units.get(self.by_pid.get(c.pid))
        return v if v is not None and v.kind == self.VAMPIRE else None

    # ------------------------------------------------------------------------------------------- evidence (N11, K2)
    def find_evidence(self, pid, k, eyes):
        """A human player's eyes find evidence within their sight range (lit range in a pool) along LOS; once found it
        is theirs (with its direction and place) until it expires, whatever happens to it later (fog rule)."""
        if not self.evidence or not eyes or eyes[0].side != self.HUMANS_SIDE:
            return
        H = self.HUMANS_SIDE
        far = max(self.sight_range(H), self.sight_range(H, True)) ** 2  # T1: the cheap range test before the light
        for e in self.evidence:
            eid = e.get("id")
            if eid is None or eid in k.ev:
                continue
            x, y = e["x"], e["y"]
            near = [eye for eye in eyes if (eye.x - x) ** 2 + (eye.y - y) ** 2 <= far]
            if not near:
                continue
            r = self.sight_range(H, self.torch_light(x, y) >= self.T_DETECT)
            for eye in near:
                if (eye.x - x) ** 2 + (eye.y - y) ** 2 > r * r:
                    continue
                gz = self._hgrid_at(x, y) + 0.3
                if not self._los_cached(("ev", eye.uid, eid), eye.x, eye.y, self.eye_z(eye), x, y, gz):
                    continue
                d = e.get("dir", 0)
                k.ev[eid] = [eid, round(x * 10), round(y * 10), 0 if e["k"] == "body" else 1, d,
                             e.get("until", self.t + self.know_forget)]
                self.trace_new(pid, eid)
                self.emit("evidence", to=pid, e=eid, kd=e["k"], w=self.dir_word(d), p=self.place_name(x, y))
                break

    @staticmethod
    def dir_word(deg):
        a = math.radians(deg)
        return SECTORS[sector(math.cos(a), math.sin(a))]

    def evidence_rows(self, k):
        """The view's "ev": evidence this player found, still within its lifetime: [id, x10, y10, 0 body / 1 carcass,
        degrees toward the nest]."""
        for eid in [i for i, r in k.ev.items() if r[5] <= self.t]:
            del k.ev[eid]
        return [r[:5] for r in k.ev.values()]

    def evidence_view(self, k):
        """`ev` (N1c): at once when this player finds one or one expires, and every 2 s, [] too. A client keeps the last."""
        rows = self.evidence_rows(k)
        if rows != k.ev_out:
            k.ev_out, k.ev_tick = rows, self.tick_no
        return {"ev": rows} if self.tick_no - k.ev_tick < self.SEND_EVERY or 14 <= self.tick_no % 40 < 14 + self.SEND_EVERY else {}

    def enchanted_seen(self, pid, me, live):
        """K2: the enchanted look only for creatures a human eye sees up close (ENCHANT_SEE_R); a vampire knows its
        own side's."""
        if me.side == self.VAMPIRES_SIDE:
            return sorted(c.uid for c in self.units.values() if c.kind == self.CREATURE and c.alive and
                          c.side == self.VAMPIRES_SIDE)
        eyes = self.eyes(pid)
        out = []
        for i in live:
            c = self.units.get(i)
            if c is not None and c.kind == self.CREATURE and c.side == self.VAMPIRES_SIDE and \
                    any(math.hypot(e.x - c.x, e.y - c.y) <= ENCHANT_SEE_R for e in eyes):
                out.append(i)
        return sorted(out)

