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
Usage: ctf-motion.py <out dir> [--base http://localhost:5173] [--moves forward,strafe-right,...] [--fps 15]
       [--fire 1] [--close 0] [--zoom 6]
Filming starts 1 s into each move (strip labels are seconds into the move). Lengths follow flintlockMotionLogic.ts filmSeconds: 4 s per move, the turn 8 s (a full aim sweep), die 10.5 s (fall,
7 s down, respawn). --zoom moves the game camera n times closer along its own line of sight (same angle and fov), so
the Gunner stands about 300 px tall at 960x640. A move whose page stops drawing (data-frames not advancing, seen once
as a frozen all-floor GIF) is filmed again, up to 3 tries, else the script fails.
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
SECONDS = {"turn": 8.0, "die": 10.5}  # flintlockMotionLogic.ts filmSeconds; others 4 s
LEAD = 1.0  # s of each move run before filming


def film(b, a, mv):
    """Every frame of one move, or ([], []) if the page stopped drawing (its frame counter did not advance)."""
    page = b.new_page(viewport={"width": 960, "height": 640})
    page.on("pageerror", lambda e: print("PAGE ERROR", str(e)[:300], file=sys.stderr))
    page.on("console", lambda m: m.type == "error" and print("CONSOLE", m.text[:300], file=sys.stderr))
    # the fake clock goes in before the page's first frame (installed on a running frame loop, the loop was sometimes lost)
    page.clock.install()
    page.goto(f"{a.base}/capture-the-flag?preview=motion&move={mv}&fire={a.fire}&close={a.close}&zoom={a.zoom}")
    for _ in range(1200):  # the art loads in real time; frames advance only with the fake clock
        page.clock.run_for(100)
        if page.evaluate("document.body.innerText.includes('Gunner motion:')"):
            break
        page.wait_for_timeout(100)
    else:
        page.close()
        return [], []
    page.add_style_tag(content=".ff-motion-buttons{display:none!important}")
    page.clock.run_for(500)
    page.clock.pause_at(page.evaluate("Date.now()") + 1)
    page.locator(f"button[data-move='{mv}']").dispatch_event("click")  # t = 0 for this move
    page.clock.run_for(int(LEAD * 1000))  # the first fake-clock frames after a move starts drew nothing: film from 1 s
    secs = SECONDS.get(mv, 4.0)
    d = os.path.join(a.out, mv)
    os.makedirs(d, exist_ok=True)
    paths, times, t = [], [], 0.0
    canvas = page.locator("canvas").first
    drawn = lambda: int(canvas.get_attribute("data-frames") or 0)
    while t <= secs + 1e-9:
        before = drawn()
        p = os.path.join(d, f"f{len(paths):03d}.png")
        canvas.screenshot(path=p)
        paths.append(p)
        times.append(t + LEAD)  # labels: seconds into the move
        page.clock.run_for(int(1000 / a.fps))
        t += 1 / a.fps
        if drawn() <= before:
            page.close()
            return [], []
    page.close()
    return paths, times


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--base", default="http://localhost:5173")
    ap.add_argument("--moves", default=",".join(MOVES))
    ap.add_argument("--fps", type=int, default=15)
    ap.add_argument("--fire", default="1")
    ap.add_argument("--close", default="0")
    ap.add_argument("--zoom", default="6")
    a = ap.parse_args(argv)
    from playwright.sync_api import sync_playwright
    index = []
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="chrome", args=["--mute-audio", "--use-angle=metal", "--autoplay-policy=user-gesture-required"])
        for mv in [m.strip() for m in a.moves.split(",") if m.strip()]:
            for attempt in range(3):
                paths, times = film(b, a, mv)
                if paths:
                    break
                print(f"{mv}: the page stopped drawing, filming again ({attempt + 1})", file=sys.stderr)
            else:
                raise SystemExit(f"{mv}: the page never drew through the move")
            gif, strip = os.path.join(a.out, f"{mv}.gif"), os.path.join(a.out, f"{mv}-strip.png")
            idx = motion.strip_indices(len(paths))
            motion.make_strip([paths[j] for j in idx], [times[j] for j in idx], strip)
            make_gif(paths, a.fps, gif)
            index.append({"move": mv, "seconds": round(times[-1], 2), "frames": len(paths), "gif": gif, "strip": strip})
            print(f"{mv}: {len(paths)} frames -> {gif}")
        b.close()
    with open(os.path.join(a.out, "index.json"), "w") as f:
        json.dump(index, f, indent=1)


if __name__ == "__main__":
    main()
