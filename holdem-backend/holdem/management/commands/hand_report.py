from django.core.management.base import BaseCommand

from holdem.models import GameRecord, HandRecord


class Command(BaseCommand):
    help = "Recent Hold'em games: hands played, finishing order."

    def add_arguments(self, parser):
        parser.add_argument("--games", type=int, default=10)

    def handle(self, *args, games, **kw):
        for g in GameRecord.objects.order_by("-started_at")[:games]:
            hands = HandRecord.objects.filter(game_id=g.game_id).count()
            order = ", ".join(f"{p['place']}. {p['name']}" for p in sorted(g.result or [], key=lambda p: p["place"]
                                                                              or 99))
            self.stdout.write(f"{g.started_at:%Y-%m-%d %H:%M} {g.game_id[:8]} hands={hands} {order}")
