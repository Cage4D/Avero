import type { ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { AppException } from '../errors/app.exception.js';
import { ErrorCode } from '../enums/error-codes.js';
import { OriginGuard } from './origin.guard.js';

const ALLOWED = 'https://avero.example';

const guard = new OriginGuard({
    getOrThrow: () => [ALLOWED, 'http://localhost:3000'],
} as unknown as ConfigService);

const context = (method: string, origin?: string) =>
    ({
        switchToHttp: () => ({
            getRequest: () => ({ method, headers: origin ? { origin } : {} }),
        }),
    }) as unknown as ExecutionContext;

describe('OriginGuard', () => {
    it.each(['GET', 'HEAD', 'OPTIONS'])('lets a safe %s through', (method) => {
        expect(guard.canActivate(context(method))).toBe(true);
    });

    it('allows a write from an exact allowed origin', () => {
        expect(guard.canActivate(context('POST', ALLOWED))).toBe(true);
    });

    it.each([
        ['a foreign origin', 'https://evil.example'],
        ['a lookalike subdomain', 'https://avero.example.evil.example'],
        ['a trailing slash', `${ALLOWED}/`],
        ['no origin', undefined],
    ])('rejects a write with %s as FORBIDDEN', (_label, origin) => {
        let error: unknown;
        try {
            guard.canActivate(context('POST', origin));
        } catch (e) {
            error = e;
        }
        expect(error).toBeInstanceOf(AppException);
        expect(error).toMatchObject({ code: ErrorCode.FORBIDDEN });
    });
});
