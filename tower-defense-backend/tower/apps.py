from django.apps import AppConfig


class TowerConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "tower"

    def ready(self):
        from . import nexin
        nexin.start_if_configured()
