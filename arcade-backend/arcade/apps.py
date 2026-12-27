from django.apps import AppConfig


class ArcadeConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "arcade"

    def ready(self):
        from . import metrics, nexin, warm
        warm.start_if_configured()  # before anybody can be sent here
        nexin.start_if_configured()
        metrics.start_if_configured()
