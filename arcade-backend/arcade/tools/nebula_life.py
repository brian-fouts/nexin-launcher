"""Nexin Nebula's life check (docs/arcade/nexin-nebula.md, plan step 3): seeded bot matches, how long ships live and how
often the station changes hands. Run by hand, never in CI:

    cd arcade-backend && python -m arcade.tools.nebula_life [--minutes 10] [--seeds 1 2] [--teams 2 3 4] [--garage]

`--garage`: with gold and the shop, before a release has them on.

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


def play(teams: int, minutes: float, seed: int, skill: str = "normal", garage: bool = False) -> dict:
    was = dict(D.SWITCHES)
    D.SWITCHES["garage"] = garage or was["garage"]
    try:
        g = nebula.Game({"teams": teams, "time_limit": 60, "kill_limit": 300, "bot_skill": skill}, random.Random(seed))
    finally:
        D.SWITCHES.update(was)
    g.begin()
    held, takes, broke, jobs, first, spent = [0] * teams, [], 0, {}, {}, {}
    for k in range(round(minutes * 60 * g.TICK)):
        g.step(1 / g.TICK)
        broke += sum(e["k"] == "orb" for e in g.fx)
        g.fx.clear()
        if g.garage and k % 30 == 0:
            for s in g.ships:
                worth = sum(sum(D.PART_PRICES[:n]) for n in s.parts.values()) + 500 * len(s.upgraded)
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
    lives = sorted(x for v in g.lives.values() for x in v)
    hands = sum(a[1] != b[1] for a, b in zip(takes, takes[1:]))
    return {"teams": teams, "seed": seed, "minutes": round(g.t / 60, 1), "score": g.score, "captures": len(takes),
            "orbs": broke, "changes": hands, "takes": takes, "held": [round(h / g.TICK / g.t, 2) for h in held],
            "lives": lives, "first": sorted(first.values()), "spent": {m: round(sum(v) / len(v)) for m, v in spent.items()}, "running": [s.clock for s in g.ships if s.alive], "jobs": {k: round(v / sum(jobs.values()), 2) for k, v in sorted(jobs.items())}}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--minutes", type=float, default=10)
    p.add_argument("--seeds", type=int, nargs="+", default=[1])
    p.add_argument("--teams", type=int, nargs="+", default=[2, 3, 4])
    p.add_argument("--skill", default="normal")
    p.add_argument("--garage", action="store_true")
    p.add_argument("-v", action="store_true")
    a = p.parse_args()
    t0 = time.time()
    for teams in a.teams:
        every, running, kills = [], [], []
        for seed in a.seeds:
            r = play(teams, a.minutes, seed, a.skill, a.garage)
            every += r["lives"]
            running += r["running"]
            kills.append(sum(r["score"]))
            print(f"{teams} teams, seed {seed}: {r['minutes']} min, kills per team {r['score']}, total {sum(r['score'])}, station taken {r['captures']}x "
                  f"({r['changes']} changes of hands), orb broken {r['orbs']}x, held {r['held']}")
            if a.garage:
                print(f"    first purchase {[round(x) for x in r['first']]} s; spent per ship by minute {r['spent']}")
            if a.v:
                print("   ", r["takes"], r["jobs"])
        curve = survival(every, running)
        mid, early, late = median(curve), 1 - share_after(curve, 29.99), share_after(curve, 180)
        print(f"{teams} teams: {len(every)} lives ended, {len(running)} still running, median "
              f"{f'{mid:.0f} s' if mid is not None else 'not reached'}, {1 - early - late:.0%} between 30 s and 3 min, "
              f"{early:.0%} shorter, {late:.0%} longer, {sum(kills) / len(kills):.0f} kills a match in total")
    print(f"({time.time() - t0:.0f} s)")


if __name__ == "__main__":
    main()
