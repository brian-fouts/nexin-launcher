"""Tell the launcher about every arcade game and its modes (docs/game-servers.md). Run once per deploy, by the publish job."""
from django.core.management.base import BaseCommand

from arcade import catalog, nexin


class Command(BaseCommand):
    help = "Announce the games to the launcher: announce <namespace>/<name of their server template>"

    def add_arguments(self, parser):
        parser.add_argument("title")

    def handle(self, *args, title, **options):
        for slug in catalog.GAMES:
            server = nexin.server(slug)
            if server is None:  # no credentials: not offered
                self.stdout.write(f"skipped {slug}")
                continue
            server.announce(f"{title}/{slug}")
            self.stdout.write(f"announced {title}/{slug}")
