"""Joins orbs.py's raw pictures into sheets: python orbs_pack.py <raw folder> [orb carried rocket pointers]
Writes orbs.json (the same format as city.json) beside them."""
import json, math, sys
from pathlib import Path
import numpy as np
import pack
import city_pack
from city_pack import dim, shadow  # noqa: F401
from pack import OUT, blur, frame, half, over, premul, raw, save, straight

def meta(name, **k):
    f = OUT / "orbs.json"; d = json.loads(f.read_text()) if f.exists() else {}
    d[name] = {"file": f"{name}.webp", **k}
    f.write_text("{\n" + ",\n".join(f"  {json.dumps(n)}: {json.dumps(v)}" for n, v in d.items()) + "\n}\n")
pack.meta = meta  # after city_pack: from here on pack.save() writes to orbs.json

COLD = np.float32([0xcd, 0xbc, 0xff]) / 255
def light(n):
    a = raw(n, "lit"); return half(a[..., :1] * a[..., 3:])[..., 0]
def glowing(name, under=None, pool=0.0):
    """The seams are the light: cold white-violet, brightest in the middle, and a faint pool of it on what lies near.
    It breathes a little, once a loop."""
    out = []
    for i in range(12):
        n = f"{name}.{i:02d}"; b, _ = frame(n, False); s = light(n); k = 0.90 + 0.10 * math.cos(2 * math.pi * i / 12); near, wide = blur(s, 1.2), blur(s, 6.0); size = s.shape[0]; y, x = np.mgrid[0:size, 0:size] + 0.5 - size / 2
        c = b[..., :3] * (1 - 0.15 * s[..., None]); c = c + COLD * (near * 0.34 + wide * 0.16)[..., None] * k; hot = COLD * 0.8 + 0.2; c = c * (1 - s[..., None]) + hot * (0.92 + 0.08 * k) * s[..., None]
        top = np.concatenate([np.clip(c, 0, 1), b[..., 3:]], -1).astype(np.float32)
        r = np.hypot(x, y) / (size / 2); a = np.clip(1 - r, 0, 1) ** 1.3 * pool * k * np.clip((1 - r) * 6, 0, 1); lit = np.concatenate([np.broadcast_to(COLD * 0.80, (size, size, 3)), a[..., None]], -1).astype(np.float32)
        out.append(over(top, over(lit, under(n)) if under else lit))
    return out
def orb(): save("orb", glowing("orb", lambda n: shadow(n, 0.03), 0.50), 6, 48, 48, quality=92, fps=8)
def carried():
    def soft(n): a = blur(frame(n, False)[0][..., 3], 2.0) * 0.5; return np.concatenate([np.broadcast_to(np.float32(pack.SHADOW) / 255, (*a.shape, 3)), a[..., None]], -1)  # it turns with the tank, so its shadow lies all round
    save("orb-carried", glowing("carried", soft, 0.45), 6, 32, 32, quality=92, fps=8)
def pointers():
    b, p = frame("plaque"); save("pointers", [b], 1, 28, 28, [p], quality=95)

ALL = {"orb": orb, "carried": carried, "pointers": pointers}
if __name__ == "__main__":
    pack.RAW = Path(sys.argv[1])
    for n in sys.argv[2:] or ALL: ALL[n]()
