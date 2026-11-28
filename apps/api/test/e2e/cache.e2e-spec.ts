import { HttpStatus } from '@nestjs/common';
import request from 'supertest';
import {
    CACHE_CLASSES,
    CacheClassName,
    NO_STORE,
} from '../../src/common/enums/cache.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import {
    CACHE_PROBE_PATH,
    CacheProbeController,
} from './cache-probe.controller.js';

const WEAK_ETAG = /^W\/"[A-Za-z0-9_-]+"$/;

const probe = (route: string) => `/${API_PREFIX}/${CACHE_PROBE_PATH}/${route}`;

describe('HTTP caching (e2e)', () => {
    let ctx: TestAppContext;

    beforeAll(async () => {
        ctx = await bootTestApp({
            inMemory: true,
            controllers: [CacheProbeController],
        });
    });

    afterAll(async () => {
        await ctx?.close();
    });

    describe('Q-CA-01: each class sends its Phase 4 headers', () => {
        it.each<[CacheClassName, boolean]>([
            ['catalogue', true],
            ['manifest', true],
            ['journal', true],
            ['build', false],
        ])('%s', async (cacheClass, hasEtag) => {
            const res = await request(ctx.httpServer)
                .get(probe(cacheClass))
                .expect(HttpStatus.OK);
            expect(res.headers['cache-control']).toBe(
                CACHE_CLASSES[cacheClass],
            );
            if (hasEtag) {
                expect(res.headers.etag).toMatch(WEAK_ETAG);
            }
        });
    });

    describe('Q-CA-02: If-None-Match', () => {
        it.each(['catalogue', 'manifest', 'journal'])(
            '%s answers 304 with no body on a match',
            async (route) => {
                const first = await request(ctx.httpServer)
                    .get(probe(route))
                    .expect(HttpStatus.OK);
                const tag = first.headers.etag;

                const second = await request(ctx.httpServer)
                    .get(probe(route))
                    .set('If-None-Match', tag)
                    .expect(HttpStatus.NOT_MODIFIED);
                expect(second.text).toBe('');
                expect(second.headers.etag).toBe(tag);
                expect(second.headers['cache-control']).toBe(
                    CACHE_CLASSES[route as CacheClassName],
                );
            },
        );

        it('answers 200 with a new tag when the inputs change', async () => {
            const v1 = await request(ctx.httpServer)
                .get(probe('catalogue'))
                .query({ v: 1 })
                .expect(HttpStatus.OK);

            const v2 = await request(ctx.httpServer)
                .get(probe('catalogue'))
                .query({ v: 2 })
                .set('If-None-Match', v1.headers.etag)
                .expect(HttpStatus.OK);
            expect(v2.headers.etag).toMatch(WEAK_ETAG);
            expect(v2.headers.etag).not.toBe(v1.headers.etag);
            expect(v2.body).toMatchObject({ data: { rulesVersion: 2 } });
        });

        it('keeps concurrent requests’ tags apart', async () => {
            const responses = await Promise.all(
                [1, 2, 3, 4, 5].map((v) =>
                    request(ctx.httpServer)
                        .get(probe('catalogue'))
                        .query({ v })
                        .expect(HttpStatus.OK),
                ),
            );
            const tags = responses.map((r) => r.headers.etag);
            expect(new Set(tags).size).toBe(tags.length);

            const again = await request(ctx.httpServer)
                .get(probe('catalogue'))
                .query({ v: 3 })
                .expect(HttpStatus.OK);
            expect(again.headers.etag).toBe(tags[2]);
        });
    });

    describe('Q-CA-05: no-store by default', () => {
        it('GET /health is no-store', async () => {
            const res = await request(ctx.httpServer)
                .get(`/${API_PREFIX}/health`)
                .expect(HttpStatus.OK);
            expect(res.headers['cache-control']).toBe(NO_STORE);
            expect(res.headers.etag).toBeUndefined();
        });

        it('an error from a cached route is no-store', async () => {
            const res = await request(ctx.httpServer)
                .get(probe('missing'))
                .expect(HttpStatus.NOT_FOUND);
            expect(res.headers['cache-control']).toBe(NO_STORE);
            expect(res.headers.etag).toBeUndefined();
        });

        it('an unknown route is no-store', async () => {
            const res = await request(ctx.httpServer)
                .get(`/${API_PREFIX}/no-such-route`)
                .expect(HttpStatus.NOT_FOUND);
            expect(res.headers['cache-control']).toBe(NO_STORE);
        });
    });
});
