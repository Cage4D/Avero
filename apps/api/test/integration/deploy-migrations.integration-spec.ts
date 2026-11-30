import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
    PostgreSqlContainer,
    type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';

const API_ROOT = resolve(__dirname, '../..');
const MIGRATIONS = readdirSync(join(API_ROOT, 'prisma/migrations'), {
    withFileTypes: true,
}).filter((entry) => entry.isDirectory()).length;

interface Run {
    status: number | null;
    output: string;
}

/** Runs the Vercel deploy step exactly as `vercel.json` does, with a build env. */
const deployStep = (env: Record<string, string | undefined>): Run => {
    const result = spawnSync('pnpm', ['db:deploy:vercel'], {
        cwd: API_ROOT,
        env: { ...process.env, ...env },
        encoding: 'utf8',
        shell: process.platform === 'win32',
    });
    return { status: result.status, output: result.stdout + result.stderr };
};

/** The same database through a different connection string, standing in for the pooler. */
const pooledOf = (url: string) => `${url}?application_name=pooled`;

describe('Deploy step: migrations before promotion (Q-OP-01, integration)', () => {
    let container: StartedPostgreSqlContainer;

    const psql = async (database: string, sql: string) => {
        const { output, exitCode } = await container.exec([
            'psql',
            '-U',
            container.getUsername(),
            '-d',
            database,
            '-tAc',
            sql,
        ]);
        if (exitCode !== 0) throw new Error(output);
        return output.trim();
    };

    const urlOf = (database: string) => {
        const url = new URL(container.getConnectionUri());
        url.pathname = `/${database}`;
        return url.toString();
    };

    const production = (database: string) => ({
        VERCEL_ENV: 'production',
        MIGRATE_ON_DEPLOY: 'true',
        DIRECT_URL: urlOf(database),
        DATABASE_URL: pooledOf(urlOf(database)),
    });

    beforeAll(async () => {
        container = await new PostgreSqlContainer('postgres:17-alpine').start();
        await psql(container.getDatabase(), 'CREATE DATABASE fresh');
        await psql(container.getDatabase(), 'CREATE DATABASE broken');
        await psql(container.getDatabase(), 'CREATE DATABASE preview');
        // Clashes with the first migration, so `migrate deploy` fails on it.
        await psql('broken', `CREATE TYPE "ModelStatus" AS ENUM ('other')`);
    });

    afterAll(async () => {
        await container?.stop();
    });

    it('applies every pending migration over DIRECT_URL on a production deploy', async () => {
        const run = deployStep(production('fresh'));
        expect(run.status).toBe(0);
        expect(run.output).toContain('migrations applied');
        await expect(
            psql(
                'fresh',
                'SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL',
            ),
        ).resolves.toBe(String(MIGRATIONS));
    });

    it('is a no-op on the next deploy', () => {
        const run = deployStep(production('fresh'));
        expect(run.status).toBe(0);
        expect(run.output).toMatch(/No pending migrations/i);
    });

    it('fails the build when a migration fails, so the deploy is not promoted', () => {
        const run = deployStep(production('broken'));
        expect(run.status).not.toBe(0);
        expect(run.output).toContain('will not be promoted');
    });

    it('never migrates a preview deploy, even with the switch on', async () => {
        const run = deployStep({
            ...production('preview'),
            VERCEL_ENV: 'preview',
        });
        expect(run.status).toBe(0);
        expect(run.output).toContain('skipped: VERCEL_ENV=preview');
        await expect(
            psql(
                'preview',
                "SELECT count(*) FROM information_schema.tables WHERE table_name = '_prisma_migrations'",
            ),
        ).resolves.toBe('0');
    });

    it('skips production until the owner sets MIGRATE_ON_DEPLOY=true', () => {
        const run = deployStep({
            ...production('preview'),
            MIGRATE_ON_DEPLOY: undefined,
        });
        expect(run.status).toBe(0);
        expect(run.output).toContain('MIGRATE_ON_DEPLOY is not true');
    });

    it('refuses to migrate over the pooled URL', () => {
        const url = urlOf('preview');
        const run = deployStep({
            ...production('preview'),
            DIRECT_URL: url,
            DATABASE_URL: url,
        });
        expect(run.status).toBe(1);
        expect(run.output).toContain('not the pooled DATABASE_URL');
    });
});
