"""gamekit: what the real-time game backends share (shared/README.md). Each game is its own Django service
(<slug>-backend) that brings its Game class and spec; gamekit brings the lobby/room clock, the matchmaker link,
the WebSocket consumer, health + control endpoints, geometry helpers and the maze engine (gamekit.escape)."""
