import { blockedRateLimitHeaders } from './rate-limit-headers.js';

describe('blockedRateLimitHeaders', () => {
    it('reports the blocking window with nothing remaining', () => {
        expect(
            blockedRateLimitHeaders({ limit: 120, timeToBlockExpire: 42 }),
        ).toEqual({
            'X-RateLimit-Limit': '120',
            'X-RateLimit-Remaining': '0',
            'X-RateLimit-Reset': '42',
        });
    });
});
