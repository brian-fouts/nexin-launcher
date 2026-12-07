# syntax=docker/dockerfile:1.7
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV DEBUG=false

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
# Game-server SDK (build context "sdk" = sdk/python) and the shared game kit (build context "shared" = shared/);
# scripts/build-push.sh passes both.
COPY --from=sdk nexin_game /opt/nexin-sdk/nexin_game
COPY --from=shared python/gamekit /opt/shared/gamekit
ENV PYTHONPATH=/opt/nexin-sdk:/opt/shared
RUN useradd --system --no-create-home --uid 10001 app
USER 10001

EXPOSE 8030

CMD ["daphne", "-b", "0.0.0.0", "-p", "8030", "config.asgi:application"]
