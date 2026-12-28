"""Capture the Flag's weapon and gadget pictures (docs/art/flintlock-flags.md, "Weapon and gadget pictures"): twelve renders,
one light, one atlas. Offline only; the game loads the finished atlas. Run it with bake.sh.
  blender -b --factory-startup -P bake.py -- <folder for the renders> [name,name...]"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from mathutils import Vector, Matrix
import kit as k, guns
import things

GUNS = {"musket": 0.95, "volley": 0.95, "blunderbuss": 0.90, "mortar": 0.80}  # share of the frame's width: the real order of length, the short ones enlarged
def picture(name, out):
    k.reset()
    if name in GUNS:
        guns.gun(name, fat=True); k.shoot(out, 58, 12, 30, (160, 112), GUNS[name])
    else:
        view = getattr(things, name)() or {}; k.shoot(out, **{**dict(az=-28, el=22, roll=0, size=(128, 128), fill=0.88, fit="max"), **view})

if __name__ == "__main__":
    a = sys.argv[sys.argv.index("--") + 1:]; os.makedirs(a[0], exist_ok=True)
    for n in a[1].split(",") if len(a) > 1 else list(GUNS) + ["bomb", "tar", "keg", "mantlet", "tonic", "jump", "supplies", "armory"]:
        picture(n, os.path.join(a[0], n + ".png")); print("BAKED", n, flush=True)
