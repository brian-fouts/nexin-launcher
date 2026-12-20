# Of Fire and Fang worker recolour (art §17 Step C2)

Re-tints the villager clothes to earth tones in the albedo only (mesh, rig, clips and UVs unchanged).
Needs Python with numpy and Pillow. Run on the extracted private art (never commit the GLBs: they go into the art image).

    python3 -I recolour.py <in.glb> <out.glb> <man|girl|drag-girl> [debug.png]
    python3 -I same_geometry.py <in.glb> <out.glb>   # proves only images changed

Applied to characters/fang-worker.glb, fang-worker-girl.glb, game/fang-worker*.glb and bodies/fang-drag-girl.glb.
bodies/fang-drag-worker.glb is left as is (older, different texture; the man's drag body has no blue tunic).
Review page: tools/fang-workers-review/index.html (?phase=day|dusk, ?state=moving).
