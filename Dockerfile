# syntax=docker/dockerfile:1
# TanStack Start on linux/arm64 for ECS Fargate (Graviton).
# Single container: web server + pg-boss worker + Playwright Chromium at /ms-playwright.
FROM node:22-bookworm-slim AS builder
ARG GIT_HASH=unknown
ARG VITE_MAPTILER_API_KEY=
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
	&& rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@9.15.4 --activate

COPY pnpm-lock.yaml package.json ./
COPY prisma ./prisma
COPY prisma.config.ts tsconfig.json vite.config.ts biome.json ./
COPY server-production.mjs ./
COPY scripts/docker-entrypoint.sh ./scripts/docker-entrypoint.sh
COPY public ./public
COPY src ./src

ENV DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

RUN pnpm install --frozen-lockfile
RUN pnpm exec playwright install --with-deps chromium
RUN pnpm db:generate
ENV GIT_HASH=$GIT_HASH
ENV VITE_MAPTILER_API_KEY=$VITE_MAPTILER_API_KEY
RUN pnpm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app

# Node uses its own CA store for TLS (not Debian's). RDS certs chain to Amazon PKI roots
# that are not in Node's default bundle; without this, pg/Prisma fail against AWS RDS.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates curl \
	&& curl -fsSL https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem \
		-o /etc/ssl/certs/rds-global-bundle.pem \
	&& rm -rf /var/lib/apt/lists/*

ENV NODE_EXTRA_CA_CERTS=/etc/ssl/certs/rds-global-bundle.pem
ENV NODE_ENV=production
ENV PORT=3000
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

COPY --from=builder /ms-playwright /ms-playwright
COPY --from=builder /app /app

RUN npx playwright install-deps chromium

RUN chmod +x /app/scripts/docker-entrypoint.sh

EXPOSE 3000
ENTRYPOINT ["/app/scripts/docker-entrypoint.sh"]
CMD ["node", "server-production.mjs"]
