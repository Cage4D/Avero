import { execFileSync } from 'node:child_process';
import {
    PostgreSqlContainer,
    type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';

const POSTGRES_IMAGE = 'postgres:17-alpine';

/** Runs the Prisma CLI against `databaseUrl` (migrations, seed). */
export const prismaCli = (args: string[], databaseUrl: string): void => {
    execFileSync('pnpm', ['exec', 'prisma', ...args], {
        env: {
            ...process.env,
            APP_ENV: 'local',
            DATABASE_URL: databaseUrl,
            DIRECT_URL: databaseUrl,
        },
        stdio: 'pipe',
        shell: process.platform === 'win32',
    });
};

/**
 * A migrated, seeded Postgres. `statStatements` preloads pg_stat_statements so
 * a test can count the SQL a request runs (Q-PF-03).
 */
export const startSeededPostgres = async (
    options: { statStatements?: boolean } = {},
): Promise<{ container: StartedPostgreSqlContainer; databaseUrl: string }> => {
    const image = new PostgreSqlContainer(POSTGRES_IMAGE);
    const container = await (
        options.statStatements
            ? image.withCommand([
                  'postgres',
                  '-c',
                  'shared_preload_libraries=pg_stat_statements',
              ])
            : image
    ).start();
    const databaseUrl = container.getConnectionUri();
    prismaCli(['migrate', 'deploy'], databaseUrl);
    prismaCli(['db', 'seed'], databaseUrl);
    return { container, databaseUrl };
};
