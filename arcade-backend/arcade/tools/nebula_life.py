"""Nexin Nebula's life check (docs/arcade/nexin-nebula.md, plan step 3): seeded bot matches, how long ships live and how
often the station changes hands. Run by hand, never in CI:

    cd arcade-backend && python -m arcade.tools.nebula_life [--minutes 10] [--seeds 1 2] [--teams 2 3 4] [--garage | --hulls]

`--garage`: with gold and the shop, `--hulls`: with the five other hulls too, before a release has them on.

The owner expects ships to live 30 s to 3 min, 90 s in the middle. Ships still flying at the end count too, as lives of at
least that long (`survival`): without them the long lives go missing and the middle comes out too short. It measures; it
changes nothing."""
import argparse
import random
import time

from arcade.games import nebula, nebula_data as D


def survival(ended: list, running: list) -> list:
    """[(seconds, share of the lives still going after them)], by Kaplan and Meier: a life still `running` counts among the
    others for as long as it has lasted, and its end is left open."""
    left, share, out = len(ended) + len(running), 1.0, [(0.0, 1.0)]
    for x, over in sorted([(x, 0) for x in ended] + [(x, 1) for x in running]):  # of equal ones, the ended first
        if not over:
            share *= 1 - 1 / left
            out.append((x, share))
        left -= 1
    return out


def share_after(curve: list, seconds: float) -> float:
    return [share for x, share in curve if x <= seconds][-1]


def median(curve: list) -> float | None:
    """None: more than half outlived everything that was seen."""
    return next((x for x, share in curve if share <= 0.5 + 1e-9), None)


def play(teams: int, minutes: float, seed: int, skill: str = "normal", garage: bool = False,
         hulls: bool = False, limit: int = 60) -> dict:
    """`limit`: how long the match would last, which the bots know; it is watched for `minutes`."""
    was = dict(D.SWITCHES)
    D.SWITCHES.update(garage=garage or hulls or was["garage"], hulls=hulls or was["hulls"])
    try:
        g = nebula.Game({"teams": teams, "time_limit": limit, "kill_limit": 300, "bot_skill": skill}, random.Random(seed))
    finally:
        D.SWITCHES.update(was)
    g.begin()
    held, takes, broke, jobs, first, spent = [0] * teams, [], 0, {}, {}, {}
    flew, big = set(), 0  # the hulls in flight at any time, the most Dreadnoughts in a team at once
    kills: list = []  # (second, the team it counts for, the killer's hull or None, the victim's hull, the gun)
    flown, bought, used = {}, {}, {}  # with the other hulls: ships by class at every full 5 minutes, first times, hits by gun
    for k in range(round(minutes * 60 * g.TICK)):
        g.step(1 / g.TICK)
        broke += sum(e["k"] == "orb" for e in g.fx)
        for e in g.fx:
            if e["k"] == "kill":
                kills.append((round(g.t, 1), e["tm"], g.ships[e["by"]].cls if e["by"] >= 0 else None, g.ships[e["v"]].cls, e["w"]))
            if e["k"] in ("hit", "blast"):
                used[e["w"]] = used.get(e["w"], 0) + 1
        if g.on["hulls"] and k % 30 == 0:
            flew |= {s.cls for s in g.ships if s.alive}
            big = max([big] + [sum(s.cls == "dreadnought" for s in g.ships if s.team == t) for t in range(teams)])
            for s in g.ships:
                for c in s.owned:
                    bought.setdefault((s.i, c), g.t)
                if k % 9000 == 0 and k:
                    flown.setdefault(round(g.t / 60), []).append(s.cls)
        g.fx.clear()
        if g.garage and k % 30 == 0:
            for s in g.ships:
                worth = sum(sum(D.PART_PRICES[:n]) for n in s.parts.values()) + \
                    sum(D.WEAPONS[D.CLASSES[c]["guns"][1]]["price"] for c in s.upgraded) + sum(D.CLASSES[c]["price"] for c in s.owned) + \
                    sum(s.paid.values())
                if worth:
                    first.setdefault(s.i, g.t)
                if k % 1800 == 0:
                    spent.setdefault(round(g.t / 60), []).append(worth)
        if g.station.holder is not None:
            held[g.station.holder] += 1
        if g.station.captures and (not takes or len(takes) < g.station.captures):
            takes.append((round(g.t), D.TEAM_NAMES[g.station.owner]))
        if k % 30 == 0:
            for s in g.ships:
                jobs[s.brain.job if s.alive else "dead"] = jobs.get(s.brain.job if s.alive else "dead", 0) + 1
        if g.result:
            break
    if g.on["hulls"]:
        flown.setdefault(round(g.t / 60), [s.cls for s in g.ships])  # as it ended
    lives = sorted(x for v in g.lives.values() for x in v)
    hands = sum(a[1] != b[1] for a, b in zip(takes, takes[1:]))
    return {"teams": teams, "seed": seed, "minutes": round(g.t / 60, 1), "score": g.score, "captures": len(takes),
            "orbs": broke, "changes": hands, "takes": takes, "held": [round(h / g.TICK / g.t, 2) for h in held],
            "lives": lives, "first": sorted(first.values()), "spent": {m: round(sum(v) / len(v)) for m, v in spent.items()}, "running": [s.clock for s in g.ships if s.alive],
            "by_class": {c: (sorted(x for (k, _), v in g.lives.items() if k == c for x in v),
                             [s.clock for s in g.ships if s.alive and s.cls == c]) for c in D.CLASSES},
            "docks": g.docks, "flew": flew, "big": big, "flown": flown, "bought": bought, "used": used, "kills": kills, "jobs": {k: round(v / sum(jobs.values()), 2) for k, v in sorted(jobs.items())}}


