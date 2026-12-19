#!/usr/bin/env python3
"""Motion review recorder: films every clip of one Menagerie creature, frame by frame, as the page really plays it.

Stills hide motion faults (owner 2026-12-11: the werewolf and the harpy passed reviews made from single frames). This opens
the real Menagerie (local vite preview by default; --live for the public site, which spends the CloudFront
allowance: owner 2026-12-16) with ?review=<view>, which pins the camera to the creature's heading, fakes the
page clock (Playwright clock: requestAnimationFrame and performance.now) and steps it 1/fps s at a time, so every frame
lands at an exact time however slow the render.

The game is seen from an overhead, offset camera and a character can face any way (owner 2026-12-19: reviews from the
front missed a dress through the ground behind a villager, an off hand through the body, a collapsing shoulder). So the
default views are the game camera (?review=game, the arcade's tilt) at --headings evenly spaced yaws round the creature
(game-000 = from behind, game-090 = its right, game-180 = in front, game-270 = its left), plus side as one close-up.
After every action it presses Stand still and films on for --settle s, so the blend out of a move is always recorded.
Per view and clip it writes:
  <out>/<view>/<clip>/f000.png ...   every frame
  <out>/<view>/<clip>.gif            the clip at real speed (for the owner)
  <out>/<view>/<clip>-strip.png      12 frames evenly over the clip, labelled with their times
per clip, ONE image for the art-director:
  <out>/compass/<clip>.png           rows = game camera headings, columns = 8 times across the clip, each labelled
and <out>/index.json (clip, view, seconds, frame count, paths; one "compass" entry per clip).

Needs Python 3 with playwright 1.49 + Pillow, and Google Chrome (venv: art-work/motion-venv in the repo root). Sound is muted.
Usage: art-motion.py <creature id> <out dir> [--base URL | --live] [--fps 15] [--detail high|low]
       [--views game,side]         default; game = the game camera at every heading; side/front/back/top = close-ups
       [--headings 8]              how many yaws the game camera films from (evenly spaced, first from behind)
       [--settle 1.0]              seconds filmed into Stand still after each action ends
       [--only 'Talon rake,Hit']   film only these buttons
       [--gait-seconds 3]          how long each gait (walk, run, Stand still) is filmed: an idle with a slow weight
                                   shift needs a whole sway cycle (heroes: 8 s)
       [--victim stag]             the body a feed / drag / cover acts on (the page's Victim row, ?victim=)
       [--lead 'Sleep:2']          an A-then-B take: play button A for N s first, then film each button from A's pose
                                   (a transition clip such as Get up, which starts where Sleep leaves him)
"""
import os as _hos, sys as _hsys
if __name__ == "__main__" and not _hos.environ.get("NEXIN_HARNESS"):  # under scripts/harness.sh: no Chrome, profile or temp file outlives this script
    _h = _hos.path.join(_hos.path.dirname(_hos.path.abspath(__file__)), *('harness.sh',))
    _hos.execv(_h, [_h, "--max", "2h", "--", _hsys.executable, _hos.path.abspath(__file__), *_hsys.argv[1:]])
import argparse
import json
import os
import sys
from urllib.parse import quote

STRIP_FRAMES = 12
GAIT_SECONDS = 3.0
MAX_ACTION_SECONDS = 8.0
SETTLE_SECONDS = 1.0  # keep filming after an action ends, into Stand still (the blend out of the move)
HEADINGS = 8
COMPASS_COLS = 8
COMPASS_CELL = 220  # px per compass cell
COMPASS_CROP = 0.6  # each cell is the frame's centre square, this share of its short side (the camera is locked on)
STAND_STILL = "stand still"


def strip_indices(n, k=STRIP_FRAMES):
    """k frame indices spread evenly from the first to the last of n frames (all of them when n <= k)."""
    if n <= k:
        return list(range(n))
    return [round(i * (n - 1) / (k - 1)) for i in range(k)]


def heading_yaws(n):
    """n game camera yaws in degrees, evenly round the creature, starting behind it (0)."""
    if n < 1:
        raise SystemExit("--headings: at least 1")
    return [round(i * 360 / n) % 360 for i in range(n)]


def heading_name(yaw):
    """Where the camera stands, for the compass sheet's row labels: 0 behind, 90 its right, 180 front, 270 its left."""
    names = ["behind", "behind-right", "right", "front-right", "front", "front-left", "left", "behind-left"]
    return names[round((yaw % 360) / 45) % 8]


