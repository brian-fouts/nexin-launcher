# syntax=docker/dockerfile:1
# Production: build and serve with nginx.
# Build from project dir: docker build -f Dockerfile .

# Private art (docs/art/README.md): scripts/build-push.sh replaces this stage with the image art.lock pins (character
# models: Chonk Sticks' orcs). Without it (plain docker build, local dev) there is simply no /art.
FROM node:26-alpine AS art
RUN mkdir /art

FROM node:26-alpine AS build
WORKDIR /app

COPY package.json package-lock.json* ./
ENV NODE_ENV=
RUN npm install

COPY . .
COPY --from=art /art/ ./public/art/
# the build's versions go to nginx (nginx.conf includes them), not into the site. vite only: the typecheck (tsc -b)
# already ran in the tests before every build (scripts/test-frontend.sh), as in matchmaker-frontend's Dockerfile.
RUN node ./node_modules/vite/bin/vite.js build && mv dist/nginx-versions.conf /app/nginx-versions.conf

FROM nginx:alpine
# rebuilt: 2026-12-26 (a new date rebuilds this service with today's OS fixes; docs/vulnerabilities.md)
ARG PKG_WEEK=
RUN echo "OS packages of week $PKG_WEEK" && apk upgrade --no-cache
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/nginx-versions.conf /etc/nginx/nexin-versions.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
