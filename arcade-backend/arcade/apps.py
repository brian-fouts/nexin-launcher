from django.apps import AppConfig


class ArcadeConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "arcade"

    def ready(self):
        from . import nexin
        nexin.start_if_configured()
