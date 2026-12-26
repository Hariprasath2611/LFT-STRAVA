# Local Development Infrastructure (`LFT-STRAVA`)

Provides local containerized **PostgreSQL 17 + PostGIS 3.5** and **Redis 7.4** with persistent Docker volumes and health checks.

## Prerequisites

- Docker Desktop (or Docker Engine with Compose plugin).

## Start Local Services

```bash
cp infrastructure/local/.env.example infrastructure/local/.env
pnpm infra:up
```

## Verify Health

```bash
docker compose -f infrastructure/local/docker-compose.yml ps
docker exec lft-strava-postgres psql -U lft_strava -d lft_strava_dev -c "SELECT PostGIS_Version();"
docker exec lft-strava-redis redis-cli -a lft_strava_redis_local ping
```

## Stop Local Services

```bash
pnpm infra:down
```

To delete local data volumes as well:

```bash
docker compose -f infrastructure/local/docker-compose.yml down -v
```

> **Note:** `init-postgis.sql` only enables the `postgis` and `pg_trgm` extensions on first boot. No production schemas or feature migrations exist in Milestone 01.
