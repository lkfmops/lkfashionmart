# syntax=docker/dockerfile:1
#
# One Dockerfile, two runtime images: `--target api` and `--target web`.
# Build from the repository root:
#   docker build -f infrastructure/docker/Dockerfile --target api --build-arg COMMIT_SHA=<sha> .

ARG NODE_IMAGE=node:24.22.1-bookworm-slim

# ---------------------------------------------------------------- build
FROM ${NODE_IMAGE} AS build
ENV CI=true NEXT_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@12.15.0
WORKDIR /repo

# Install dependencies first so this layer is cached until the lockfile changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile

COPY apps apps
COPY packages packages

ARG COMMIT_SHA
# The storefront reaches the API over the private container network. This
# address is fixed at build time by Next.js rewrites.
ARG API_ORIGIN=http://api:3001
RUN test -n "$COMMIT_SHA" || (echo "COMMIT_SHA build argument is required" >&2; exit 1)
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
    --mount=type=cache,id=next-cache,target=/repo/apps/web/.next/cache \
    pnpm --filter @lkfashionmart/contracts run build \
 && pnpm --filter @lkfashionmart/api run build \
 && API_INTERNAL_URL="$API_ORIGIN" CLIENT_URL=https://lkfashionmart.invalid \
    RELEASE_COMMIT_SHA="$COMMIT_SHA" pnpm --filter @lkfashionmart/web run build \
 && pnpm --filter @lkfashionmart/api deploy --prod /out/api

# ---------------------------------------------------------------- api
FROM ${NODE_IMAGE} AS api
ARG COMMIT_SHA
ENV NODE_ENV=production
# A fixed, high, unprivileged user id: secret files on the host are owned by it.
RUN groupadd --gid 61001 app \
 && useradd --uid 61001 --gid 61001 --no-create-home --shell /usr/sbin/nologin app
WORKDIR /app/api
COPY --from=build /out/api/node_modules ./node_modules
COPY --from=build /repo/apps/api/package.json ./package.json
COPY --from=build /repo/apps/api/dist ./dist
COPY --from=build /repo/apps/api/drizzle ./drizzle
COPY --from=build /repo/apps/api/scripts/migrate-production.mjs \
     /repo/apps/api/scripts/protect-order-address-snapshots.mjs ./scripts/
COPY infrastructure/docker/migrate.sh ./migrate.sh
# The production migration runner verifies these release files.
RUN printf '{"application":"lkfashionmart","commit":"%s","dirty":false,"operation":"release"}' "$COMMIT_SHA" > /app/release-manifest.json \
 && printf '%s' "$COMMIT_SHA" | sha256sum | cut -d' ' -f1 > /app/.artifact-sha256 \
 && chmod 0755 ./migrate.sh
LABEL org.opencontainers.image.title="lkfashionmart-api" \
      org.opencontainers.image.revision="$COMMIT_SHA"
USER app
CMD ["node", "--env-file=/run/secrets/runtime_env", "dist/main.js"]

# ---------------------------------------------------------------- web
FROM ${NODE_IMAGE} AS web
ARG COMMIT_SHA
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1
RUN groupadd --gid 61002 app \
 && useradd --uid 61002 --gid 61002 --no-create-home --shell /usr/sbin/nologin app
WORKDIR /app/web
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /repo/apps/web/public ./apps/web/public
# Next.js writes its runtime cache here; compose mounts a volume on it.
RUN mkdir -p apps/web/.next/cache && chown -R app:app apps/web/.next/cache
LABEL org.opencontainers.image.title="lkfashionmart-web" \
      org.opencontainers.image.revision="$COMMIT_SHA"
WORKDIR /app/web/apps/web
USER app
CMD ["node", "--env-file=/run/secrets/web_env", "server.js"]
