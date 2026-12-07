from django.apps import AppConfig


class GamekitConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "gamekit"

    def ready(self):
        from . import nexin
        nexin.start_if_configured()
