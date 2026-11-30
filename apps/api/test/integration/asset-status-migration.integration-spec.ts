import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
    PostgreSqlContainer,
    type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';

const MIGRATIONS_DIR = resolve(__dirname, '../../prisma/migrations');
const STATUS_MIGRATION = '20261130120000_asset_status_verified_rejected';
const MIGRATIONS = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

/**
 * OD-05 migration on a database that already holds `pending` and `flagged`
 * rows: the migrations before it are applied, rows inserted, then it runs.
 */
describe('AssetStatus migration on existing rows (OD-05, integration)', () => {
    let container: StartedPostgreSqlContainer;

    const psql = async (sql: string) => {
        const { output, exitCode } = await container.exec([
            'psql',
            '-v',
            'ON_ERROR_STOP=1',
            '-U',
            container.getUsername(),
            '-d',
            container.getDatabase(),
            '-tAc',
            sql,
        ]);
        if (exitCode !== 0) throw new Error(output);
        return output.trim();
    };

    const apply = (name: string) =>
        psql(readFileSync(join(MIGRATIONS_DIR, name, 'migration.sql'), 'utf8'));

    beforeAll(async () => {
        container = await new PostgreSqlContainer('postgres:17-alpine').start();
        for (const name of MIGRATIONS.filter((m) => m < STATUS_MIGRATION)) {
            await apply(name);
        }
        await psql(`
            INSERT INTO "Model" ("id", "code", "name", "status", "updatedAt")
                VALUES ('m1', 'gt', 'GT', 'live', now());
            INSERT INTO "AdminUser" ("id", "email", "name", "passwordHash", "updatedAt")
                VALUES ('a1', 'ops@example.com', 'Ops', 'x', now());
            INSERT INTO "AssetVersion" ("id", "modelId", "version", "environmentUrl", "createdById", "status")
                VALUES ('v1', 'm1', '2027.01.1', 'e', 'a1', 'pending'),
                       ('v2', 'm1', '2027.01.2', 'e', 'a1', 'flagged'),
                       ('v3', 'm1', '2027.01.3', 'e', 'a1', 'verified'),
                       ('v4', 'm1', '2027.01.4', 'e', 'a1', 'rejected');
            INSERT INTO "OptionCategory" ("id", "code", "name", "selection")
                VALUES ('c1', 'paint', 'Paint', 'single'),
                       ('c2', 'package', 'Packages', 'multi');`);
        for (const name of MIGRATIONS.filter((m) => m >= STATUS_MIGRATION)) {
            await apply(name);
        }
    });

    afterAll(async () => {
        await container?.stop();
    });

    it('maps pending and flagged to rejected and keeps the rest', async () => {
        await expect(
            psql(
                `SELECT string_agg(id || '=' || status, ',' ORDER BY id) FROM "AssetVersion"`,
            ),
        ).resolves.toBe('v1=rejected,v2=rejected,v3=verified,v4=rejected');
    });

    it('leaves only verified and rejected, with no column default', async () => {
        await expect(
            psql(
                `SELECT array_to_string(enum_range(NULL::"AssetStatus"), ',')`,
            ),
        ).resolves.toBe('verified,rejected');
        await expect(
            psql(`SELECT column_default IS NULL FROM information_schema.columns
                  WHERE table_name = 'AssetVersion' AND column_name = 'status'`),
        ).resolves.toBe('t');
    });

    it('turns 3D rendering off for package only, on existing rows', async () => {
        await expect(
            psql(
                `SELECT string_agg(code || '=' || "rendersIn3d", ',' ORDER BY code) FROM "OptionCategory"`,
            ),
        ).resolves.toBe('package=false,paint=true');
    });
});
