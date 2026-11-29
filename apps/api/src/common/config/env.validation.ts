import { z } from 'zod';
import {
    AppEnv,
    DEFAULT_CORS_ORIGINS,
    DEFAULT_PORT,
    NodeEnv,
} from '../enums/env.js';
import { DEFAULT_SERVICE_NAME } from '../enums/observability.js';
import { DEFAULT_THROTTLE_LIMIT } from '../enums/cache.js';
import { CRON_SECRET_MIN_LENGTH } from '../enums/jobs.js';
import { BLOB_READ_WRITE_TOKEN_PREFIX } from '../enums/storage.js';
import { RateLimitMode } from '../enums/rate-limits.js';
import { seedEnvFields } from './seed-env.js';
import {
    DEFAULT_ACCESS_TOKEN_TTL,
    DEFAULT_REFRESH_TOKEN_TTL,
    DEFAULT_SESSION_ABSOLUTE_TTL,
} from '../enums/auth.js';

const blankAsAbsent = (value: unknown): unknown =>
    typeof value === 'string' && value.trim() === '' ? undefined : value;

const requiredSecret = z.preprocess(blankAsAbsent, z.string().min(1));

const seconds = (fallback: number) =>
    z.preprocess(
        blankAsAbsent,
        z.coerce.number().int().positive().default(fallback),
    );

const originList = z
    .string()
    .transform((value) =>
        value
            .split(',')
            .map((origin) => origin.trim())
            .filter(Boolean),
    )
    .pipe(z.array(z.url()).min(1));