def view_key(yaw):
    """The folder (and --views name) of the game camera at one yaw: game-000, game-045 ..."""
    return f"game-{yaw:03d}"


def expand_views(views, headings):
    """--views as filmed: 'game' becomes the game camera at every heading; other names (side, front, game-090) stay."""
    out = []
    for v in (x.strip() for x in views.split(",")):
        for k in ([view_key(y) for y in heading_yaws(headings)] if v == "game" else [v] if v else []):
            if k not in out:
                out.append(k)
    return out


def review_query(view):
    """The ?review part of the page address for a view name: game-045 -> review=game&yaw=45."""
    if view.startswith("game-"):
        return f"review=game&yaw={int(view[5:])}"
    return f"review={quote(view)}"


def make_compass(rows, out, cols=COMPASS_COLS, cell=COMPASS_CELL, crop=COMPASS_CROP):
    """One image per clip: rows = (label, frame paths, times) per heading, `cols` frames evenly across each clip."""
    from PIL import Image, ImageDraw
    lab, head = 110, 20
    sheet = Image.new("RGB", (lab + cell * cols, head + cell * len(rows)), "#222")
    d = ImageDraw.Draw(sheet)
    d.text((4, 4), "camera at / time", fill="#fff")
    for r, (label, paths, times) in enumerate(rows):
        y = head + r * cell
        d.text((4, y + cell // 2 - 12), label, fill="#fff")
        for c, j in enumerate(strip_indices(len(paths), cols)):
            im = Image.open(paths[j]).convert("RGB")
            w, h = im.size
            s = round(min(w, h) * crop)
            im = im.crop(((w - s) // 2, (h - s) // 2, (w - s) // 2 + s, (h - s) // 2 + s)).resize((cell, cell))
            x = lab + c * cell
            sheet.paste(im, (x, y))
            d.rectangle([x, y, x + 58, y + 14], fill="#000")
            d.text((x + 3, y + 2), f"t={times[j]:.2f}s", fill="#fff")
            d.rectangle([x, y, x + cell - 1, y + cell - 1], outline="#444")
    sheet.save(out)


def make_strip(paths, times, out, cols=6):
    from PIL import Image, ImageDraw
    ims = [Image.open(p).convert("RGB") for p in paths]
    w, h = ims[0].size
    tw, th = w // 2, h // 2
    rows = (len(ims) + cols - 1) // cols
    sheet = Image.new("RGB", (tw * cols, th * rows), "#222")
    d = ImageDraw.Draw(sheet)
    for i, (im, t) in enumerate(zip(ims, times)):
        x, y = (i % cols) * tw, (i // cols) * th
        sheet.paste(im.resize((tw, th)), (x, y))
        d.rectangle([x, y, x + 64, y + 18], fill="#000")
        d.text((x + 4, y + 3), f"t={t:.2f}s", fill="#fff")
    sheet.save(out)


def make_gif(paths, fps, out):
    from PIL import Image
    ims = [Image.open(p).convert("RGB").resize((480, 320)) for p in paths]
    ims[0].save(out, save_all=True, append_images=ims[1:], duration=int(1000 / fps), loop=0, optimize=True)


def is_clip(btn):
    """A clip button is `mng-btn <kind>` (gait, action, ...). Page controls in the same row are not clips: the Pause
    toggle (mng-pause, 2026-12-19: it was filmed as a clip and froze every later take) and Report frame (mng-report)."""
    kind = btn.get("kind") or ""
    return bool(kind) and not kind.startswith("mng-")


def film_seconds(until_done, gait_seconds=GAIT_SECONDS):
    """How long one button is filmed at most: an action until it ends (capped), a gait for gait_seconds."""
    return MAX_ACTION_SECONDS if until_done else gait_seconds


def record(page, view_dir, label, fps, until_done, gait_seconds=GAIT_SECONDS, settle=SETTLE_SECONDS, on_done=None):
    """Films one button. An action is filmed until it ends, then on_done() (press Stand still) and `settle` s more."""
    os.makedirs(os.path.join(view_dir, label), exist_ok=True)
    view = page.locator(".mng-view canvas")
    paths, times, t, done_at = [], [], 0.0, None
    limit = film_seconds(until_done, gait_seconds)
    while t <= limit + settle + 1e-9:
        p = os.path.join(view_dir, label, f"f{len(paths):03d}.png")
        view.screenshot(path=p)
        paths.append(p)
        times.append(t)
        if until_done and done_at is None and (t > limit or (not page.evaluate("window.menagerie.state.acting") and t > 0.2)):
            done_at = t
            if on_done:
                on_done()
        if not until_done and t >= limit - 1e-9:
            break
        if done_at is not None and t >= done_at + settle - 1e-9:
            break
        page.clock.run_for(int(1000 / fps))
        t += 1 / fps
    return paths, times


# The Menagerie's frame loop was scheduled on the real requestAnimationFrame before the clock was installed, and its last
# frame time is on the real performance.now: a cold page then sat with no frame on the fake clock (or dt clamped to 0)
# and procedural beasts filmed as one frozen pose (2026-12-19: 121 identical frames of the bear). Re-schedule the loop on
# the installed clock and restart its frame time there.
LOOP_SYNC_JS = """() => {
  const m = window.menagerie
  if (!m || typeof m.loop !== 'function') return -1
  if (m.raf) cancelAnimationFrame(m.raf)
  m.last = m.clock && m.clock.ms ? m.clock.ms() : performance.now() // (the loop's own time base: its pause clock)
  m.raf = requestAnimationFrame(m.loop)
  return m.last
}"""


def loop_moved(before, after):
    """Whether the page loop ran a frame between two reads of window.menagerie.last (-1: no Menagerie loop)."""
    return before == -1 or (after is not None and after > before)


def sync_loop(page, tries=3):
    for _ in range(tries):
        before = page.evaluate(LOOP_SYNC_JS)
        page.clock.run_for(100)
        if loop_moved(before, page.evaluate("window.menagerie && window.menagerie.last")):
            return
    raise RuntimeError("the Menagerie frame loop does not run on the paused clock: filming would show one frozen pose")


LOCAL = "http://localhost:4173"  # vite preview of matchmaker-frontend with the art at /art (as scripts/art-frames.mjs)
LIVE = "https://matchmaker.loki-console.com"


def menagerie_url(a, view):
    """The page one view films: the creature, the review camera, the detail and (optional) the victim."""
    q = f"pick={quote(a.pick)}&{review_query(view)}&detail={quote(a.detail)}"
    return f"{a.base}/menagerie?{q}" + (f"&victim={quote(a.victim)}" if a.victim else "")


def parse_args(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("pick")
    ap.add_argument("out")
    # Local by default: every live run downloads the creature's models through CloudFront, whose free allowance we
    # nearly use up on our own (owner 2026-12-16). --live only to check what players get after a deploy.
    ap.add_argument("--base", default=None)
    ap.add_argument("--live", action="store_true", help=f"film the public site ({LIVE})")
    ap.add_argument("--views", default="game,side", help="game = the game camera at every heading; side/front/back/top close-ups")
    ap.add_argument("--headings", type=int, default=HEADINGS, help="game camera yaws round the creature (evenly spaced)")
    ap.add_argument("--settle", type=float, default=SETTLE_SECONDS, help="seconds filmed into Stand still after each action")
    ap.add_argument("--fps", type=int, default=15)
    ap.add_argument("--detail", default="high")
    ap.add_argument("--only", default="", help="comma-separated button labels to film (default: every button)")
    ap.add_argument("--gait-seconds", type=float, default=GAIT_SECONDS, help="seconds to film each gait (idle included)")
    ap.add_argument("--victim", default="", help="the victim a feed / drag / cover acts on (Of Fire and Fang drag victims)")
    ap.add_argument("--lead", default="", help="LABEL:SECONDS, a button played before each filmed one (A-then-B takes)")
    a = ap.parse_args(argv)
    a.lead_label, a.lead_seconds = parse_lead(a.lead)
    a.view_list = expand_views(a.views, a.headings)
    if a.live and a.base:
        ap.error("--live and --base: pick one")
    a.base = (LIVE if a.live else a.base or LOCAL).rstrip("/")
    return a


def parse_lead(lead):
    """'Sleep:2' -> ('sleep', 2.0); '' -> (None, 0.0). Labels match case-blind, as --only does."""
    if not lead:
        return None, 0.0
    label, _, secs = lead.rpartition(":")
    if not label:
        raise SystemExit(f"--lead {lead!r}: want LABEL:SECONDS")
    return label.strip().lower(), float(secs)


def main(argv=None):
    a = parse_args(argv)
    from playwright.sync_api import sync_playwright
    index = []
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="chrome", args=["--mute-audio", "--use-angle=metal", "--autoplay-policy=user-gesture-required"])
        # One context for every view: its HTTP cache keeps the models after the first view (a page per new context
        # downloaded the whole creature again per view).
        ctx = b.new_context(viewport={"width": 1280, "height": 900})
        for v in a.view_list:
            page = ctx.new_page()
            page.on("pageerror", lambda e: print("PAGE ERROR", str(e)[:300], file=sys.stderr))
            page.goto(menagerie_url(a, v))
            page.wait_for_function("window.menagerie && !document.querySelector('.mng-loading')", timeout=120000)
            page.add_style_tag(content=".mng-caption,.mng-hint,.mng-loading{display:none!important}")
            page.clock.install()
            page.clock.run_for(500)
            # paused: only run_for moves the page's time. An installed clock still runs on real time too, so each slow
            # screenshot let clips run ~3x fast (2026-12-11: the Harpy's 1.2 s rake filmed as 0.45 s)
            page.clock.pause_at(page.evaluate("Date.now()") + 1)
            sync_loop(page)
            buttons = page.eval_on_selector_all(".mng-buttons button", "bs => bs.map(b => ({label: b.textContent, kind: b.className.split(' ')[1]}))")
            view_dir = os.path.join(a.out, v)
            only = {x.strip().lower() for x in a.only.split(",") if x.strip()}
            clips = [i for i, x in enumerate(buttons) if is_clip(x)]
            for i, btn in enumerate(buttons):
                if not is_clip(btn):
                    continue
                if only and btn["label"].lower() not in only:
                    continue
                if a.lead_label:
                    lead = [j for j in clips if buttons[j]["label"].lower() == a.lead_label]
                    if not lead:
                        raise SystemExit(f"--lead: no button {a.lead_label!r}")
                    page.locator(".mng-buttons button").nth(lead[0]).click()
                    page.clock.run_for(int(a.lead_seconds * 1000))
                page.locator(".mng-buttons button").nth(i).click()
                page.clock.run_for(50)
                slug = btn["label"].lower().replace(" ", "-").replace("(", "").replace(")", "")
                stand = [j for j in clips if buttons[j]["label"].lower() == STAND_STILL]
                # into Stand still after the move (not after Die: that stays down and is revived below)
                on_done = (lambda j=stand[0]: page.locator(".mng-buttons button").nth(j).click()) if stand and btn["label"] != "Die" else None
                paths, times = record(page, view_dir, slug, a.fps, btn["kind"] == "action", a.gait_seconds, a.settle, on_done)
                strip = os.path.join(view_dir, f"{slug}-strip.png")
                gif = os.path.join(view_dir, f"{slug}.gif")
                idx = strip_indices(len(paths))
                make_strip([paths[j] for j in idx], [times[j] for j in idx], strip)
                make_gif(paths, a.fps, gif)
                index.append({"view": v, "clip": btn["label"], "kind": btn["kind"], "seconds": round(times[-1], 2),
                              "frames": len(paths), "strip": strip, "gif": gif, "frames_dir": os.path.join(view_dir, slug),
                              "slug": slug, "paths": paths, "times": times})
                print(f"{v} {btn['label']}: {len(paths)} frames, {times[-1]:.2f}s -> {strip}")
                if btn["kind"] == "action" and btn["label"] == "Die":
                    page.locator(".mng-buttons button").nth(clips[0]).click()  # bring it back for the next view (the first clip, not Pause)
                    page.clock.run_for(800)
            page.close()
        ctx.close()
        b.close()
    index += compass_sheets(index, a.out)
    for e in index:
        e.pop("paths", None), e.pop("times", None)
    with open(os.path.join(a.out, "index.json"), "w") as f:
        json.dump(index, f, indent=1)


def compass_rows(index):
    """Per clip slug: (clip label, rows) with one row per game camera heading, in heading order."""
    out = {}
    for e in sorted((e for e in index if e["view"].startswith("game-")), key=lambda e: int(e["view"][5:])):
        yaw = int(e["view"][5:])
        out.setdefault(e["slug"], (e["clip"], []))[1].append((f"{yaw:03d} {heading_name(yaw)}", e["paths"], e["times"]))
    return out


def compass_sheets(index, out_dir):
    """Writes <out>/compass/<clip>.png per clip filmed from the game camera; returns their index entries."""
    entries = []
    for slug, (clip, rows) in compass_rows(index).items():
        os.makedirs(os.path.join(out_dir, "compass"), exist_ok=True)
        p = os.path.join(out_dir, "compass", f"{slug}.png")
        make_compass(rows, p)
        entries.append({"view": "compass", "clip": clip, "headings": len(rows), "compass": p})
        print(f"compass {clip}: {len(rows)} headings -> {p}")
    return entries


if __name__ == "__main__":
    main()
