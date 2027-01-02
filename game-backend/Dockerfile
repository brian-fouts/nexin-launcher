# syntax=docker/dockerfile:1.7
FROM python:3.15-slim

ENV PYTHONUNBUFFERED=1
ENV PYTHONDONTWRITEBYTECODE=1
# Production image: never serve Django debug pages (Dockerfile.local is for development).
ENV DEBUG=false

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    libpq-dev gcc \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
# Game-server SDK from the repo (build context "sdk" = sdk/python; scripts/build-push.sh passes it).
COPY --from=sdk nexin_game /opt/nexin-sdk/nexin_game
ENV PYTHONPATH=/opt/nexin-sdk
# Numeric UID so Kubernetes runAsNonRoot can verify it.
# Compiled once here, not at every start: a server starts while its players wait (docs/game-servers.md).
RUN python -m compileall -q /app /opt/nexin-sdk
RUN useradd --system --no-create-home --uid 10001 app
USER 10001

EXPOSE 8001

# ASGI (daphne), not WSGI: the app serves WebSockets via Django Channels.
CMD ["daphne", "-b", "0.0.0.0", "-p", "8001", "config.asgi:application"]
