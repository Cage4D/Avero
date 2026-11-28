# Build context is the repository root (the API lives in a pnpm workspace):
#   docker build -f apps/api/Dockerfile --target runtime .
# compose.yaml in this folder sets that context for you.

FROM node:24-alpine AS base
WORKDIR /repo
ENV CI=true
RUN corepack enable

FROM base AS deps
# Fetch every package in the lockfile first so this layer caches on the lockfile alone.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm fetch --frozen-lockfile
COPY . .
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm install --offline --frozen-lockfile --filter @avero/api

FROM deps AS build
RUN pnpm --filter @avero/api build

FROM build AS migrate
WORKDIR /repo/apps/api
USER node
ENTRYPOINT ["pnpm", "exec", "prisma"]
CMD ["migrate", "deploy"]

FROM build AS prod-deps
# A self-contained copy of the API with production dependencies only. The
# Prisma client is already generated into dist/, so install scripts are skipped.
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    pnpm --filter @avero/api deploy --legacy --prod --ignore-scripts /prod/api

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps --chown=node:node /prod/api/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/apps/api/dist ./dist
COPY --from=build --chown=node:node /repo/apps/api/package.json ./package.json
USER node
EXPOSE 4000 6060
ENTRYPOINT ["node", "--enable-source-maps", "dist/src/main.js"]
