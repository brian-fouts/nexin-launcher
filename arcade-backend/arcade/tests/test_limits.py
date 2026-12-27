"""Tech X1 (WebSocket input caps) and X2 (Bling buys checked server-side), plan 2026-12-08 step 2."""
import json
import random
import re
from types import SimpleNamespace

import pytest

from arcade import ratelimit
from arcade.consumers import ArcadeConsumer
from arcade.games import bling
from arcade.ratelimit import CLOSE, DROP, OK, InputLimiter


class Clock:
    def __init__(self):
        self.t = 0.0

    def __call__(self):
        return self.t


# ------------------------------------------------------------------------------------------------ X1: the limiter
def test_burst_of_60_then_dropped_then_refills_at_30_a_second():
    clk = Clock()
    lim = InputLimiter(clk)
    assert [lim.check(10) for _ in range(60)] == [OK] * 60
    assert lim.check(10) == DROP
    clk.t += 1.0  # 30 tokens back
    assert [lim.check(10) for _ in range(30)] == [OK] * 30
    assert lim.check(10) == DROP


def test_steady_30_a_second_is_never_dropped():
    clk = Clock()
    lim = InputLimiter(clk)
    for _ in range(30 * 60):  # a minute of play at the cap
        clk.t += 1 / 30
        assert lim.check(200) == OK


def test_a_short_flood_only_drops_but_sustained_flooding_closes_with_4008():
    clk = Clock()
    lim = InputLimiter(clk)
    out = [lim.check(10) for _ in range(120)]  # one burst of 120 at once
    assert out.count(OK) == 60 and CLOSE not in out
    clk.t += 30  # strikes leak away
    lim2 = InputLimiter(clk)
    seen, sec = [], 0.0
    while sec < 10 and CLOSE not in seen:  # twice the rate, for seconds
        clk.t += 1 / 60
        sec += 1 / 60
        seen.append(lim2.check(10))
    assert CLOSE in seen and sec < 6
    assert ratelimit.CLOSE_CODE == 4008


def test_messages_over_4_kb_are_dropped():
    lim = InputLimiter(Clock())
    assert lim.check(ratelimit.MAX_BYTES) == OK
    assert lim.check(ratelimit.MAX_BYTES + 1) == DROP


# ------------------------------------------------------------------------------------------------ X1: the consumer
class FakeRoom:
    def __init__(self):
        self.got = []

    async def command(self, sock, content):
        self.got.append(content)


def consumer():
    c = ArcadeConsumer()
    c.seat = SimpleNamespace(identity_id="a")
    c.room = FakeRoom()
    c.server = SimpleNamespace(touch=lambda seat: None)
    c.closed = []

    async def close(code=None):
        c.closed.append(code)
    c.close = close
    return c


@pytest.mark.asyncio
async def test_consumer_drops_big_messages_before_decoding():
    c = consumer()
    await c.receive(text_data=json.dumps({"act": "buy", "slot": "damage", "pad": "x" * 5000}))
    await c.receive(text_data="{not json")  # small and broken: ignored, no crash
    await c.receive(text_data="[" * 4000)  # deeper than the decoder goes
    await c.receive(bytes_data=b"\x00" * 10)
    await c.receive(text_data=json.dumps({"act": "buy", "slot": "damage"}))
    assert c.room.got == [{"act": "buy", "slot": "damage"}] and not c.closed


@pytest.mark.asyncio
async def test_consumer_caps_the_rate_and_closes_a_flood():
    c = consumer()
    clk = Clock()
    c.limiter = InputLimiter(clk)
    for _ in range(100):
        await c.receive(text_data='{"act":"stop","ids":[1]}')
    assert len(c.room.got) == 60 and not c.closed
    for _ in range(600):  # keeps flooding at 60 a second
        clk.t += 1 / 60
        await c.receive(text_data='{"act":"stop","ids":[1]}')
        if c.closed:
            break
    assert c.closed == [4008]


