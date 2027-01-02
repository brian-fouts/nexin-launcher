# syntax=docker/dockerfile:1.7
FROM python:3.15-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
# Production image: never serve Django debug pages (Dockerfile.local is for development).
ENV DEBUG=false

WORKDIR /app

COPY requirements.txt ./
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

EXPOSE 8020

CMD ["daphne", "-b", "0.0.0.0", "-p", "8020", "config.asgi:application"]
