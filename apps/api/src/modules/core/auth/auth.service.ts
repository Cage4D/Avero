import { JwtService } from '@nestjs/jwt';
import { Injectable } from '@nestjs/common';
import { AdminStatus } from '../../../../generated/prisma/enums.js';
import { PasswordUtil } from '../../../lib/password.js';
import type { AuthUser, JwtPayload } from '../../../common/security/index.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { INVALID_CREDENTIALS } from '../../../common/enums/auth.js';
import { UsersService } from '../users/users.service.js';
import { AuthResponseDto, LoginDto } from './dto/index.js';

const invalidCredentials = () =>
    new AppException(ErrorCode.INVALID_CREDENTIALS, INVALID_CREDENTIALS);

@Injectable()
export class AuthService {
    constructor(
        private readonly jwtService: JwtService,
        private readonly usersService: UsersService,
    ) {}

    async login(dto: LoginDto): Promise<AuthResponseDto> {
        const user = await this.authenticate(dto.email, dto.password);
        return { user, accessToken: this.generateToken(user) };
    }

    private generateToken(user: AuthUser): string {
        const payload: JwtPayload = {
            sub: user.id,
            email: user.email,
            role: user.role,
        };
        return this.jwtService.sign(payload);
    }

    /** Unknown email, wrong password and disabled admin all fail the same way. */
    private async authenticate(
        email: string,
        password: string,
    ): Promise<AuthUser> {
        const admin = await this.usersService.findByEmail(email);
        if (!admin) throw invalidCredentials();

        const passwordValid = await PasswordUtil.compare(
            password,
            admin.passwordHash,
        );
        if (!passwordValid || admin.status !== AdminStatus.active) {
            throw invalidCredentials();
        }

        return {
            id: admin.id,
            name: admin.name,
            email: admin.email,
            role: admin.role,
        };
    }
}
