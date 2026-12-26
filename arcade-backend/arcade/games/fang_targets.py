"""Of Fire and Fang, standing targets (docs/arcade/of-fire-and-fang.md "Numbers (ST)", docs/tech ST-R1 to R16; build plan
step 32): a person sets a number once and the village keeps it.

- A target exists only because a person sent the act (ST-R2). Any person of the village may, a fallen one too; the last
  number the server gets stands, also when that person is gone. An all-bot village has none.
- `tg` tells the page the numbers and why one isn't met; the counts are in `vc` and `r`."""

LIGHTS, BOW, SWORD, AXE, PIKE, FOOD, WATER, WOOD, STONE, SIZE = range(10)  # the act's and the wire's `k`
STEP = (1, 1, 1, 1, 1, 20, 20, 20, 10, 1)
STOCK_CAP = {FOOD: 400, WATER: 400, WOOD: 400, STONE: 200}

# why a target isn't met (the wire's codes; the page has the words)
MET, ON_IT, NOBODY, NO_WOOD, NO_STONE, FEED_FIRST, DAWN, FEW_GATHER, FULL, NO_HOUSE, NOTHING, FORGING = range(12)

SEND_S = 1.0  # `tg` at most this often on a change
BEAT_AT = 72  # ... and at this tick of every 80 (4 s)


class Targets:
    """Mixin for `fang.Game` (needs fang_village.Village and fang_skills.Skills)."""

    def _targets_init(self):
        self.targets = {}  # k -> the number wanted; only what is on
        self.target_by = {}  # k -> the player who set it last
        self.target_code = {}  # k -> why it isn't met, as the page shows it
        self._tg, self._tg_t, self._tg_sent, self._tg_tick = None, -1e9, 0, -1  # `tg`: last out, when, in which tick, looked at in
        self._tg_first = set()  # players whose next view has it

    # ------------------------------------------------------------------------------------------- the act (ST-R1, R13)
    def target_cap(self, k):
        """The most a target of kind k may ask for."""
        return 1 if k == LIGHTS else STOCK_CAP.get(k, self.vcap)

    def target_act(self, pid, u, msg):
        """{t:"target", k, n}: person pid of the village wants n of kind k, 0 for no target. Too much is the most there
        is, a number between two steps the lower one. Anything else is a silent no-op."""
        k, n = msg.get("k"), msg.get("n")
        if type(k) is not int or type(n) is not int or not 0 <= k < len(STEP) or u.side != self.HUMANS_SIDE or \
                not self._follow_rate_ok(pid):
            return
        self._set_target(pid, k, max(0, min(n, self.target_cap(k))) // STEP[k] * STEP[k])

    def _set_target(self, pid, k, n):
        was = self.targets.get(k, 0)
        if n == was:
            return
        if n:
            self.targets[k], self.target_by[k] = n, pid
            self.target_code.setdefault(k, ON_IT)
        else:
            for d in (self.targets, self.target_by, self.target_code):
                d.pop(k, None)

    # ------------------------------------------------------------------------------------------- the human view (ST-R11)
    def target_view(self, pid):
        """`tg`: [kind, number, code, ...] flat, the targets that are on; also when none is. In the first view of a
        connection, on a change (at most once a second) and every 4 s; a page keeps the last one."""
        if self._tg_tick != self.tick_no:
            self._tg_tick = self.tick_no
            now = [x for k in sorted(self.targets) for x in (k, self.targets[k], self.target_code[k])]
            if now != self._tg and self.t - self._tg_t >= SEND_S:
                self._tg, self._tg_t, self._tg_sent = now, self.t, self.tick_no
        if pid in self._tg_first or self.tick_no - self._tg_sent < self.SEND_EVERY or \
                BEAT_AT <= self.tick_no % 80 < BEAT_AT + self.SEND_EVERY:
            self._tg_first.discard(pid)
            return {"tg": self._tg}
        return {}
