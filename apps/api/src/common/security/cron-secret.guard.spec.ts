import { HttpStatus, type ExecutionContext } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { AppException } from '../errors/app.exception.js';
import { ErrorCode } from '../enums/error-codes.js';
import { CronSecretGuard } from './cron-secret.guard.js';

const SECRET = 'cron-secret-0123456789';

const canActivate = (secret: string | undefined, authorization?: string) => {
    const config = { get: () => secret } as unknown as ConfigService;
    const context = {
        switchToHttp: () => ({
            getRequest: () => ({ headers: { authorization } }),
        }),
    } as unknown as ExecutionContext;
    return () => new CronSecretGuard(config).canActivate(context);
};

describe('CronSecretGuard (Q-AZ-07)', () => {
    it('lets the configured bearer secret through', () => {
        expect(canActivate(SECRET, `Bearer ${SECRET}`)()).toBe(true);
    });

    it.each([
        ['no header', SECRET, undefined],
        ['another scheme', SECRET, `Basic ${SECRET}`],
        ['a lower-case scheme', SECRET, `bearer ${SECRET}`],
        ['a wrong secret', SECRET, 'Bearer cron-secret-0123456780'],
        ['a prefix of the secret', SECRET, 'Bearer cron-secret'],
        ['an empty secret', SECRET, 'Bearer '],
        ['no secret configured', undefined, 'Bearer '],
        ['no secret configured, any token', undefined, `Bearer ${SECRET}`],
    ])('refuses %s with 401 UNAUTHORIZED', (_, secret, header) => {
        let error: unknown;
        try {
            canActivate(secret, header)();
        } catch (e) {
            error = e;
        }
        expect(error).toBeInstanceOf(AppException);
        expect(error).toMatchObject({ code: ErrorCode.UNAUTHORIZED });
        expect((error as AppException).getStatus()).toBe(
            HttpStatus.UNAUTHORIZED,
        );
    });
});
