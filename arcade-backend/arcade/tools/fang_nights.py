"""Of Fire and Fang: the 44 all-bot matches the game-designer judges a change by (nights 1 to 3, Fast, seeded).
    cd arcade-backend && python -m arcade.tools.fang_nights run out.jsonl [processes]     (about 10 minutes)
    python -m arcade.tools.fang_nights sum out.jsonl [other.jsonl ...]
44 matches: 24 mixed ones, the 20 comparison ones (3v3 Normal and Hard, seeds 11 to 20; six of them are among the 24) and
6v6 with seeds 11 and 12. Contact = vampire bots awake at nightfall that struck or took somebody or something that night.
Each night keeps a row for every bot awake at nightfall (step 38): blood at dusk, how its visits ended (stage, reason), its
blood at that last look, when it struck, whether it was sent for its last blow, and what it gave up on the way. `sum` lists
the nights without contact ("no spot" apart: over 3 in the 44 go to the game-designer), contact above and below half blood at
dusk, and every lurk (tuning round 1)."""
import json
import math
import multiprocessing as mp
import random
import statistics
import sys
from collections import Counter

SKILLS = ("easy", "normal", "hard")
MIXED = [(1, s, k) for s in SKILLS for k in (1, 11, 12, 13)] + [(3, "easy", k) for k in (1, 11)] + \
    [(3, "normal", k) for k in (1, 11, 12, 13)] + [(3, "hard", k) for k in (11, 12, 13)] + [(6, s, 1) for s in SKILLS]
COMPARE = [(3, s, k) for s in ("normal", "hard") for k in range(11, 21)]
CELLS = list(dict.fromkeys(MIXED + COMPARE + [(6, s, k) for s in SKILLS for k in (11, 12)]))
PLANS = ("Stone Ring", "Firelight", "Watchposts")


