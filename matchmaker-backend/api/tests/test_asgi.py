"""The production image must serve HTTP and WebSockets (ASGI via daphne) with debug off."""
from pathlib import Path

from channels.routing import ProtocolTypeRouter

DOCKERFILE = Path(__file__).resolve().parents[2] / "Dockerfile"


def test_asgi_application_routes_http_and_websocket():
    from config.asgi import application

    assert isinstance(application, ProtocolTypeRouter)
    assert {"http", "websocket"} <= set(application.application_mapping)


def test_production_image_runs_daphne_not_wsgi():
    cmd = [line for line in DOCKERFILE.read_text().splitlines() if line.startswith("CMD")]
    assert len(cmd) == 1
    assert '"daphne"' in cmd[0] and "config.asgi:application" in cmd[0]
    assert "gunicorn" not in cmd[0]


def test_production_image_disables_debug_and_runs_unprivileged():
    text = DOCKERFILE.read_text()
    assert "ENV DEBUG=false" in text
    # Numeric, so Kubernetes runAsNonRoot can verify it is not root.
    assert "\nUSER 10001\n" in text
