/** Q-OP-01: migrations run on deploy only for this Vercel environment. */
export const PRODUCTION_VERCEL_ENV = 'production';

/** The owner's opt-in: production migrates on deploy only when this is `true`. */
export const MIGRATE_ON_DEPLOY_ENABLED = 'true';

/** Neon names its pooled hosts `<endpoint>-pooler.<region>…`; migrations need the direct host. */
export const POOLED_HOST_MARKER = '-pooler.';

export enum MigrationAction {
    MIGRATE = 'migrate',
    SKIP = 'skip',
    FAIL = 'fail',
}
