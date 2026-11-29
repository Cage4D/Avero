import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Response } from 'express';
import { API_PREFIX } from '../../../openapi.js';
import { AppEnv } from '../../../common/enums/env.js';
import {
    ACCESS_COOKIE,
    ADMIN_AUTH_ROUTE,
    REFRESH_COOKIE,
} from '../../../common/enums/auth.js';

const SECONDS_TO_MS = 1000;

export interface IssuedTokens {
    accessToken: string;
    refreshToken: string;
    refreshExpiresAt: Date;
}

/** Sets and clears the two admin session cookies with the I-02 attributes. */
@Injectable()
export class AdminCookies {
    private readonly base: CookieOptions;
    private readonly accessMaxAgeMs: number;
    private readonly refreshPath = `/${API_PREFIX}/${ADMIN_AUTH_ROUTE}`;

    constructor(config: ConfigService) {
        // Local development runs on plain http without a shared parent domain.
        this.base = {
            httpOnly: true,
            sameSite: 'lax',
            secure: config.getOrThrow<AppEnv>('APP_ENV') !== AppEnv.LOCAL,
            domain: config.get<string>('COOKIE_DOMAIN'),
        };
        this.accessMaxAgeMs =
            config.getOrThrow<number>('ACCESS_TOKEN_TTL') * SECONDS_TO_MS;
    }

    set(res: Response, tokens: IssuedTokens): void {
        res.cookie(ACCESS_COOKIE, tokens.accessToken, {
            ...this.base,
            path: '/',
            maxAge: this.accessMaxAgeMs,
        });
        res.cookie(REFRESH_COOKIE, tokens.refreshToken, {
            ...this.base,
            path: this.refreshPath,
            // Whole seconds, rounded up: Max-Age matches the session expiry.
            maxAge:
                Math.ceil(
                    (tokens.refreshExpiresAt.getTime() - Date.now()) /
                        SECONDS_TO_MS,
                ) * SECONDS_TO_MS,
        });
    }

    clear(res: Response): void {
        res.clearCookie(ACCESS_COOKIE, { ...this.base, path: '/' });
        res.clearCookie(REFRESH_COOKIE, {
            ...this.base,
            path: this.refreshPath,
        });
    }
}
