import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AdminStatus } from '../../../../generated/prisma/enums.js';
import {
    AdminSessionRepo,
    type AdminSessionQueries,
} from '../../../common/repos/admin-session.repo.js';
import {
    createRefreshToken,
    hashRefreshToken,
} from '../../../lib/session-token.js';
import { AlertSpan } from '../../../common/enums/observability.js';
import { recordAlertSpan } from '../../../common/observability/span-errors.js';
import { adminProfileSelect, type AdminProfile } from './dto/index.js';

const SECONDS_TO_MS = 1000;

export interface SessionMeta {
    ip?: string;
    userAgent?: string;
}

export interface OpenedSession {
    sessionId: string;
    refreshToken: string;
    refreshExpiresAt: Date;
}

export type RotatedSession = OpenedSession & { admin: AdminProfile };

/** S-18 session lifecycle over AdminSession (D-15): open, rotate, revoke. */
@Injectable()
export class AdminSessionService {
    private readonly logger = new Logger(AdminSessionService.name);
    private readonly refreshTtlMs: number;
    private readonly absoluteTtlMs: number;

    constructor(
        config: ConfigService,
        private readonly sessions: AdminSessionRepo,
    ) {
        this.refreshTtlMs =
            config.getOrThrow<number>('REFRESH_TOKEN_TTL') * SECONDS_TO_MS;
        this.absoluteTtlMs =
            config.getOrThrow<number>('SESSION_ABSOLUTE_TTL') * SECONDS_TO_MS;
    }

    async open(adminId: string, meta: SessionMeta): Promise<OpenedSession> {
        const now = Date.now();
        const refreshToken = createRefreshToken();
        const refreshExpiresAt = new Date(now + this.refreshTtlMs);
        const session = await this.sessions.create({
            data: {
                adminId,
                refreshTokenHash: hashRefreshToken(refreshToken),
                expiresAt: refreshExpiresAt,
                absoluteExpiresAt: new Date(now + this.absoluteTtlMs),
                ip: meta.ip,
                userAgent: meta.userAgent,
            },
            select: { id: true },
        });
        return { sessionId: session.id, refreshToken, refreshExpiresAt };
    }

    /**
     * Rotates the session behind `token`, or returns null when it is unknown,
     * revoked, expired, past the absolute cap, or its admin is disabled. A
     * token matching a session's previous hash is reuse: every session of
     * that admin is revoked (F-10).
     */
    async rotate(token: string): Promise<RotatedSession | null> {
        const hash = hashRefreshToken(token);
        const refreshToken = createRefreshToken();
        // Decide inside the transaction and return; throwing would roll back
        // the reuse revocation.
        const result = await this.sessions.transaction((repo) =>
            this.rotateIn(repo, hash, hashRefreshToken(refreshToken)),
        );
        if (result === 'invalid') return null;
        if ('reusedBy' in result) {
            this.logger.warn(
                `Refresh token reuse: revoked every session of admin ${result.reusedBy}`,
            );
            recordAlertSpan(AlertSpan.REFRESH_TOKEN_REUSE);
            return null;
        }
        return { ...result, refreshToken };
    }

    /** Revokes the session the token belongs to, if any (E-13). */
    async revoke(token: string): Promise<void> {
        await this.sessions.updateMany({
            where: {
                refreshTokenHash: hashRefreshToken(token),
                revokedAt: null,
            },
            data: { revokedAt: new Date() },
        });
    }

    private async rotateIn(
        repo: AdminSessionQueries,
        hash: string,
        nextHash: string,
    ): Promise<
        Omit<RotatedSession, 'refreshToken'> | { reusedBy: string } | 'invalid'
    > {
        const now = new Date();
        const session = await repo.findUnique({
            where: { refreshTokenHash: hash },
            select: {
                id: true,
                revokedAt: true,
                expiresAt: true,
                absoluteExpiresAt: true,
                admin: { select: { ...adminProfileSelect, status: true } },
            },
        });
        if (!session) {
            const reused = await repo.findFirst({
                where: { previousTokenHash: hash },
                select: { adminId: true },
            });
            if (!reused) return 'invalid';
            await this.revokeAll(repo, reused.adminId, now);
            return { reusedBy: reused.adminId };
        }
        const { status, ...admin } = session.admin;
        if (
            session.revokedAt ||
            session.expiresAt <= now ||
            session.absoluteExpiresAt <= now ||
            status !== AdminStatus.active
        ) {
            return 'invalid';
        }
        const refreshExpiresAt = new Date(
            Math.min(
                now.getTime() + this.refreshTtlMs,
                session.absoluteExpiresAt.getTime(),
            ),
        );
        // Compare-and-swap: if a concurrent refresh rotated first, this token
        // is now the previous one, which is reuse.
        const { count } = await repo.updateMany({
            where: { id: session.id, refreshTokenHash: hash },
            data: {
                previousTokenHash: hash,
                refreshTokenHash: nextHash,
                expiresAt: refreshExpiresAt,
                lastUsedAt: now,
            },
        });
        if (count !== 1) {
            await this.revokeAll(repo, admin.id, now);
            return { reusedBy: admin.id };
        }
        return { admin, sessionId: session.id, refreshExpiresAt };
    }

    private async revokeAll(
        repo: AdminSessionQueries,
        adminId: string,
        now: Date,
    ): Promise<void> {
        await repo.updateMany({
            where: { adminId, revokedAt: null },
            data: { revokedAt: now },
        });
    }
}
