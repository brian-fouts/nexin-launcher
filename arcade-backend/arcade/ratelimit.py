"""Per-connection WebSocket input limits (tech X1, plan 2026-12-08 step 2): every arcade command (moves, stop, buy,
build, queued orders...) goes through one of these before the Room sees it.

- Rate: a token bucket, RATE messages a second with a burst of BURST. A message over the rate is dropped.
- Size: a message longer than MAX_BYTES is dropped unread (never JSON-decoded).
- Sustained abuse: every dropped message adds a strike; strikes leak away at LEAK a second. Past ABUSE strikes the
  connection is closed with CLOSE_CODE. A short burst (a held key, a page waking up) only drops; a client that keeps
  sending at twice the rate is closed within a few seconds."""
import time

RATE, BURST = 30.0, 60.0
MAX_BYTES = 4096
LEAK, ABUSE = 5.0, 90.0
CLOSE_CODE = 4008

OK, DROP, CLOSE = "ok", "drop", "close"


class InputLimiter:
    def __init__(self, clock=time.monotonic):
        self.clock = clock
        self.tokens = BURST
        self.strikes = 0.0
        self.last = clock()

    def check(self, size: int) -> str:
        """OK to handle a message of `size` bytes, DROP it, or CLOSE the connection."""
        now = self.clock()
        dt = max(0.0, now - self.last)
        self.last = now
        self.tokens = min(BURST, self.tokens + RATE * dt)
        self.strikes = max(0.0, self.strikes - LEAK * dt)
        if size <= MAX_BYTES and self.tokens >= 1:
            self.tokens -= 1
            return OK
        self.strikes += 1  # over the rate, or too big
        return CLOSE if self.strikes > ABUSE else DROP
