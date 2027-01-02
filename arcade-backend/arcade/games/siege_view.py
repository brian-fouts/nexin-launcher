"""Nexin Siege: what one page is told (tech N, V). Decided here, never by the page.

An update is written as text by hand: a row that several people get is written once a step and shared (T4). Everything that could count
hidden things up is numbered per viewer: shots, turrets and updates, so nothing in an update changes when something hidden does (V11).

  u   this update's number; the page sends the last one it got back as `c`
  s   the server's step;  a: the last of your inputs it used
  me  [number, alive, x, y, vx, vy, facing (your own, in mm, mm/s, 1/1000 rad), health, ammo, reload in steps, steps until you come back,
      energy (1/100), steps until it refills, run dry, ms until the gun can fire, steps until it is up again after a sprint, the speed you
      may not pass (cm/s, 0: none), the safe area you come back in (-1: any), weapon in hand, rounds kept for it (-1: endless), grenades,
      medkits, steps the medkit still works, weight (10 g), money, what your tool can do (1 heal a teammate, 2 you, 3 build or repair), steps until the next
      grenade, steps the gun still counts as firing, ms the guns put away still wait, top speed (cm/s), then an infiltrator's steps: how far the
      scope is up, how far he is invisible, how long he is still shown, how long he has aimed; then smoke grenades, charges
      of his pulse, steps until he can use the next]: all that siege_move.drive needs to go on from here
  w   what you have, when it changed: see siege_gear.Pack.told;  p: money for deeds, once: [what for, how much]
  t   your side, all of them: [number, x, y (cm), facing (1/100 rad), look, doing, health]; look: class + 8 x weapon + 128 x (armour + 1);
      doing: 1 shooting, 2 healing, 4 a medkit, 8 building, 16 invisible or turning so, 32 looking through a scope, 128 an energy core on him,
      256 in smoke, 64 (an enemy) only a sensor of yours finds him: as with one who turned invisible, he is gone from the page at once when he is told of no more
  e   enemies in view, soldiers or creatures: the same without health. Who is no longer listed is shown where he was last seen.
      An invisible one isn't here, nor in anything else of this (V5), unless a sensor of your side finds him: then as anybody else
  h   a shimmer close before you: [a number, new each time, x, y to half a metre, how strong: 1 to 3]. Nothing tells who it is, or that it was there before
  b   shots that just came into view, once: [id, x, y, vx, vy (cm), weapon, bounces left, steps it crosses low cover, steps left, your side's];
      one of your own ends with the input it was fired on and which pellet of it it is. A grenade's steps left are those until it goes off, or opens, and
      those it crosses low cover those it still flies
  z   of these, what a pulse flung away, as soon as you see it: [id, x, y, vx, vy, bounces left, steps it crosses low cover, steps left, your side's]
  o   smoke that just came into view, once: [id, x, y (cm), steps since it opened, and if you threw it the input that was on]. The page knows the rest (siege_smoke.py)
  x   ids of shots that ended where the page can't work it out
  q   what is built, when it came into view or changed, your side's wherever it is: [id, kind, x, y, facing, your side's, built (%), health (%)]. Of an
      enemy's only how damaged it looks: 100, 50 or 20
  y   what of it is gone, as soon as you see the place: [id, 0 gone, 1 destroyed just now, 2 fell apart just now]
  r   the vehicle you sit in: [its number, your seat (0 you steer, 1 you have its gun), x, y (mm), facing (1/10000 rad), speed along its nose (mm/s)]:
      all that siege_move.roll needs to go on from here
  c   vehicles, your side's wherever they are and others in view, finished or not, in every update as people are: [number, kind, x, y (cm), facing (1/1000 rad),
      where its gun points (1/100 rad), your side's, built (%), money paid for it, health (%; of others only how damaged it looks: 100, 50, 25 or 15), who steers, who is at its gun (0: nobody)]
  p can hold ["no", why] too: what you wanted to put down wasn't (siege_works.Works.place)
  f   what happened in view: [kind, x, y, body]; a vehicle that is hit: ["dent", x, y, way, how hard], and that blows up: ["wreck", x, y], and news without a place: [kind, killer, killed, weapon]
  m   the match, as its mode tells everybody, when it changed;  k: with it, everybody's [number, kills, deaths]

More than 2 m of smoke hides all of this but your own side and what flies: who and what is in it or behind it, and that a shot hit somebody there.

A shot that ends in a body nobody on this page can see flies on there, in the fog: telling the page would give the body away. It ends (x)
when the place it would be at by now comes into view.

Through a scope (V10) the box is as large as ever, but out along his aim; lines of sight still start at his soldier, and nothing near him
is told of (siege_sight.Far)."""
import json
import math

