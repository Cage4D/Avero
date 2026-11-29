import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { AppException } from '../errors/app.exception.js';
import { ErrorCode } from '../enums/error-codes.js';
import { ORIGIN_FORBIDDEN } from '../enums/auth.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence for admin writes, alongside SameSite=Lax (Phase 4 §1): every
 * unsafe request must carry an `Origin` that exactly matches CORS_ORIGINS.
 */
@Injectable()
export class OriginGuard implements CanActivate {
    private readonly allowed: ReadonlySet<string>;

    constructor(config: ConfigService) {
        this.allowed = new Set(config.getOrThrow<string[]>('CORS_ORIGINS'));
    }

    canActivate(context: ExecutionContext): boolean {
        const req = context.switchToHttp().getRequest<Request>();
        if (SAFE_METHODS.has(req.method)) return true;
        const origin = req.headers.origin;
        if (origin && this.allowed.has(origin)) return true;
        throw new AppException(ErrorCode.FORBIDDEN, ORIGIN_FORBIDDEN);
    }
}
