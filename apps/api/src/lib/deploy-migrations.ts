import {
    MIGRATE_ON_DEPLOY_ENABLED,
    MigrationAction,
    POOLED_HOST_MARKER,
    PRODUCTION_VERCEL_ENV,
} from '../common/enums/deploy.js';

/** The build environment the deploy step reads (Vercel system and project variables). */
export interface DeployEnv {
    VERCEL_ENV?: string;
    MIGRATE_ON_DEPLOY?: string;
    DIRECT_URL?: string;
    DATABASE_URL?: string;
}

export type MigrationPlan =
    | { action: MigrationAction.MIGRATE }
    | { action: MigrationAction.SKIP | MigrationAction.FAIL; reason: string };

const skip = (reason: string): MigrationPlan => ({
    action: MigrationAction.SKIP,
    reason,
});
const fail = (reason: string): MigrationPlan => ({
    action: MigrationAction.FAIL,
    reason,
});

const hostOf = (url: string): string | undefined => {
    try {
        return new URL(url).hostname;
    } catch {
        return undefined;
    }
};

/**
 * Q-OP-01: whether this build applies migrations. Only production builds do,
 * only once the owner opts in, and only over the direct connection: Prisma's
 * advisory lock is unreliable through a pooler, and `prisma.config.ts` would
 * otherwise fall back to the pooled DATABASE_URL. A FAIL stops the build, so
 * the deployment is never promoted.
 */
export const migrationPlan = (env: DeployEnv): MigrationPlan => {
    if (env.VERCEL_ENV !== PRODUCTION_VERCEL_ENV) {
        return skip(
            `VERCEL_ENV=${env.VERCEL_ENV ?? 'unset'}; only production deploys migrate`,
        );
    }
    if (env.MIGRATE_ON_DEPLOY !== MIGRATE_ON_DEPLOY_ENABLED) {
        return skip('MIGRATE_ON_DEPLOY is not true; migrations are off');
    }
    if (!env.DIRECT_URL) {
        return fail('DIRECT_URL is required to migrate a production deploy');
    }
    const host = hostOf(env.DIRECT_URL);
    if (!host) return fail('DIRECT_URL is not a valid URL');
    if (env.DIRECT_URL === env.DATABASE_URL) {
        return fail(
            'DIRECT_URL must be the direct URL, not the pooled DATABASE_URL',
        );
    }
    if (host.includes(POOLED_HOST_MARKER)) {
        return fail(`DIRECT_URL points at a pooled host (${host})`);
    }
    return { action: MigrationAction.MIGRATE };
};