from . import siege_data as D
from .siege_sight import FH, FW, SPAN
from .siege_smoke import WAYS, hidden
from .siege_works import LATELY

UNCONFIRMED_MAX = 8  # updates on their way: 0.53 s. With more, the page gets none until it confirms (tech T9)
PRUNE_EVERY = 16


class Viewer:
    """One open page. What it already has, so that it gets everything once."""
    def __init__(self, pid):
        self.pid = pid
        self.seq = self.confirmed = 0
        self.known: dict = {}  # shot -> its number for this page
        self.things: dict = {}  # what is built -> [its number for this page, the version it has, x, y, your side's]
        self.turned: dict = {}  # shot -> how many of its pulses it knows of
        self.smoke: dict = {}  # cloud -> its number for this page
        self.next_id = 1
        self.cars: dict = {}  # vehicle -> its number for this page
        self.glints: dict = {}  # a shimmer it is shown -> its number for this page
        self.since = None  # the last event it was asked about
        self.match = -1  # the version of `m` it has
        self.pack = None  # the version of what you have
        self.paid = None  # the number of the last money it was told of

    def confirm(self, n) -> None:
        if type(n) is int and self.confirmed < n <= self.seq:
            self.confirmed = n

    def waits(self) -> bool:
        return self.seq - self.confirmed > UNCONFIRMED_MAX

    def car(self, c) -> int:
        n = self.cars.get(c.id)
        if n is None:
            n = self.cars[c.id] = self.number()
        return n

    def number(self) -> int:
        n = self.next_id
        self.next_id = n + 1
        return n


