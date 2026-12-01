from django.apps import AppConfig


class HoldemConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "holdem"

    def ready(self):
        from . import nexin
        nexin.start_if_configured()
