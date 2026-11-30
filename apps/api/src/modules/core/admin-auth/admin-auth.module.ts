import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import {
    JWT_ALGORITHM,
    privateKeyFrom,
    publicKeyFrom,
} from '../../../common/config/jwt-keys.js';
import { JWT_AUDIENCE, JWT_ISSUER } from '../../../common/enums/auth.js';
import { AdminAuthController } from './admin-auth.controller.js';
import { AdminAuthService } from './admin-auth.service.js';
import { AdminSessionService } from './admin-session.service.js';
import { AdminCookies } from './admin-cookies.js';
import { JwtStrategy } from './strategies/jwt.strategy.js';

import { ClientIpResolver } from '../../../common/security/client-ip.resolver.js';
@Module({
    imports: [
        PassportModule,
        JwtModule.registerAsync({
            inject: [ConfigService],
            useFactory: (config: ConfigService) => ({
                privateKey: privateKeyFrom(config),
                publicKey: publicKeyFrom(config),
                signOptions: {
                    algorithm: JWT_ALGORITHM,
                    expiresIn: config.getOrThrow<number>('ACCESS_TOKEN_TTL'),
                    issuer: JWT_ISSUER,
                    audience: JWT_AUDIENCE,
                },
                verifyOptions: {
                    algorithms: [JWT_ALGORITHM],
                    issuer: JWT_ISSUER,
                    audience: JWT_AUDIENCE,
                },
            }),
        }),
    ],
    controllers: [AdminAuthController],
    providers: [
        AdminAuthService,
        AdminSessionService,
        AdminCookies,
        JwtStrategy,
        ClientIpResolver,
    ],
})
export class AdminAuthModule {}
