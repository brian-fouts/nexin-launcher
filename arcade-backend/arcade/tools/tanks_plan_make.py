"""Draws the cities of Nexin Tanks' bot mayors: `python -m arcade.tools.tanks_plan_make [tries]` writes tanks_plans.json (about a
minute on 6 cores with 30). `... 200 fortress+` draws only that one again. It tries many random suburbs of streets and dead ends, measures each (tanks_plans.py)
and keeps the best of every style. `--show` prints the kept ones. test_tanks_plans.py holds them to the design's rules."""
import json
import math
import random
import sys
from concurrent.futures import ProcessPoolExecutor

from arcade.games import tanks_data as D
from arcade.games import tanks_map
from arcade.games import tanks_plans as P
from arcade.games.tanks import kept
from arcade.games.tanks_city import share_houses

HALF, N, G = P.HALF, P.N, P.G
STREET = 3  # squares: 6 tiles, three tanks side by side
# what each style works towards; the ninth research facility or factory makes a city that can be orbed
ORDER = {
    "fortress": ["laser", "base", "wall", "plasma", "medkit", "mine", "hospital", "dfg", "sleeper", "bomb", "orb", "rocket"],
    "raider": ["laser", "medkit", "base", "plasma", "bomb", "wall", "hospital", "dfg", "mine", "sleeper", "orb", "rocket"],
    "rush": ["laser", "base", "bomb", "plasma", "orb", "wall", "medkit", "hospital", "mine", "sleeper", "dfg", "rocket"]}
TYPES = ["base", "base", "plasma", "base", "plasma", "base", "plasma", "sleeper", "base", "plasma", "sleeper", "base", "plasma", "sleeper",
         "base", "plasma", "sleeper", "base", "plasma", "sleeper"]
FIRST = {"fortress": 10, "raider": 8, "rush": 7}  # turrets that stand before the city can be orbed


def queue(style):
    """[kind, item] in building order, with a house before every pair that needs one. The starter city has a house already."""
    out, room = [], 2
    for i in ORDER[style]:
        for k in ([("hospital", None)] if i == "hospital" else [("research", i), ("factory", i)]):
            if not room:
                out.append(("house", None))
                room = 2
            out.append(k)
            room -= 1
    return out


def gap_ok(a, b):
    """Two buildings stand wall to wall, or a street apart."""
    dx = max(a[0] - b[0] - 3, b[0] - a[0] - 3)
    dy = max(a[1] - b[1] - 3, b[1] - a[1] - 3)
    return dx >= STREET or dy >= STREET or (dx == 0 and dy < 0 or dy == 0 and dx < 0) and max(dx, dy) == 0


