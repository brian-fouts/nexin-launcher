#!/usr/bin/env python3
"""Motion review recorder: films every clip of one Menagerie creature, frame by frame, as the page really plays it.

Stills hide motion faults (owner 2026-12-11: the werewolf and the harpy passed reviews made from single frames). This opens
the real Menagerie (local vite preview by default; --live for the public site, which spends the CloudFront
allowance: owner 2026-12-16) with ?review=<view>, which pins the camera to the creature's heading, fakes the
page clock (Playwright clock: requestAnimationFrame and performance.now) and steps it 1/fps s at a time, so every frame
lands at an exact time however slow the render. Per view and clip it writes:
  <out>/<view>/<clip>/f000.png ...   every frame
  <out>/<view>/<clip>.gif            the clip at real speed (for the owner)
  <out>/<view>/<clip>-strip.png      12 frames evenly over the clip, labelled with their times (for the art-director)
and <out>/index.json (clip, view, seconds, frame count, paths).

Needs Python 3 with playwright 1.49 + Pillow, and Google Chrome (venv: ~/nexin-art-work/motion-venv). Sound is muted.
Usage: art-motion.py <creature id> <out dir> [--base URL | --live] [--views side,front,game] [--fps 15] [--detail high|low]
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
TAIL_SECONDS = 0.6  # keep filming after an action ends (the settle back into the gait)


def strip_indices(n, k=STRIP_FRAMES):
    """k frame indices spread evenly from the first to the last of n frames (all of them when n <= k)."""
    if n <= k:
        return list(range(n))
    return [round(i * (n - 1) / (k - 1)) for i in range(k)]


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


def film_seconds(until_done, gait_seconds=GAIT_SECONDS):
    """How long one button is filmed at most: an action until it ends (capped), a gait for gait_seconds."""
    return MAX_ACTION_SECONDS if until_done else gait_seconds


def record(page, view_dir, label, fps, until_done, gait_seconds=GAIT_SECONDS):
    os.makedirs(os.path.join(view_dir, label), exist_ok=True)
    view = page.locator(".mng-view canvas")
    paths, times, t, done_at = [], [], 0.0, None
    limit = film_seconds(until_done, gait_seconds)
    while t <= limit + 1e-9:
        p = os.path.join(view_dir, label, f"f{len(paths):03d}.png")
        view.screenshot(path=p)
        paths.append(p)
        times.append(t)
        if until_done and done_at is None and not page.evaluate("window.menagerie.state.acting") and t > 0.2:
            done_at = t
        if done_at is not None and t >= done_at + TAIL_SECONDS:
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
  m.last = performance.now()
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
    q = f"pick={quote(a.pick)}&review={quote(view)}&detail={quote(a.detail)}"
    return f"{a.base}/menagerie?{q}" + (f"&victim={quote(a.victim)}" if a.victim else "")


def parse_args(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("pick")
    ap.add_argument("out")
    # Local by default: every live run downloads the creature's models through CloudFront, whose free allowance we
    # nearly use up on our own (owner 2026-12-16). --live only to check what players get after a deploy.
    ap.add_argument("--base", default=None)
    ap.add_argument("--live", action="store_true", help=f"film the public site ({LIVE})")
    ap.add_argument("--views", default="side,front,game")
    ap.add_argument("--fps", type=int, default=15)
    ap.add_argument("--detail", default="high")
    ap.add_argument("--only", default="", help="comma-separated button labels to film (default: every button)")
    ap.add_argument("--gait-seconds", type=float, default=GAIT_SECONDS, help="seconds to film each gait (idle included)")
    ap.add_argument("--victim", default="", help="the victim a feed / drag / cover acts on (Of Fire and Fang drag victims)")
    ap.add_argument("--lead", default="", help="LABEL:SECONDS, a button played before each filmed one (A-then-B takes)")
    a = ap.parse_args(argv)
    a.lead_label, a.lead_seconds = parse_lead(a.lead)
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
        for v in a.views.split(","):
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
            for i, btn in enumerate(buttons):
                if only and btn["label"].lower() not in only:
                    continue
                if a.lead_label:
                    lead = [j for j, x in enumerate(buttons) if x["label"].lower() == a.lead_label]
                    if not lead:
                        raise SystemExit(f"--lead: no button {a.lead_label!r}")
                    page.locator(".mng-buttons button").nth(lead[0]).click()
                    page.clock.run_for(int(a.lead_seconds * 1000))
                page.locator(".mng-buttons button").nth(i).click()
                page.clock.run_for(50)
                slug = btn["label"].lower().replace(" ", "-").replace("(", "").replace(")", "")
                paths, times = record(page, view_dir, slug, a.fps, btn["kind"] == "action", a.gait_seconds)
                strip = os.path.join(view_dir, f"{slug}-strip.png")
                gif = os.path.join(view_dir, f"{slug}.gif")
                idx = strip_indices(len(paths))
                make_strip([paths[j] for j in idx], [times[j] for j in idx], strip)
                make_gif(paths, a.fps, gif)
                index.append({"view": v, "clip": btn["label"], "kind": btn["kind"], "seconds": round(times[-1], 2),
                              "frames": len(paths), "strip": strip, "gif": gif, "frames_dir": os.path.join(view_dir, slug)})
                print(f"{v} {btn['label']}: {len(paths)} frames, {times[-1]:.2f}s -> {strip}")
                if btn["kind"] == "action" and btn["label"] == "Die":
                    page.locator(".mng-buttons button").first.click()  # bring it back for the next view
                    page.clock.run_for(800)
            page.close()
        ctx.close()
        b.close()
    with open(os.path.join(a.out, "index.json"), "w") as f:
        json.dump(index, f, indent=1)


if __name__ == "__main__":
    main()
