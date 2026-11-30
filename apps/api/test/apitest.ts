import { generateKeyPairSync, randomUUID } from 'node:crypto';
import type { Writable } from 'node:stream';
import type { INestApplication, Type } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Logger as PinoLogger, PARAMS_PROVIDER_TOKEN } from 'nestjs-pino';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types';
import {
    AdminRole,
    AdminStatus,
    type AdminSession,
    type AdminUser,
} from '../generated/prisma/client.js';
import type { AppModule as AppModuleClass } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/common/database/prisma.service.js';
import { AdminUserRepo } from '../src/common/repos/admin-user.repo.js';
import { AdminSessionRepo } from '../src/common/repos/admin-session.repo.js';
import { MetricsService } from '../src/common/observability/metrics.service.js';
import { ReadinessService } from '../src/common/observability/readiness.service.js';
import { pinoHttpOptions } from '../src/common/observability/logger.options.js';
import { ACCESS_LOG } from '../src/common/enums/observability.js';
import { pinoHttp } from 'pino-http';

export interface TestKeyPair {
    privateKeyB64: string;
    publicKeyB64: string;
}

export const generateTestKeys = (): TestKeyPair => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', {
        modulusLength: 2048,
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });
    return {
        privateKeyB64: Buffer.from(privateKey).toString('base64'),
        publicKeyB64: Buffer.from(publicKey).toString('base64'),
    };
};

const pickFields = (
    admin: AdminUser,
    select?: Record<string, boolean>,
): Record<string, unknown> => {
    if (!select) return { ...admin };
    const result: Record<string, unknown> = {};
    for (const [key, include] of Object.entries(select)) {
        if (include) {
            result[key] = admin[key as keyof AdminUser];
        }
    }
    return result;
};

/** Stands in for AdminUserRepo (`findUnique`, `update`). */
export class InMemoryAdminUserRepo {
    private readonly admins = new Map<string, AdminUser>();

    seed(
        partial: Partial<AdminUser> &
            Pick<AdminUser, 'name' | 'email' | 'passwordHash'>,
    ): AdminUser {
        const now = partial.createdAt ?? new Date();
        const admin: AdminUser = {
            id: partial.id ?? randomUUID(),
            name: partial.name,
            email: partial.email.toLowerCase(),
            passwordHash: partial.passwordHash,
            role: partial.role ?? AdminRole.admin,
            status: partial.status ?? AdminStatus.active,
            lastLoginAt: partial.lastLoginAt ?? null,
            createdAt: now,
            updatedAt: partial.updatedAt ?? now,
        };
        this.admins.set(admin.id, admin);
        return admin;
    }

    findUnique(params: {
        where: { id?: string; email?: string };
        select?: Record<string, boolean>;
    }): Promise<Record<string, unknown> | null> {
        const found = [...this.admins.values()].find(
            (a) =>
                (params.where.id !== undefined && a.id === params.where.id) ||
                (params.where.email !== undefined &&
                    a.email === params.where.email),
        );
        return Promise.resolve(found ? pickFields(found, params.select) : null);
    }

    get(id: string): AdminUser | undefined {
        return this.admins.get(id);
    }

    update(params: {
        where: { id: string };
        data: Partial<AdminUser>;
    }): Promise<AdminUser> {
        const existing = this.admins.get(params.where.id);
        if (!existing) return Promise.reject(new Error('Admin not found'));
        const updated = { ...existing, ...params.data, updatedAt: new Date() };
        this.admins.set(updated.id, updated);
        return Promise.resolve(updated);
    }
}

type SessionWhere = Partial<Record<keyof AdminSession, string | null>>;
type SessionSelect = Partial<
    Record<keyof AdminSession, boolean> & {
        admin: { select: Record<string, boolean> };
    }
>;

const matches = (session: AdminSession, where: SessionWhere): boolean =>
    Object.entries(where).every(
        ([key, value]) => session[key as keyof AdminSession] === value,
    );

/**
 * Stands in for AdminSessionRepo. `transaction` runs `fn` against this same
 * store: e2e covers the HTTP contract, integration covers real transactions.
 */
export class InMemoryAdminSessionRepo {
    private readonly sessions = new Map<string, AdminSession>();

    constructor(private readonly admins: InMemoryAdminUserRepo) {}

    all(): AdminSession[] {
        return [...this.sessions.values()];
    }

    create(params: {
        data: Pick<
            AdminSession,
            'adminId' | 'refreshTokenHash' | 'expiresAt' | 'absoluteExpiresAt'
        > &
            Partial<AdminSession>;
    }): Promise<{ id: string }> {
        const now = new Date();
        const session: AdminSession = {
            id: randomUUID(),
            previousTokenHash: null,
            revokedAt: null,
            userAgent: null,
            ip: null,
            createdAt: now,
            lastUsedAt: now,
            ...params.data,
        };
        this.sessions.set(session.id, session);
        return Promise.resolve({ id: session.id });
    }

