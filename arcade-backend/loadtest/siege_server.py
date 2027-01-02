"""Nexin Siege under load, the server's side (tech G1): one match in a process of its own, with the arcade's real room, consumer and daphne,
and exact timings instead of Prometheus' buckets. Nothing here is registered anywhere: the game is in this process' catalog only.

  python -m loadtest.siege_server --people 24 --bots 16 --scene base --seconds 60 --port 8040

It waits for all people, lets them fight for --warm seconds, measures --seconds, prints one line of JSON (RESULT {...}) and stops.
Scenes: `base`, everybody and 8 turrets in the central base, back at once; `hall`, the same with the base's inner walls and crates
taken away, so that everybody sees everybody (worse than any real map); `spread`, over the whole map with the real waits;
`open`, the same as `base` on the widest open ground, with room for cars to drive and nothing built by the test;
`hunt`, Bug Hunt's last surge without an end (its server side, SIEGE_HUNT=1, --map the-diggings);
`walkers`, people on one side and --walkers chasing bodies without guns in the central base (a stand-in for Bug Hunt).
Run it with scripts/siege-load.sh, never on a worker with a match."""
import argparse
import gc
import json
import math
import os
import random
import resource
import sys
import threading
import time

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
os.environ["NEXIN_HEARTBEAT"] = "0"
os.environ.pop("METRICS_PORT", None)


