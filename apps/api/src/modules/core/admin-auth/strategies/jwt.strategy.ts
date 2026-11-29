import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import type { Request } from 'express';
import {
    ExtractJwt,
    Strategy,
    type JwtFromRequestFunction,
} from 'passport-jwt';
import {
    JWT_ALGORITHM,
    publicKeyFrom,
} from '../../../../common/config/jwt-keys.js';
import {
    ACCESS_COOKIE,
    JWT_AUDIENCE,
    JWT_ISSUER,
} from '../../../../common/enums/auth.js';
import {
    readCookie,
    type AuthUser,
    type JwtPayload,
} from '../../../../common/security/index.js';

const fromAccessCookie: JwtFromRequestFunction<Request> = (req) =>
    readCookie(req, ACCESS_COOKIE) ?? null;

/**
 * Verifies the RS256 access token from the `avero_admin_at` cookie (I-02).
 * The Bearer header is read only when BEARER_AUTH_ENABLED (tooling); the
 * query string never is. Claims alone identify the admin (S-18).
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
    constructor(config: ConfigService) {
        const extractors = config.getOrThrow<boolean>('BEARER_AUTH_ENABLED')
            ? [fromAccessCookie, ExtractJwt.fromAuthHeaderAsBearerToken()]
            : [fromAccessCookie];
        super({
            jwtFromRequest: ExtractJwt.fromExtractors(extractors),
            ignoreExpiration: false,
            secretOrKey: publicKeyFrom(config),
            algorithms: [JWT_ALGORITHM],
            issuer: JWT_ISSUER,
            audience: JWT_AUDIENCE,
        });
    }

    validate(payload: JwtPayload): AuthUser {
        return { id: payload.sub, role: payload.role, sessionId: payload.sid };
    }
}
