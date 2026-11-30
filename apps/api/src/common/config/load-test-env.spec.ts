import { validateEnv } from './env.validation.js';
import { AppEnv } from '../enums/env.js';

const SECRET = 'k6-staging-bypass-0123456789abcdef';

const local = {
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/app',
    JWT_PRIVATE_KEY: 'private',
    JWT_PUBLIC_KEY: 'public',
    APP_ENV: AppEnv.LOCAL,
};

/** Everything production needs, so only the load-test rule decides. */
const production = {
    ...local,
    APP_ENV: AppEnv.PRODUCTION,
    COOKIE_DOMAIN: '.avero.example',
    TRUSTED_IP_HEADER: 'x-real-ip',
    CDN_HOST: 'cdn.avero.example',
    REVALIDATE_URL: 'https://avero.example/api/revalidate',
    REVALIDATE_SECRET: 'revalidate-secret',
    CRON_SECRET: 'cron-secret-0123456789',
    BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_store123_secret',
    TURNSTILE_SECRET_KEY: 'turnstile-secret',
    RESEND_API_KEY: 're_test_key',
    ALERT_EMAIL_FROM: 'alerts@avero.example',
    ALERT_EMAIL_TO: 'staff@avero.example',
    ADMIN_ENQUIRY_URL: 'https://admin.avero.example/enquiries',
};

describe('LOAD_TEST_BYPASS_SECRET (Q-PF-02)', () => {
    it('refuses to boot production with the bypass set', () => {
        expect(validateEnv(production).APP_ENV).toBe(AppEnv.PRODUCTION);
        expect(() =>
            validateEnv({ ...production, LOAD_TEST_BYPASS_SECRET: SECRET }),
        ).toThrow(
            /LOAD_TEST_BYPASS_SECRET must be unset when APP_ENV=production/,
        );
    });

    it('lets production boot when it is blank (blank counts as unset)', () => {
        expect(
            validateEnv({ ...production, LOAD_TEST_BYPASS_SECRET: '  ' })
                .LOAD_TEST_BYPASS_SECRET,
        ).toBeUndefined();
    });

    it.each([AppEnv.STAGING, AppEnv.LOCAL])('accepts it on %s', (appEnv) => {
        const {
            COOKIE_DOMAIN,
            TRUSTED_IP_HEADER,
            CDN_HOST,
            REVALIDATE_URL,
            REVALIDATE_SECRET,
            CRON_SECRET,
            BLOB_READ_WRITE_TOKEN,
        } = production;
        expect(
            validateEnv({
                ...local,
                COOKIE_DOMAIN,
                TRUSTED_IP_HEADER,
                CDN_HOST,
                REVALIDATE_URL,
                REVALIDATE_SECRET,
                CRON_SECRET,
                BLOB_READ_WRITE_TOKEN,
                APP_ENV: appEnv,
                LOAD_TEST_BYPASS_SECRET: SECRET,
            }).LOAD_TEST_BYPASS_SECRET,
        ).toBe(SECRET);
    });

    it('refuses a secret shorter than 32 characters', () => {
        expect(() =>
            validateEnv({ ...local, LOAD_TEST_BYPASS_SECRET: 'too-short' }),
        ).toThrow(/LOAD_TEST_BYPASS_SECRET/);
    });
});
