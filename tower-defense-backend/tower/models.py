"""Play analytics (owner, 2026-11-29): how real people play, so the difficulty search (tower/tools/strategies.py)
balances for real play styles. Not used to make every strategy win: losing play is data too."""
from django.db import models


class Play(models.Model):
    """One game: who (a hashed player key, no names), the balance version, and the play log. Saved after every wave,
    when the player disconnects and at the end, so games people walk away from count too (outcome stays "playing")."""
    OUTCOMES = [("playing", "playing"), ("lost", "lost"), ("conceded", "conceded")]
    session_id = models.CharField(max_length=64, unique=True)
    outcome = models.CharField(max_length=10, choices=OUTCOMES, default="playing", db_index=True)
    player_key = models.CharField(max_length=16, db_index=True)  # salted hash of the matchmaker identity
    config_hash = models.CharField(max_length=16, db_index=True)  # tuning signature (tower/tuning.py, Tuning below)
    level_reached = models.IntegerField()
    conceded = models.BooleanField(default=False)
    lives_left = models.IntegerField()
    seconds = models.FloatField()
    result = models.CharField(max_length=200, blank=True)
    log = models.JSONField()  # Game.playlog: build/upgrade/sell/start_now, wave (state at start), cleared (leaks,
    #                           damage per tower type), over
    stats = models.JSONField(default=dict)  # Game.stats: damage/gold per tower type, kills and leaks per monster
    created = models.DateTimeField(auto_now_add=True, db_index=True)
    updated = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created"]


class Tuning(models.Model):
    """The exact configuration behind a tuning signature, stored the first time a game is saved with it."""
    signature = models.CharField(max_length=16, unique=True)
    meta = models.JSONField(default=dict)  # from tower/data/tunings/<signature>.json: pass, levels, git commit, note
    config = models.JSONField()  # game.json
    game_map = models.JSONField()  # map.json
    first_played = models.DateTimeField(auto_now_add=True)
