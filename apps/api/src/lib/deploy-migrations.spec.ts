import { MigrationAction } from '../common/enums/deploy.js';
import { migrationPlan, type DeployEnv } from './deploy-migrations.js';

const POOLED =
    'postgresql://app:pw@ep-cool-1-pooler.eu-central-1.aws.neon.tech/avero';
const DIRECT = 'postgresql://app:pw@ep-cool-1.eu-central-1.aws.neon.tech/avero';

const PRODUCTION: DeployEnv = {
    VERCEL_ENV: 'production',
    MIGRATE_ON_DEPLOY: 'true',
    DIRECT_URL: DIRECT,
    DATABASE_URL: POOLED,
};

describe('migrationPlan (Q-OP-01)', () => {
    it('migrates a production deploy over the direct URL once opted in', () => {
        expect(migrationPlan(PRODUCTION)).toEqual({
            action: MigrationAction.MIGRATE,
        });
    });

    it.each(['preview', 'development', undefined])(
        'never migrates when VERCEL_ENV is %s, even with the switch on',
        (VERCEL_ENV) => {
            expect(migrationPlan({ ...PRODUCTION, VERCEL_ENV })).toMatchObject({
                action: MigrationAction.SKIP,
            });
        },
    );

    it.each([undefined, 'false', 'TRUE', '1'])(
        'skips production while MIGRATE_ON_DEPLOY is %s',
        (MIGRATE_ON_DEPLOY) => {
            expect(
                migrationPlan({ ...PRODUCTION, MIGRATE_ON_DEPLOY }),
            ).toMatchObject({ action: MigrationAction.SKIP });
        },
    );

    it.each([
        ['DIRECT_URL is missing', { DIRECT_URL: undefined }, /required/],
        ['DIRECT_URL is empty', { DIRECT_URL: '' }, /required/],
        ['DIRECT_URL is not a URL', { DIRECT_URL: 'nope' }, /valid URL/],
        [
            'DIRECT_URL is the pooled URL',
            { DIRECT_URL: POOLED, DATABASE_URL: POOLED },
            /not the pooled/,
        ],
        [
            'DIRECT_URL is a pooler host',
            { DIRECT_URL: POOLED, DATABASE_URL: DIRECT },
            /pooled host/,
        ],
    ])('fails the build when %s', (_, change, reason) => {
        const plan = migrationPlan({ ...PRODUCTION, ...change });
        expect(plan.action).toBe(MigrationAction.FAIL);
        expect(plan).toMatchObject({
            reason: expect.stringMatching(reason) as string,
        });
    });
});
