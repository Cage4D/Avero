import {
    accessLevel,
    accessMessage,
    clientIp,
    durationOf,
    routeOf,
} from './request-log.js';

describe('request log fields (I-13)', () => {
    it('reads the matched route pattern, never the URL', () => {
        expect(
            routeOf({
                url: '/api/v1/models/gt?x=1',
                route: { path: '/api/v1/models/:code' },
            }),
        ).toBe('/api/v1/models/:code');
    });

    it.each([
        [{ url: '/nope' }],
        [{ route: undefined }],
        [{ route: { path: 7 } }],
        [{ route: 'x' }],
        [{ route: { path: '/api/v1{/*splat}' } }],
        [{ route: { path: '{/*path}' } }],
    ])('is null when no route matched: %j', (req) => {
        expect(routeOf(req)).toBeNull();
    });

    it('uses the trusted header the rate limiter counts, else the socket', () => {
        const headers = {
            'x-real-ip': '203.0.113.7',
            'x-forwarded-for': '198.51.100.1',
        };
        expect(clientIp(headers, '10.0.0.1', 'x-real-ip')).toBe('203.0.113.7');
        expect(clientIp(headers, '10.0.0.1', undefined)).toBe('10.0.0.1');
        expect(clientIp({}, '10.0.0.1', 'x-real-ip')).toBe('10.0.0.1');
        expect(clientIp({}, undefined, undefined)).toBeUndefined();
    });

    it('rounds the response time and tolerates its absence', () => {
        expect(durationOf({ responseTime: 12.6 })).toBe(13);
        expect(durationOf({})).toBeNull();
        expect(durationOf(null)).toBeNull();
        expect(durationOf({ responseTime: '5' })).toBeNull();
    });

    it.each([
        [200, false, 'info', 'request served'],
        [404, false, 'warn', 'request failed'],
        [503, false, 'error', 'request failed'],
        [200, true, 'error', 'request served'],
    ] as const)(
        'status %d (failed=%s) logs at %s with "%s"',
        (status, failed, level, message) => {
            expect(accessLevel(status, failed)).toBe(level);
            expect(accessMessage(status)).toBe(message);
        },
    );
});
