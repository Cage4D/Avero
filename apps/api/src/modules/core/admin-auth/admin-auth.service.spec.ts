import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import { AdminRole, AdminStatus } from '../../../../generated/prisma/enums.js';
import type { AdminUserRepo } from '../../../common/repos/admin-user.repo.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { PasswordUtil } from '../../../lib/password.js';
import { LogHasher } from '../../../common/observability/log-hasher.js';
import { AdminAuthService } from './admin-auth.service.js';
import type { AdminSessionService } from './admin-session.service.js';

const SECRET = 'correct-horse-battery';
const profile = {
    id: 'admin-1',
    email: 'admin@avero.local',
    name: 'Admin',
    role: AdminRole.admin,
};
const opened = {
    sessionId: 'session-1',
    refreshToken: 'refresh-token',
    refreshExpiresAt: new Date('2026-12-05T00:00:00.000Z'),
};

let passwordHash: string;

beforeAll(async () => {
    passwordHash = await PasswordUtil.hash(SECRET);
});

const setup = (found: unknown) => {
    const admins = {
        findUnique: jest.fn().mockResolvedValue(found),
        update: jest.fn().mockResolvedValue({}),
    };
    const sessions = {
        open: jest.fn().mockResolvedValue(opened),
        rotate: jest.fn(),
        revoke: jest.fn(),
    };
    const jwt = { sign: jest.fn().mockReturnValue('access-token') };
    const service = new AdminAuthService(
        jwt as unknown as JwtService,
        admins as unknown as AdminUserRepo,
        sessions as unknown as AdminSessionService,
        new LogHasher({
            getOrThrow: () => 'log-secret',
        } as unknown as ConfigService),
    );
    return { service, admins, sessions, jwt };
};

const failure = (promise: Promise<unknown>) =>
    promise.then(
        () => undefined,
        (e: unknown) => e,
    );

describe('AdminAuthService', () => {
    afterEach(() => jest.restoreAllMocks());

    it('logs in: opens a session, records lastLoginAt and signs sub, role, sid', async () => {
        const { service, admins, sessions, jwt } = setup({
            ...profile,
            passwordHash,
            status: AdminStatus.active,
        });

        const issued = await service.login(
            { email: 'Admin@AVERO.local', password: SECRET },
            { ip: '203.0.113.7' },
        );

        expect(admins.findUnique).toHaveBeenCalledWith(
            expect.objectContaining({ where: { email: 'admin@avero.local' } }),
        );
        expect(issued).toEqual({
            admin: profile,
            accessToken: 'access-token',
            refreshToken: opened.refreshToken,
            refreshExpiresAt: opened.refreshExpiresAt,
        });
        expect(sessions.open).toHaveBeenCalledWith('admin-1', {
            ip: '203.0.113.7',
        });
        expect(admins.update).toHaveBeenCalledWith({
            where: { id: 'admin-1' },
            data: { lastLoginAt: expect.any(Date) as unknown },
        });
        expect(jwt.sign).toHaveBeenCalledWith({
            sub: 'admin-1',
            role: AdminRole.admin,
            sid: 'session-1',
        });
    });

    it.each([
        ['an unknown email', null, SECRET],
        [
            'a wrong password',
            { ...profile, status: AdminStatus.active },
            'wrong-password',
        ],
        [
            'a disabled admin',
            { ...profile, status: AdminStatus.disabled },
            SECRET,
        ],
    ])(
        'rejects %s with INVALID_CREDENTIALS after exactly one bcrypt compare',
        async (_label, found, password) => {
            const row = found ? { ...found, passwordHash } : null;
            const { service, sessions } = setup(row);
            const compare = jest.spyOn(PasswordUtil, 'compare');

            const error = await failure(
                service.login({ email: profile.email, password }, {}),
            );

            expect(error).toBeInstanceOf(AppException);
            expect(error).toMatchObject({
                code: ErrorCode.INVALID_CREDENTIALS,
            });
            expect(compare).toHaveBeenCalledTimes(1);
            expect(sessions.open).not.toHaveBeenCalled();
        },
    );

    it('compares an unknown email against a real bcrypt dummy hash', async () => {
        const { service } = setup(null);
        const compare = jest.spyOn(PasswordUtil, 'compare');

        await failure(service.login({ email: 'x@y.z', password: SECRET }, {}));

        const [, hash] = compare.mock.calls[0];
        expect(hash).toMatch(/^\$2[aby]\$12\$/);
    });

    it('refresh without a cookie or with a dead session is SESSION_EXPIRED', async () => {
        const { service, sessions } = setup(null);
        sessions.rotate.mockResolvedValue(null);

        for (const token of [undefined, 'dead-token']) {
            await expect(
                failure(service.refresh(token)),
            ).resolves.toMatchObject({ code: ErrorCode.SESSION_EXPIRED });
        }
        expect(sessions.rotate).toHaveBeenCalledTimes(1);
    });

    it('logout without a cookie does nothing', async () => {
        const { service, sessions } = setup(null);
        await service.logout(undefined);
        expect(sessions.revoke).not.toHaveBeenCalled();
    });

    it('me returns UNAUTHORIZED when the admin no longer exists', async () => {
        const { service } = setup(null);
        await expect(failure(service.me('gone'))).resolves.toMatchObject({
            code: ErrorCode.UNAUTHORIZED,
        });
    });
});
