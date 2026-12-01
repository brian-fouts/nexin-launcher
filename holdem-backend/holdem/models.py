from django.db import models


class GameRecord(models.Model):
    """One finished or running game (= matchmaker session). History only; the game runs in memory."""
    game_id = models.CharField(max_length=64, unique=True)
    settings = models.JSONField(default=dict)
    started_at = models.DateTimeField(null=True)
    ended_at = models.DateTimeField(null=True)
    result = models.JSONField(default=list)  # finishing order [{name, place, seat}]


class HandRecord(models.Model):
    """One hand: level, blinds, button, stacks before, the action log lines, board, shown cards, results, deck."""
    game_id = models.CharField(max_length=64, db_index=True)
    hand_no = models.IntegerField()
    data = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = [("game_id", "hand_no")]
