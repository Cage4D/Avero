import { HttpStatus } from '@nestjs/common';
import request, { type Response } from 'supertest';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { NO_STORE } from '../../src/common/enums/cache.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { startSeededPostgres } from './seeded-postgres.js';

const API = `/${API_PREFIX}`;

const expectUnavailable = (res: Response) => {
    expect({ status: res.status, body: res.body as unknown }).toEqual({
        status: HttpStatus.SERVICE_UNAVAILABLE,
        body: {
            error: expect.objectContaining({
                code: ErrorCode.SERVICE_UNAVAILABLE,
            }) as unknown,
        },
    });
    expect(Object.keys((res.body as ErrorEnvelope).error).sort()).toEqual([
        'code',
        'message',
    ]);
    expect(res.headers['cache-control']).toBe(NO_STORE);
};

/** Q-ER-04: data routes, not just /health, answer 503 when Postgres is gone. */
describe('Database outage on data routes (integration, Q-ER-04)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let ctx: TestAppContext;

    beforeAll(async () => {
        let databaseUrl: string;
        ({ container: pgContainer, databaseUrl } = await startSeededPostgres());
        ctx = await bootTestApp({
            inMemory: false,
            env: { DATABASE_URL: databaseUrl },
        });
        // Warm the pool, so the outage hits live connections too.
        await request(ctx.httpServer)
            .get(`${API}/models/gt`)
            .expect(HttpStatus.OK);
        await pgContainer.stop();
    });

    afterAll(async () => {
        await ctx?.close();
    });

    it('a catalogue read (E-02) is 503 SERVICE_UNAVAILABLE with no internals', async () => {
        expectUnavailable(
            await request(ctx.httpServer).get(`${API}/models/gt`),
        );
    });

    it('a build save (E-10) is 503 SERVICE_UNAVAILABLE with no internals', async () => {
        expectUnavailable(
            await request(ctx.httpServer)
                .post(`${API}/builds`)
                .send({
                    trim: 'gt-launch-edition',
                    selected: [
                        'paint-titanium-silver',
                        'wheel-21-carbon',
                        'pkg-performance',
                    ],
                }),
        );
    });
});
