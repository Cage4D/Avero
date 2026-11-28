# AVERO API (`@avero/api`)

The AVERO backend: a layered NestJS + Prisma + PostgreSQL + Redis API under `/api/v1`. It publishes its contract to `packages/contract`, and the web app imports types from `@avero/contract`. Success responses use the `{ statusCode, message, data, timestamp }` envelope; tokens are RS256.

The design (business rules, data model, endpoints, sprint plan) is in [`generated/design-os/`](generated/design-os/START_HERE.md). Workspace setup and deployment are in the [root README](../../README.md).

## Getting started

From the repository root, `scripts/setup.sh` creates `.env` files, generates the JWT key pair, starts Postgres and applies migrations. To do it by hand:

```bash
cp apps/api/.env.example apps/api/.env
pnpm --filter @avero/api keys:generate   # paste both JWT lines into apps/api/.env
docker compose up -d                      # local Postgres (repo root)
pnpm db:migrate && pnpm db:seed
pnpm --filter @avero/api dev
```

Redis is optional locally; when `REDIS_URL` is unset, caching and throttling fall back to in-memory stores.

The API serves on `http://localhost:4000/api/v1`, with Swagger UI at `/api/v1/docs`.

### Full stack in Docker

`apps/api/compose.yaml` builds the API image from the repo root and starts Postgres, Redis, migrations, the API and Jaeger. Its Postgres uses port 5432 internally only, so it can run alongside the root `docker-compose.yml`.

```bash
docker compose -f apps/api/compose.yaml up --build
```

## Architecture

```
client ──HTTP :4000/api/v1─► RequestID ─► Metrics ─► Pino ─► Throttler (Redis)
                                                             │
                                               JwtAuthGuard + RolesGuard
                                               (src/common/security)
                                                             │
                                         ValidationPipe + ParseUUIDPipe (400)
                                                             │
                                         Controller ─► Service ─► UserRepo ─► Prisma ─► PostgreSQL
                                                          │
                                                          └──► CacheService ─► Redis
                                                                (versioned stats invalidation)

admin ──HTTP 127.0.0.1:6060──► /metrics (Prometheus) · /ready (Postgres + Redis)
traces ─OTLP HTTP────────────► Jaeger (:16686)
```

### Trade-offs

- **Acyclic shared security (`common/security`):** Guards, decorators, and `AuthUser`/`JwtPayload` live in `common/security` rather than `modules/core/auth`. ESLint enforces one-way module imports mechanically via `no-restricted-imports`.
- **Opt-in admin port (`ADMIN_PORT`):** Prometheus `/metrics` and live `/ready` probes run on a separate HTTP server, so public `GET /api/v1/health` stays static and internal metrics are never public. It starts only when `ADMIN_PORT` is set; leave it unset on Vercel, which exposes a single port.
- **Versioned O(1) cache invalidation:** `StatsService` keys include a monotonic counter (`stats:users:version`) incremented on user creation and deletion. This avoids `KEYS *` / `SCAN` sweeps in Redis while keeping invalidation immediate.
- **Optional Redis in local/unit tests:** `CacheService` and `RedisThrottlerStorage` use `ioredis` (with an atomic Lua increment script for distributed throttling) when `REDIS_URL` is set, and fall back to in-memory maps when unset so unit and HTTP E2E suites run without Docker.

## Observability

| What | Where |
| --- | --- |
| Request ID | Every response carries `X-Request-ID`. Safe caller IDs are echoed; otherwise a UUIDv4 is generated. |
| Access log | Structured Pino logs (`pino-pretty` in dev, JSON in prod) with `req.id`, method, path, status, redacted auth headers, and `trace_id` when tracing is active. |
| Metrics | Prometheus exposition at `http://localhost:6060/metrics` (`http_server_requests_total`, `http_server_request_duration_seconds`, and Node runtime collectors) labeled by matched route pattern. |
| Readiness | Live dependency check at `http://localhost:6060/ready` verifying PostgreSQL (`SELECT 1`) and Redis (`PING`, when configured). |
| Traces | OpenTelemetry spans for HTTP, Express, and `pg` queries preloaded via `src/instrument.ts`, exported when `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` is set (Jaeger at `http://localhost:16686` in Compose). |

## What ships

| Module | Routes |
| --- | --- |
| `auth` | `POST /auth/register`, `POST /auth/login` (strict rate limit: 10 req/min) |
| `users` | CRUD on `/users` (paginated `limit`/`offset`, UUID param validation, 72-byte bcrypt cap), plus `GET /users/me` |
| `stats` | `GET /stats/users/total`, `GET /stats/users/series` (Redis-cached, invalidated on user writes) |
| `health` | `GET /health` |

## Commands

Run these inside `apps/api`, or from the root with `pnpm --filter @avero/api <script>`.

| Task | Command |
| --- | --- |
| Run the API (dev) | `pnpm dev` |
| Build | `pnpm build` |
| Unit tests | `pnpm test` |
| HTTP E2E tests (no Docker) | `pnpm test:e2e` |
| Integration tests (Docker / Testcontainers) | `pnpm test:integration` |
| Typecheck & lint | `pnpm typecheck` · `pnpm lint` |
| Regenerate / check the contract | `pnpm contract:generate` (repo root) · `pnpm openapi:check` |
| Run stack in Docker | `docker compose -f apps/api/compose.yaml up --build` (repo root) |
| Migrate / seed database | `pnpm db:migrate` · `pnpm db:seed` |
| Generate RS256 key pair | `pnpm keys:generate` |
| Reproducible HTTP benchmark | `pnpm bench` |

## Benchmark

Measured on the `nest-setup` starter (routes then under `/api`) on Node `v22.19.0` (Windows, single host running client + compiled `dist/` Nest HTTP pipeline, 20 concurrent workers, RS256 verification enabled on authenticated routes) via `pnpm bench`:

| Endpoint | Requests | Throughput | p50 | p95 | p99 | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| `GET /api/health` | 1,000 | 176 req/s | 88.3 ms | 278.3 ms | 550.2 ms | Unauthenticated, full middleware + metrics + envelope |
| `GET /api/users?limit=20&offset=0` | 500 | 139 req/s | 134.2 ms | 198.6 ms | 224.8 ms | RS256 JWT + `RolesGuard` + `PageQueryDto` validation |
| `GET /api/stats/users/series?period=day` | 500 | 141 req/s | 130.1 ms | 247.3 ms | 280.6 ms | **1 repository read** across all 500 requests (99.8% cache hit rate) |

Re-run anytime with `pnpm bench`.

## Conventions

The binding rules live in [CLAUDE.md](CLAUDE.md): controller → service → repository → Prisma, acyclic `common/security`, relative `.js` imports (required by Vercel), DTOs as the validation and OpenAPI source.
