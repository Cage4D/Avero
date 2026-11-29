import { execFileSync } from 'node:child_process';
import {
    PostgreSqlContainer,
    type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';

/** Runs the Prisma CLI with the demo seed switched on (Phase 3 §13). */
const prisma = (args: string[], databaseUrl: string) =>
    execFileSync('pnpm', ['exec', 'prisma', ...args], {
        env: {
            ...process.env,
            APP_ENV: 'local',
            SEED_DEMO: 'true',
            DATABASE_URL: databaseUrl,
            DIRECT_URL: databaseUrl,
        },
        stdio: 'pipe',
        shell: process.platform === 'win32',
    });

/** Timestamps and the re-hashed admin password change on purpose; nothing else may. */
const VOLATILE = new Set([
    'createdAt',
    'updatedAt',
    'lastLoginAt',
    'passwordHash',
    'revalidatedAt',
]);

const stable = (rows: object[]): string =>
    JSON.stringify(rows, (key, value: unknown) =>
        VOLATILE.has(key) ? undefined : value,
    );

describe('Seed idempotency, demo included (integration, Q-DI-12)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let ctx: TestAppContext;
    let db: PrismaService;
    let databaseUrl: string;

    /** Every seeded table, in a fixed order, without volatile columns. */
    const snapshot = async () => {
        const byId = { orderBy: { id: 'asc' } } as const;
        const tables = {
            models: await db.model.findMany(byId),
            trims: await db.trim.findMany(byId),
            categories: await db.optionCategory.findMany(byId),
            options: await db.option.findMany(byId),
            trimOptions: await db.trimOption.findMany({
                orderBy: [{ trimId: 'asc' }, { optionId: 'asc' }],
            }),
            rules: await db.optionRule.findMany(byId),
            revisions: await db.catalogueRevision.findMany({
                orderBy: { version: 'asc' },
            }),
            articles: await db.article.findMany(byId),
            builds: await db.build.findMany(byId),
            enquiries: await db.enquiry.findMany(byId),
            admins: await db.adminUser.findMany(byId),
        };
        const counts = Object.fromEntries(
            Object.entries(tables).map(([name, rows]) => [name, rows.length]),
        );
        const content = Object.fromEntries(
            Object.entries(tables).map(([name, rows]) => [name, stable(rows)]),
        );
        return { counts, content };
    };

    beforeAll(async () => {
        pgContainer = await new PostgreSqlContainer(
            'postgres:17-alpine',
        ).start();
        databaseUrl = pgContainer.getConnectionUri();
        prisma(['migrate', 'deploy'], databaseUrl);
        prisma(['db', 'seed'], databaseUrl);
        ctx = await bootTestApp({
            inMemory: false,
            env: { DATABASE_URL: databaseUrl },
        });
        db = ctx.app.get(PrismaService);
    });

    afterAll(async () => {
        await ctx?.close();
        await pgContainer?.stop();
    });

    it('seeds the demo builds, enquiries and journal on the first run', async () => {
        const { counts } = await snapshot();
        expect(counts).toMatchObject({
            builds: 3,
            enquiries: 3,
            admins: 1,
        });
        expect(counts.articles).toBeGreaterThan(0);
        expect(counts.models).toBeGreaterThan(0);
    });

    it('a second run leaves every row count and every stored value unchanged', async () => {
        const before = await snapshot();
        prisma(['db', 'seed'], databaseUrl);
        const after = await snapshot();

        expect(after.counts).toEqual(before.counts);
        for (const [table, content] of Object.entries(before.content)) {
            expect({ table, content: after.content[table] }).toEqual({
                table,
                content,
            });
        }
    });
});
