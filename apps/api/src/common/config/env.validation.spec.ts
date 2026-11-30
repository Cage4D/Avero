import { validateEnv } from './env.validation.js';
import {
    AppEnv,
    DEFAULT_CORS_ORIGINS,
    DEFAULT_PORT,
    NodeEnv,
} from '../enums/env.js';
import { DEFAULT_SERVICE_NAME } from '../enums/observability.js';
import { DEFAULT_THROTTLE_LIMIT } from '../enums/cache.js';
import { RateLimitMode } from '../enums/rate-limits.js';
import {
    DEFAULT_ACCESS_TOKEN_TTL,
    DEFAULT_REFRESH_TOKEN_TTL,
    DEFAULT_SESSION_ABSOLUTE_TTL,
} from '../enums/auth.js';

const complete = {
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/app',
    JWT_PRIVATE_KEY: 'private',
    JWT_PUBLIC_KEY: 'public',
    APP_ENV: 'local',
};

/** What staging and production must also set (COOKIE_DOMAIN, TRUSTED_IP_HEADER). */
const deployed = {
    COOKIE_DOMAIN: '.avero.example',
    TRUSTED_IP_HEADER: 'x-real-ip',
    CDN_HOST: 'cdn.avero.example',
    REVALIDATE_URL: 'https://avero.example/api/revalidate',
    REVALIDATE_SECRET: 'revalidate-secret',
    CRON_SECRET: 'cron-secret-0123456789',
    BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_store123_secret',
    TURNSTILE_SECRET_KEY: 'turnstile-secret',
    RESEND_API_KEY: 're_test_key',
    ALERT_EMAIL_FROM: 'AVERO <alerts@avero.example>',
    ALERT_EMAIL_TO: 'staff@avero.example',
    ADMIN_ENQUIRY_URL: 'https://admin.avero.example/enquiries',
};

