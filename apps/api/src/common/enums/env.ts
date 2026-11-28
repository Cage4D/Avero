export enum NodeEnv {
    DEVELOPMENT = 'development',
    TEST = 'test',
    PRODUCTION = 'production',
}

/** Deployment tier, independent of NODE_ENV (a staging build runs with NODE_ENV=production). */
export enum AppEnv {
    LOCAL = 'local',
    STAGING = 'staging',
    PRODUCTION = 'production',
}

export const DEFAULT_PORT = 4000;

export const DEFAULT_CORS_ORIGINS = 'http://localhost:3000';
