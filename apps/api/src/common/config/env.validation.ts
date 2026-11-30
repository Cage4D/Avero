import { z } from 'zod';
import { AppEnv } from '../enums/env.js';
import { RateLimitMode } from '../enums/rate-limits.js';
import { checkEnquiryEnv } from './enquiry-env.js';
import { checkLoadTestEnv } from './load-test-env.js';
import { envFields } from './env.schema.js';

const envSchema = z
    .object(envFields)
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
    })
    .superRefine(checkEnquiryEnv)
    .superRefine(checkLoadTestEnv);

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
