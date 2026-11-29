from django.urls import path

from tower.views import health

urlpatterns = [
    path("health/", health, name="health"),
]
