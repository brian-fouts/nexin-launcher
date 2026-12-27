"""Of Fire and Fang, the vampire claws with its pair ("Numbers (VB4)", points 12 to 15, in docs/arcade/of-fire-and-fang.md).

Bear and boar need 17 s for a wooden piece under three bows and only one of them gets in, for 4 s. With their vampire's
claws beside them it falls after 11 s with both alive. On top of `fang_pair` (the beasts) and `fang_visit` (its own entry):

- the piece (`_pair_piece`): the nearest to where this bot and its creatures saw most people, else to the village's middle;
- the spot (`_pair_far_ring`): dark, out of every tower's range it knows; all three wait there;
- the start (`pair_start`): whole beasts, the vampire there and fed (`pair_hunger` keeps it eating until then);
- `claw`, its own visit: to the dark's edge with the boar, out at the bear's first blow, claws until the piece falls
  (`_claw_tick`), then through the gap for one person, one blow and out by the deep kill's sum (`_follow_tick`);
- inside (`_inside_goal`): whoever sees nobody goes where this bot's side of the hunt last saw somebody, then to the middle.

Fair perception: people, bows, towers and pieces from what this bot saw (K1) and its side remembers, never from the units."""
import math

from . import fang_village
from .fang_pair import STAND_M

START_BLOOD, LATE_BLOOD, LATE_S = 0.8, 0.65, 100.0  # item 12: it starts with this much blood; from night second 100 (x f) with 0.65
WHOLE = 280.0 / 320.0  # item 13: of their full strength, together
TOWER_CLEAR_M = 30.5  # ... and out of the reach of every tower known while they gather
FAR_FROM_M, FAR_TO_M, FAR_STEP_M = 8.0, 48.0, 4.0  # that spot: so far out past the piece, one ring a think
PEOPLE_S = 60.0  # x f, item 14: people seen this recently draw the pair
CROWD_M = 8.0  # "most people": how many of them within this of each other
PIECE_TIE_M = 2.0
PIECE_TRIES = 4  # pieces with no dark spot or no dark way to it, before it gives up for a while
EDGE_M = 20.0  # the dark's edge before the piece at most this far from it
OUT_M = 6.0  # round the known line: from here on it is outside
CLAW_M = 1.8  # it claws from here, the beasts stand 1 m before the face
CLAW_BLOOD = 0.5  # item 12: breaks off below
FOLLOW_TRIES = 5
LOOK_ROUND_M = 8.0  # item 15: nobody in the middle either: round it
THERE_M = 1.5


