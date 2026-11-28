import { generateKeyPairSync, randomUUID } from 'node:crypto';
import type { INestApplication, Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { App } from 'supertest/types';
import {
    AdminRole,
    AdminStatus,
    type AdminUser,
} from '../generated/prisma/client.js';
import type { AppModule as AppModuleClass } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/common/database/prisma.service.js';
import { AdminUserRepo } from '../src/common/repos/admin-user.repo.js';
import { MetricsService } from '../src/common/observability/metrics.service.js';
import { ReadinessService } from '../src/common/observability/readiness.service.js';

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

/** Stands in for AdminUserRepo, which exposes only `findUnique`. */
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
}

export interface TestAppContext {
    app: INestApplication<App>;
    httpServer: App;
    adminRepo?: InMemoryAdminUserRepo;
    metrics: MetricsService;
    readiness: ReadinessService;
    close: () => Promise<void>;
}

export const bootTestApp = async (options?: {
    inMemory?: boolean;
    /** Test-only controllers mounted beside AppModule, on the real pipeline. */
    controllers?: Type[];
    env?: Record<string, string | undefined>;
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

    if (options?.inMemory) {
        adminRepo = new InMemoryAdminUserRepo();
        builder
            .overrideProvider(PrismaService)
            .useValue({
                $connect: jest.fn(),
                $disconnect: jest.fn(),
                $queryRaw: jest.fn().mockResolvedValue([1]),
            })
            .overrideProvider(AdminUserRepo)
            .useValue(adminRepo);
    }

    const moduleRef = await builder.compile();
    const app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();

    return {
        app,
        httpServer: app.getHttpServer(),
        adminRepo,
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
