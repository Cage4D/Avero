# Database migrations

How schema changes reach staging and production, and how to write ones that survive a rollback.

## How a deploy migrates (Q-OP-01)

The `avero-api` Vercel project builds with `vercel.json`'s `buildCommand`:

```bash
pnpm build && pnpm db:deploy:vercel
```

`db:deploy:vercel` runs [`scripts/migrate-on-deploy.ts`](../scripts/migrate-on-deploy.ts). It decides what to do from the build environment ([`src/lib/deploy-migrations.ts`](../src/lib/deploy-migrations.ts)):

| Build | Result |
| --- | --- |
| `VERCEL_ENV` is not `production` (previews, development) | Skips, and logs `skipped: VERCEL_ENV=preview` |
| Production, `MIGRATE_ON_DEPLOY` not `true` | Skips, and logs that migrations are off |
| Production, `DIRECT_URL` missing, invalid, equal to `DATABASE_URL`, or a `-pooler` host | Fails the build |
| Production, switch on, direct URL | Runs `prisma migrate deploy` over `DIRECT_URL` |

The migration runs after the code has built, so a broken build never touches the database. If `prisma migrate deploy` fails, the build fails. Vercel then never promotes that deployment, and the current one keeps serving.

Concurrent deploys are safe. Vercel queues builds on the same branch. `prisma migrate deploy` also takes a Postgres advisory lock: a second run gives up after 10 seconds and fails its build, rather than running alongside the first ([Prisma docs](https://www.prisma.io/docs/orm/prisma-migrate/workflows/development-and-production)). Redeploy it once the first has finished.

### Setup on Vercel (owner)

1. Set `DIRECT_URL` (Neon's unpooled URL, `DATABASE_URL_UNPOOLED`) for **Production only**. Previews must not be able to reach the production database.
2. Check which migrations are pending in production before turning the step on. `20261124000000_users` drops the old `Model` table.
3. Set `MIGRATE_ON_DEPLOY=true` for **Production only**, then redeploy. The build log shows `[migrate-on-deploy]` lines, which are the Q-OP-01 evidence.

If production already has tables but no `_prisma_migrations` history, the first run fails with **P3005**. Baseline it once, with the owner's confirmation: `prisma migrate resolve --applied <migration>` for each migration already reflected in the schema.

### Docker

The image has a separate `migrate` target (`prisma migrate deploy`). `compose.yaml` starts the API only after it has completed successfully. A container platform must run that target as a one-off job before it rolls out `runtime`. Never run migrations in the API's start command: every replica would race for the lock.

## Writing migrations that survive a rollback

Vercel's Instant Rollback switches traffic back to the previous deployment in seconds, but it **does not revert the schema**. A migration also runs while the previous version is still serving. So every migration must work with both the code before it and the code after it (Phase 3 §12, Phase 7 deployment).

### Expand and contract

Split every destructive change across at least two deploys:

1. **Expand:** add the new column, table or index. New columns are nullable or have a default. The old code ignores them.
2. **Migrate the code:** deploy code that writes both shapes, or writes the new one and reads both. Backfill existing rows in a data migration or a script.
3. **Contract:** once no deployed version, including the one you might roll back to, reads the old shape, drop it in a later deploy.

| Change | Safe sequence |
| --- | --- |
| Rename a column | Add the new one, write both, backfill, read the new one, then drop the old one later |
| Drop a column or table | Stop reading and writing it in one deploy, drop it in a later one |
| Make a column required | Add it nullable, backfill, then add `NOT NULL` once every writer sets it |
| Narrow an enum | Stop writing the value, migrate the rows, then remove it later |
| Add a unique index | Clean duplicates first; on large tables create the index `CONCURRENTLY` in its own migration |

Never edit a migration that has been applied anywhere. Add a new one instead.

### When a migration fails in production

The deploy is not promoted, but Prisma records the failed migration, and later deploys stop with **P3009** until it's resolved:

1. Read the error in the Vercel build log.
2. Fix the database by hand if the migration partly applied (Postgres runs most DDL transactionally, but not everything, for example `CREATE INDEX CONCURRENTLY`).
3. Mark it with `prisma migrate resolve --rolled-back <migration>` (to retry it) or `--applied <migration>` (if you finished it by hand).
4. Ship the corrected migration in a new deploy.

Each step against production needs the owner's confirmation.