class Recorder:
    """Stands in for one of metrics.py's histograms: every value, while the match is measured."""
    on = False

    def __init__(self):
        self.values: list = []

    def labels(self, *_):
        return self

    def observe(self, v):
        if Recorder.on:
            self.values.append(v)

    def ms(self) -> dict:
        v = sorted(self.values) or [0.0]
        return {"median": round(1000 * v[len(v) // 2], 2), "p95": round(1000 * v[int(len(v) * 0.95)], 2),
                "p99": round(1000 * v[int(len(v) * 0.99)], 2), "max": round(1000 * v[-1], 2), "mean": round(1000 * sum(v) / len(v), 3), "n": len(v)}


class Matchmaker:
    """Every ticket is good and says who you are. Tickets load-0 to load-<people - 1> are for the first match, the next ones for the second."""
    def __init__(self, people):
        self.sessions, self.people = [], people

    def post(self, path, body):
        if path == "tickets/validate":
            name = str(body["ticket"])[:24]
            i = int(name.rpartition("-")[2]) // self.people
            return {"session_id": self.sessions[i], "identity_id": name, "name": name, "role": "player", "kind": "alias"}
        return {}


def rss_mb() -> float:
    try:
        with open("/proc/self/status") as f:
            return round(next(int(line.split()[1]) for line in f if line.startswith("VmRSS")) / 1024, 1)
    except OSError:
        return round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2 ** 20, 1)


def throttled() -> int:
    """Microseconds the pod's CPU limit held it back: must not grow, or the limit was measured instead of the Pi."""
    try:
        with open("/sys/fs/cgroup/cpu.stat") as f:
            return next(int(line.split()[1]) for line in f if line.startswith("throttled_usec"))
    except (OSError, StopIteration):
        return 0


def open_hall(m) -> None:
    """Takes everything inside the central base away."""
    b, cells = m.bases[0], bytearray(m.cells)
    for y in range(b["y"] + 1, b["y"] + b["h"] - 1):
        cells[y * m.size + b["x"] + 1:y * m.size + b["x"] + b["w"] - 1] = bytes(b["w"] - 2)
    m.cells = m.plain = bytes(cells)
    m.free_feet = m._free(lambda i: m.cells[i] in (1, 2, 4))
    m.free_shot = m._free(lambda i: m.cells[i] in (1, 2) or m.haven[i])


def game_class(args):
    from arcade.games import siege, siege_data as D
    from arcade.games.siege_cars import Car
    from arcade.games.siege_field import Body
    from arcade.games.siege_bots import Goal
    from arcade.games.siege_move import fit, move
    D.PEOPLE_MAX = max(D.PEOPLE_MAX, args.people)
    from loadtest.siege_clients import open_ground
    FOES = 900  # a team nobody is on

    class Walker(Body):
        """Runs at the nearest soldier it knows of and hits it. No gun."""
        def __init__(self, n):
            super().__init__(n, FOES, 9, 0.4, 100)
            self.target, self.wait, self.back = None, 0.0, 0.0

        def act(self, field):
            if not self.alive:
                self.back -= D.DT
                if self.back <= 0:
                    self.x, self.y = field.rng.choice(field.starts)
                    self.vx = self.vy = 0.0
                    self.hp, self.alive, self.back = 100, True, 1.0
                return
            if (field.steps + self.n) % 6 == 0:
                best, self.target = 1e9, None
                for s in field.grid.near(self.x - 19.5, self.y - 10, self.x + 19.5, self.y + 10):
                    d = (s.x - self.x) ** 2 + (s.y - self.y) ** 2
                    if s.team != FOES and d < best and field.sight.sees(self.x, self.y, s.x, s.y):
                        best, self.target = d, s
            s = self.target
            x, y = (s.x, s.y) if s is not None and s.alive else field.m.toward(field.m.named("centre"), self.x, self.y)
            self.a = math.atan2(y - self.y, x - self.x)
            move(field.m, self, D.FWD, self.a, 5.0, 1.0, self.r)
            self.wait -= D.DT
            if s is not None and s.alive and self.wait <= 0 and math.hypot(x - self.x, y - self.y) < 1.2:
                self.wait, self.firing = 1.0, 8
                s.hp = max(1, s.hp - 10)  # nobody dies of it here: all 24 stay in the fight
            elif self.firing > 0:
                self.firing -= 1

    class Game(siege.Game):
        def __init__(self, settings, rng=None):
            super().__init__(settings, random.Random(args.seed))
            self.surges = False  # Bug Hunt: everybody was there once
            self.crew: dict = {}  # team -> who of it rides
            self.used: dict = {}  # what people and bots did while it was measured: bought, throw, boom, rocket
            self.mode.unlock, self.mode.need = 0, lambda team: 9999  # the match must not end while it is measured
            f, m = self.field, self.map
            raze = f.works.raze

            def counted(b, how):
                self._use("destroyed" if how == 1 else "replaced")
                raze(b, how)
            f.works.raze = counted
            work = f.works.work

            def worked(s, b):
                was = b.done
                work(s, b)
                self._use("repair_steps" if was >= 1 else "build_steps")
                if was < 1 <= b.done:
                    self._use("finished")
            f.works.work = worked
            if args.scene in ("spread", "hunt"):
                return
            b = m.bases[0]
            f.starts = [(x + 0.5, y + 0.5) for x in range(b["x"] + 1, b["x"] + b["w"] - 1) for y in range(b["y"] + 1, b["y"] + b["h"] - 1)
                        if not m.at(x, y)]
            if args.scene == "open":
                f.starts = [(x + 0.5, y + 0.5) for x, y in open_ground(m)]
            f._room = self._room  # every cell is one: looking for a free one among hundreds would be the test's own cost
            f.respawn_s = 0.1  # nobody is missing from the fight for long
            if args.scene == "walkers":
                f._ask = lambda team: {FOES} if team == FOES else set(range(FOES))
                for i in range(args.walkers):
                    f.add(Walker(2000 + i))

        def _room(self, s):
            """One place, not under something built."""
            for _ in range(20):
                x, y = self.rng.choice(self.field.starts)
                if (int(x), int(y)) not in self.field.works.at:
                    break
            return [(x, y)]

        def _surge(self):
            """The last surge, with everybody there: it never runs out, and the generator never breaks."""
            m = self.mode
            while m.at < len(m.stages) - 1:
                m._next()
            m.to_come = max(m.to_come, 40.0)
            m.generator.hp = m.generator.full

        def _clouds(self):
            """Exactly so many smoke clouds, each where somebody stands then, one after the other."""
            from arcade.games.siege_smoke import Cloud
            f = self.field
            del f.clouds[args.clouds:]
            live = [s for s in f.soldiers.values() if s.alive]
            while live and len(f.clouds) < args.clouds:
                s = self.rng.choice(live)
                f.clouds.append(Cloud(f.next_id(), s.x + self.rng.uniform(-2, 2), s.y + self.rng.uniform(-2, 2), f.m))
                f.clouds[-1].age = self.rng.randrange(0, D.SMOKE_STEPS // 2)  # not all of them gone at once

        def _crews(self):
            """One finished car for each of the first teams, with two of its people in it: a new one as soon as it is destroyed."""
            f = self.field
            for team in range(args.cars):
                c = next((c for c in f.cars.all if c.team == team), None)
                if c is None:
                    spots = f.starts if args.scene != "spread" else self.map.places
                    for _ in range(40):
                        x, y = self.rng.choice(spots)
                        new = Car(0, "car", team, int(x) + 0.5, int(y) + 0.5)
                        new.a = self.rng.choice((0.0, math.pi / 2, math.pi, -math.pi / 2))
                        if fit(f.m, new, new.x, new.y, new.a) == (new.x, new.y):
                            break
                    else:
                        self._use("car_no_room")
                        continue
                    c = new
                    c.id = f.next_id()
                    c.n, c.done, c.paid, c.hp = -c.id, 1.0, c.spec.price, c.spec.health
                    f.cars.all.append(c)
                    self._use("car_new")
                if args.sturdy:
                    c.hp = c.spec.health
                if None in c.seats:
                    for pid in self.crew.get(team, ()):
                        s = self.soldiers.get(pid)
                        if s is not None and s.alive and not s.rides and None in c.seats:
                            f.cars._board(s, c)

        def step(self, dt):
            if args.cars:
                self._crews()
            if args.scene == "hunt" and (self.surges or len(self.soldiers) - len(self.bots) >= args.people):
                self.surges = True
                self._surge()
            super().step(dt)
            if args.clouds >= 0:
                self._clouds()
            if args.scene in ("base", "hall") and (self.field.steps % 3 == 0 or len(self.field.works.all) < 60):
                self._stock()

        def _stock(self):
            """Keeps as much standing as the rules allow (4 turrets and 6 barricades a team) and there is room for: ten times a second (every
            step while fewer than 60 things stand) one engineer whose team lacks something puts it down, by the rules and where he stands. Two in three are finished already, half of
            those damaged; the others wait for engineers, as all do that people put down themselves."""
            w, rng = self.field.works, self.rng
            have: dict = {}
            for b in w.all.values():
                k = b.team, b.b.group
                have[k] = have.get(k, 0) + 1
            able = [(s, key) for s in self.soldiers.values() if s.alive and s.j.builds for key in D.BUILDS
                    if have.get((s.team, D.BUILDS[key].group), 0) < D.BUILDS[key].team and len(w.mine(s, D.BUILDS[key].group)) < D.BUILDS[key].most]
            if not able:
                return
            s, key = rng.choice(able)
            a, n = rng.uniform(-math.pi, math.pi), self.field.ids
            s.pack.works[key] += 1
            if w.place(s, key, s.x + 2 * math.cos(a), s.y + 2 * math.sin(a)):
                s.pack.works[key] -= 1
                self._use("no_room")
                return
            self._use("stood")
            b = w.all[self.field.ids]
            assert self.field.ids > n
            if rng.random() < 0.67:
                b.done, b.hp = 1.0, b.b.health * (1.0 if rng.random() < 0.5 else rng.uniform(0.3, 0.9))
                b.changed()

        def pay(self, s, kind, amount, why=""):
            self._use(f"paid_{kind}")
            super().pay(s, kind, amount, why)

        def _use(self, what, n=1):
            if Recorder.on:
                self.used[what] = self.used.get(what, 0) + n

        def add_player(self, pid, name):
            """Half of them heavies, as in step 2, which fire most; two engineers a team, so that it may have all it is allowed; the rest
            riflemen, medics and infiltrators in turn. One engineer and that last one are their team's car crew, if there are cars."""
            n = len(self.soldiers) - len(self.bots)
            if args.scene == "hunt":
                return self._enter(pid, name, None, ("rifleman", "heavy", "engineer", "medic", "heavy", "infiltrator")[n % 6])
            team, k = n // args.team, n % args.team % 6
            if args.cars and k in (3, 5):
                self.crew.setdefault(team, []).append(pid)
            return self._enter(pid, name, team, ("heavy", "engineer", "heavy", "engineer", "heavy", ("rifleman", "medic", "infiltrator")[team % 3])[k])

        def _bot_job(self, team):
            if args.scene == "hunt":
                return super()._bot_job(team)
            n = sum(s.team == team for s in self.soldiers.values())
            return ("rifleman", "engineer", "engineer", ("heavy", "medic")[team % 2])[n % 4]

        def command(self, pid, msg):
            s = self.soldiers.get(pid)
            n = len(self.field.works.all), self.field.ids
            super().command(pid, msg)
            if s is not None and msg.get("act") == "place":
                self._use("placed" if self.field.ids > n[1] else "not_placed")

        def add_bot(self, team=None):
            pid = super().add_bot(team if args.scene == "hunt" else 500 + len(self.bots) // 4)
            s = self.soldiers[pid]
            super().shop(s, "buy", s.pack.missing())  # as in a safe area, where a match starts
            return pid

        def safe(self, s):
            """People shop where they stand: in this scene nobody sees a safe area. What a purchase costs the server is the same."""
            return s.pid not in self.bots or super().safe(s)

        def shop(self, s, act, what):
            v = s.pack.v
            done = super().shop(s, act, what)
            if done:
                self._use("shop_" + act, s.pack.v - v)
            return done

        def _tell(self, kind, x, y, hit=None, **who):
            self._use(kind)
            super()._tell(kind, x, y, hit, **who)

        def bot_goal(self, s):
            """Somewhere else every 15 s, so that bots keep fighting where the scene is."""
            if args.scene == "hunt":
                return super().bot_goal(s)
            spots = self.field.starts if args.scene != "spread" else self.map.places
            x, y = spots[(int(self.t / 15) * 7 + s.n * 13) % len(spots)]
            return Goal(*(x, y) if args.scene in ("spread", "open") else (v + 0.5 for v in self.map.named("centre")), 6.0)
    return Game


def guns(game) -> dict:
    """Which weapons are in hand at the end."""
    out: dict = {}
    for s in game.soldiers.values():
        out[s.w.name] = out.get(s.w.name, 0) + 1
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--people", type=int, default=24)
    p.add_argument("--bots", type=int, default=16)
    p.add_argument("--walkers", type=int, default=40)
    p.add_argument("--map", default="cinder-basin", help="twin-ridge: the layout the engine is tested on")
    p.add_argument("--scene", choices=("base", "hall", "spread", "open", "hunt", "walkers"), default="base")
    p.add_argument("--matches", type=int, default=1, help="so many at once in this one process, each with that many people and bots")
    p.add_argument("--cars", type=int, default=0, help="finished cars with a crew of two, one for each of the first teams")
    p.add_argument("--sturdy", action="store_true", help="the cars are whole again every step, so that they drive on")
    p.add_argument("--clouds", type=int, default=-1, help="so many smoke clouds all the time, no more and no less; -1: only what is thrown")
    p.add_argument("--team", type=int, default=6)
    p.add_argument("--seconds", type=float, default=60)
    p.add_argument("--warm", type=float, default=10)
    p.add_argument("--port", type=int, default=8040)
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--seed", type=int, default=1)
    p.add_argument("--profile", default="", help="write a cProfile of the measured time here; its numbers are slower than the real ones")
    args = p.parse_args()

    from config.asgi import application
    from daphne.endpoints import build_endpoint_description_strings
    from daphne.server import Server

    from arcade import catalog, consumers, metrics, nexin, room, warm
    from arcade.games import siege_data as D
    rec = {"step": Recorder(), "bots": Recorder(), "send": Recorder(), "late": Recorder()}
    metrics.TICK, metrics.BOT, metrics.SEND, metrics.LAG = rec["step"], rec["bots"], rec["send"], rec["late"]
    inputs, sizes, big = Recorder(), [], [0]
    receive, send = consumers.ArcadeConsumer.receive, consumers.ArcadeConsumer.send

    async def timed_receive(self, *a, **k):
        t0 = time.perf_counter()
        await receive(self, *a, **k)
        inputs.observe(time.perf_counter() - t0)

    async def counted_send(self, text_data=None, *a, **k):
        if Recorder.on and text_data:
            sizes.append(len(text_data))
        elif text_data:
            big[0] = max(big[0], len(text_data))  # before the measured time: joining
        await send(self, text_data, *a, **k)
    consumers.ArcadeConsumer.receive, consumers.ArcadeConsumer.send = timed_receive, counted_send

    cls = game_class(args)

    class Spec(catalog.GameSpec):
        def game_class(self):
            return cls
    spec = Spec("nexin-siege", "Nexin Siege", "siege", (1, args.people), [{"key": "bots", "type": "number", "default": args.bots}],
                roster_locked=False)
    catalog.GAMES[spec.slug] = spec
    from arcade.games import siege_map
    siege_map.DEFAULT = args.map
    if args.scene == "hall":
        open_hall(siege_map.load())
    siege_map.load()
    mm = Matchmaker(args.people)
    srv = nexin.build(spec, mm)
    for _ in range(args.matches):
        status, made = srv.handle_control({"authorization": f"Bearer {srv.control_token}"}, {"settings": {"bots": args.bots if args.scene != "walkers" else 0}})
        assert status == 201, made
        mm.sessions.append(made["session_id"])
    nexin.set_for_tests(spec.slug, srv)
    warm.freeze()  # as the live server does once everything is loaded
    idle = rss_mb()

    def watch():
        while len(room.ROOMS) < args.matches or any(len(r.humans_connected()) < args.people for r in list(room.ROOMS.values())):
            time.sleep(0.2)
        rooms = list(room.ROOMS.values())
        r = rooms[0]  # what is counted in one match only is counted in this one
        time.sleep(args.warm)
        game, f = r.game, r.game.field
        prof = None
        if args.profile:
            import cProfile
            prof = cProfile.Profile()
            loop = r._task.get_loop()
            loop.call_soon_threadsafe(prof.enable)
        held, steps, shots, near, built = throttled(), f.steps, [], [], []
        cars: list = []
        clouds, smoked, wild, used_cpu = [], [], [], []
        b = game.map.bases[0] if game.map.bases else {"x": 0, "y": 0, "w": 0, "h": 0}
        Recorder.on, cpu, t0 = True, time.process_time(), time.monotonic()
        while time.monotonic() - t0 < args.seconds:
            time.sleep(0.25)
            used_cpu.append((time.monotonic(), time.process_time()))
            shots.append(len(f.shots))
            wild.append(len(f.bodies) - len(f.soldiers))
            clouds.append(len(getattr(f, "clouds", ())))
            smoked.append(sum(f.steps - getattr(s, "chokes", -9) <= 1 for s in list(f.soldiers.values())))
            works = list(f.works.all.values())
            cars.append([(abs(c.v), None not in c.seats) for c in list(f.cars.all)])
            built.append((sum(w.b.group == "turret" for w in works), sum(w.b.group == "turret" and w.done >= 1 for w in works), sum(w.b.cells > 1 for w in works)))
            near.append(sum(s.alive and b["x"] <= s.x < b["x"] + b["w"] and b["y"] <= s.y < b["y"] + b["h"] for s in list(f.bodies.values())))
        Recorder.on = False
        took, cpu = time.monotonic() - t0, time.process_time() - cpu
        if prof:
            loop.call_soon_threadsafe(prof.disable)
            time.sleep(0.5)
            prof.dump_stats(args.profile)
        sizes.sort()
        people = sum(len(o.humans_connected()) for o in rooms)
        out = {"scene": args.scene, "map": args.map, "people": people, "matches": len(rooms), "bots": len(game.bots), "others": len(f.bodies) - len(f.soldiers),
               "seconds": round(took, 1), "steps_per_s": round((f.steps - steps) / took, 2), **{f"{k}_ms": v.ms() for k, v in rec.items()},
               "input_ms": inputs.ms(), "input_ms_per_step": round(1000 * sum(inputs.values) / max(1, f.steps - steps), 2),
               "cpu_cores": round(cpu / took, 3), "throttled_ms": (throttled() - held) // 1000,
               "update_bytes": {"median": sizes[len(sizes) // 2], "p95": sizes[int(len(sizes) * 0.95)], "max": sizes[-1]},
               "updates_per_person_s": round(len(sizes) / people / took, 2), "bytes_per_person_s": round(sum(sizes) / people / took),
               "mbit_s": round(sum(sizes) * 8 / took / 1e6, 2), "join_bytes_max": big[0], "rss_idle_mb": idle, "rss_mb": rss_mb(),
               "shots": {"median": sorted(shots)[len(shots) // 2], "max": max(shots)}, "shots_dropped": f.dropped,
               "in_the_base": sorted(near)[len(near) // 2], "deaths": sum(s.deaths for s in f.bodies.values()), "phase": r.phase,
               "turrets": sorted(v[0] for v in built)[len(built) // 2], "finished": sorted(v[1] for v in built)[len(built) // 2],
               "barricades": sorted(v[2] for v in built)[len(built) // 2], "jobs": {j: sum(s.job == j for s in game.soldiers.values()) for j in D.JOBS},
               "cars": {"there": sum(map(len, cars)) / len(cars), "crewed": sum(k for c in cars for _, k in c) / len(cars),
                        "over_4": round(sum(v >= 4 for c in cars for v, _ in c) / max(1, sum(map(len, cars))), 2), "m_s": round(sum(v for c in cars for v, _ in c) / max(1, sum(map(len, cars))), 2)},
               "cpu_5s": round(max([(b[1] - a[1]) / (b[0] - a[0]) for a, b in zip(used_cpu, used_cpu[20:])] or [0]), 3),
               "clouds": sorted(clouds)[len(clouds) // 2], "in_smoke": sorted(smoked)[len(smoked) // 2], "creatures": [sorted(wild)[len(wild) // 2], max(wild)],
               "used": game.used, "guns": guns(game), "money": sorted(s.money for s in game.soldiers.values())[len(game.soldiers) // 2],
               "over_limit": sum(s.load < 1 for s in game.soldiers.values()), "gc": [g["collections"] for g in gc.get_stats()], "python": sys.version.split()[0]}
        print("RESULT " + json.dumps(out), flush=True)
        time.sleep(1)
        os._exit(0)
    threading.Thread(target=watch, daemon=True).start()
    print(f"ready on {args.host}:{args.port}", flush=True)
    Server(application, endpoints=build_endpoint_description_strings(host=args.host, port=args.port)).run()


if __name__ == "__main__":
    main()
