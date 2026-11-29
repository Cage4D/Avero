import { HttpStatus, RequestMethod, type Type } from '@nestjs/common';
import request from 'supertest';
import {
    GUARDS_METADATA,
    METHOD_METADATA,
    PATH_METADATA,
} from '@nestjs/common/constants';
import { ModulesContainer } from '@nestjs/core';
import {
    CronSecretGuard,
    JwtAuthGuard,
    OriginGuard,
    RolesGuard,
} from '../../src/common/security/index.js';
import { CRON_ROUTE } from '../../src/common/enums/jobs.js';
import { ADMIN_AUTH_ROUTE } from '../../src/common/enums/auth.js';
import { CACHE_CLASS_METADATA } from '../../src/common/enums/cache.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';

interface Route {
    method: string;
    path: string;
    guards: unknown[];
    cacheClass: unknown;
}

const join = (...parts: string[]): string =>
    parts
        .flatMap((part) => part.split('/'))
        .filter(Boolean)
        .join('/');

/** Every route of every controller AppModule mounts, with its effective guards. */
const enumerate = (ctx: TestAppContext): Route[] => {
    const routes: Route[] = [];
    for (const module of ctx.app.get(ModulesContainer).values()) {
        for (const wrapper of module.controllers.values()) {
            const controller = wrapper.metatype as Type | null;
            if (!controller) continue;
            const base = Reflect.getMetadata(
                PATH_METADATA,
                controller,
            ) as string;
            const classGuards =
                (Reflect.getMetadata(
                    GUARDS_METADATA,
                    controller,
                ) as unknown[]) ?? [];
            const proto = controller.prototype as Record<string, unknown>;
            for (const name of Object.getOwnPropertyNames(proto)) {
                const handler = proto[name];
                if (name === 'constructor' || typeof handler !== 'function') {
                    continue;
                }
                const path = Reflect.getMetadata(PATH_METADATA, handler) as
                    string | undefined;
                if (path === undefined) continue;
                const method = Reflect.getMetadata(
                    METHOD_METADATA,
                    handler,
                ) as RequestMethod;
                routes.push({
                    method: RequestMethod[method],
                    path: join(base, path),
                    guards: [
                        ...classGuards,
                        ...((Reflect.getMetadata(GUARDS_METADATA, handler) as
                            unknown[] | undefined) ?? []),
                    ],
                    cacheClass: Reflect.getMetadata(
                        CACHE_CLASS_METADATA,
                        handler,
                    ) as unknown,
                });
            }
        }
    }
    return routes;
};

/** E-12, E-13, E-14 are reachable without a session by design. */
const PUBLIC_ADMIN = ['login', 'refresh', 'logout'].map((p) =>
    join(ADMIN_AUTH_ROUTE, p),
);

/** A well-formed id for every `:param`; guards run before validation anyway. */
const SAMPLE_ID = 'cm4x9k2l40000abcd1234efgh';
const ALLOWED_ORIGIN = 'http://localhost:3000';

/** App boot plus RSA keygen and cost-12 bcrypt hashes; slow on a busy machine. */
const BOOT_TIMEOUT_MS = 30_000;

describe('Route enumeration (e2e)', () => {
    let ctx: TestAppContext;
    let routes: Route[];

    beforeAll(async () => {
        ctx = await bootTestApp({ inMemory: true });
        routes = enumerate(ctx);
    }, BOOT_TIMEOUT_MS);

    afterAll(async () => {
        await ctx?.close();
    });

    it('finds the admin auth and enquiry routes', () => {
        expect(routes.map((r) => `${r.method} ${r.path}`)).toEqual(
            expect.arrayContaining([
                'POST admin/auth/login',
                'POST admin/auth/refresh',
                'POST admin/auth/logout',
                'GET admin/auth/me',
                'POST enquiries',
                'GET admin/enquiries',
                'GET admin/enquiries/:id',
                'PATCH admin/enquiries/:id',
            ]),
        );
    });

    it('Q-AZ-01: every /admin route except login, refresh and logout has the admin guards', () => {
        const guarded = routes.filter(
            (r) =>
                r.path.startsWith('admin/') && !PUBLIC_ADMIN.includes(r.path),
        );
        expect(guarded.length).toBeGreaterThan(0);
        for (const route of guarded) {
            expect({ route: route.path, guards: route.guards }).toEqual({
                route: route.path,
                guards: expect.arrayContaining([
                    JwtAuthGuard,
                    RolesGuard,
                ]) as unknown,
            });
        }
    });

    it('Q-AZ-08: every /admin write carries OriginGuard', () => {
        const writes = routes.filter(
            (r) => r.path.startsWith('admin/') && r.method !== 'GET',
        );
        for (const route of writes) {
            expect({ route: route.path, guards: route.guards }).toEqual({
                route: route.path,
                guards: expect.arrayContaining([OriginGuard]) as unknown,
            });
        }
    });

    it('Q-AZ-02: every guarded /admin route answers 401 UNAUTHORIZED without a session', async () => {
        const guarded = routes.filter(
            (r) =>
                r.path.startsWith('admin/') && !PUBLIC_ADMIN.includes(r.path),
        );
        const failures: string[] = [];
        for (const route of guarded) {
            const path = `/${API_PREFIX}/${route.path.replace(/:[A-Za-z]+/g, SAMPLE_ID)}`;
            const verb = route.method.toLowerCase();
            if (!['get', 'post', 'patch', 'put', 'delete'].includes(verb)) {
                failures.push(`${route.method} ${route.path}: unexpected verb`);
                continue;
            }
            const res = await request(ctx.httpServer)
                [verb as 'get' | 'post' | 'patch' | 'put' | 'delete'](path)
                .set('Origin', ALLOWED_ORIGIN)
                .send({});
            const code = (res.body as Partial<ErrorEnvelope>).error?.code;
            if (
                res.status !== Number(HttpStatus.UNAUTHORIZED) ||
                code !== ErrorCode.UNAUTHORIZED
            ) {
                failures.push(
                    `${route.method} ${route.path}: ${res.status} ${code}`,
                );
            }
        }
        expect(guarded.length).toBeGreaterThan(10);
        expect(failures).toEqual([]);
    });

    it('Q-CA-05: no /admin route declares a cache class, so every admin response is no-store', () => {
        const cached = routes
            .filter((r) => r.path.startsWith('admin/') && r.cacheClass)
            .map((r) => `${r.method} ${r.path}`);
        expect(cached).toEqual([]);
    });

    it('Q-AZ-07: every internal cron route carries CronSecretGuard', () => {
        const cron = routes.filter((r) => r.path.startsWith(`${CRON_ROUTE}/`));
        expect(cron.map((r) => `${r.method} ${r.path}`).sort()).toEqual([
            `GET ${CRON_ROUTE}/enquiry-retention`,
            `GET ${CRON_ROUTE}/publish-articles`,
        ]);
        for (const route of cron) {
            expect(route.guards).toContain(CronSecretGuard);
        }
    });

    it.each([
        'POST auth/register',
        'POST auth/login',
        'GET users/me',
        'GET users',
        'POST users',
        'GET users/:id',
        'PATCH users/:id',
        'DELETE users/:id',
        'GET stats/users/total',
        'GET stats/users/series',
    ])('Q-AZ-10: the retired route %s is absent', (route) => {
        expect(routes.map((r) => `${r.method} ${r.path}`)).not.toContain(route);
    });
});
