"""
Make sure a game's App (its matchmaker credentials) exists with the given id and secret (spec D7).
Run by infra/k8s/apply.sh. Reads JSON {"app_id", "secret", "name"} from stdin so the secret never appears in argv.
Idempotent: an existing App gets the name and secret updated. Apps are owned by the system user "nexin-games".
"""
import json
import sys
import uuid

from django.core.management.base import BaseCommand, CommandError

from api.models import App, User


class Command(BaseCommand):
    help = "Create or update a game's App from JSON on stdin: {app_id, secret, name}."

    def handle(self, *args, **options):
        try:
            data = json.loads(sys.stdin.read())
            app_id = uuid.UUID(str(data["app_id"]))
            secret, name = str(data["secret"]), str(data["name"]).strip()
        except (ValueError, KeyError, TypeError) as e:
            raise CommandError(f"expected JSON {{app_id, secret, name}} on stdin: {e}") from e
        if len(secret) < 32 or not name:
            raise CommandError("secret must be at least 32 characters and name non-empty")
        owner, created = User.objects.get_or_create(username="nexin-games", defaults={"email": "nexin-games@invalid"})
        if created:
            owner.set_unusable_password()
            owner.save()
        app, made = App.objects.get_or_create(app_id=app_id, defaults={"name": name, "created_by": owner,
                                                                       "description": "", "app_secret": "!"})
        app.name = name
        app.created_by = owner  # game apps belong to the system user, not a person's account
        app.set_app_secret(secret)  # saves
        self.stdout.write(f"{'created' if made else 'updated'} app {app_id} ({name})")