    findUnique(params: {
        where: SessionWhere;
        select?: SessionSelect;
    }): Promise<Record<string, unknown> | null> {
        return this.findFirst(params);
    }

    findFirst(params: {
        where: SessionWhere;
        select?: SessionSelect;
    }): Promise<Record<string, unknown> | null> {
        const found = this.all().find((s) => matches(s, params.where));
        return Promise.resolve(found ? this.pick(found, params.select) : null);
    }

    updateMany(params: {
        where: SessionWhere;
        data: Partial<AdminSession>;
    }): Promise<{ count: number }> {
        const hits = this.all().filter((s) => matches(s, params.where));
        for (const session of hits) {
            this.sessions.set(session.id, { ...session, ...params.data });
        }
        return Promise.resolve({ count: hits.length });
    }

    transaction<T>(fn: (repo: this) => Promise<T>): Promise<T> {
        return fn(this);
    }

    private pick(
        session: AdminSession,
        select?: SessionSelect,
    ): Record<string, unknown> {
        if (!select) return { ...session };
        const result: Record<string, unknown> = {};
        for (const [key, include] of Object.entries(select)) {
            if (key === 'admin' && typeof include === 'object') {
                const admin = this.admins.get(session.adminId);
                result.admin = admin ? pickFields(admin, include.select) : null;
            } else if (include) {
                result[key] = session[key as keyof AdminSession];
            }
        }
        return result;
    }
}

export interface TestAppContext {
    app: INestApplication<App>;
    httpServer: App;
    adminRepo?: InMemoryAdminUserRepo;
    sessionRepo?: InMemoryAdminSessionRepo;
    metrics: MetricsService;
    readiness: ReadinessService;
    close: () => Promise<void>;
}

export const bootTestApp = async (options?: {
    inMemory?: boolean;
    /** Test-only controllers mounted beside AppModule, on the real pipeline. */
    controllers?: Type[];
    env?: Record<string, string | undefined>;
    /** Receives the real access log at `info`, as `main.ts` wires it (Q-OB-01). */
    logs?: Writable;
}): Promise<TestAppContext> => {
    const keys = generateTestKeys();
    const defaults: Record<string, string | undefined> = {
        NODE_ENV: 'test',
        APP_ENV: 'local',
        DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/test',
        JWT_PRIVATE_KEY: keys.privateKeyB64,
        JWT_PUBLIC_KEY: keys.publicKeyB64,
        PORT: '5000',
        ADMIN_PORT: '6060',
        CORS_ORIGINS: 'http://localhost:3000',
        THROTTLE_LIMIT: '1000',
        REDIS_URL: undefined,
        OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: undefined,
        COOKIE_DOMAIN: undefined,
        BEARER_AUTH_ENABLED: undefined,
        ...options?.env,
    };

    const previous = new Map<string, string | undefined>();
    for (const [key, value] of Object.entries(defaults)) {
        previous.set(key, process.env[key]);
        if (value === undefined) {
            delete process.env[key];
        } else {
            process.env[key] = value;
        }
    }

    const { AppModule } = jest.requireActual<{
        AppModule: typeof AppModuleClass;
    }>('../src/app.module');
    const builder = Test.createTestingModule({
        imports: [AppModule],
        controllers: options?.controllers ?? [],
    });
    let adminRepo: InMemoryAdminUserRepo | undefined;
    let sessionRepo: InMemoryAdminSessionRepo | undefined;

    if (options?.inMemory) {
        adminRepo = new InMemoryAdminUserRepo();
        sessionRepo = new InMemoryAdminSessionRepo(adminRepo);
        builder
            .overrideProvider(PrismaService)
            .useValue({
                $connect: jest.fn(),
                $disconnect: jest.fn(),
                $queryRaw: jest.fn().mockResolvedValue([1]),
            })
            .overrideProvider(AdminUserRepo)
            .useValue(adminRepo)
            .overrideProvider(AdminSessionRepo)
            .useValue(sessionRepo);
    }

    if (options?.logs) {
        const logOptions = {
            ...pinoHttpOptions(new ConfigService()),
            level: 'info',
        };
        builder
            .overrideProvider(PARAMS_PROVIDER_TOKEN)
            .useValue({
                pinoHttp: [logOptions, options.logs],
                useExisting: true,
            })
            .overrideProvider(ACCESS_LOG)
            .useValue(pinoHttp(logOptions, options.logs));
    }

    const moduleRef = await builder.compile();
    const app = moduleRef.createNestApplication<NestExpressApplication>();
    if (options?.logs) app.useLogger(app.get(PinoLogger));
    configureApp(app);
    await app.init();

    return {
        app,
        httpServer: app.getHttpServer(),
        adminRepo,
        sessionRepo,
        metrics: app.get(MetricsService),
        readiness: app.get(ReadinessService),
        close: async () => {
            await app.close();
            for (const [key, value] of previous.entries()) {
                if (value === undefined) {
                    delete process.env[key];
                } else {
                    process.env[key] = value;
                }
            }
        },
    };
};
