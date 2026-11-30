import { recordSpans } from '../../../../test/fixtures/spans.js';
import { AlertSpan } from '../../../common/enums/observability.js';
import type { ConfigService } from '@nestjs/config';
import { AdminRole, AdminStatus } from '../../../../generated/prisma/enums.js';
import type { AdminSessionRepo } from '../../../common/repos/admin-session.repo.js';
import { hashRefreshToken } from '../../../lib/session-token.js';
import { AdminSessionService } from './admin-session.service.js';

const NOW = new Date('2026-11-28T12:00:00.000Z');
const DAY_MS = 86_400_000;
const REFRESH_TTL_S = 7 * 86_400;
const ABSOLUTE_TTL_S = 30 * 86_400;

const admin = {
    id: 'admin-1',
    email: 'admin@avero.local',
    name: 'Admin',
    role: AdminRole.admin,
};

const liveSession = (overrides: Record<string, unknown> = {}) => ({
    id: 'session-1',
    revokedAt: null,
    expiresAt: new Date(NOW.getTime() + DAY_MS),
    absoluteExpiresAt: new Date(NOW.getTime() + 20 * DAY_MS),
    admin: { ...admin, status: AdminStatus.active },
    ...overrides,
});

const setup = (
    found: unknown,
    {
        previous = null,
        swapped = 1,
    }: { previous?: unknown; swapped?: number } = {},
) => {
    const repo = {
        create: jest.fn().mockResolvedValue({ id: 'session-new' }),
        findUnique: jest.fn().mockResolvedValue(found),
        findFirst: jest.fn().mockResolvedValue(previous),
        updateMany: jest
            .fn()
            .mockResolvedValueOnce({ count: swapped })
            .mockResolvedValue({ count: 1 }),
    };
    const sessions = {
        ...repo,
        transaction: jest.fn((fn: (r: typeof repo) => unknown) => fn(repo)),
    } as unknown as AdminSessionRepo;
    const config = {
        getOrThrow: (key: string) =>
            key === 'REFRESH_TOKEN_TTL' ? REFRESH_TTL_S : ABSOLUTE_TTL_S,
    } as unknown as ConfigService;
    return { service: new AdminSessionService(config, sessions), repo };
};

describe('AdminSessionService', () => {
    beforeEach(() => {
        jest.useFakeTimers({
            now: NOW,
            doNotFake: ['nextTick', 'setImmediate'],
        });
    });
    afterEach(() => jest.useRealTimers());

    it('opens a session storing only the token hash, with both expiries', async () => {
        const { service, repo } = setup(null);

        const opened = await service.open('admin-1', { ip: '203.0.113.7' });

        const { data } = (
            repo.create.mock.calls[0] as [{ data: Record<string, unknown> }]
        )[0];
        expect(data.refreshTokenHash).toBe(
            hashRefreshToken(opened.refreshToken),
        );
        expect(data).not.toHaveProperty('refreshToken');
        expect(data.expiresAt).toEqual(
            new Date(NOW.getTime() + REFRESH_TTL_S * 1000),
        );
        expect(data.absoluteExpiresAt).toEqual(
            new Date(NOW.getTime() + ABSOLUTE_TTL_S * 1000),
        );
        expect(opened.sessionId).toBe('session-new');
    });

    it('rotates: stores the old hash as previous and issues a new token', async () => {
        const { service, repo } = setup(liveSession());

        const rotated = await service.rotate('old-token');

        expect(rotated?.admin).toEqual(admin);
        expect(rotated?.refreshToken).not.toBe('old-token');
        expect(repo.updateMany).toHaveBeenCalledWith({
            where: {
                id: 'session-1',
                refreshTokenHash: hashRefreshToken('old-token'),
            },
            data: expect.objectContaining({
                previousTokenHash: hashRefreshToken('old-token'),
                refreshTokenHash: hashRefreshToken(rotated?.refreshToken ?? ''),
            }) as unknown,
        });
    });

    it('never extends a session past its absolute cap', async () => {
        const cap = new Date(NOW.getTime() + 2 * DAY_MS);
        const { service } = setup(liveSession({ absoluteExpiresAt: cap }));

        const rotated = await service.rotate('old-token');

        expect(rotated?.refreshExpiresAt).toEqual(cap);
    });

    it('treats a previous token as reuse and revokes every session of the admin', async () => {
        const { service, repo } = setup(null, {
            previous: { adminId: 'admin-1' },
        });

        await expect(service.rotate('stolen-token')).resolves.toBeNull();
        expect(repo.updateMany).toHaveBeenCalledWith({
            where: { adminId: 'admin-1', revokedAt: null },
            data: { revokedAt: NOW },
        });
    });

    it('records the refresh-reuse alert span (I-13)', async () => {
        const recorder = recordSpans();
        const { service } = setup(null, { previous: { adminId: 'admin-1' } });

        await service.rotate('stolen-token');

        expect(recorder.spans().map((s) => s.name)).toEqual([
            AlertSpan.REFRESH_TOKEN_REUSE,
        ]);
        await recorder.stop();
    });

    it('treats losing a concurrent rotation as reuse', async () => {
        const { service, repo } = setup(liveSession(), { swapped: 0 });

        await expect(service.rotate('old-token')).resolves.toBeNull();
        expect(repo.updateMany).toHaveBeenLastCalledWith({
            where: { adminId: 'admin-1', revokedAt: null },
            data: { revokedAt: NOW },
        });
    });

    it.each([
        ['an unknown token', null],
        ['a revoked session', liveSession({ revokedAt: NOW })],
        ['an expired session', liveSession({ expiresAt: NOW })],
        ['a session past its cap', liveSession({ absoluteExpiresAt: NOW })],
        [
            'a disabled admin',
            liveSession({ admin: { ...admin, status: AdminStatus.disabled } }),
        ],
    ])('rejects %s without rotating', async (_label, found) => {
        const { service, repo } = setup(found);

        await expect(service.rotate('token')).resolves.toBeNull();
        expect(repo.updateMany).not.toHaveBeenCalled();
    });

    it('revokes the session a token belongs to', async () => {
        const { service, repo } = setup(null);

        await service.revoke('token');

        expect(repo.updateMany).toHaveBeenCalledWith({
            where: {
                refreshTokenHash: hashRefreshToken('token'),
                revokedAt: null,
            },
            data: { revokedAt: NOW },
        });
    });
});
