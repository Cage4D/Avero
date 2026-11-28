import { ZodError } from 'zod';
import { parseSeedEnv } from './seed-env.js';
import {
    DEFAULT_SEED_ADMIN_EMAIL,
    DEFAULT_SEED_ADMIN_PASSWORD,
    SEED_DEFAULT_CREDENTIALS_REFUSED,
    SEED_DEMO_REFUSED,
} from '../enums/seed.js';

const custom = {
    SEED_ADMIN_EMAIL: 'Ops@Avero.example',
    SEED_ADMIN_PASSWORD: 'a-long-unique-secret',
};

describe('parseSeedEnv', () => {
    it('falls back to the local defaults outside production', () => {
        expect(parseSeedEnv({ APP_ENV: 'local' })).toEqual({
            appEnv: 'local',
            adminEmail: DEFAULT_SEED_ADMIN_EMAIL,
            adminPassword: DEFAULT_SEED_ADMIN_PASSWORD,
            demo: false,
        });
    });

    it('reads SEED_DEMO as a boolean string', () => {
        expect(parseSeedEnv({ APP_ENV: 'local', SEED_DEMO: 'true' }).demo).toBe(
            true,
        );
        expect(
            parseSeedEnv({ APP_ENV: 'local', SEED_DEMO: 'false' }).demo,
        ).toBe(false);
    });

    it('refuses SEED_DEMO in production', () => {
        expect(() =>
            parseSeedEnv({
                APP_ENV: 'production',
                ...custom,
                SEED_DEMO: 'true',
            }),
        ).toThrow(SEED_DEMO_REFUSED);
    });

    it('treats blank values as absent', () => {
        expect(
            parseSeedEnv({
                APP_ENV: 'staging',
                SEED_ADMIN_EMAIL: ' ',
                SEED_ADMIN_PASSWORD: '',
            }).adminEmail,
        ).toBe(DEFAULT_SEED_ADMIN_EMAIL);
    });

    it('lower-cases a provided email', () => {
        expect(
            parseSeedEnv({ APP_ENV: 'production', ...custom }).adminEmail,
        ).toBe('ops@avero.example');
    });

    it.each([
        ['missing credentials', {}],
        [
            'the default email',
            { ...custom, SEED_ADMIN_EMAIL: DEFAULT_SEED_ADMIN_EMAIL },
        ],
        [
            'the default password',
            { ...custom, SEED_ADMIN_PASSWORD: DEFAULT_SEED_ADMIN_PASSWORD },
        ],
    ])('refuses %s in production (Q-OP-07)', (_label, env) => {
        expect(() => parseSeedEnv({ APP_ENV: 'production', ...env })).toThrow(
            SEED_DEFAULT_CREDENTIALS_REFUSED,
        );
    });

    it.each([
        ['an invalid email', { SEED_ADMIN_EMAIL: 'not-an-email' }],
        ['a short password', { SEED_ADMIN_PASSWORD: 'short' }],
        ['an unknown APP_ENV', { APP_ENV: 'prod' }],
        ['a non-boolean SEED_DEMO', { SEED_DEMO: 'maybe' }],
    ])('rejects %s', (_label, env) => {
        expect(() => parseSeedEnv({ APP_ENV: 'local', ...env })).toThrow(
            ZodError,
        );
    });
});
