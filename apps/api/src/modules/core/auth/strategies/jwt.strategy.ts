import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UsersService } from '../../users/users.service.js';
import type {
    AuthUser,
    JwtPayload,
} from '../../../../common/security/index.js';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AdminStatus } from '../../../../../generated/prisma/enums.js';
import {
    JWT_ALGORITHM,
    publicKeyFrom,
} from '../../../../common/config/jwt-keys.js';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
    constructor(
        configService: ConfigService,
        private readonly usersService: UsersService,
    ) {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            secretOrKey: publicKeyFrom(configService),
            algorithms: [JWT_ALGORITHM],
        });
    }

    async validate(payload: JwtPayload): Promise<AuthUser> {
        const admin = await this.usersService.findById(payload.sub);
        if (!admin || admin.status !== AdminStatus.active) {
            throw new UnauthorizedException();
        }
        return {
            id: admin.id,
            role: admin.role,
            email: admin.email,
            name: admin.name,
        };
    }
}
