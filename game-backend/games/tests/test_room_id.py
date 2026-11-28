"""CheckersConsumer._room_id: the game frontend omits room_id when it has none (launcher joins never pass one)."""
import pytest

from games.consumers import CheckersConsumer


def _room_id(query_string):
    consumer = CheckersConsumer()
    consumer.scope = {"query_string": query_string}
    return consumer._room_id()


@pytest.mark.parametrize(
    "query_string, expected",
    [
        (b"", "default"),  # no query string at all: used to raise IndexError and drop the WebSocket
        (b"other=1", "default"),
        (b"room_id=", "default"),
        (b"room_id=%20%20", "default"),
        (b"room_id=abc", "abc"),
        (b"room_id=%20abc%20", "abc"),
        ("room_id=xyz", "xyz"),
    ],
)
def test_room_id(query_string, expected):
    assert _room_id(query_string) == expected
