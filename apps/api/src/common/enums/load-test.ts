/**
 * Q-PF-02 load-test bypass (owner decision 2026-11-29): a secret header that
 * skips the app rate limiter on staging so k6 can hold 50 rps per endpoint
 * from one runner. Never honoured when APP_ENV=production.
 */
export const LOAD_TEST_BYPASS_HEADER = 'x-load-test-bypass';
export const LOAD_TEST_BYPASS_MIN_LENGTH = 32;
