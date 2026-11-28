from django.urls import include, path

urlpatterns = [
    path("api/v1/", include("api.urls")),
    path("api/v2/", include("api.v2.urls")),
]
