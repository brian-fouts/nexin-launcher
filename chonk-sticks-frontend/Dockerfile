# syntax=docker/dockerfile:1
# Production: build and serve with nginx.
# Build with scripts/build-push.sh (it passes the "shared" build context).

# Private art (docs/art/README.md): scripts/build-push.sh replaces this stage with the image art.lock pins (character
# the art.lock list). Without it (plain docker build, local dev) there is simply no /art.
FROM node:22-alpine AS art
RUN mkdir /art

FROM node:22-alpine AS build
WORKDIR /app

COPY package.json package-lock.json* ./
ENV NODE_ENV=
RUN npm install

# The shared frontend code and files (build context "shared" = shared/; scripts/build-push.sh passes it), next to
# /app as in the repo, so ../shared/web resolves the same way here and in local dev.
COPY --from=shared web /shared/web
COPY . .
COPY --from=art /art/ ./public/art/
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
