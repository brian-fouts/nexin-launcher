#!/usr/bin/env python3
"""Films the Capture the Flag Gunner motion preview (arcade /capture-the-flag?preview=motion) at the game camera.

Plan docs/arcade/flintlock-flags.md "Player feedback 88f19bce, d09785f7, 89006b01" step 4 (art AD6): the real game
client draws one scripted Gunner (the leg blend, firing, the volley crank, die -> body -> respawn); this fakes the page
clock (Playwright: requestAnimationFrame and performance.now) and steps it 1/fps s at a time, so every frame lands at an
exact time however slow the render, like scripts/art-motion.py. Per move it writes
  <out>/<move>/f000.png ...   every frame
  <out>/<move>.gif            the move at real speed
  <out>/<move>-strip.png      12 frames over the move, labelled with their times
and <out>/index.json. Sound is muted (--mute-audio).

Needs Python 3 with playwright + Pillow and Google Chrome (venv: ~/nexin-art-work/motion-venv).
Usage: ctf-motion.py <out dir> [--base http://localhost:5173] [--moves forward,strafe-right,...] [--seconds 4]
       [--fps 15] [--fire 1] [--close 0]
"""
import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from importlib import import_module  # noqa: E402

motion = import_module("art-motion")  # make_gif, make_strip, strip_indices

def make_gif(paths, fps, out):
    """Full size (the game camera's Gunner is small: no downscale)."""
    from PIL import Image
    ims = [Image.open(p).convert("RGB") for p in paths]
    ims[0].save(out, save_all=True, append_images=ims[1:], duration=int(1000 / fps), loop=0, optimize=True)


MOVES = ["forward", "strafe-right", "strafe-left", "back", "diagonal", "back-diagonal", "turn", "crank", "crank-strafe", "die"]


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--base", default="http://localhost:5173")
    ap.add_argument("--moves", default=",".join(MOVES))
    ap.add_argument("--seconds", type=float, default=4.0)
    ap.add_argument("--fps", type=int, default=15)
    ap.add_argument("--fire", default="1")
    ap.add_argument("--close", default="0")
    a = ap.parse_args(argv)
    from playwright.sync_api import sync_playwright
    index = []
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="chrome", args=["--mute-audio", "--use-angle=metal", "--autoplay-policy=user-gesture-required"])
        for mv in [m.strip() for m in a.moves.split(",") if m.strip()]:
            page = b.new_page(viewport={"width": 960, "height": 640})
            page.on("pageerror", lambda e: print("PAGE ERROR", str(e)[:300], file=sys.stderr))
            page.on("console", lambda m: m.type == "error" and print("CONSOLE", m.text[:300], file=sys.stderr))
            page.goto(f"{a.base}/capture-the-flag?preview=motion&move={mv}&fire={a.fire}&close={a.close}")
            page.wait_for_function("document.body.innerText.includes('Gunner motion:')", timeout=120000)  # art in (real time)
            page.add_style_tag(content=".ff-motion-buttons{display:none!important}")
            page.clock.install()
            page.clock.run_for(500)
            page.clock.pause_at(page.evaluate("Date.now()") + 1)
            page.locator(f"button[data-move='{mv}']").dispatch_event("click")  # t = 0 for this move
            page.clock.run_for(50)
            secs = 7.5 if mv == "die" else a.seconds
            d = os.path.join(a.out, mv)
            os.makedirs(d, exist_ok=True)
            paths, times, t = [], [], 0.0
            canvas = page.locator("canvas").first
            while t <= secs + 1e-9:
                p = os.path.join(d, f"f{len(paths):03d}.png")
                canvas.screenshot(path=p)
                paths.append(p)
                times.append(t)
                page.clock.run_for(int(1000 / a.fps))
                t += 1 / a.fps
            gif, strip = os.path.join(a.out, f"{mv}.gif"), os.path.join(a.out, f"{mv}-strip.png")
            idx = motion.strip_indices(len(paths))
            motion.make_strip([paths[j] for j in idx], [times[j] for j in idx], strip)
            make_gif(paths, a.fps, gif)
            index.append({"move": mv, "seconds": round(times[-1], 2), "frames": len(paths), "gif": gif, "strip": strip})
            print(f"{mv}: {len(paths)} frames -> {gif}")
            page.close()
        b.close()
    with open(os.path.join(a.out, "index.json"), "w") as f:
        json.dump(index, f, indent=1)


if __name__ == "__main__":
    main()