const envSchema = z
    .object({
        DATABASE_URL: requiredSecret,
        JWT_PRIVATE_KEY: requiredSecret,
        JWT_PUBLIC_KEY: requiredSecret,
        APP_ENV: z.preprocess(blankAsAbsent, z.enum(AppEnv)),
        NODE_ENV: z.preprocess(
            blankAsAbsent,
            z.enum(NodeEnv).default(NodeEnv.DEVELOPMENT),
        ),
        PORT: z.preprocess(
            blankAsAbsent,
            z.coerce.number().int().positive().default(DEFAULT_PORT),
        ),
        // Optional: serverless hosts (Vercel) expose one port, so the
        // metrics/readiness server only starts where ADMIN_PORT is set.
        ADMIN_PORT: z.preprocess(
            blankAsAbsent,
            z.coerce.number().int().positive().optional(),
        ),
        CORS_ORIGINS: z.preprocess(
            blankAsAbsent,
            originList.default([DEFAULT_CORS_ORIGINS]),
        ),
        REDIS_URL: z.preprocess(blankAsAbsent, z.url().optional()),
        THROTTLE_LIMIT: z.preprocess(
            blankAsAbsent,
            z.coerce.number().int().positive().default(DEFAULT_THROTTLE_LIMIT),
        ),
        OTEL_SERVICE_NAME: z.preprocess(
            blankAsAbsent,
            z.string().min(1).default(DEFAULT_SERVICE_NAME),
        ),
        OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: z.preprocess(
            blankAsAbsent,
            z.url().optional(),
        ),
        // Build version reported by GET /health (S-22): APP_VERSION wins, then
        // the commit SHA Vercel sets on every deployment.
        APP_VERSION: z.preprocess(blankAsAbsent, z.string().min(1).optional()),
        VERCEL_GIT_COMMIT_SHA: z.preprocess(
            blankAsAbsent,
            z.string().min(1).optional(),
        ),
        // Admin session cookies (I-02, S-18). TTLs are in seconds.
        COOKIE_DOMAIN: z.preprocess(
            blankAsAbsent,
            z.string().min(1).optional(),
        ),
        ACCESS_TOKEN_TTL: seconds(DEFAULT_ACCESS_TOKEN_TTL),
        REFRESH_TOKEN_TTL: seconds(DEFAULT_REFRESH_TOKEN_TTL),
        SESSION_ABSOLUTE_TTL: seconds(DEFAULT_SESSION_ABSOLUTE_TTL),
        BEARER_AUTH_ENABLED: z.preprocess(
            blankAsAbsent,
            z.stringbool().default(false),
        ),
        // Vercel Cron bearer secret (I-06, I-07). Locally unset, the cron
        // routes refuse every call.
        CRON_SECRET: z.preprocess(
            blankAsAbsent,
            z.string().min(CRON_SECRET_MIN_LENGTH).optional(),
        ),
        ...seedEnvFields,
        // S-19 / OD-01: `app` enforces route limits through the throttler
        // store (Redis when REDIS_URL is set); `firewall` leaves them to
        // platform rules and turns the guard into a no-op.
        RATE_LIMIT_MODE: z.preprocess(
            blankAsAbsent,
            z.enum(RateLimitMode).default(RateLimitMode.APP),
        ),
        // Header the platform sets with the client IP (x-real-ip on Vercel).
        // Unset: the socket address, which is right only without a proxy.
        TRUSTED_IP_HEADER: z.preprocess(
            blankAsAbsent,
            z.string().min(1).optional(),
        ),
        // Journal (S-12, S-14): image src host, and the frontend revalidation
        // webhook (I-08). Required outside APP_ENV=local; locally an unset
        // CDN_HOST rejects every body image and an unset REVALIDATE_URL makes
        // revalidation a logged no-op.
        CDN_HOST: z.preprocess(blankAsAbsent, z.hostname().optional()),
        REVALIDATE_URL: z.preprocess(blankAsAbsent, z.url().optional()),
        REVALIDATE_SECRET: z.preprocess(
            blankAsAbsent,
            z.string().min(1).optional(),
        ),
        // Vercel Blob read-write token (I-03, I-04). Required outside
        // APP_ENV=local; locally unset, E-33 answers SERVICE_UNAVAILABLE.
        BLOB_READ_WRITE_TOKEN: z.preprocess(
            blankAsAbsent,
            z.string().startsWith(BLOB_READ_WRITE_TOKEN_PREFIX).optional(),
        ),
    })
    .refine((data) => data.ADMIN_PORT !== data.PORT, {
        path: ['ADMIN_PORT'],
        message: 'ADMIN_PORT must differ from PORT',
    })
    .refine((data) => data.APP_ENV === AppEnv.LOCAL || data.COOKIE_DOMAIN, {
        path: ['COOKIE_DOMAIN'],
        message: 'COOKIE_DOMAIN is required outside APP_ENV=local',
    })
    .refine(
        (data) =>
            data.APP_ENV !== AppEnv.PRODUCTION || !data.BEARER_AUTH_ENABLED,
        {
            path: ['BEARER_AUTH_ENABLED'],
            message: 'BEARER_AUTH_ENABLED must be off when APP_ENV=production',
        },
    )
    .refine(
        (data) =>
            data.APP_ENV === AppEnv.LOCAL ||
            data.RATE_LIMIT_MODE === RateLimitMode.FIREWALL ||
            data.TRUSTED_IP_HEADER,
        {
            path: ['TRUSTED_IP_HEADER'],
            message:
                'TRUSTED_IP_HEADER is required outside APP_ENV=local unless RATE_LIMIT_MODE=firewall',
        },
    )
    .refine((data) => data.REFRESH_TOKEN_TTL <= data.SESSION_ABSOLUTE_TTL, {
        path: ['REFRESH_TOKEN_TTL'],
        message: 'REFRESH_TOKEN_TTL must not exceed SESSION_ABSOLUTE_TTL',
    })
    .refine((data) => data.APP_ENV === AppEnv.LOCAL || data.CRON_SECRET, {
        path: ['CRON_SECRET'],
        message: 'CRON_SECRET is required outside APP_ENV=local',
    })
    .refine(
        (data) => data.APP_ENV === AppEnv.LOCAL || data.BLOB_READ_WRITE_TOKEN,
        {
            path: ['BLOB_READ_WRITE_TOKEN'],
            message: 'BLOB_READ_WRITE_TOKEN is required outside APP_ENV=local',
        },
    )
    .refine((data) => data.APP_ENV === AppEnv.LOCAL || data.CDN_HOST, {
        path: ['CDN_HOST'],
        message: 'CDN_HOST is required outside APP_ENV=local',
    })
    .refine((data) => data.APP_ENV === AppEnv.LOCAL || data.REVALIDATE_URL, {
        path: ['REVALIDATE_URL'],
        message: 'REVALIDATE_URL is required outside APP_ENV=local',
    })
    .refine((data) => !data.REVALIDATE_URL || data.REVALIDATE_SECRET, {
        path: ['REVALIDATE_SECRET'],
        message: 'REVALIDATE_SECRET is required when REVALIDATE_URL is set',
    });

export const validateEnv = (
    config: Record<string, unknown>,
): Record<string, unknown> => {
    const parsed = envSchema.safeParse(config);

    if (!parsed.success) {
        const detail = parsed.error.issues
            .map((issue) => `  ${issue.path.join('.')} — ${issue.message}`)
            .join('\n');
        throw new Error(`Invalid environment configuration:\n${detail}`);
    }

    return { ...config, ...parsed.data };
};
