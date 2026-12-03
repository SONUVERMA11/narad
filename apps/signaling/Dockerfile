# Narad in one container (Node): the site at "/", the web app at "/app/", signaling at "/ws".
# It works on any hostname as it is; put HTTPS in front (infra/selfhost: Caddy, or nginx.conf).
#   docker build -f apps/signaling/Dockerfile -t narad .        (from the repo root)
#   docker run -d -p 8794:8794 narad                             → http://localhost:8794
# BUNDLE_ARGS=--no-site-build keeps the committed site pages instead of regenerating them.
FROM node:22-alpine AS build
ARG BUNDLE_ARGS=""
RUN corepack enable
WORKDIR /narad
COPY . .
RUN pnpm install --frozen-lockfile --filter @narad/web...
# → release/narad-web (site + web app built for /app/ with signaling on the same host)
RUN node scripts/bundle-web.mjs $BUNDLE_ARGS

FROM node:22-alpine
RUN corepack enable
WORKDIR /narad
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages packages
COPY apps/signaling apps/signaling
RUN pnpm install --frozen-lockfile --prod --filter @narad/signaling...
COPY --from=build /narad/release/narad-web release/narad-web
ENV NODE_ENV=production NARAD_PORT=8794 NARAD_STATIC=/narad/release/narad-web
WORKDIR /narad/apps/signaling
EXPOSE 8794
HEALTHCHECK CMD wget -qO- http://127.0.0.1:8794/health || exit 1
CMD ["node", "--import", "tsx", "src/node.ts"]
