FROM node:24-alpine AS base
RUN corepack enable && corepack prepare pnpm@12.28.0 --activate
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY plugins/vangogh-diffuser/bridge/package.json plugins/vangogh-diffuser/bridge/

FROM base AS build
RUN pnpm install --frozen-lockfile --filter homelab-hub
COPY . .
RUN pnpm run build

FROM base AS dependencies
RUN pnpm install --frozen-lockfile --filter homelab-hub --prod

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production HUB_CONFIG=/etc/hub/hub.yaml
COPY --from=dependencies --chown=1000:1000 /app/node_modules node_modules
COPY --from=build --chown=1000:1000 /app/package.json ./
COPY --from=build --chown=1000:1000 /app/dist dist
USER 1000:1000
EXPOSE 8080 3456
CMD ["node", "dist/server/index.js"]
