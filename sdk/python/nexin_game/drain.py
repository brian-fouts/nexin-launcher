"""The stop hook (preStop) of a game server pod with a capacity: `python -m nexin_game.drain` (docs/game-servers.md).

Kubernetes runs it before it stops the pod, for an update, a scale-down or a node drain alike. It creates
NEXIN_DRAIN_FILE, so the server takes no new game, then waits until the server itself says (NEXIN_STATUS_FILE) that it
drains and nobody is playing. Only then does Kubernetes stop the server. No time limit of its own: the pod's
terminationGracePeriodSeconds is the limit. A server that stopped writing its status has no game left to save."""
import json
import os
import sys
import time

DEAD_SECONDS = 60


def wait(marker: str, status: str, clock=time.time, sleep=time.sleep, poll: float = 1) -> str:
    """Returns why it stopped waiting: "empty" or "dead"."""
    with open(marker, "w"):
        pass
    asked = seen = clock()
    while True:
        try:
            with open(status) as f:
                s = json.load(f)
            seen = max(seen, float(s["updated"]))
            # written after we asked, and it knows: no game can have slipped in since
            if s["updated"] > asked and s["draining"] is True and s["busy"] is False:
                return "empty"
        except (OSError, ValueError, KeyError, TypeError):
            pass
        if clock() - seen > DEAD_SECONDS:
            return "dead"
        sleep(poll)


if __name__ == "__main__":
    why = wait(os.environ["NEXIN_DRAIN_FILE"], os.environ["NEXIN_STATUS_FILE"])
    print(f"drained: {why}", file=sys.stderr)
