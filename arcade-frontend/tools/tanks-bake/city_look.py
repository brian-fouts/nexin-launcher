"""Review pictures of the city's finished files on the real ground: python city_look.py <what> <out.png>"""
import json, math, sys
import numpy as np
from PIL import Image
import look
from look import OUT, TEAMS, ground, put, size, stack
CITY = json.loads((OUT / "city.json").read_text()); _tanks = look.META
look.META = lambda: {**_tanks(), **CITY}
from look import cut, team, tank
def hexa(t): return None if t is None else TEAMS[t][1]
def draw(d, name, i, x, y, t=None, turn=0.0, alpha=1.0):
    m = look.META()[name]; put(d, team(name, i, hexa(t)) if "paint" in m else cut(name, i), m["ax"], m["ay"], x, y, turn, alpha)
def building(d, kind, v, x, y, t=0, dark=False, item=None, smoke=None):
    m = CITY[f"b-{kind}"]; v %= m["frames"]; draw(d, f"b-{kind}", v, x, y, t); e = m["emblem"][v]
    draw(d, "emblems-command" if kind == "command" else "emblems-roof", t, x + e[0], y + e[1])
    if item is not None and "item" in m and "items-roof" in CITY: draw(d, "items-roof", item, x + m["item"][0], y + m["item"][1])
    if dark: draw(d, f"b-{kind}-dark", v, x, y)
KINDS = ("command", "house", "research", "factory", "hospital")
def town(seed=3):
    """A whole city of 36 buildings, each different by its place: variant, exchanged x and y, props and grime."""
    rng = np.random.default_rng(seed); G = 64; n = 66 * G; d = ground(n, n); todo = [("command", 33, 33, None)]
    ring = [("factory", 11, 15, 0.2), ("research", 11, 25, 0.5), ("house", 13, 29, 0.0)]; todo.append(("hospital", 42, 41, None)); used = [(33, 33), (42, 41)]
    for kind, c, r, a0 in ring:
        i = 0
        while i < c:
            a = a0 + i * 2 * math.pi / c + rng.uniform(-0.18, 0.18); q = r + rng.uniform(-3, 3); x, y = round(33 + q * math.cos(a)), round(33 + q * math.sin(a)); x, y = min(max(x, 4), 62), min(max(y, 4), 62)
            if any(max(abs(x - u), abs(y - v)) < 7 for u, v in used):
                a0 += 0.07; continue
            used.append((x, y)); todo.append((kind, x, y, i)); i += 1
    for kind, x, y, i in sorted(todo, key=lambda t: t[1] + t[2]):
        m = CITY[f"b-{kind}"]; h = (x * 73856093) ^ (y * 19349663); v = h % m["frames"]; sw = bool(m.get("swap")) and (h >> 3) % 2 == 1; X, Y = x * G, y * G; f = lambda p: (X + p[1], Y + p[0]) if sw else (X + p[0], Y + p[1])
        im = team(f"b-{kind}", v, TEAMS[1][1]); im = im.transpose(Image.TRANSPOSE) if sw else im; put(d, im, 200, 200, X, Y)
        for k in range(2):
            gx, gy = X + rng.uniform(-120, 120), Y + rng.uniform(-120, 0 if kind in ("factory", "command", "hospital") else 120); draw(d, "roof-grime", (h >> k) % 4, gx, gy)
        for k, p in enumerate(m.get("bits", [[]] * 9)[v]): draw(d, "roof-bits", (h >> (4 + k)) % 8, *f(p))
        draw(d, "emblems-command" if kind == "command" else "emblems-roof", 1, *f(m["emblem"][v]))
        if "item" in m: draw(d, "items-roof", i, *f(m["item"]))
        if kind == "factory": draw(d, "fx-chimney", i * 2, X + m["smoke"][v][0], Y + m["smoke"][v][1]); [draw(d, "items-bay", i, X - 96 + 64 * k, Y + 128) for k in range(1 + i % 3)]
    for k in range(8): turret(d, k % 3, 600 + 420 * k, 2520 + 180 * (k % 2), k, 1)
    for k, a in ((0, 0.3), (1, 2.0), (2, 4.4)): tank(d, 1750 + 500 * k, 2450 + 30 * k, a, TEAMS[k % 2][1], k % 2)
    return d