def by_class(results: list) -> None:
    for c in D.CLASSES:
        ended, running = ([x for r in results for x in r["by_class"][c][k]] for k in (0, 1))
        first = sorted(t for r in results for (_, k), t in r["bought"].items() if k == c)
        mid = median(survival(ended, running))
        n = len(results) * D.SHIPS
        print(f"    {c:12} {len(ended):5} lives, median {f'{mid:.0f} s' if mid is not None else '-':>5}; owned by {len(first) / n:4.0%}"
              + (f", half of those by {first[len(first) // 2] / 60:.1f} min" if first and D.CLASSES[c]["price"] else "")
              + "; flown " + ", ".join(f"{m} min {sum(r['flown'].get(m, []).count(c) for r in results) / n:.0%}"
                                       for m in sorted(results[0]["flown"])))
    big = sorted(min((t / 60 for (_, c), t in r["bought"].items() if c == "dreadnought"), default=99) for r in results)
    print(f"    first Dreadnought: median {big[len(big) // 2]:.1f} min, from {big[0]:.1f} to {big[-1]:.1f} (99 = none); at most "
          f"{max(r['big'] for r in results)} in a team; all six hulls flown in {sum(len(r['flew']) == len(D.CLASSES) for r in results)} of {len(results)}")
    print("    hits and blasts by gun:", {w: sum(r["used"].get(w, 0) for r in results) for w in D.WEAPONS})


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--minutes", type=float, default=10)
    p.add_argument("--seeds", type=int, nargs="+", default=[1])
    p.add_argument("--limit", type=int, default=30, help="the match's length, minutes; no shorter than --minutes")
    p.add_argument("--teams", type=int, nargs="+", default=[2, 3, 4])
    p.add_argument("--skill", default="normal")
    p.add_argument("--garage", action="store_true")
    p.add_argument("--hulls", action="store_true", help="with the five other hulls too, split by class")
    p.add_argument("-v", action="store_true")
    a = p.parse_args()
    t0 = time.time()
    for teams in a.teams:
        every, running, kills, results = [], [], [], []
        for seed in a.seeds:
            r = play(teams, a.minutes, seed, a.skill, a.garage, a.hulls, a.limit)
            results.append(r)
            every += r["lives"]
            running += r["running"]
            kills.append(sum(r["score"]))
            print(f"{teams} teams, seed {seed}: {r['minutes']} min, kills per team {r['score']}, total {sum(r['score'])}, station taken {r['captures']}x "
                  f"({r['changes']} changes of hands), orb broken {r['orbs']}x, held {r['held']}")
            if a.garage or a.hulls:
                print(f"    first purchase {[round(x) for x in r['first']]} s; spent per ship by minute {r['spent']}")
            if a.v:
                print("   ", r["takes"], r["jobs"])
        curve = survival(every, running)
        mid, early, late = median(curve), 1 - share_after(curve, 29.99), share_after(curve, 180)
        print(f"{teams} teams: {len(every)} lives ended, {len(running)} still running, median "
              f"{f'{mid:.0f} s' if mid is not None else 'not reached'}, {1 - early - late:.0%} between 30 s and 3 min, "
              f"{early:.0%} shorter, {late:.0%} longer, {sum(kills) / len(kills):.0f} kills a match in total")
        if a.hulls:
            by_class(results)
    print(f"({time.time() - t0:.0f} s)")


if __name__ == "__main__":
    main()
