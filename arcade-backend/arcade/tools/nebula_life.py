"""Nexin Nebula's life check (docs/arcade/nexin-nebula.md, plan step 3): seeded bot matches, how long ships live and how
often the station changes hands. Run by hand, never in CI:

    cd arcade-backend && python -m arcade.tools.nebula_life [--minutes 10] [--seeds 1 2] [--teams 2 3 4]

The owner expects ships to live 30 s to 3 min, 90 s in the middle. It measures; it changes nothing."""
import argparse
import random
import statistics
import time

from arcade.games import nebula, nebula_data as D


def play(teams: int, minutes: float, seed: int, skill: str = "normal") -> dict:
    g = nebula.Game({"teams": teams, "time_limit": 60, "kill_limit": 300, "bot_skill": skill}, random.Random(seed))
    g.begin()
    held, takes, broke, jobs = [0] * teams, [], 0, {}
    for k in range(round(minutes * 60 * g.TICK)):
        g.step(1 / g.TICK)
        broke += sum(e["k"] == "orb" for e in g.fx)
        g.fx.clear()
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
            "lives": lives, "jobs": {k: round(v / sum(jobs.values()), 2) for k, v in sorted(jobs.items())}}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--minutes", type=float, default=10)
    p.add_argument("--seeds", type=int, nargs="+", default=[1])
    p.add_argument("--teams", type=int, nargs="+", default=[2, 3, 4])
    p.add_argument("--skill", default="normal")
    p.add_argument("-v", action="store_true")
    a = p.parse_args()
    t0 = time.time()
    for teams in a.teams:
        every = []
        for seed in a.seeds:
            r = play(teams, a.minutes, seed, a.skill)
            every += r["lives"]
            print(f"{teams} teams, seed {seed}: {r['minutes']} min, kills {r['score']}, station taken {r['captures']}x "
                  f"({r['changes']} changes of hands), orb broken {r['orbs']}x, held {r['held']}")
            if a.v:
                print("   ", r["takes"], r["jobs"])
        ok = sum(30 <= x <= 180 for x in every) / len(every)
        print(f"{teams} teams: {len(every)} lives, median {statistics.median(every):.0f} s, {ok:.0%} between 30 s and 3 min, "
              f"{sum(x < 30 for x in every) / len(every):.0%} shorter")
    print(f"({time.time() - t0:.0f} s)")


if __name__ == "__main__":
    main()