describe('environment validation', () => {
    it('refuses to boot without the signing key', () => {
        expect(() =>
            validateEnv({ ...complete, JWT_PRIVATE_KEY: undefined }),
        ).toThrow(/JWT_PRIVATE_KEY/);
    });

    it('refuses to boot without the verifying key', () => {
        expect(() =>
            validateEnv({ ...complete, JWT_PUBLIC_KEY: undefined }),
        ).toThrow(/JWT_PUBLIC_KEY/);
    });

    it('Q-OP-08: refuses to boot without DATABASE_URL, or with a blank one', () => {
        expect(() =>
            validateEnv({ ...complete, DATABASE_URL: undefined }),
        ).toThrow(/DATABASE_URL/);
        expect(() => validateEnv({ ...complete, DATABASE_URL: '  ' })).toThrow(
            /DATABASE_URL/,
        );
    });

    it('Q-OP-08: requires TRUSTED_IP_HEADER outside local unless rate limiting is left to the firewall', () => {
        for (const APP_ENV of [AppEnv.STAGING, AppEnv.PRODUCTION]) {
            expect(() =>
                validateEnv({
                    ...complete,
                    ...deployed,
                    APP_ENV,
                    TRUSTED_IP_HEADER: undefined,
                }),
            ).toThrow(/TRUSTED_IP_HEADER/);
        }
        expect(() =>
            validateEnv({
                ...complete,
                ...deployed,
                APP_ENV: AppEnv.PRODUCTION,
                TRUSTED_IP_HEADER: undefined,
                RATE_LIMIT_MODE: RateLimitMode.FIREWALL,
            }),
        ).not.toThrow();
        expect(() =>
            validateEnv({ ...complete, TRUSTED_IP_HEADER: undefined }),
        ).not.toThrow();
    });

    it('treats a blank key as absent rather than as a value', () => {
        expect(() =>
            validateEnv({ ...complete, JWT_PRIVATE_KEY: '   ' }),
        ).toThrow(/JWT_PRIVATE_KEY/);
    });

    it('refuses to boot without APP_ENV, or with a blank one', () => {
        expect(() => validateEnv({ ...complete, APP_ENV: undefined })).toThrow(
            /APP_ENV/,
        );
        expect(() => validateEnv({ ...complete, APP_ENV: ' ' })).toThrow(
            /APP_ENV/,
        );
    });

    it('rejects an APP_ENV outside local, staging and production', () => {
        expect(() =>
            validateEnv({ ...complete, APP_ENV: 'development' }),
        ).toThrow(/APP_ENV/);
    });

    it.each(Object.values(AppEnv))('accepts APP_ENV=%s', (appEnv) => {
        expect(
            validateEnv({ ...complete, ...deployed, APP_ENV: appEnv }).APP_ENV,
        ).toBe(appEnv);
    });

    it('fills the defaults a local run can do without', () => {
        const parsed = validateEnv(complete);

        expect(parsed.PORT).toBe(DEFAULT_PORT);
        expect(parsed.ADMIN_PORT).toBeUndefined();
        expect(parsed.CORS_ORIGINS).toEqual([DEFAULT_CORS_ORIGINS]);
        expect(parsed.NODE_ENV).toBe(NodeEnv.DEVELOPMENT);
        expect(parsed.REDIS_URL).toBeUndefined();
        expect(parsed.THROTTLE_LIMIT).toBe(DEFAULT_THROTTLE_LIMIT);
        expect(parsed.OTEL_SERVICE_NAME).toBe(DEFAULT_SERVICE_NAME);
        expect(parsed.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT).toBeUndefined();
    });

    it('keeps values the environment did supply', () => {
        const parsed = validateEnv({
            ...complete,
            PORT: '8080',
            ADMIN_PORT: '9090',
            CORS_ORIGINS: 'https://avero.example, https://admin.avero.example',
            NODE_ENV: 'production',
            REDIS_URL: 'redis://localhost:6379',
            THROTTLE_LIMIT: '250',
            OTEL_SERVICE_NAME: 'custom-api',
            OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'http://jaeger:4318/v1/traces',
        });

        expect(parsed.PORT).toBe(8080);
        expect(parsed.ADMIN_PORT).toBe(9090);
        expect(parsed.CORS_ORIGINS).toEqual([
            'https://avero.example',
            'https://admin.avero.example',
        ]);
        expect(parsed.NODE_ENV).toBe(NodeEnv.PRODUCTION);
        expect(parsed.REDIS_URL).toBe('redis://localhost:6379');
        expect(parsed.THROTTLE_LIMIT).toBe(250);
        expect(parsed.OTEL_SERVICE_NAME).toBe('custom-api');
        expect(parsed.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT).toBe(
            'http://jaeger:4318/v1/traces',
        );
    });

    it('rejects a CORS origin that is not a URL', () => {
        expect(() =>
            validateEnv({
                ...complete,
                CORS_ORIGINS: 'https://avero.example,not-a-url',
            }),
        ).toThrow(/CORS_ORIGINS/);
    });

    it('rejects ADMIN_PORT equal to PORT', () => {
        expect(() =>
            validateEnv({ ...complete, PORT: '5000', ADMIN_PORT: '5000' }),
        ).toThrow(/ADMIN_PORT/);
    });

    it('rejects a malformed REDIS_URL or OTLP traces endpoint', () => {
        expect(() =>
            validateEnv({ ...complete, REDIS_URL: 'not-a-url' }),
        ).toThrow(/REDIS_URL/);
        expect(() =>
            validateEnv({
                ...complete,
                OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'not-a-url',
            }),
        ).toThrow(/OTEL_EXPORTER_OTLP_TRACES_ENDPOINT/);
    });

    it('defaults the admin session settings', () => {
        const parsed = validateEnv(complete);
        expect(parsed).toMatchObject({
            ACCESS_TOKEN_TTL: DEFAULT_ACCESS_TOKEN_TTL,
            REFRESH_TOKEN_TTL: DEFAULT_REFRESH_TOKEN_TTL,
            SESSION_ABSOLUTE_TTL: DEFAULT_SESSION_ABSOLUTE_TTL,
            BEARER_AUTH_ENABLED: false,
        });
        expect(parsed.COOKIE_DOMAIN).toBeUndefined();
    });

    it('requires COOKIE_DOMAIN outside local', () => {
        expect(() =>
            validateEnv({
                ...complete,
                ...deployed,
                APP_ENV: AppEnv.STAGING,
                COOKIE_DOMAIN: undefined,
            }),
        ).toThrow(/COOKIE_DOMAIN/);
        expect(
            validateEnv({ ...complete, ...deployed, APP_ENV: AppEnv.STAGING })
                .COOKIE_DOMAIN,
        ).toBe('.avero.example');
    });

    it('requires a CRON_SECRET of 16+ characters outside local, optional locally', () => {
        expect(() =>
            validateEnv({
                ...complete,
                ...deployed,
                APP_ENV: AppEnv.STAGING,
                CRON_SECRET: undefined,
            }),
        ).toThrow(/CRON_SECRET/);
        expect(() =>
            validateEnv({ ...complete, CRON_SECRET: 'too-short' }),
        ).toThrow(/CRON_SECRET/);
        expect(validateEnv(complete).CRON_SECRET).toBeUndefined();
    });

    it('requires a Vercel Blob read-write token outside local, optional locally (E-33)', () => {
        expect(() =>
            validateEnv({
                ...complete,
                ...deployed,
                APP_ENV: AppEnv.STAGING,
                BLOB_READ_WRITE_TOKEN: undefined,
            }),
        ).toThrow(/BLOB_READ_WRITE_TOKEN/);
        expect(() =>
            validateEnv({ ...complete, BLOB_READ_WRITE_TOKEN: 'not-a-token' }),
        ).toThrow(/BLOB_READ_WRITE_TOKEN/);
        expect(validateEnv(complete).BLOB_READ_WRITE_TOKEN).toBeUndefined();
    });

    it('refuses bearer auth in production', () => {
        expect(() =>
            validateEnv({
                ...complete,
                ...deployed,
                APP_ENV: AppEnv.PRODUCTION,
                BEARER_AUTH_ENABLED: 'true',
            }),
        ).toThrow(/BEARER_AUTH_ENABLED/);
    });

    it('rejects a refresh TTL longer than the absolute session cap', () => {
        expect(() =>
            validateEnv({
                ...complete,
                REFRESH_TOKEN_TTL: '100',
                SESSION_ABSOLUTE_TTL: '50',
            }),
        ).toThrow(/REFRESH_TOKEN_TTL/);
    });

    it('leaves the journal settings optional locally', () => {
        const parsed = validateEnv(complete);

        expect(parsed.CDN_HOST).toBeUndefined();
        expect(parsed.REVALIDATE_URL).toBeUndefined();
        expect(parsed.REVALIDATE_SECRET).toBeUndefined();
    });

    it.each(['CDN_HOST', 'REVALIDATE_URL'])(
        'requires %s outside local',
        (name) => {
            expect(() =>
                validateEnv({
                    ...complete,
                    ...deployed,
                    APP_ENV: AppEnv.STAGING,
                    [name]: undefined,
                }),
            ).toThrow(new RegExp(name));
        },
    );

    it('requires REVALIDATE_SECRET whenever REVALIDATE_URL is set', () => {
        expect(() =>
            validateEnv({
                ...complete,
                REVALIDATE_URL: 'https://avero.example/api/revalidate',
            }),
        ).toThrow(/REVALIDATE_SECRET/);
    });

    it('rejects a CDN_HOST that is not a host name, or a malformed REVALIDATE_URL', () => {
        expect(() =>
            validateEnv({ ...complete, CDN_HOST: 'https://cdn.avero.example' }),
        ).toThrow(/CDN_HOST/);
        expect(() =>
            validateEnv({ ...complete, REVALIDATE_URL: 'not-a-url' }),
        ).toThrow(/REVALIDATE_URL/);
    });
});