class Assault:
    """Mixin on fang.Game (needs BotPair, BotVisit, NightGame)."""

    # ------------------------------------------------------------------------------------------- 13. whole beasts
    def _pair_whole(self, two):
        """Both strong enough, or they waited a night for it already."""
        whole = sum(c.hp for c in two) >= WHOLE * sum(c.max for c in two)
        if whole:
            return True
        self.pair_hurt = self.pair_hurt or self.day
        return self.pair_hurt < self.day

    def held_kinds(self, u):
        """The kinds of beast u needs no more of: tonight, while hurt ones wait, only those it holds a whole one of."""
        waits = self.pair_hurt == self.day
        return {c.sub for c in self.batterers(u.pid) if not waits or c.hp >= WHOLE * c.max}

    # ------------------------------------------------------------------------------------------- 14. the piece, 13. the spot
    def _known_line_box(self):
        """The box round the walls and gates its side remembers, or None."""
        rows = [row for row, _l in self.vrows.values() if row[11] and fang_village.KINDS[row[1]] in ("wall", "gate")]
        if not rows:
            return None
        return min(r[2] for r in rows), min(r[3] for r in rows), max(r[4] for r in rows), max(r[5] for r in rows)

    def _people_seen(self, u, since=-math.inf):
        """[(x, y)] inside the line where u itself or its creatures last saw somebody who stood on the ground (K1)."""
        box = self._known_line_box()
        if box is None:
            return []
        return [(e["x"], e["y"]) for e in self.knowledge(u.pid).seen.values()
                if e.get("kind") in (self.VILLAGER, self.SOLDIER, self.HERO) and not e.get("up") and e["t"] >= since and
                box[0] <= e["x"] <= box[2] and box[1] <= e["y"] <= box[3]]

    def _pair_piece(self, u, but=()):
        """The wall or gate to go for: nearest to where u saw most people, else to the middle; within 2 m, fewer bows."""
        mid = (self.m["village"]["x"], self.m["village"]["y"])
        seen = self._people_seen(u, self.t - PEOPLE_S * self._f())
        at = max(seen, key=lambda p: (sum(math.dist(p, q) <= CROWD_M for q in seen), -math.dist(p, mid)), default=mid)
        near = sorted((math.dist(at, seg), bid, seg) for bid in self.vknown
                      if bid not in but and (seg := self._known_segment(bid)) is not None and self._piece_face(bid) is not None)
        if not near:
            return None
        best = [e for e in near if e[0] <= near[0][0] + PIECE_TIE_M]
        return min(best, key=lambda e: (self.bows_near(u, *e[2]), e[0], e[1]))[1]

    def _known_towers(self):
        return [((r[2] + r[4]) / 2, (r[3] + r[5]) / 2) for r, _l in self.vrows.values()
                if r[11] and fang_village.KINDS[r[1]] == "tower"]

    def _pair_far_ring(self, call):
        """One ring of dark spots past the piece: call["spot"] once one is out of every known tower's reach, the nearest to
        the piece; with none at all the one furthest from them. False when the rings are through."""
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        bx, by = self._known_segment(call["bid"])
        r = math.hypot(bx - vx, by - vy) + call["ring"]
        out, towers, best = math.atan2(by - vy, bx - vx), call["towers"], None
        x0, y0, x1, y1 = self.play
        for i in range(-4, 5):
            a = out + i * math.pi / 12
            px, py = vx + r * math.cos(a), vy + r * math.sin(a)
            if not (x0 + 2 <= px <= x1 - 2 and y0 + 2 <= py <= y1 - 2):
                continue
            x, y = self._walkable(px, py)
            clear = min((math.hypot(tx - x, ty - y) for tx, ty in towers), default=math.inf)
            if clear < TOWER_CLEAR_M and call["far"] is not None and clear <= call["far"][0]:
                continue
            if self.light_known().pool(x, y) >= self.T_DETECT:
                continue
            if clear < TOWER_CLEAR_M:
                call["far"] = (clear, (x, y))
                continue
            d = math.hypot(x - bx, y - by)
            if best is None or d < best[0]:
                best = (d, (x, y))
        call["ring"] += FAR_STEP_M
        if best is not None:
            call["spot"] = best[1]
        elif call["ring"] > FAR_TO_M:
            if call["far"] is None:
                return False
            call["spot"] = call["far"][1]
        return True

    def _pair_edge(self, u, bid):
        """(metres of light, the dark spot nearest to the piece, where it claws from)."""
        front = self._claw_front(bid, self._piece_face(bid))
        ent = self._visit_entry(u, *front, EDGE_M, start=0.0, gap=0.0)
        return (*ent, front) if ent is not None else None

    def _claw_front(self, bid, face):
        x0, y0, x1, y1 = self.vrows[bid][0][2:6]
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        dx, dy = face
        return cx + dx * ((x1 - x0) / 2 + CLAW_M), cy + dy * ((y1 - y0) / 2 + CLAW_M)

    def _piece_face(self, bid):
        """The face the three strike this piece from, (dx, dy): the one away from the village's middle, else the other, where
        its side knows a way from outside to every place before it. None: neither, as at the side of a wall that goes round
        a building."""
        x0, y0, x1, y1 = self.vrows[bid][0][2:6]
        cx, cy, out = (x0 + x1) / 2, (y0 + y1) / 2, self._known_outside()
        wide = x1 - x0 >= y1 - y0
        k = 1 if (cy >= self.m["village"]["y"] if wide else cx >= self.m["village"]["x"]) else -1
        for face in ((0, k), (0, -k)) if wide else ((k, 0), (-k, 0)):
            x, y = self._claw_front(bid, face)
            if out is None or all(self.nav.cell_of(x + s * abs(face[1]), y + s * abs(face[0])) in out for s in (-STAND_M, 0, STAND_M)):
                return face
        return None

    def _known_outside(self):
        """The cells round the line its side remembers that are walked to from outside, by what it remembers of buildings;
        None without a line. Worked out once a change of that."""
        if self._outside[0] == self.vknown_ver:
            return self._outside[1]
        box, nav, out = self._known_line_box(), self.nav, None
        if box is not None:
            built, walk = self._known_built(), nav.static_walk
            w, c = nav.w, nav.cell
            i0, j0 = max(0, int((box[0] - OUT_M - nav.x0) // c)), max(0, int((box[1] - OUT_M - nav.y0) // c))
            i1, j1 = min(w - 1, int((box[2] + OUT_M - nav.x0) // c)), min(nav.h - 1, int((box[3] + OUT_M - nav.y0) // c))
            free = {k for j in range(j0, j1 + 1) for k in range(j * w + i0, j * w + i1 + 1) if walk[k] == 1} - built
            rim = {j * w + i for j in (j0, j1) for i in range(i0, i1 + 1)} | {j * w + i for j in range(j0, j1 + 1) for i in (i0, i1)}
            todo = list(rim & free)
            out = set(todo)
            free -= out
            while todo:
                k = todo.pop()
                for n in (k - 1, k + 1, k - w, k + w):
                    if n in free:
                        free.discard(n)
                        out.add(n)
                        todo.append(n)
        self._outside = (self.vknown_ver, out)
        return out

    # ------------------------------------------------------------------------------------------- 12. the start
    def _lead_waits(self, u):
        """u called a pair that hasn't set out, and there is still time to go with it."""
        from .fang_nightgame import BEAST_BY_S
        p = self.pair
        return p is not None and p["lead"] == u.uid and p["sent"] is None and self.night() and \
            self.night_t() < BEAST_BY_S * self._f()

    def pair_hunger(self, u):
        """The blood share it eats up to before it goes with its pair, or 0."""
        if not self._lead_waits(u):
            return 0.0
        return START_BLOOD if self.night_t() < LATE_S * self._f() else LATE_BLOOD

    def pair_start(self):
        """They are all there: True when the beasts set out now; `with` says whether their vampire does."""
        from .fang_nightgame import BEAST_BY_S
        p = self.pair
        u = self.units.get(p["lead"])
        if self.night_t() >= BEAST_BY_S * self._f() or u is None or not u.alive or u.pid not in self.bots:
            return True
        v, wait = self.visit_of(u), self.bn(u)["wait"]
        if v["stage"] in ("done", "skipped"):
            return True
        if u.hp < self.pair_hunger(u) * u.max or u.act is not None or u.target is not None or u.flee is not None or \
                v["stage"] not in ("wait", "approach") or v["kind"] is not None or wait is None or \
                math.hypot(wait[0] - u.x, wait[1] - u.y) > 2.5:
            return False
        p["with"] = p["edge"] is not None
        return True

    def lead_wait(self, u, st):
        """One think of the vampire that called the pair, until they set out: eats, or stands in the dark with them."""
        p = self.pair
        if u.hp < self.pair_hunger(u) * u.max:
            st["wait"] = None
            return False
        if st["wait"] is None:
            from .fang_botnight import SHOT_M
            if not any(math.dist(q, p["spot"]) < SHOT_M for q in st["shot"]):
                st["wait"] = p["spot"]
            elif self.t >= st["wait_next"]:  # an arrow found it there
                st["wait"] = self._siege_wait(u, p["bid"])
                st["wait_next"] = self.t + 2.0
            if st["wait"] is None:
                return False
            st["lead_next"] = -math.inf
            st["lead_way"] = self.round_way(u, *st["wait"])
        x, y = st["wait"]
        if math.hypot(x - u.x, y - u.y) <= THERE_M:
            self._halt(u)
            return True
        if not st.get("lead_way") or not self.round_go(u, st["lead_way"]):
            st["lead_way"] = None
            if self.t >= st.get("lead_next", -math.inf):  # a new light in its way: worked out anew, once a second
                st["lead_way"], st["lead_next"] = self.round_way(u, x, y), self.t + 1.0
            self._halt(u)
        return True

    # ------------------------------------------------------------------------------------------- 12. at the wall
    def claw_begin(self, u):
        """It sets out with its pair: an entry of its visit."""
        p, v = self.pair, self.visit_of(u)
        self.feint_cancel(u)
        u.prey = u.target = u.goal = None
        u.hits_taken = u.blows_taken = 0
        depth, stand, front = p["edge"]
        v.update(kind="claw", prey=None, bid=p["bid"], claim=False, wound=False, sent=False, at=front, stand=stand, depth=depth, sum=depth,
                 run=depth, via=None, thru=False, exit=None, exit2=None, exits=[], sab=None, way=self.round_way(u, *stand) or [stand],
                 lit=0.0, lit_t=None, blows=0, engaged=None, clean=False, spot=None, hide=False, open=False, edge=None,
                 fell=None, gap=p["gap"], hunt={"goal": None, "been": [], "round": 0})
        v["entries"] += 1
        self._halt(u)
        self._visit_stage(v, "claw")

    def _claw_tick(self, u, v):
        if v["fell"] is not None:
            return self._follow_tick(u, v)
        there = math.hypot(v["at"][0] - u.x, v["at"][1] - u.y) <= 0.3 or v["engaged"] is not None and u.target is None
        if self._known_segment(v["bid"]) is None or there and v["bid"] not in self.buildings:  # it fell, as its side or it itself sees: from here its light counts
            v.update(fell=self.t, lit=0.0, lit_t=None, via=v["gap"])
            u.target = None
            return self._follow_tick(u, v)
        if u.target == ("b", v["bid"]):
            return None
        u.target = None
        p = self.pair
        if p is not None and p["blow"] is None and all(m["stage"] in ("wall", "near", "wait") for m in p["of"].values()):
            way = v["way"]
            while len(way) > 1 and math.hypot(way[0][0] - u.x, way[0][1] - u.y) <= 2.0:
                way.pop(0)
            if len(way) == 1 and math.hypot(way[0][0] - u.x, way[0][1] - u.y) <= 1.0:
                self._halt(u)
            else:
                self._goto(u, *way[0], layer="o", repath=1.0)
            return None
        if self.engage(u, None, v["bid"]):
            v["engaged"] = self.t
            self._halt(u)
        elif math.hypot(v["at"][0] - u.x, v["at"][1] - u.y) <= 0.3:
            self._visit_out(u, v, "gone")
        else:
            self._goto(u, *v["at"], layer="o", repath=1.0)
        return None

    # ------------------------------------------------------------------------------------------- 15. inside
    def beasts_inside(self, u):
        """A beast of its own lives inside the line: half the arrows go there."""
        p = self.pair
        return p is not None and any(m["stage"] == "in" and (c := self.units.get(uid)) is not None and c.alive and c.pid == u.pid
                                     for uid, m in p["of"].items())

    def _follow_tick(self, u, v):
        """Through the gap for one person: whoever it sees that the deep kill's sum allows, else on to where they were."""
        f, (gx, gy) = self._f(), v["gap"]
        if not v["thru"]:
            v["thru"] = math.hypot(gx - u.x, gy - u.y) <= 0.8
            if not v["thru"]:
                self._goto(u, gx, gy, layer="o", repath=1.0)
        if not self.thinks(u):
            if v["thru"] and u.path and u.dest is not None:
                self._goto(u, *u.dest, layer="o", repath=math.inf)
            return None
        out = math.dist(v["gap"], v["stand"])
        if not self.aim_room(u):
            return self._visit_out(u, v, "aim")
        humans = self._seen_humans(self.bot_live(u))
        near = sorted((math.hypot(x.x - u.x, x.y - u.y), x.uid, x) for x in humans if x.post is None and x.hp <= self.blow_dmg(u, x))
        for d, uid, x in near[:FOLLOW_TRIES]:
            back = math.hypot(x.x - gx, x.y - gy) + out
            s = (d + back) / 4.5
            if s + 1.0 <= self._light_left(v) / f and not self._claimed(u, uid, x.x, x.y) and self.deep_affords(u, x, x.x, x.y, humans, s):
                v.update(kind="deep", prey=uid, bid=None, claim=True, at=(x.x, x.y), depth=back, sum=back, lit_t=self.t, engaged=None, blows=0)
                u.prey = uid
                return self._visit_stage(v, "contact")
        back = (math.hypot(gx - u.x, gy - u.y) + out) / 4.5
        if back + 1.5 >= self._light_left(v) / f or not self.deep_affords(u, None, u.x, u.y, humans, back + 1.0):
            return self._visit_out(u, v, "nobody")
        if v["thru"]:
            goal = self._inside_goal(u, u, v["hunt"])
            self._goto(u, *goal, layer="o", repath=1.0)
        return None

    def _inside_goal(self, c, u, hunt):
        """Where c, that sees nobody, looks next: the nearest place where u saw somebody last, then the middle, then round it."""
        g = hunt["goal"]
        if g is not None and math.hypot(g[0] - c.x, g[1] - c.y) > THERE_M and self.t < hunt["until"]:
            return g
        if g is not None:
            hunt["been"].append(g)
        been = hunt["been"]
        vx, vy = self.m["village"]["x"], self.m["village"]["y"]
        left = [q for q in self._people_seen(u) if all(math.dist(q, b) > 3.0 for b in been)] if hunt["round"] == 0 else []
        if left:
            g = min(left, key=lambda q: math.hypot(q[0] - c.x, q[1] - c.y))
        elif hunt["round"] == 0:
            g, hunt["round"] = (vx, vy), 1
        else:
            a = math.atan2(c.y - vy, c.x - vx) + math.pi / 2
            g, hunt["round"] = (vx + LOOK_ROUND_M * math.cos(a), vy + LOOK_ROUND_M * math.sin(a)), hunt["round"] + 1
        hunt["goal"] = g = self._walkable(*g)
        hunt["until"] = self.t + (math.hypot(g[0] - c.x, g[1] - c.y) / 3.0 + 3.0) * self._f()  # (no way there: the next)
        return g