def close():
    all_ = [(k, v) for k in KINDS for v in range(CITY[f"b-{k}"]["frames"])]; d = ground(440 * 4, 440 * math.ceil(len(all_) / 4))
    for i, (k, v) in enumerate(all_): building(d, k, v, 210 + 440 * (i % 4), 210 + 440 * (i // 4), i % 8, item=i if k in ("research", "factory") else None)
    return d
def row(dark=False):
    d = ground(430 * 8, 860)
    for i, k in enumerate(("command", "house", "house", "research", "research", "factory", "factory", "hospital")):
        building(d, k, i, 210 + 430 * i, 210, 1, False, item=(i * 3) % 11); building(d, k, i, 210 + 430 * i, 640, (0, 1, 2, 3, 4, 5, 6, 7)[i], True, item=(i * 3) % 11)
    tank(d, 430, 620, 0.5, TEAMS[1][1], 1); return d
def items():
    d = ground(170 * 11, 170 + 70 + 80)
    for i in range(11): draw(d, "items-roof", i, 80 + 170 * i, 80); draw(d, "items-bay", i, 80 + 170 * i, 200)
    for i in range(2): draw(d, "mine", i, 40 + 70 * i, 270); draw(d, "dfg", i, 200 + 70 * i, 270)
    for i in range(10): draw(d, "bomb", i, 380 + 70 * i, 270)
    for i in range(8): draw(d, "roof-bits", i, 1120 + 70 * i, 270)
    return d
def turret(d, k, x, y, a, t, off=False, hot=0):
    draw(d, "turret-base", k, x, y, t)
    if off: return draw(d, "turret-off", k, x, y, t)
    f = CITY["turret-barrel-shadow"]["fall"][k]; draw(d, "turret-barrel-shadow", k, x + f, y + f, None, a); draw(d, "turret-barrel", k * 2 + hot, x, y, None, a)
    i = round(a / (2 * math.pi) * 16) % 16; r = (a - i * math.pi / 8 + math.pi) % (2 * math.pi) - math.pi; draw(d, "turret-head", k * 16 + i, x, y, t, r)
def turrets():
    d = ground(170 * 11, 170 * 3)
    for k in range(3):
        for i in range(8): turret(d, k, 85 + 170 * i, 85 + 170 * k, i * math.pi / 4 + 0.15 * k, (i + k) % 8, hot=i % 2)
        for i in range(2): turret(d, k, 85 + 170 * (8 + i), 85 + 170 * k, 0, i, off=True)
        tank(d, 85 + 1700, 85 + 170 * k, k, TEAMS[1][1], 1)
    return d
def walls():
    d = ground(1500, 600); todo = [(s, 90 + 160 * s, 90, s) for s in range(3)] + [(s, 90 + 160 * s, 250, s + 3) for s in range(3)]
    todo += [(0, 640 + 128 * i, 90, 1) for i in range(6)] + [(0, 640, 218 + 128 * i, 1) for i in range(2)] + [((0, 0, 1, 2, 0, 0)[i], 640 + 128 * i, 474, 1) for i in range(6)] + [(1, 1280, 218, 1), (0, 1280, 346, 1), (0, 1408, 474, 1), (0, 1408, 346, 1)]
    for s, x, y, t in sorted(todo, key=lambda q: q[1] + q[2]): draw(d, "wall", s, x, y, t)
    turret(d, 0, 900, 280, 0.5, 1); turret(d, 1, 1100, 280, 2.5, 1); tank(d, 420, 440, 0.4, TEAMS[1][1], 1); draw(d, "items-roof", 9, 90, 460); draw(d, "items-bay", 9, 220, 460); return d
sizes = lambda f: lambda: stack([f(), size(f(), 39), size(f(), 24), size(f(), 39).convert("L").convert("RGBA")])
def strip(n, cols, light=0, under=None):
    m = CITY[n]; d = ground(m["w"] * cols, m["h"] * math.ceil(m["frames"] / cols))
    for i in range(m["frames"]):
        x, y = m["w"] * (i % cols) + m["ax"], m["h"] * (i // cols) + m["ay"]
        if under: under(d, i, x, y)
        draw(d, n, i, x, y)
    return d
def shots():
    d = ground(960, 200); tank(d, 100, 100, 0, TEAMS[0][1], 0)
    for i in range(8): draw(d, "shot-laser", 0, 260 + 80 * i, 40, i, 0.0); draw(d, "shot-laser", 0, 260 + 80 * i, 100, i, 0.7); draw(d, "shot-turret", 0, 250 + 80 * i, 160, None, i * 0.4)
    draw(d, "shot-cannon", 0, 930, 40, 1); return d.resize((1920, 400), Image.LANCZOS)
def frozen(d, i, x, y): tank(d, x, y, 0.5, TEAMS[1][1], 1)
def fall(d, i, x, y): draw(d, "b-rubble", 0, x, y) if i >= CITY["fx-building"]["rubbleAt"] else building(d, "house", 0, x, y, 1)
def fx(): return stack([shots(), strip("fx-laser-hit", 8), strip("fx-dfg", 12, under=frozen), strip("fx-chimney", 12), strip("fx-damage", 12)])
def fell(): return strip("fx-building", 5, under=fall)
def rub():
    d = ground(900, 450); draw(d, "b-rubble", 0, 210, 210); draw(d, "b-rubble", 1, 650, 210); return stack([d, size(d, 39), size(d, 24)])
VIEWS = {"town": lambda: size(town(), 24), "town39": lambda: size(town().crop((1000, 1200, 3300, 3000)), 39), "fx": fx, "building": fell, "items": sizes(items), "turrets": sizes(turrets), "walls": sizes(walls), "rubble": lambda: rub(), "close": close, "row": lambda: stack([size(row(), 39), size(row(), 24)])}
if __name__ == "__main__": VIEWS[sys.argv[1]]().convert("RGB").save(sys.argv[2])
