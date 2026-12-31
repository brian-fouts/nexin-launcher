"""Review pictures of orbs.json's files on the real ground: python orbs_look.py orbs|flight|hit|blast|town|pointers <out.png>"""
import json, math, sys
import numpy as np
from PIL import Image
import city_look
import look
from city_look import CITY, building, draw, hexa, turret
from look import OUT, TEAMS, ground, put, size, stack, tank
ORBS = json.loads((OUT / "orbs.json").read_text()); _m = look.META
look.META = lambda: {**_m(), **ORBS}
grey = lambda d: d.convert("L").convert("RGBA")
def carrier(d, x, y, a, t, i=0):
    """A tank with the orb on its rear deck: over the hull, under the turret, which may point backwards."""
    tank(d, x, y, a, hexa(t), turret=False); draw(d, "orb-carried", i, x - 0.62 * 64 * math.cos(a), y - 0.62 * 64 * math.sin(a), None, a)
def carrier_top(d, x, y, a, t, i=0): tank(d, x, y, a, hexa(t), t); draw(d, "orb-carried", i, x - 0.62 * 64 * math.cos(a), y - 0.62 * 64 * math.sin(a), None, a)
def orbs():
    d = ground(96 * 12, 96 + 110 + 440)
    for i in range(12): draw(d, "orb", i, 48 + 96 * i, 48); draw(d, "orb-carried", i, 48 + 96 * i, 150, None, i * math.pi / 6)
    building(d, "factory", 0, 210, 210 + 210, 1, item=4)
    for k in range(3): draw(d, "orb", 4 * k, 210 - 96 + 96 * k, 210 + 210 + 128)
    for k in range(4): carrier_top(d, 520 + 170 * k, 310, k * 1.3 + 0.3, k, k); tank(d, 520 + 170 * k, 520, k * 1.3 + 0.3, hexa(k), k)
    return stack([d, size(d, 39), size(d, 24), grey(size(d, 39))])
def flight():
    d = ground(1000, 260)
    for i in range(4): draw(d, "shot-rocket", i, 120 + 90 * i, 30)
    for i in range(8): draw(d, "shot-rocket", i % 4, 90 + 115 * i, 90, None, i * math.pi / 4); draw(d, "shot-laser", 0, 90 + 115 * i, 150, i, 0.4); draw(d, "shot-cannon", 0, 90 + 115 * i, 200, i, 0.4); draw(d, "shot-turret", 0, 90 + 115 * i, 240, None, 0.4)
    return stack([d.resize((2000, 520), Image.LANCZOS), size(d, 39), size(d, 24), grey(size(d, 39))])
def hit():
    d = ground(1280, 256 + 100)
    for i in range(10): x = 64 + 128 * i; tank(d, x, 64, 0.4, hexa(1), 1); draw(d, "fx-rocket-hit", i, x, 64); draw(d, "fx-rocket-hit", i, x, 192)
    for i in range(8): draw(d, "fx-hit", i, 64 + 128 * i, 306)
    return stack([d, size(d, 39)])
def blast():
    d = ground(256 * 6, 256 * 4)
    for i in range(24): d.alpha_composite(look.cut("blast-city", i).resize((256, 256), Image.LANCZOS), (256 * (i % 6), 256 * (i // 6)))
    return d
_town = []
def moment(i, ppt=24, span=34):
    """What a player sees: the town at `ppt`, the blast over it, each building going up as the front passes."""
    if not _town: _town.append(city_look.town())
    d = _town[0].copy(); s = i / 12; k = Image.new("RGBA", d.size)
    for y in range(8, 60, 8):
        for x in range(8, 60, 8):
            q = s - math.hypot(x - 33, y - 33) / 20
            if 0 <= q < 1: draw(k, "fx-building", int(q * 20), x * 64, y * 64)
    b = look.cut("blast-city", i).resize((2048, 2048), Image.BILINEAR); d.alpha_composite(b, (33 * 64 - 1024, 33 * 64 - 1024)); d.alpha_composite(k); h = span * 32; return size(d.crop((33 * 64 - h, 33 * 64 - h, 33 * 64 + h, 33 * 64 + h)), ppt)
def town():
    ims = [moment(i, 12) for i in (0, 1, 3, 5, 7, 10, 14, 19)]; w, h = ims[0].size; d = Image.new("RGBA", (w * 4 + 24, h * 2 + 8))
    for i, m in enumerate(ims): d.paste(m, ((w + 8) * (i % 4), (h + 8) * (i // 4)))
    return d
def pointers():
    d = ground(8 * 90, 270); m = ORBS["pointers"]
    for t in range(8):
        for r in range(3): a = t * math.pi / 4 + r * 0.4; x, y = 45 + 90 * t, 45 + 90 * r; k = (t + r) % 8; draw(d, "pointers", 0, x, y, k, a); draw(d, "emblems", k, x, y)
    g = grey(d); return stack([d.resize((1440, 540), Image.LANCZOS), d, g])
VIEWS = {"orbs": orbs, "flight": flight, "hit": hit, "blast": blast, "town": town, "near": lambda: moment(4, 39, 22), "pointers": pointers}
if __name__ == "__main__": VIEWS[sys.argv[1]]().convert("RGB").save(sys.argv[2])
