import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { AppException } from '../errors/app.exception.js';
import { ErrorCode } from '../enums/error-codes.js';
import { BEARER_PREFIX, CRON_UNAUTHORIZED } from '../enums/jobs.js';
import { secretsEqual } from '../../lib/secret-compare.js';

/**
 * I-06/I-07: Vercel Cron calls with `Authorization: Bearer <CRON_SECRET>`.
 * Compared in constant time. With no secret configured (local only) every
 * call is refused, never let through.
 */
@Injectable()
export class CronSecretGuard implements CanActivate {
    private readonly secret?: string;

    constructor(config: ConfigService) {
        this.secret = config.get<string>('CRON_SECRET');
    }

    canActivate(context: ExecutionContext): boolean {
        const header = context.switchToHttp().getRequest<Request>()
            .headers.authorization;
        if (
            this.secret &&
            header?.startsWith(BEARER_PREFIX) &&
            secretsEqual(header.slice(BEARER_PREFIX.length), this.secret)
        ) {
            return true;
        }
        throw new AppException(ErrorCode.UNAUTHORIZED, CRON_UNAUTHORIZED);
    }
}
