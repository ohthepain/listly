# Listly.live - Airbnb Scraper

Track competitive Airbnb listing pricing and availability with daily scrapes, a map-first UI, and timeline APIs.

## Stack

TanStack Start, Postgres, Prisma, pg-boss, Better Auth, Hono, MapLibre, Zustand, Biome.

## Quick start

Uses your **shared Postgres** on port 5432 (same server as your other products). No project-specific database container is required.

```bash
cp .env.example .env   # set DATABASE_URL to your shared server
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Open http://localhost:3021

## Background jobs

pg-boss uses the same `DATABASE_URL` and creates its own tables on first worker start:

```bash
pnpm worker
```

Admin job UI: http://localhost:3021/admin/pgboss

## Optional local PostGIS container

`docker-compose.yml` is kept only as an optional fallback if you ever want an isolated DB. It is not required for normal development.

## API

- `GET /api/listings`
- `GET /api/listings/in-bounds?north=&south=&east=&west=`
- `GET /api/listing/:id`
- `GET /api/listing/:id/timeline?startDate=YYYY-MM-DD`
- `GET /api/listing/:id/snapshots`
- `GET /api/timeline/:id?startDate=YYYY-MM-DD`
- `GET /api/admin/scrape/status`

Scraping uses Playwright against Airbnb when you add a portfolio listing. Set `AIRBNB_COOKIE` in `.env` if Airbnb blocks automated requests. Use `SCRAPER_MOCK=true` for offline development.

Run `pnpm scraper:install` once to download the Chromium browser used by the scraper.

## Production (single Docker container)

The image runs the web server and pg-boss worker together. Chromium is baked in at
`/ms-playwright` via `PLAYWRIGHT_BROWSERS_PATH` during the Docker build (not at runtime).

```bash
docker build --platform linux/arm64 -t airbnb-scraper .
docker run --platform linux/arm64 -p 3000:3000 --env-file .env airbnb-scraper
```

On startup the entrypoint runs `prisma migrate deploy`, starts the worker in the
background, then binds the web server on `PORT` (default `3000`).

Recommended Fargate sizing to start: **0.5 vCPU / 2 GB** (Chromium is memory-heavy).

Set `AIRBNB_COOKIE` in production if Airbnb blocks headless scraping.

## Deployment (AWS)

Infrastructure and CI/CD follow the same Terraform + GitHub Actions pattern as [logmaster](../logmaster):

- **`dev` branch** → staging (`https://staging.listly.live`)
- **`main` branch** → production (`https://listly.live`)
- **Staging down/up** workflows park staging overnight (ECS scale to 0 + stop RDS)

See [`terraform/README.md`](terraform/README.md) for bootstrap, ACM certificates, DNS, and GitHub environment secrets.
