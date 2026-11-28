# API conventions (`@avero/api`)

NestJS 11 + Prisma 7 + PostgreSQL + Redis, CommonJS. Strict, layered, observable, type-safe. Started from the `nest-setup` starter; the AVERO design lives in [`generated/design-os/`](generated/design-os/START_HERE.md).

## Rules

1. **One job per file.** `*.controller.ts` HTTP only · `*.service.ts` business logic only · `*.repo.ts` data access only · `*.module.ts` DI wiring only · `*.dto.ts` validation and response shapes only. Split files over ~150 lines.
2. **Prisma is touched only in `src/common/repos/<domain>.repo.ts`** (plus the readiness ping in `common/observability/readiness.service.ts` and `prisma/seed.ts`).
3. **Layers flow one way:** Controller → Service → Repository → Prisma. Controllers never call repos, services never touch Express `req`/`res` or Prisma, repos hold no business logic. `eslint.config.mjs` enforces these boundaries.
4. **Services never return raw Prisma models.** Return domain/response objects (`select` against the response DTO, as `userSelect` does). Internal exception: `UsersService.findByEmail` for password checks.
5. **Single source of truth.** Models in `prisma/schema.prisma`, validation in DTOs, errors in `common/errors/`, shared guards/decorators/auth types in `common/security/`, constants and enums in `common/enums/`.
6. **Use the framework.** Prisma over raw SQL, class-validator + `uuidPipe` over custom validators, `common/security` guards over custom middleware, `ResponseInterceptor` and `HttpExceptionFilter` over ad-hoc wrappers, `CacheService` and `@nestjs/throttler` over hand-rolled state.
7. **No hardcoding.** Config, secrets, URLs, ports, magic numbers, role names and repeated literals live in validated env (`ConfigService`, schema in `common/config/env.validation.ts`) or `common/enums/`. Never read `process.env` inside Nest providers.
8. **No dead code, stubs or placeholders.** Repositories expose only the Prisma methods the app calls.
9. **No `console.*` in `src/`.** Use the Nest/Pino logger (`no-console: error`).
10. **Relative imports with a `.js` suffix; no path aliases.** Vercel compiles `src/` in place and traces `require` calls to decide which files to upload. The tracer cannot resolve tsconfig `paths`, so aliased modules would be missing at runtime.

## Derive, never reconstruct

Use the type a framework derives: `Prisma.<Model>GetPayload<>`, `z.infer`, validated DTOs, guard-authenticated requests, the interceptor's wrapped response (return the domain object, don't build `{ statusCode, data, message }`). Never replace one with `any`, `Record<>`, `as`, or a hand-written parallel type; narrow with `Pick`/`Omit`.

## Layer contracts

- **Controller:** extract params (`uuidPipe` on UUID `:id`) and body, call the service, return the result. Document with `@ApiEnvelope(Dto)`. Protected routes get `@UseGuards(JwtAuthGuard, RolesGuard)` + `@Roles()` from `common/security`.
- **Service:** accepts DTOs, enforces business rules, throws `HttpException`s (never `RepoError`; `HttpExceptionFilter` logs and sanitises every 5xx), returns domain objects.
- **Repository:** thin `try/catch` wrappers around the Prisma methods actually used, rethrowing `RepoError`. No business logic.
- **DTO:** class-validator at the boundary (`PASSWORD_MAX_LENGTH = 72` for bcrypt); `UpdateDto extends PartialType(CreateDto)`. Declare fields with `!` and give every enum an `enumName` so the contract gets a named schema that `@avero/contract` can re-export.
- **Module:** imports, controller + service, export the service if shared.
- **Bootstrap:** `src/instrument.ts` preloads OpenTelemetry before `AppModule`; `src/app.setup.ts` owns the HTTP pipeline for both `src/main.ts` and `test/apitest.ts`.

## Layout

- `common/cache/`: `CacheService` (Redis via `ioredis`, in-memory fallback when `REDIS_URL` is unset) and `RedisThrottlerStorage`.
- `common/config/`: Zod env validation and RS256 key loaders.
- `common/database/`: `PrismaService`.
- `common/observability/`: Pino logger, `X-Request-ID` middleware, Prometheus metrics, readiness, OTel tracing, and the admin server (`/metrics`, `/ready`), which starts only when `ADMIN_PORT` is set. Leave `ADMIN_PORT` unset on Vercel, which exposes one port.
- `common/security/`: `JwtAuthGuard`, `RolesGuard`, `@Roles()`, `@CurrentUser()`, `AuthUser`, `JwtPayload`. Modules never import from `modules/core/auth/`.
- `common/pipes/`: shared validation pipes (`uuidPipe`).
- `src/lib/`: pure helpers with no Nest dependencies (`period.ts`, `password.ts`); only `common/enums` may be imported.
- `src/modules/core/<domain>/`: `dto/`, service, controller, module; match `users`.
- `test/`: shared `apitest.ts`, Docker-free HTTP e2e tests (`test/e2e/`), Testcontainers Postgres + Redis tests (`test/integration/`).

Routes are served under `/api/v1` (`API_PREFIX` in `src/openapi.ts`); Swagger UI at `/api/v1/docs`.

## Contract

The OpenAPI document is built from the compiled `dist/` because tsc emits the decorator metadata Swagger needs. If any DTO, route or `@ApiProperty` changes, run `pnpm contract:generate` from the repo root and commit `packages/contract/openapi.json` and `packages/contract/src/generated/api.ts`. `pnpm --filter @avero/api openapi:check` fails when the committed file is stale.

## Before commit

No git hooks run. Gate manually, one at a time:

1. `pnpm --filter @avero/api typecheck`
2. `pnpm --filter @avero/api lint`
3. `pnpm --filter @avero/api test`
4. `pnpm --filter @avero/api test:e2e`
5. `pnpm --filter @avero/api test:integration` (needs Docker)
6. `pnpm contract:generate` from the root, if the API surface changed

Schema changes need a migration (`pnpm db:migrate`).
