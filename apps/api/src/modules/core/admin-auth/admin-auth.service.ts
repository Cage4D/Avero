import { randomBytes } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AdminStatus } from '../../../../generated/prisma/enums.js';
import { AdminUserRepo } from '../../../common/repos/admin-user.repo.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    INVALID_CREDENTIALS,
    SESSION_EXPIRED,
    UNAUTHORIZED,
} from '../../../common/enums/auth.js';
import type { JwtPayload } from '../../../common/security/index.js';
import { PasswordUtil } from '../../../lib/password.js';
import { LogHasher } from '../../../common/observability/log-hasher.js';
import { maskEmail } from '../../../lib/log-redact.js';
import type { IssuedTokens } from './admin-cookies.js';
import {
    AdminSessionService,
    type SessionMeta,
} from './admin-session.service.js';
import {
    AdminLoginDto,
    adminProfileSelect,
    type AdminProfile,
    type AdminSessionResponse,
} from './dto/index.js';

export type IssuedSession = AdminSessionResponse & IssuedTokens;

const invalidCredentials = () =>
    new AppException(ErrorCode.INVALID_CREDENTIALS, INVALID_CREDENTIALS);
const sessionExpired = () =>
    new AppException(ErrorCode.SESSION_EXPIRED, SESSION_EXPIRED);

/** S-18: E-12 login, E-14 refresh, E-13 logout, E-15 me. */
@Injectable()
export class AdminAuthService {
    private readonly logger = new Logger(AdminAuthService.name);
    /**
     * A hash at the real cost, so unknown emails pay the same bcrypt time
     * (Q-SE-02). Started at construction but not awaited, so it never slows
     * app boot; login awaits it.
     */
    private readonly dummyHash: Promise<string>;

    constructor(
        private readonly jwt: JwtService,
        private readonly admins: AdminUserRepo,
        private readonly sessions: AdminSessionService,
        private readonly logHasher: LogHasher,
    ) {
        this.dummyHash = PasswordUtil.hash(randomBytes(32).toString('hex'));
    }

    async login(dto: AdminLoginDto, meta: SessionMeta): Promise<IssuedSession> {
        const email = dto.email.toLowerCase();
        const found = await this.admins.findUnique({
            where: { email },
            select: { ...adminProfileSelect, passwordHash: true, status: true },
        });
        // Exactly one bcrypt compare on every path: unknown, wrong and
        // disabled are indistinguishable by body and by timing.
        const valid = await PasswordUtil.compare(
            dto.password,
            found?.passwordHash ?? (await this.dummyHash),
        );
        if (!found || !valid || found.status !== AdminStatus.active) {
            this.logger.warn(`Admin sign-in failed ${this.who(email, meta)}`);
            throw invalidCredentials();
        }
        const admin: AdminProfile = {
            id: found.id,
            email: found.email,
            name: found.name,
            role: found.role,
        };
        const session = await this.sessions.open(admin.id, meta);
        await this.admins.update({
            where: { id: admin.id },
            data: { lastLoginAt: new Date() },
        });
        this.logger.log(`Admin sign-in ${this.who(email, meta)}`);
        return {
            admin,
            accessToken: this.sign(admin, session.sessionId),
            refreshToken: session.refreshToken,
            refreshExpiresAt: session.refreshExpiresAt,
        };
    }

    async refresh(token: string | undefined): Promise<IssuedSession> {
        const rotated = token ? await this.sessions.rotate(token) : null;
        if (!rotated) throw sessionExpired();
        return {
            admin: rotated.admin,
            accessToken: this.sign(rotated.admin, rotated.sessionId),
            refreshToken: rotated.refreshToken,
            refreshExpiresAt: rotated.refreshExpiresAt,
        };
    }

    async logout(token: string | undefined): Promise<void> {
        if (token) await this.sessions.revoke(token);
    }

    async me(adminId: string): Promise<AdminSessionResponse> {
        const admin = await this.admins.findUnique({
            where: { id: adminId },
            select: adminProfileSelect,
        });
        if (!admin) {
            throw new AppException(ErrorCode.UNAUTHORIZED, UNAUTHORIZED);
        }
        return { admin };
    }

    private sign(admin: AdminProfile, sessionId: string): string {
        const payload: JwtPayload = {
            sub: admin.id,
            role: admin.role,
            sid: sessionId,
        };
        return this.jwt.sign(payload);
    }

    private who(email: string, meta: SessionMeta): string {
        return `${maskEmail(email)} ip=${this.logHasher.ip(meta.ip)}`;
    }
}
