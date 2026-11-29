"""How real people play, one section per tuning signature (never mixed: numbers only mean something against the
config they were played on). manage.py play_report [--config SIGNATURE] [--days N]"""
from collections import defaultdict
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.utils import timezone

from tower import playstats
from tower.models import Play, Tuning


class Command(BaseCommand):
    help = "Summarize play analytics per tuning signature."

    def add_arguments(self, parser):
        parser.add_argument("--config", help="only this tuning signature")
        parser.add_argument("--days", type=int, help="only games from the last N days")

    def handle(self, *args, **opts):
        qs = Play.objects.all()
        if opts.get("config"):
            qs = qs.filter(config_hash=opts["config"])
        if opts.get("days"):
            qs = qs.filter(created__gte=timezone.now() - timedelta(days=opts["days"]))
        groups = defaultdict(list)
        for p in qs.values("outcome", "updated", "level_reached", "player_key", "config_hash", "log"):
            groups[p["config_hash"]].append(p)
        if not groups:
            self.stdout.write(playstats.report([], timezone.now()))
            return
        metas = {t.signature: t.meta for t in Tuning.objects.filter(signature__in=list(groups))}
        for sig, plays in groups.items():
            meta = metas.get(sig, {})
            self.stdout.write(f"## Tuning {sig} ({meta.get('pass', 'unknown')}; {meta.get('note') or ''})\n")
            self.stdout.write(playstats.report(plays, timezone.now()) + "\n")
