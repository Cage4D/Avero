import { z } from 'zod';
import {
    AppEnv,
    DEFAULT_CORS_ORIGINS,
    DEFAULT_PORT,
    NodeEnv,
} from '../enums/env.js';
import { DEFAULT_SERVICE_NAME } from '../enums/observability.js';
import { DEFAULT_THROTTLE_LIMIT } from '../enums/cache.js';
import { seedEnvFields } from './seed-env.js';

const blankAsAbsent = (value: unknown): unknown =>
    typeof value === 'string' && value.trim() === '' ? undefined : value;

const requiredSecret = z.preprocess(blankAsAbsent, z.string().min(1));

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
        ...seedEnvFields,
    })
    .refine((data) => data.ADMIN_PORT !== data.PORT, {
        path: ['ADMIN_PORT'],
        message: 'ADMIN_PORT must differ from PORT',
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
