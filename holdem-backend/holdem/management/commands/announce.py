"""Tell the launcher about this game and its modes (docs/game-servers.md). Run once per deploy, by the publish job."""
from django.core.management.base import BaseCommand

from holdem import nexin


class Command(BaseCommand):
    help = "Announce this game to the launcher: announce <namespace>/<name of its server template>"

    def add_arguments(self, parser):
        parser.add_argument("title")

    def handle(self, *args, title, **options):
        nexin.get().announce(title)
        self.stdout.write(f"announced {title}")
