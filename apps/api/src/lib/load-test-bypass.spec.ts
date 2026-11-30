import { AppEnv } from '../common/enums/env.js';
import { LOAD_TEST_BYPASS_HEADER } from '../common/enums/load-test.js';
import { loadTestBypass as fromEnv } from './load-test-bypass.js';

const loadTestBypass = (appEnv: AppEnv, secret?: string) =>
    fromEnv((key) => (key === 'APP_ENV' ? appEnv : secret));

const SECRET = 'k6-staging-bypass-0123456789abcdef';
const header = (value: string | string[]) => ({
    [LOAD_TEST_BYPASS_HEADER]: value,
});

describe('loadTestBypass (Q-PF-02)', () => {
    it('allows only the exact secret in the bypass header', () => {
        const bypass = loadTestBypass(AppEnv.STAGING, SECRET);
        expect(bypass.enabled).toBe(true);
        expect(bypass.allows(header(SECRET))).toBe(true);
        expect(bypass.allows(header([SECRET]))).toBe(true);
        expect(bypass.allows(header(`${SECRET}x`))).toBe(false);
        expect(bypass.allows(header(SECRET.slice(1)))).toBe(false);
        expect(bypass.allows(header(''))).toBe(false);
        expect(bypass.allows({})).toBe(false);
        expect(bypass.allows({ 'x-other': SECRET })).toBe(false);
    });

    it('is off in production even with a secret set', () => {
        const bypass = loadTestBypass(AppEnv.PRODUCTION, SECRET);
        expect(bypass.enabled).toBe(false);
        expect(bypass.allows(header(SECRET))).toBe(false);
    });

    it.each([undefined, ''])('is off without a secret (%p)', (secret) => {
        const bypass = loadTestBypass(AppEnv.STAGING, secret);
        expect(bypass.enabled).toBe(false);
        expect(bypass.allows(header(''))).toBe(false);
    });
});