def match(cell):
    from ..games import fang, fang_maps
    n, skill, seed = cell
    g = fang.Game({"bot_skill": skill, "speed": "fast"}, random.Random(seed))
    for side in (fang.HUMANS, fang.VAMPIRES):
        for _ in range(n):
            g.add_bot(side)
    g.begin()
    f, st = fang_maps.time_factor("fast"), g.static()
    day, cyc = st["day_s"], st["day_s"] + st["night_s"]
    vs = [u for u in g.units.values() if u.kind == fang.VAMPIRE]
    feet = [g._plan_foot(p) for p in g.town_lays[g.town_plan]["line"]]
    x0, y0, x1, y1 = (pick(b[k] for b in feet) for k, pick in enumerate((min, min, max, max)))

    def gap(u):
        """Metres outside the town's line, below 0 inside it."""
        dx, dy = max(x0 - u.x, u.x - x1), max(y0 - u.y, u.y - y1)
        return math.hypot(max(dx, 0), max(dy, 0)) if max(dx, dy) > 0 else max(dx, dy)

    def cause(u):
        """Its nest was burnt today, it was slain in a raid on its nest, the sun, or anything else."""
        k = int(g.t // cyc) + 1
        if u.nest and g.t % cyc < day and any(math.hypot(u.nest[0] - x, u.nest[1] - y) < 1.0 and until > g.t for (x, y), until in g.burnt.items()):
            return "burnt nest"
        if g.vdeaths.get(u.uid) == "burned":
            return "sun"
        return "nest raid" if g.t % cyc < day and getattr(u, "raided", None) == k else "other"

    up, wall, nights, dead, bots, ends = {u.uid for u in vs}, None, {}, [], {}, 0
    while g.t < 3 * cyc - 0.1 and not g.result:
        g.step(0.05)
        k, night_s = int(g.t // cyc) + 1, (g.t % cyc - day) / f
        if night_s >= 0 and k not in nights:
            nights[k] = {"awake": len(up), "out": sum(u.alive and u.kind == fang.VILLAGER and bool(u.job) and u.job[0] not in
                                                      ("hold", "follow", "sit") for u in g.units.values())}
            bots[k] = {u.uid: {"dusk": round(u.hp / u.max, 2), "stage": "", "reason": "", "last": None}
                       for u in vs if u.uid in up}
        for n0, uid, stage, reason, _ in g.visit_log[ends:]:
            u = g.units[uid]
            if uid in bots.get(n0, {}):
                if stage == "skipped" and u.hp >= g._sent_need(u, 0, 0.0) * u.max:
                    reason = "no spot"  # its blood would do for a last blow, but no spot it could afford one at
                bots[n0][uid].update(stage=stage, reason=reason or "", last=round(u.hp / u.max, 2), gave=list(g.visit_of(u)["gave"]))
        ends = len(g.visit_log)
        for u in vs:
            if u.uid in up and not u.alive:
                up.discard(u.uid)
                dead.append({"n": k, "s": round(night_s), "contact": g.night_contacts.get((k, u.uid)) is not None,
                             "u": u.uid, "gap": round(gap(u), 1), "when": "day" if night_s < 0 else "night", "cause": cause(u),
                             "blow": u.uid in g.sent_out.get(k, ()) and bool(g.visit_of(u)["sent"])})
        if wall is None and g.tick_no % 20 == 0 and all(
                any(b.done and (b.x0, b.y0, b.x1, b.y1) == tuple(p) for b in g.buildings.values()) for p in feet):
            wall = round(g.t / cyc + 1, 2)
    for k, r in nights.items():
        for u in vs:
            b = bots[k].get(u.uid)
            if b is not None:
                at = g.night_contacts.get((k, u.uid))
                b["contact"] = None if at is None else round(at / f)
                b["sent"] = u.uid in g.sent_out.get(k, ())
                if any(d["n"] == k and d["u"] == u.uid and d["s"] >= 0 and not d["contact"] for d in dead):
                    b["stage"] = "killed"
        r["bots"] = bots[k]
        r.update(contact=[round(g.night_contacts[k, u.uid] / f) for u in vs if (k, u.uid) in g.night_contacts],
                 skips=sum(e[0] == k and e[2] == "skipped" for e in g.visit_log), kills=g.night_kills.get(k, 0))
    return {"cell": cell, "plan": g.town_plan, "wall": wall, "end": round(g.t / cyc + 1, 2), "nights": nights, "dead": dead,
            "lurks": [dict(e) for e in g.lurk_log]}


def line(name, rows):
    ns = [r for x in rows for r in x["nights"].values()]
    dead = [d for x in rows for d in x["dead"]]
    night = [d for d in dead if d["s"] >= 0]
    awake, contact = sum(r["awake"] for r in ns), [c for r in ns for c in r["contact"]]
    why = Counter(f"{d['when']}, {d['cause']}" for d in dead)
    where = Counter("day" if d["s"] < 0 else "night, inside" if d["gap"] < 0 else f"night, {int(d['gap'] // 5) * 5}+ m out"
                    for d in dead)
    print(f"{name}: {len(rows)} matches, deaths {len(dead)} ({len(night)} at night, {sum(not d['contact'] for d in night)} before contact), "
          f"skips {sum(r['skips'] for r in ns)}, contact {len(contact)}/{awake} = {100 * len(contact) / max(1, awake):.0f}%"
          f" (median second {statistics.median(contact) if contact else '-'}), people killed {sum(r['kills'] for r in ns)}\n"
          f"    where bots died: {dict(where.most_common())}; why: {dict(why.most_common())}")


def missed(rows):
    """The bots' nights without contact: a line each, those that weren't for blood nor killed first last."""
    out = [((b["stage"], b["reason"]), x, k, uid, b) for x in rows for k, r in x["nights"].items()
           for uid, b in r.get("bots", {}).items() if b["contact"] is None]
    known = [("skipped", "blood"), ("skipped", "no spot")]
    print(f"nights without contact: {len(out)}; {dict(Counter(' '.join(m[0]).strip() or 'still at it' for m in out))}")
    for why, x, k, uid, b in sorted(out, key=lambda m: (m[0] not in known and m[0][0] != "killed", str(m[1]["cell"]), m[2])):
        print(f"    {x['cell'][0]}v{x['cell'][0]} {x['cell'][1]} seed {x['cell'][2]} night {k} bot {uid}, {PLANS[x['plan']]}: "
              f"{' '.join(why)}, blood at dusk {b['dusk']}, last look {b['last']}, gave up {b.get('gave', [])}")


def by_blood(rows):
    """Contact of the bots at half blood or more at dusk, and of those under it; the last blows."""
    bots = [b for x in rows for r in x["nights"].values() for b in r.get("bots", {}).values()]
    for name, some in ((">= 0.5", [b for b in bots if b["dusk"] >= 0.5]), ("< 0.5", [b for b in bots if b["dusk"] < 0.5])):
        n = sum(b["contact"] is not None for b in some)
        print(f"blood at dusk {name}: contact {n}/{len(some)} = {100 * n / max(1, len(some)):.0f}%")
    sent = [b for b in bots if b.get("sent")]
    print(f"last blows: {len(sent)} sent, {sum(b['contact'] is not None for b in sent)} struck, "
          f"{sum(bool(d.get('blow')) for x in rows for d in x['dead'])} died of it")


def lurks(rows):
    out = [(x, e) for x in rows for e in x.get("lurks", ())]
    print(f"lurks: {len(out)} begun in {len({str(x['cell']) for x, _ in out})} matches, {sum(e['kill'] for _, e in out)} kills; "
          f"ends {dict(Counter(str(e['end']) for _, e in out).most_common())}")
    for x, e in out:
        print(f"    {x['cell'][0]}v{x['cell'][0]} {x['cell'][1]} seed {x['cell'][2]} night {e['night']} second {e['s']} (match {e['t']}) bot "
              f"{e['bot']}, {PLANS[x['plan']]}: {'inside' if e['inside'] else 'outside'}, {e['m']} m of light"
              f"{', through an opening' if e['via'] else ''}: {e['end']} after {e.get('waited')} s{', kill' if e['kill'] else ''}")


def report(path):
    rows = [json.loads(ln) for ln in open(path)]
    print(f"== {path}")
    line("all", rows)
    by_blood(rows)
    lurks(rows)
    missed(rows)
    line("the 20", [x for x in rows if tuple(x["cell"]) in COMPARE])
    for p, name in enumerate(PLANS):
        line(name, [x for x in rows if x["plan"] == p])
        line(f"{name}, walled", [x for x in rows if x["plan"] == p and x["cell"][1] != "easy"])
    for k in "123":
        ns = [x["nights"][k] for x in rows if k in x["nights"]]
        print(f"night {k}: contact {sum(len(r['contact']) for r in ns)}/{sum(r['awake'] for r in ns)}, skips {sum(r['skips'] for r in ns)}, "
              f"people killed {sum(r['kills'] for r in ns)}")
    for n in (1, 3, 6):
        for s in SKILLS:
            at = [x for x in rows if x["cell"][:2] == [n, s]]
            line(f"{n}v{n} {s}", at)
            walls = sorted(x["wall"] for x in at if x["wall"])
            print(f"    wall finished on day {walls}; workers at work at nightfall {[[r['out'] for r in x['nights'].values()] for x in at]}")


def main(argv):
    if argv[:1] == ["sum"]:
        for path in argv[1:]:
            report(path)
        return
    with open(argv[1], "w") as out, mp.Pool(int(argv[2]) if len(argv) > 2 else 4) as pool:
        for r in pool.imap_unordered(match, CELLS, chunksize=1):
            out.write(json.dumps(r) + "\n")
            out.flush()


if __name__ == "__main__":
    main(sys.argv[1:])
