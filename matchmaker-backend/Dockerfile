FROM python:3.12-slim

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
# whitenoise serves these; the secret is only needed for settings to load during the build.
RUN DJANGO_SECRET_KEY=build-only python manage.py collectstatic --noinput
# Numeric UID so Kubernetes runAsNonRoot can verify it.
RUN useradd --system --no-create-home --uid 10001 app
USER 10001

EXPOSE 8000

# ASGI (daphne), not WSGI: the app serves WebSockets via Django Channels.
CMD ["daphne", "-b", "0.0.0.0", "-p", "8000", "config.asgi:application"]