@pytest.mark.asyncio
async def test_ping_is_answered_at_once_with_its_id_and_never_reaches_the_game():
    """The client's ping meter (arcade-frontend netMeter.ts): {type: ping, t} -> {type: pong, t}; a bad t gets none."""
    c = consumer()
    sent = []

    async def send_json(m):
        sent.append(m)
    c.send_json = send_json
    for t in (7, "7", -1, True, 1.5, None):
        await c.receive(text_data=json.dumps({"type": "ping", "t": t}))
    await c.receive(text_data=json.dumps({"type": "ping"}))  # the old keep-alive: still fine, no answer
    assert sent == [{"type": "pong", "t": 7}] and c.room.got == []


# ------------------------------------------------------------------------------------------------ X2: Bling buys
def _game(gold=10_000):
    g = bling.Game({"starting_gold": gold}, random.Random(1))
    g.add_player("a", "A")
    g.begin()
    return g


def test_bling_buy_only_whitelisted_slots():
    g = _game()
    before = g.p["a"]["gold"]
    for slot in ("gold", "__class__", "", None, 3, ["damage"], {"slot": "damage"}, "Damage", "damage "):
        g.command("a", {"act": "buy", "slot": slot})
    assert g.p["a"]["gold"] == before and all(v == 0 for v in g.p["a"]["lv"].values())


def test_bling_buy_charges_the_server_price_whatever_the_client_says():
    g = _game()
    before = g.p["a"]["gold"]
    g.command("a", {"act": "buy", "slot": "damage", "cost": 0, "price": 0, "lv": 20})
    assert g.p["a"]["lv"]["damage"] == 1 and g.p["a"]["gold"] == before - bling.cost("damage", 0)


def test_bling_buy_needs_the_gold():
    g = _game(gold=0)
    g.p["a"]["gold"] = bling.cost("count", 0) - 1
    g.command("a", {"act": "buy", "slot": "count"})
    assert g.p["a"]["lv"]["count"] == 0 and g.p["a"]["gold"] == bling.cost("count", 0) - 1


def test_bling_buy_stops_at_the_level_cap():
    g = _game(gold=10 ** 7)
    for _ in range(bling.MAX_LEVEL + 5):
        g.command("a", {"act": "buy", "slot": "armor"})
    assert g.p["a"]["lv"]["armor"] == bling.MAX_LEVEL
    gold = g.p["a"]["gold"]
    g.command("a", {"act": "buy", "slot": "armor"})
    assert g.p["a"]["gold"] == gold


def test_bling_out_players_and_strangers_cant_buy():
    g = _game()
    g.p["a"]["out"] = True
    g.command("a", {"act": "buy", "slot": "damage"})
    g.command("nobody", {"act": "buy", "slot": "damage"})
    assert g.p["a"]["lv"]["damage"] == 0


def test_bling_shop_text_per_level_matches_the_stats():
    """The shop tooltip's 'now -> next' text comes from the server (static), one line per level 0..MAX."""
    g = _game()
    st = g.static()["tracks"]
    for slot in bling.TRACKS:
        assert len(st[slot]["levels"]) == bling.MAX_LEVEL + 1
        assert len(set(st[slot]["levels"])) == bling.MAX_LEVEL + 1  # every level changes something visible
    g.p["a"]["lv"].update(damage=4, health=2, count=3)
    s = g.stats("a")
    assert st["damage"]["levels"][4] == f"{s['dmg']} damage"
    assert st["health"]["levels"][2] == f"{s['hp']} health"
    assert st["count"]["levels"][3] == f"{s['count']} grunts"
    assert len(json.dumps(g.static())) < 8000


@pytest.mark.asyncio
async def test_everything_sent_is_compact_json():
    """cto N1b: no space after a comma or a colon outside strings, in every arcade game; the content is the same."""
    c, out = consumer(), []

    async def send(message):
        out.append(message["text"])
    c.base_send = send
    state = {"type": "state", "units": [[1, 2.5, None], [3, True, "a, b: c"]], "me": {"name": "Zoë \" , : ", "hp": 1.0}, "fx": []}
    await c.send_json(state)
    await c.receive(text_data=json.dumps({"type": "ping", "t": 7}))
    assert [json.loads(t) for t in out] == [state, {"type": "pong", "t": 7}]
    for t in out:
        bare = re.sub(r'"(?:[^"\\]|\\.)*"', '""', t)
        assert not re.search(r"\s", bare), t
    assert out[0] == json.dumps(state, separators=(",", ":"))  # still plain ASCII with escapes, as before
