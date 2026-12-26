# Production: build game frontend (checkers SPA) and serve with nginx.
# Build from project dir: docker build -f Dockerfile .

FROM node:26-alpine AS build
WORKDIR /app

COPY package.json package-lock.json* ./
ENV NODE_ENV=
RUN npm install

COPY . .
ARG VITE_GAME_API_URL=
ENV VITE_GAME_API_URL=$VITE_GAME_API_URL
RUN npm run build

FROM nginx:alpine
# rebuilt: 2026-12-26 (a new date rebuilds this service with today's OS fixes; docs/vulnerabilities.md)
ARG PKG_WEEK=
RUN echo "OS packages of week $PKG_WEEK" && apk upgrade --no-cache
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
