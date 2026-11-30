import type { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { ClientIpResolver } from './client-ip.resolver.js';

const config = (header?: string) =>
    ({ get: () => header }) as unknown as ConfigService;

const request = (headers: Record<string, string>, remoteAddress = '10.0.0.9') =>
    ({ headers, socket: { remoteAddress } }) as unknown as Request;

describe('ClientIpResolver (S-19 source: I-10 remoteip, I-13 logs, admin sessions)', () => {
    it('uses the trusted header, whatever its configured case', () => {
        const resolver = new ClientIpResolver(config('X-Real-IP'));
        expect(resolver.resolve(request({ 'x-real-ip': '203.0.113.7' }))).toBe(
            '203.0.113.7',
        );
    });

    it('falls back to the socket when the header is missing', () => {
        const resolver = new ClientIpResolver(config('x-real-ip'));
        expect(resolver.resolve(request({}))).toBe('10.0.0.9');
    });

    it('ignores a spoofable header when none is trusted', () => {
        const resolver = new ClientIpResolver(config(undefined));
        expect(
            resolver.resolve(request({ 'x-forwarded-for': '6.6.6.6' })),
        ).toBe('10.0.0.9');
    });
});