def draw(style, sy, seed):
    rng = random.Random(f"{style}{sy}{seed}")
    m = tanks_map.load()
    site = next(s for s in m.sites if s[2] == 1 and s[3] == sy)
    cx, cy = site[:2]
    sheet = P.Sheet(m, site)
    ground = bytes(sheet.at)
    free = bytearray(ground)  # what nothing may be built on
    for x, y, w, h in kept(site):
        s = P.Sheet.__new__(P.Sheet)
        s.x0, s.y0, s.at = sheet.x0, sheet.y0, free
        s.box(x, y, w, h, 3)
    sheet.building("centre", cx - 3, cy - 3)
    x0, y0, w, h = kept(site)[1]
    sheet.box(x0, y0, w, h)  # the holding cell
    placed = [("centre", None, 0, 0), ("house", None, 5, 0)]
    sheet.building("house", cx + 7, cy - 3)
    # the rush has its centre at the edge of the town, its back to the lava at the right or below
    lean = {"fortress": (0, 0), "raider": (rng.choice((-2, 2)), 4 * rng.choice((-1, 1))), "rush": rng.choice(((-6, -3), (-6, 3), (-5, -5)))}[style]
    where = lambda i, j: (cx - 3 + G * i, cy - 3 + G * j)

    for kind, item in queue(style):
        inner = kind == "factory" or kind == "hospital"
        found = []
        for i, j in ((i, j) for j in range(-17, 16) for i in range(-17, 16)):
            if any(free[(HALF + j + b) * N + HALF + i + a] for a in range(3) for b in range(3)):
                continue
            if kind in ("factory", "hospital") and any(ground[(HALF + j + 3 + b) * N + HALF + i + a] for a in range(3) for b in range(2)):
                continue
            if any(not gap_ok((i, j), (q[2], q[3])) for q in placed):
                continue
            # a street in front of every bay
            if any(q[0] in ("centre", "factory", "hospital") and abs(q[2] - i) < 3 and 0 <= j - q[3] - 3 < STREET for q in placed) \
                    or inner and any(abs(q[2] - i) < 3 and 0 <= q[3] - j - 3 < STREET for q in placed):
                continue
            d = math.hypot(i - lean[0], j - lean[1])
            near = 8.0 if inner else 13.0 if kind == "research" else 12.0
            if item == "orb":
                near = 7.0
            touch = sum(max(max(i - q[2] - 3, q[2] - i - 3), max(j - q[3] - 3, q[3] - j - 3)) == 0 for q in placed)
            rock = sum(ground[(HALF + j + b) * N + HALF + i + a] != 0 for a, b in ((-1, 1), (3, 1), (1, -1), (1, 3)))
            score = abs(d - near) * 0.6 - 2.2 * min(touch, 2) - 1.5 * rock + rng.random() * 3 + (1.5 if touch and any(
                q[2] == i or q[3] == j for q in placed if max(abs(q[2] - i), abs(q[3] - j)) == 3) else 0)  # out of line
            if item == "orb":  # other buildings on every side of it
                score += 5 * sum(not any(o) for o in ([q[2] < i - 1 for q in placed[2:]], [q[2] > i + 1 for q in placed[2:]],
                                                      [q[3] < j - 1 for q in placed[2:]], [q[3] > j + 1 for q in placed[2:]]))
            found.append((score, i, j))
        for best in sorted(found)[:80]:
            _, i, j = best
            works = [(n, *where(q[2], q[3])) for n, q in enumerate(placed) if q[0] in ("research", "factory", "hospital")]
            houses = [(n, *where(q[2], q[3])) for n, q in enumerate(placed) if q[0] == "house"]
            (houses if kind == "house" else works).append((99, *where(i, j)))
            if len(share_houses(houses, works)) < len(works):
                continue
            before = bytes(sheet.at)
            sheet.building(kind, *where(i, j))
            if wide(sheet, [*placed, (kind, item, i, j)]):
                break
            sheet.at[:] = before
        else:
            return None
        placed.append((kind, item, best[1], best[2]))

    if bare({"build": [[k, i, G * x, G * y] for k, i, x, y in placed[2:]]}):
        return None

    # walls close gaps between two things that stand, as long as every bay keeps its way out
    walls = []
    doors = {(HALF + q[3] + 2 + b) * N + HALF + q[2] + a for q in placed if q[0] in ("centre", "factory", "hospital") for a in range(3) for b in range(2)}
    town = range(-17, 18)
    for _ in range(40):
        if len(walls) > 54:
            break
        dist, _ = sheet.ways(sheet.goal(), lambda s: 1.0)
        bars = []
        for j in town:
            for i in town:
                for a, b in ((1, 0), (0, 1)):
                    s = (HALF + j) * N + HALF + i
                    if not sheet.at[s - a - b * N] or sheet.at[s]:
                        continue
                    n = 0
                    while n < 6 and not sheet.at[s + n * (a + b * N)]:
                        n += 1
                    if not 1 <= n <= 5 or len(walls) + n > D.WALLS_MAX:
                        continue
                    line = [s + k * (a + b * N) for k in range(n)]
                    if any(free[t] == 3 or t in doors for t in line):
                        continue
                    side = 1 if b else N  # what lies on either side of it
                    l, r = dist[line[n // 2] - side], dist[line[n // 2] + side]
                    if l == math.inf or r == math.inf:
                        continue
                    bars.append((rng.random() * 14 + n * 1.5 + min(l, r) * 0.12, line))
        done = False
        for _, line in sorted(bars)[:14]:
            for t in line:
                sheet.at[t] = 2
            if wide(sheet, placed):
                walls += [(t % N - HALF, t // N - HALF) for t in line]
                done = True
                break
            for t in line:
                sheet.at[t] = 0
        if not done:
            break

    # Each turret goes where it hurts most on the ways in that are cheapest now. The first ones are for the city as it is when it
    # may first be orbed, without its later buildings and walls, but on ground that stays free.
    turrets, tiles, speed = [], [], D.SPEED * D.ORB_SLOW
    middles = [(cx + G * i, cy + G * j) for _, _, i, j in placed]
    bays = {(HALF + q[3] + 2 + b) * N + HALF + q[2] + a for q in placed if q[0] in ("centre", "factory", "hospital") for a in range(-1, 4) for b in range(3)}
    young = P.Sheet(m, site)
    early = placed[:2 + ninth({"build": placed[2:]}) + 1]
    for k, _, a, b in early:
        young.building(k, *where(a, b))
    young.box(x0, y0, w, h)
    for view, types, near in ((young, TYPES[:FIRST[style]], middles[:len(early)]), (sheet, TYPES[FIRST[style]:], middles)):
        fire = [0.0] * (N * N)
        for q in tiles:
            view.at[q] = 2
        for (k, _, _), q in zip(turrets, tiles):
            for s in view.covered(view.x0 + G * (q % N + 0.5), view.y0 + G * (q // N + 0.5)):
                fire[s] += P.DPS[k]
        at = lambda s: (sheet.x0 + G * (s % N + 0.5), sheet.y0 + G * (s // N + 0.5))
        spots = [s for s in range(N * N) if not sheet.at[s] and not free[s] and s not in bays and abs(s % N - HALF - 1) < 24 and abs(s // N - HALF - 1) < 24
                 and any(math.hypot(at(s)[0] - x, at(s)[1] - y) <= D.TURRET_NEAR - 0.1 for x, y in near)]
        cover = {s: set(view.covered(*at(s))) for s in spots}
        for k in types:
            score, extra = {}, [0.0] * (N * N)
            for _ in range(7):  # the cheapest few ways, each dearer once it was looked at
                cost, back = view.ways(view.rim(), lambda s: fire[s] / speed + extra[s] + 0.05)
                s = min(view.goal(), key=lambda q: cost[q])
                way, pain = set(), 10.0
                while s >= 0:
                    way.add(s)
                    pain += fire[s] * G / speed
                    extra[s] += 1.5
                    s = back[s]
                for q in spots:
                    score[q] = score.get(q, 0) + min(9, len(cover[q] & way)) / pain
            for q in sorted(score, key=lambda q: -score[q])[:400]:
                if sheet.at[q] or any(math.hypot(q % N - o % N, q // N - o // N) < 2.9 for o in tiles):
                    continue
                sheet.at[q] = 2
                if wide(sheet, placed):
                    tiles.append(q)
                    view.at[q] = 2
                    turrets.append((k, q % N - HALF, q // N - HALF))
                    for s in cover[q]:
                        fire[s] += P.DPS[k]
                    break
                sheet.at[q] = 0
    if len(turrets) < 18:
        return None
    # mines and DFGs: where the streets to the centre come together
    use = {}
    cost, back = sheet.ways(sheet.rim(), lambda s: 1.0)
    dist, _ = sheet.ways(sheet.goal(), lambda s: 1.0)
    for s in sorted((s for s in range(N * N) if not sheet.at[s] and not free[s] and 4 < dist[s] < 60), key=lambda s: dist[s] + rng.random() * 14):
        if s not in bays and all(math.hypot(s % N - o % N, s // N - o // N) > 2.5 for o in use):
            use[s] = 1
        if len(use) == 26:
            break
    traps = [(s % N - HALF, s // N - HALF) for s in use]
    p = {"build": [[k, i, x, y] for k, i, x, y in placed[2:]], "walls": walls, "turrets": turrets, "traps": traps, "first": FIRST[style]}
    return p


def wide(sheet, placed):
    """The own team's streets: from every bay out of town with 4 tiles to spare, never a squeeze through a single square."""
    at = sheet.at
    ok = lambda c: not (at[c] or at[c - 1] or at[c - N] or at[c - N - 1])  # corner c between four open squares
    start = [(HALF + j + 3) * N + HALF + i + a for k, _, i, j in placed if k in ("centre", "factory", "hospital") for a in (1, 2)]
    first = next((s for s in start if ok(s)), None)
    if first is None:
        return False
    seen, todo, out = {first}, [first], False
    while todo:
        c = todo.pop()
        i, j = c % N, c // N
        if i in (1, N - 1) or j in (1, N - 1):
            out = True
            continue
        for d in (1, -1, N, -N):
            if c + d not in seen and ok(c + d):
                seen.add(c + d)
                todo.append(c + d)
    return out and all(any((HALF + j + 3) * N + HALF + i + a in seen for a in (0, 1, 2, 3)) for k, _, i, j in placed if k in ("centre", "factory", "hospital"))


def one_house_less(q, site):
    """The most buildings that stop when any one house is lost, or 9 when that takes both orb buildings."""
    all_ = [["house", None, site[0] + 7 * site[2] - (0 if site[2] > 0 else D.BUILD), site[1] - 3], *q["build"]]
    works = [(n, b[2], b[3]) for n, b in enumerate(all_) if b[0] != "house"]
    houses = [(n, b[2], b[3]) for n, b in enumerate(all_) if b[0] == "house"]
    worst = 0
    for h in houses:
        lost = {w[0] for w in works} - share_houses([o for o in houses if o != h], works)
        worst = max(worst, 9 if sum(all_[n][1] == "orb" for n in lost) > 1 else len(lost))
    return worst


def bare(q):
    """Is an orb building the outermost on some side?"""
    b = q["build"]
    return any(not any(way(o) < way(e) - 3 for o in b) for e in b if e[1] == "orb"
               for way in (lambda o: o[2], lambda o: -o[2], lambda o: o[3], lambda o: -o[3]))


def judge(style, sy, p):
    """How good a plan is, and what it measures."""
    m = tanks_map.load()
    site = next(s for s in m.sites if s[2] == 1 and s[3] == sy)
    q = place(p, site)
    full, ts = P.stand(m, site, q)
    whole, way = P.cheapest(full, ts)
    off = min(P.cheapest(full, [t for t in ts if t[0] != k])[0] for k in D.TURRETS)
    early, few = P.stand(m, site, q, buildings=ninth(q) + 1, walls=0, turrets=p["first"])
    start = P.cheapest(early, few)[0]
    ends = P.dead_ends(full)
    xs, ys = [b[2] for b in q["build"]], [b[3] for b in q["build"]]
    span = max(max(xs) - min(xs), max(ys) - min(ys)) + 6
    length = len(way) * G
    marks = {"whole": round(whole), "off": round(off), "start": round(start), "ends": ends, "span": span, "way": length, "house": one_house_less(q, site)}
    fail = max(0, 310 - whole) + 2 * max(0, 110 - off) + 2 * max(0, 110 - start) + 60 * max(0, 5 - ends) + 20 * max(0, span - 70) + 100 * max(0, marks["house"] - 2) + 100 * bare(q)
    broken = whole <= 300 or off <= 100 or start <= 100 or ends < 4 or not 50 <= span <= 70 or marks["house"] > 2 or bare(q)
    marks["ok"] = not broken
    return -5000 * broken - 5 * fail + min(whole, 600) + min(off, 300) + min(start, 200) + 25 * min(ends, 9) + length, marks


def place(p, site):
    """A drawn plan on its site, as tanks_plans.plan gives it."""
    cx, cy = site[:2]
    mid = lambda i, j: (cx - 2 + G * i, cy - 2 + G * j)
    return {"build": [[k, i, cx - 3 + G * x, cy - 3 + G * y] for k, i, x, y in p["build"]], "walls": [mid(*w) for w in p["walls"]],
            "turrets": [[t, *mid(x, y)] for t, x, y in p["turrets"]], "traps": [mid(*t) for t in p["traps"]], "first": p["first"]}


def ninth(q):
    n = 0
    for i, b in enumerate(q["build"]):
        n += b[0] in ("research", "factory")
        if n == D.ORBABLE_WORKS or b[1] == "orb" and b[0] == "research":
            return i
    return len(q["build"]) - 1


def attempt(job):
    style, sy, seed = job
    p = draw(style, sy, seed)
    if p is None:
        return None
    score, marks = judge(style, sy, p)
    return score, seed, style, sy, p, marks


def show(p, sy):
    m = tanks_map.load()
    site = next(s for s in m.sites if s[2] == 1 and s[3] == sy)
    s = P.Sheet(m, site)
    text = {k: ".~#"[v] for k, v in enumerate(s.at)}
    for k, item, i, j in [["centre", None, 0, 0], ["house", None, 5, 0], *p["build"]]:
        for b in range(3):
            for a in range(3):
                text[(HALF + j + b) * N + HALF + i + a] = "_" if b == 2 and k in ("centre", "factory", "hospital") else {"centre": "C", "house": "h", "research": "r", "factory": "F", "hospital": "+"}[k]
    for i, j in p["walls"]:
        text[(HALF + j) * N + HALF + i] = "W"
    for t, i, j in p["turrets"]:
        text[(HALF + j) * N + HALF + i] = {"base": "b", "plasma": "p", "sleeper": "s"}[t]
    return "\n".join("".join(text[j * N + i] * 2 for i in range(8, N - 6)) for j in range(8, N - 6))


def main():
    tries = next((int(a) for a in sys.argv[1:] if a.isdigit()), 60)
    jobs = [(st, sy, seed) for st in P.STYLES for sy in (1, -1) for seed in range(tries) if len(sys.argv) < 3 or f"{st}{'+' if sy > 0 else '-'}" in sys.argv or sys.argv[2] == "--show"]
    best, n = {}, {}
    with ProcessPoolExecutor(6) as pool:
        for r in pool.map(attempt, jobs, chunksize=2):
            if r:
                k = f"{r[2]}{'+' if r[3] > 0 else '-'}"
                n[k] = n.get(k, 0) + 1
                if k not in best or r[0] > best[k][0]:
                    best[k] = r
    for k, r in best.items():
        print(k, f"seed {r[1]}, {n[k]} of {tries} could be built,", round(r[0]), r[5])
        if "--show" in sys.argv:
            print(show(r[4], r[3]))
    kept_ = json.loads(P.FILE.read_text()) if P.FILE.exists() else {}
    P.FILE.write_text(json.dumps({**kept_, **{k: r[4] for k, r in best.items()}}, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
