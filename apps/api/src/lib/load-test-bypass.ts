import { createHash, timingSafeEqual } from 'node:crypto';
import { AppEnv } from '../common/enums/env.js';
import { LOAD_TEST_BYPASS_HEADER } from '../common/enums/load-test.js';

type Headers = Readonly<Record<string, string | string[] | undefined>>;

/** Checks one request's headers; `enabled` says whether any request can pass. */
export interface LoadTestBypass {
    enabled: boolean;
    allows: (headers: Headers) => boolean;
}

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * Q-PF-02: requests carrying the secret header skip the app limiter. Never in
 * production, whatever the environment says (the env schema also refuses it
 * there). Compared in constant time.
 */
export const loadTestBypass = (
    read: (key: 'APP_ENV' | 'LOAD_TEST_BYPASS_SECRET') => string | undefined,
): LoadTestBypass => {
    const secret = read('LOAD_TEST_BYPASS_SECRET');
    if (!secret || read('APP_ENV') === AppEnv.PRODUCTION) {
        return { enabled: false, allows: () => false };
    }
    const expected = digest(secret);
    return {
        enabled: true,
        allows: (headers) => {
            const raw = headers[LOAD_TEST_BYPASS_HEADER];
            const value = Array.isArray(raw) ? raw[0] : raw;
            return !!value && timingSafeEqual(digest(value), expected);
        },
    };
};
