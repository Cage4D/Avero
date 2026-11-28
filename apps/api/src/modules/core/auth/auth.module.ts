import { JwtModule } from '@nestjs/jwt';
import {
    JWT_ALGORITHM,
    privateKeyFrom,
    publicKeyFrom,
} from '../../../common/config/jwt-keys.js';
import { Module } from '@nestjs/common';
import { AuthService } from './auth.service.js';
import { ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller.js';
import { PassportModule } from '@nestjs/passport';
import { UsersModule } from '../users/users.module.js';
import { JwtStrategy } from './strategies/jwt.strategy.js';

@Module({
    imports: [
        UsersModule,
        PassportModule,
        JwtModule.registerAsync({
            inject: [ConfigService],
            useFactory: (config: ConfigService) => ({
                privateKey: privateKeyFrom(config),
                publicKey: publicKeyFrom(config),
                signOptions: {
                    algorithm: JWT_ALGORITHM,
                    expiresIn: '7d',
                },
                verifyOptions: { algorithms: [JWT_ALGORITHM] },
            }),
        }),
    ],
    providers: [AuthService, JwtStrategy],
    controllers: [AuthController],
    exports: [AuthService],
})
export class AuthModule {}
