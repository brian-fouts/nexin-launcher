"""Builds Nexin Nebula's models and textures. Usage (from arcade-frontend/):
  NEBULA_SRC=<folder with the ambientCG downloads> blender -b --factory-startup -P tools/nebula/build.py -- scout station
Out: public/models/nebula/*.glb and public/art-textures/nebula/*.webp. See public/art-textures/nebula/CREDITS.txt for the sources."""
import os, sys, importlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE); sys.dont_write_bytecode = True
FE = os.path.dirname(os.path.dirname(HERE))
import bpy
M, T = FE + "/public/models/nebula", FE + "/public/art-textures/nebula"
os.makedirs(M, exist_ok=True); os.makedirs(T, exist_ok=True)
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
for name in sys.argv[sys.argv.index("--") + 1:]:
    print("==", name); importlib.import_module(name).build(M, T)
