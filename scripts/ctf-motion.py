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

Needs Python 3 with playwright + Pillow and Google Chrome (venv: art-work/motion-venv in the repo root).
Usage: ctf-motion.py <out dir> [--base http://localhost:5173] [--moves forward,strafe-right,...] [--fps 15]
       [--fire 1] [--close 0] [--zoom 6] [--fixed 2] [--gun musket]
Filming starts 1.5 s into each move (die 1 s) (strip labels are seconds into the move). Lengths follow flintlockMotionLogic.ts filmSeconds: 4 s per move, the turn 8 s (a full aim sweep), die 10 s (fall,
7 s down, respawn). --zoom moves the game camera n times closer along its own line of sight (same angle and fov), so
the Gunner stands about 300 px tall at 960x640. A move whose page stops drawing (data-frames not advancing, seen once
as a frozen all-floor GIF) is filmed again, up to 3 tries, else the script fails. --fixed S keeps the camera still on
the ground where the Gunner is S s into the move (it runs through the view: foot slide can be measured on the floor);
those clips are named <move>-fixed and film 2 s.
"""
import os as _hos, sys as _hsys
if __name__ == "__main__" and not _hos.environ.get("NEXIN_HARNESS"):  # under scripts/harness.sh: no Chrome, profile or temp file outlives this script
    _h = _hos.path.join(_hos.path.dirname(_hos.path.abspath(__file__)), *('harness.sh',))
    _hos.execv(_h, [_h, "--max", "2h", "--", _hsys.executable, _hos.path.abspath(__file__), *_hsys.argv[1:]])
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


MOVES = ["forward", "strafe-right", "strafe-left", "back", "diagonal", "back-diagonal", "turn", "crank", "crank-strafe", "crank-strafe-left", "die"]
SECONDS = {"turn": 8.0, "die": 10.0}  # flintlockMotionLogic.ts filmSeconds; others 4 s
LEAD = 1.5  # s of each move run before filming (under the fake clock the Gunner's first ~0.5 s after a move starts drew
# off camera or without its body; in real time it draws from the first frame)
LEAD_DIE = 1.0  # die: its fall starts at 1.5 s, and the frames before it show the crossfade (its first frames draw fine)


def clip_name(mv, a):
    return f"{mv}-fixed" if a.fixed else mv


def film(b, a, mv):
    """Every frame of one move, or ([], []) if the page stopped drawing (its frame counter did not advance)."""
    page = b.new_page(viewport={"width": 960, "height": 640})
    page.on("pageerror", lambda e: print("PAGE ERROR", str(e)[:300], file=sys.stderr))
    page.on("console", lambda m: m.type == "error" and print("CONSOLE", m.text[:300], file=sys.stderr))
    # the fake clock goes in before the page's first frame (installed on a running frame loop, the loop was sometimes lost)
    page.clock.install()
    fixed = f"&fixed={a.fixed}" if a.fixed else ""
    fixed += f"&gun={a.gun}" if a.gun else ""
    page.goto(f"{a.base}/capture-the-flag?preview=motion&move={mv}&fire={a.fire}&close={a.close}&zoom={a.zoom}{fixed}")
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
    lead = LEAD_DIE if mv == "die" else LEAD
    page.clock.run_for(int(lead * 1000))  # the first fake-clock frames after a move starts drew nothing: film from 1 s
    secs = 2.0 if a.fixed else SECONDS.get(mv, 4.0)
    d = os.path.join(a.out, clip_name(mv, a))
    os.makedirs(d, exist_ok=True)
    paths, times, t = [], [], 0.0
    canvas = page.locator("canvas").first
    drawn = lambda: int(canvas.get_attribute("data-frames") or 0)
    while t <= secs + 1e-9:
        before = drawn()
        p = os.path.join(d, f"f{len(paths):03d}.png")
        canvas.screenshot(path=p)
        paths.append(p)
        times.append(t + lead)  # labels: seconds into the move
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
    ap.add_argument("--fixed", default="")
    ap.add_argument("--gun", default="", help="musket: non-crank moves fire musket balls (default pellets)")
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
            name = clip_name(mv, a)
            gif, strip = os.path.join(a.out, f"{name}.gif"), os.path.join(a.out, f"{name}-strip.png")
            idx = motion.strip_indices(len(paths))
            motion.make_strip([paths[j] for j in idx], [times[j] for j in idx], strip)
            make_gif(paths, a.fps, gif)
            index.append({"move": name, "seconds": round(times[-1], 2), "frames": len(paths), "gif": gif, "strip": strip})
            print(f"{name}: {len(paths)} frames -> {gif}")
        b.close()
    path = os.path.join(a.out, "index.json")
    if os.path.exists(path):  # several runs into one folder (the fixed clips): keep the others' entries
        with open(path) as f:
            index = [e for e in json.load(f) if e["move"] not in {i["move"] for i in index}] + index
    with open(path, "w") as f:
        json.dump(index, f, indent=1)


if __name__ == "__main__":
    main()
