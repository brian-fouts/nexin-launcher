"""Write finished games as JSON lines (one per game) for the difficulty search: manage.py export_plays > plays.jsonl"""
import json
import sys

from django.core.management.base import BaseCommand

from tower.models import Play


class Command(BaseCommand):
    help = "Export play analytics as JSON lines."

    def add_arguments(self, parser):
        parser.add_argument("--config", help="only games played with this balance version (config_hash)")

    def handle(self, *args, **opts):
        qs = Play.objects.all().order_by("created")
        if opts.get("config"):
            qs = qs.filter(config_hash=opts["config"])
        for p in qs.iterator():
            sys.stdout.write(json.dumps({
                "session": p.session_id, "player": p.player_key, "config": p.config_hash, "level": p.level_reached,
                "conceded": p.conceded, "lives": p.lives_left, "seconds": p.seconds, "created": p.created.isoformat(),
                "log": p.log}, separators=(",", ":")) + "\n")
