FROM node:24-alpine AS build
RUN corepack enable && corepack prepare pnpm@12.28.0 --activate
WORKDIR /workspace

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/ble-bridge/package.json apps/ble-bridge/
RUN pnpm install --frozen-lockfile

COPY packages/shared packages/shared
COPY apps/api apps/api
COPY apps/web apps/web
RUN pnpm --filter @hub/shared --filter @hub/api --filter @hub/web build && pnpm --filter @hub/api deploy --prod /out && cp -r apps/web/dist /out/public

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=1000:1000 /out ./
USER 1000:1000
EXPOSE 8080 3456
CMD ["node", "dist/index.js"]
