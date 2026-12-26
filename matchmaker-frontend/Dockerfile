# syntax=docker/dockerfile:1
# Production: build frontend and serve with nginx.
# Build from project dir: docker build -f Dockerfile .

# Private art (docs/art/README.md): scripts/build-push.sh replaces this stage with the image art.lock pins.
# Without it (plain docker build, local dev) there is simply no /art.
FROM node:26-alpine AS art
RUN mkdir /art

FROM node:26-alpine AS build
WORKDIR /app

COPY package.json package-lock.json* ./
ENV NODE_ENV=
RUN npm install

COPY . .
COPY --from=art /art/ ./public/art/
ARG VITE_API_URL=
ARG VITE_WS_URL=
ARG VITE_DISCORD_AUTHORIZE_URL=
ARG VITE_GAME_FRONTEND_URL=
ENV VITE_API_URL=$VITE_API_URL VITE_WS_URL=$VITE_WS_URL VITE_DISCORD_AUTHORIZE_URL=$VITE_DISCORD_AUTHORIZE_URL VITE_GAME_FRONTEND_URL=$VITE_GAME_FRONTEND_URL
RUN node ./node_modules/vite/bin/vite.js build

FROM nginx:alpine
# rebuilt: 2026-12-26 (a new date rebuilds this service with today's OS fixes; docs/vulnerabilities.md)
ARG PKG_WEEK=
RUN echo "OS packages of week $PKG_WEEK" && apk upgrade --no-cache
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
