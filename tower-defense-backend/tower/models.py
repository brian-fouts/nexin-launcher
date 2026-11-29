"""Play analytics (owner, 2026-11-29): how real people play, so the difficulty search (tower/tools/strategies.py)
balances for real play styles. Not used to make every strategy win: losing play is data too."""
from django.db import models


class Play(models.Model):
    """One finished game: who (a hashed player key, no names), the balance version, and the play log."""
    session_id = models.CharField(max_length=64, db_index=True)
    player_key = models.CharField(max_length=16, db_index=True)  # salted hash of the matchmaker identity
    config_hash = models.CharField(max_length=16, db_index=True)  # which game.json (balance version) it was
    level_reached = models.IntegerField()
    conceded = models.BooleanField(default=False)
    lives_left = models.IntegerField()
    seconds = models.FloatField()
    result = models.CharField(max_length=200, blank=True)
    log = models.JSONField()  # Game.playlog: build/upgrade/sell, wave (state at start), cleared (leaks), over
    created = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created"]
