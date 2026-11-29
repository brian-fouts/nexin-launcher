"""Write finished games as JSON lines (one per game) for the difficulty search: manage.py export_plays > plays.jsonl"""
import json
import sys

from django.core.management.base import BaseCommand

from tower.models import Play, Tuning


class Command(BaseCommand):
    help = "Export play analytics as JSON lines."

    def add_arguments(self, parser):
        parser.add_argument("--config", help="only games played with this tuning signature")
        parser.add_argument("--tunings", action="store_true",
                            help="first write one line per tuning used: {tuning, meta, config, map}")

    def handle(self, *args, **opts):
        qs = Play.objects.all().order_by("created")
        if opts.get("config"):
            qs = qs.filter(config_hash=opts["config"])
        if opts.get("tunings"):
            for t in Tuning.objects.filter(signature__in=qs.values("config_hash")):
                sys.stdout.write(json.dumps({"tuning": t.signature, "meta": t.meta, "config": t.config,
                                             "map": t.game_map}, separators=(",", ":")) + "\n")
        for p in qs.iterator():
            sys.stdout.write(json.dumps({
                "session": p.session_id, "player": p.player_key, "config": p.config_hash, "level": p.level_reached,
                "outcome": p.outcome, "conceded": p.conceded, "lives": p.lives_left, "seconds": p.seconds,
                "created": p.created.isoformat(), "updated": p.updated.isoformat(), "log": p.log, "stats": p.stats}, separators=(",", ":")) + "\n")
