"""Table chat (owner): no profanity filter, no moderation, no bans. Text passes through exactly as written. Two
technical limits only: 500 characters, and 5 messages per 5 seconds per connection. Kept in memory with the game."""
from collections import deque

MAX_CHARS = 500
KEEP = 200
FLOOD_COUNT, FLOOD_SECONDS = 5, 5.0


class ChatError(Exception):
    pass


class Chat:
    def __init__(self):
        self.lines: deque = deque(maxlen=KEEP)
        self.n = 0
        self._recent: dict = {}  # connection -> [times]

    def say(self, conn, name: str, role: str, color: str, text, now: float) -> dict:
        if not isinstance(text, str) or not text.strip():
            raise ChatError("Say something.")
        if len(text) > MAX_CHARS:
            raise ChatError(f"Messages are up to {MAX_CHARS} characters.")
        times = [t for t in self._recent.get(conn, []) if now - t < FLOOD_SECONDS]
        if len(times) >= FLOOD_COUNT:
            raise ChatError("Slow down a little.")
        self._recent[conn] = times + [now]
        self.n += 1
        line = {"n": self.n, "t": now, "name": name, "role": role, "color": color, "text": text}
        self.lines.append(line)
        return line

    def note(self, line: dict) -> dict:
        """Emote lines also show in the chat tab."""
        self.n += 1
        line = {"n": self.n, **line}
        self.lines.append(line)
        return line

    def recent(self) -> list:
        return list(self.lines)