class Views:
    """The shared texts of one step."""
    def __init__(self, field):
        self.field = field
        self.at = -1
        self.enemy: dict = {}  # number -> text
        self.own: list = []  # (team, number, text with health) of every living soldier
        self.sides: dict = {}  # friends -> their rows

    def rows(self):
        f = self.field
        if self.at == f.steps:
            return
        self.at = f.steps
        self.enemy, self.own, self.sides = enemy, own, _ = {}, [], {}
        for s in f.bodies.values():
            if s.alive:
                row, doing = f"[{s.n},{s.x * 100:.0f},{s.y * 100:.0f},{s.a * 100:.0f},{s.look},", s.doing if s.firing <= 0 else s.doing | 1
                if f.steps - s.chokes < 3:
                    doing |= 256
                own.append((s.team, s.n, f"{row}{doing},{s.hp:.0f}]"))
                if s.veiled:  # only who found him gets this: he stands there like anybody
                    doing = doing & ~16 | 64
                elif doing & 2 and s.tends:
                    doing &= ~2
                enemy[s.n] = f"{row}{doing}]"

    def text(self, v: Viewer, me, events, news, match_v: int, match: str, must: bool = False):
        """This page's next update, or None while it hasn't confirmed the last ones. `me`: its soldier, None before it has one.
        `events` at a place and `news` for all: see siege.py; `match`: the mode's part and its version; `must`: confirmed or not."""
        if v.waits() and not must:
            return None
        self.rows()
        f = self.field
        steps = f.steps
        v.seq += 1
        out = [f'{{"u":{v.seq},"s":{steps}']
        if v.match != match_v:
            v.match = match_v
            out.append(f',"m":{match}')
        since, v.since = v.since, max(events[-1][0] if events else 0, news[-1][0] if news else 0, v.since or 0)
        if me is None:
            return "".join(out) + "}"
        x, y, w, h = me.x, me.y, me.half_w + D.VIEW_MARGIN, me.half_h + D.VIEW_MARGIN
        x0, x1, y0, y1 = x - w, x + w, y - h, y + h
        out.append(f',"a":{me.ack},"me":[{me.n},{1 if me.alive else 0},{x * 1000:.0f},{y * 1000:.0f},{me.vx * 1000:.0f},{me.vy * 1000:.0f},'
                   f'{me.a * 1000:.0f},{me.hp:.0f},{me.ammo},{me.reload},{max(0, me.back) * D.TICK:.0f},'
                   f'{me.energy * 100:.0f},{me.rest},{1 if me.tired else 0},{int(max(0, me.cool) * 1000)},{me.up},'
                   f'{0 if me.cap > 99 else me.cap * 100:.0f},{-1 if me.pad is None else me.pad},{me.w.n},{me.spare},{me.grenades},{me.pack.kits},{me.kitting},'
                   f'{me.kg * 100:.0f},{int(me.pack.money)},{me.heal},{me.thrown},{max(0, me.firing)},{int(max(0, me.away) * 1000)},{me.j.top * 100:.0f},{me.scope},{me.veil},{me.shown},{me.aim},{me.smokes},{me.pulses},{me.pushed}]')
        if v.pack != me.pack.v:
            v.pack = me.pack.v
            me.stow()
            out.append(f',"w":{json.dumps(me.pack.told(), separators=(",", ":"))}')
        if me.rides:
            c, seat = me.rides
            out.append(f',"r":[{v.car(c)},{seat},{c.x * 1000:.0f},{c.y * 1000:.0f},{math.remainder(c.a, math.tau) * 10000:.0f},{c.v * 1000:.0f}]')
        last = me.paid[-1][0] if me.paid else 0
        if v.paid != last:
            if v.paid is not None:
                out.append(f',"p":{json.dumps([[k, n] for i, k, n in me.paid if i > v.paid], separators=(",", ":"))}')
            v.paid = last
        mates = f.friends(me.team)
        rows = self.sides.get(mates)
        if rows is None:
            rows = self.sides[mates] = [(n, r) for t, n, r in self.own if t in mates]
        mine = [r for n, r in rows if n != me.n]
        if mine:
            out.append(f',"t":[{",".join(mine)}]')
        if me.ox or me.oy or me.scope:
            sees, span, base = f.sight.far(int(x), int(y)), f.sight.n, 0
            x0, x1, y0, y1 = x0 + me.ox, x1 + me.ox, y0 + me.oy, y1 + me.oy
        else:  # field[(cy - y + FH) * SPAN + cx - x + FW], with what stays the same taken together
            sees, span, base = f.sight.field(int(x), int(y)), SPAN, (FH - int(y)) * SPAN + FW - int(x)
        if sees is None:  # too many new places to look from this step: nothing new until the next
            v.since = since
            return "".join(out) + "}"
        smoke = None
        if f.clouds or v.smoke:
            rows, v.smoke = [], {c.id: v.smoke[c.id] for c in f.clouds if c.id in v.smoke}
            for c in f.clouds:
                if c.id not in v.smoke and any(x0 <= cx <= x1 and y0 <= cy <= y1 and sees[int(cy) * span + int(cx) + base] for cx, cy in _rim(c)):
                    v.smoke[c.id] = n = v.number()
                    rows.append(f"[{n},{c.x * 100:.0f},{c.y * 100:.0f},{c.age}{f',{c.n}' if c.by is me and c.n >= 0 else ''}]")
            if rows:
                out.append(f',"o":[{",".join(rows)}]')
            smoke = f.clouds
        if f.cars.all:
            rows = []
            for c in f.cars.all:
                ours = c.team in mates
                if ours or any(x0 <= cx <= x1 and y0 <= cy <= y1 and sees[int(cy) * span + int(cx) + base] and not (smoke and hidden(smoke, x, y, cx, cy)) for cx, cy in c.ends()):
                    rows.append(f"[{v.car(c)},{c.row(steps, ours)}]")
            if rows:
                out.append(f',"c":[{",".join(rows)}]')
        enemy = self.enemy
        foes = [(o.n, enemy[o.n]) for o in f.grid.near(x0, y0, x1, y1) if o.team not in mates and x0 <= o.x <= x1
                and y0 <= o.y <= y1 and sees[int(o.y) * span + int(o.x) + base] and o.alive
                and (not o.veiled or o.found & mates) and not (smoke and hidden(smoke, x, y, o.x, o.y))]
        if foes:
            foes.sort()
            out.append(f',"e":[{",".join([r for _, r in foes])}]')
        if me.glints or v.glints:
            rows, had, v.glints = [], v.glints, {}
            for n, steps_ in me.glints.items():
                o = f.soldiers.get(n)
                if steps_ >= D.SHIMMER_STEPS and o is not None and o.veiled and me.alive:
                    k = v.glints[n] = had.get(n) or v.number()
                    rows.append(f"[{k},{round(o.x * 2) * 50},{round(o.y * 2) * 50},{D.glint(math.hypot(o.x - x, o.y - y))}]")
            if rows:
                out.append(f',"h":[{",".join(rows)}]')
        known = v.known
        new = [q for q in f.air.near(x0, y0, x1, y1) if q.id not in known and x0 <= q.x <= x1 and y0 <= q.y <= y1
               and sees[int(q.y) * span + int(q.x) + base]]
        if new:
            new.sort(key=_by_id)
            rows = []
            for q in new:
                known[q.id] = n = v.number()
                if q.turn:
                    v.turned[q.id] = q.turn
                at, row = q.row
                if at != steps:
                    row = f"{q.x * 100:.0f},{q.y * 100:.0f},{q.vx * 100:.0f},{q.vy * 100:.0f},{q.w.n},{q.bounces},{q.over},{q.left}"
                    q.row = (steps, row)
                rows.append(f"[{n},{row},{1 if q.team in mates else 0}{f',{q.n},{q.p}' if q.by is me and q.n >= 0 else ''}]")
            out.append(f',"b":[{",".join(rows)}]')
        if f.flung:
            rows = []
            for q in f.flung:
                if q.id in known and v.turned.get(q.id, 0) != q.turn and x0 <= q.x <= x1 and y0 <= q.y <= y1 and sees[int(q.y) * span + int(q.x) + base]:
                    v.turned[q.id] = q.turn
                    rows.append(f"[{known[q.id]},{q.x * 100:.0f},{q.y * 100:.0f},{q.vx * 100:.0f},{q.vy * 100:.0f},{q.bounces},{q.over},{q.left},{1 if q.team in mates else 0}]")
            if rows:
                out.append(f',"z":[{",".join(rows)}]')
        gone = [str(known.pop(i)) for _, i, ex, ey in f.ended if i in known and x0 <= ex <= x1 and y0 <= ey <= y1
                and sees[int(ey) * span + int(ex) + base] and not (smoke and hidden(smoke, x, y, ex, ey))]
        if f.spent:
            gone += [str(known.pop(q.id)) for q in f.spent if q.id in known and x0 <= q.x <= x1 and y0 <= q.y <= y1
                     and sees[int(q.y) * span + int(q.x) + base] and not (smoke and hidden(smoke, x, y, q.x, q.y))]
        if gone:
            out.append(f',"x":[{",".join(gone)}]')
        if v.seq % PRUNE_EVERY == 0 and known:
            live = {q.id for q in f.shots}
            live.update([e[1] for e in f.ended])
            live.update([q.id for q in f.spent])
            live.update([q.id for q in f.lobs])
            v.known = {k: n for k, n in known.items() if k in live}
            v.turned = {k: n for k, n in v.turned.items() if k in live}
        works = f.works
        if works.all or v.things:
            rows, things, lately = [], v.things, steps - LATELY
            for t in works.all.values():
                has, ours = things.get(t.id), t.team in mates
                if (has is None or has[1] != t.v) and (ours or x0 <= t.x <= x1 and y0 <= t.y <= y1 and sees[int(t.y) * span + int(t.x) + base] and not (smoke and hidden(smoke, x, y, t.x, t.y))):
                    if has is None:
                        has = things[t.id] = [v.number(), t.v, t.x, t.y, ours]
                    has[1] = t.v
                    rows.append(f"[{has[0]},{t.row(ours)}]")
            if rows:
                out.append(f',"q":[{",".join(rows)}]')
            rows = []
            for i in [i for i in things if i not in works.all]:
                n, _, tx, ty, ours = things[i]
                if ours or x0 <= tx <= x1 and y0 <= ty <= y1 and sees[int(ty) * span + int(tx) + base] and not (smoke and hidden(smoke, x, y, tx, ty)):
                    del things[i]
                    step, how = works.gone.get(i, (-99, 0))
                    rows.append(f"[{n},{how if step >= lately else 0}]")
            if rows:
                out.append(f',"y":[{",".join(rows)}]')
        if since is not None:
            seen = []
            for n, ex, ey, text, hit in reversed(events):
                if n <= since:
                    break
                if hit is not None and hit[3] == me.n or x0 <= ex <= x1 and y0 <= ey <= y1 and sees[int(ey) * span + int(ex) + base] \
                        and not (smoke and hidden(smoke, x, y, ex, ey)):
                    if hit is not None:  # the place is in view: is the body too?
                        hx, hy, team, who, bare = hit
                        if who != me.n and team not in mates and not (x0 <= hx <= x1 and y0 <= hy <= y1 and sees[int(hy) * span + int(hx) + base] and not (smoke and hidden(smoke, x, y, hx, hy))):
                            text = bare
                    seen.append((n, text))
            for n, text in reversed(news):
                if n <= since:
                    break
                seen.append((n, text))
            if seen:
                seen.sort()
                out.append(f',"f":[{",".join([text for _, text in seen])}]')
        return "".join(out) + "}"


def _rim(c) -> list:
    """Places of a cloud, to ask whether any of it is in view: its middle, and eight all round at its edge."""
    return [(c.x, c.y), *((c.x + math.cos(i * math.tau / WAYS) * d, c.y + math.sin(i * math.tau / WAYS) * d)
                          for i in range(0, WAYS, WAYS // 8) for d in (max(0.0, min(c.ways[i], D.SMOKE_R) - 0.2),))]


def _by_id(q):
    return q.id
