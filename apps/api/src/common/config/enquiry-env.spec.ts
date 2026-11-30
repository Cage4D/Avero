import { validateEnv } from './env.validation.js';
import { AppEnv } from '../enums/env.js';

const local = {
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/app',
    JWT_PRIVATE_KEY: 'private',
    JWT_PUBLIC_KEY: 'public',
    APP_ENV: AppEnv.LOCAL,
};

const alert = {
    RESEND_API_KEY: 're_test_key',
    ALERT_EMAIL_FROM: 'AVERO <alerts@avero.example>',
    ALERT_EMAIL_TO: 'staff@avero.example, owner@avero.example',
    ADMIN_ENQUIRY_URL: 'https://admin.avero.example/enquiries',
};

/** Everything else staging and production need, so only the enquiry rules decide. */
const deployed = {
    COOKIE_DOMAIN: '.avero.example',
    TRUSTED_IP_HEADER: 'x-real-ip',
    CDN_HOST: 'cdn.avero.example',
    REVALIDATE_URL: 'https://avero.example/api/revalidate',
    REVALIDATE_SECRET: 'revalidate-secret',
    CRON_SECRET: 'cron-secret-0123456789',
    BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_store123_secret',
};

const production = {
    ...local,
    ...deployed,
    APP_ENV: AppEnv.PRODUCTION,
    TURNSTILE_SECRET_KEY: 'turnstile-secret',
    ...alert,
};

describe('enquiry env: Turnstile (I-10, OD-04) and staff alert (I-11, OD-03)', () => {
    it('leaves both off locally when nothing is set, and blank counts as unset', () => {
        const parsed = validateEnv({
            ...local,
            TURNSTILE_SECRET_KEY: '  ',
            RESEND_API_KEY: '',
        });
        expect(parsed.TURNSTILE_SECRET_KEY).toBeUndefined();
        expect(parsed.RESEND_API_KEY).toBeUndefined();
    });

    it('parses the recipient list into addresses', () => {
        expect(validateEnv({ ...local, ...alert }).ALERT_EMAIL_TO).toEqual([
            'staff@avero.example',
            'owner@avero.example',
        ]);
    });

    it.each(Object.keys(alert))(
        'refuses a half-configured alert: %s missing',
        (key) => {
            expect(() =>
                validateEnv({ ...local, ...alert, [key]: undefined }),
            ).toThrow(new RegExp(`${key} is required when any staff-alert`));
        },
    );

    it.each([
        ['ALERT_EMAIL_FROM', 'not an address'],
        ['ALERT_EMAIL_TO', 'staff@avero.example, nope'],
        ['ALERT_EMAIL_TO', ' , '],
        ['ADMIN_ENQUIRY_URL', 'not-a-url'],
    ])('rejects a malformed %s', (key, value) => {
        expect(() => validateEnv({ ...local, ...alert, [key]: value })).toThrow(
            new RegExp(key),
        );
    });

    it('accepts more than one recipient up to 50, and refuses 51', () => {
        const list = (n: number) =>
            Array.from({ length: n }, (_, i) => `s${i}@avero.example`).join(
                ',',
            );
        expect(
            validateEnv({ ...local, ...alert, ALERT_EMAIL_TO: list(50) })
                .ALERT_EMAIL_TO,
        ).toHaveLength(50);
        expect(() =>
            validateEnv({ ...local, ...alert, ALERT_EMAIL_TO: list(51) }),
        ).toThrow(/ALERT_EMAIL_TO/);
    });

    it('boots production with both features configured', () => {
        expect(validateEnv(production).TURNSTILE_SECRET_KEY).toBe(
            'turnstile-secret',
        );
    });

    it('requires TURNSTILE_SECRET_KEY in production', () => {
        expect(() =>
            validateEnv({ ...production, TURNSTILE_SECRET_KEY: undefined }),
        ).toThrow(/TURNSTILE_SECRET_KEY is required when APP_ENV=production/);
    });

    it.each(Object.keys(alert))('requires %s in production', (key) => {
        expect(() => validateEnv({ ...production, [key]: undefined })).toThrow(
            new RegExp(`${key} is required when APP_ENV=production`),
        );
    });

    it('lets staging run with both features off', () => {
        expect(
            validateEnv({ ...local, ...deployed, APP_ENV: AppEnv.STAGING })
                .RESEND_API_KEY,
        ).toBeUndefined();
    });

    it('requires an https admin link outside local, allows http locally', () => {
        const http = {
            ...alert,
            ADMIN_ENQUIRY_URL: 'http://localhost:3000/admin/enquiries',
        };
        expect(() =>
            validateEnv({
                ...local,
                ...deployed,
                APP_ENV: AppEnv.STAGING,
                ...http,
            }),
        ).toThrow(/ADMIN_ENQUIRY_URL must be https/);
        expect(validateEnv({ ...local, ...http }).ADMIN_ENQUIRY_URL).toBe(
            http.ADMIN_ENQUIRY_URL,
        );
    });
});
