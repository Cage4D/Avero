import { HttpStatus } from '@nestjs/common';
import request from 'supertest';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import { NO_STORE } from '../../src/common/enums/cache.js';
import { JSON_BODY_LIMIT_BYTES } from '../../src/common/enums/http.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import {
    BODY_LIMIT_PROBE_PATH,
    BodyLimitProbeController,
} from './body-limit-probe.controller.js';

const PROBE = `/${API_PREFIX}/${BODY_LIMIT_PROBE_PATH}`;
const BOOT_TIMEOUT_MS = 30_000;
/** `{"padding":""}` around the padding. */
const WRAPPER_BYTES = JSON.stringify({ padding: '' }).length;

const bodyOf = (totalBytes: number) =>
    JSON.stringify({ padding: 'a'.repeat(totalBytes - WRAPPER_BYTES) });

describe('JSON body limit (e2e, Q-IV-12)', () => {
    let ctx: TestAppContext;

    beforeAll(async () => {
        ctx = await bootTestApp({
            inMemory: true,
            controllers: [BodyLimitProbeController],
        });
    }, BOOT_TIMEOUT_MS);
    afterAll(() => ctx.close());

    const post = (body: string) =>
        request(ctx.httpServer)
            .post(PROBE)
            .set('Content-Type', 'application/json')
            .send(body);

    it('accepts a body just under 1 MB, well above the old 100 KB default', async () => {
        const res = await post(bodyOf(JSON_BODY_LIMIT_BYTES - 1));
        expect(res.status).toBe(HttpStatus.OK);
    });

    it('answers a body just over 1 MB with 413 PAYLOAD_TOO_LARGE in the envelope', async () => {
        const res = await post(bodyOf(JSON_BODY_LIMIT_BYTES + 1));
        expect(res.status).toBe(HttpStatus.PAYLOAD_TOO_LARGE);
        expect((res.body as ErrorEnvelope).error).toMatchObject({
            code: ErrorCode.PAYLOAD_TOO_LARGE,
        });
        expect(Object.keys(res.body as object)).toEqual(['error']);
        expect(res.headers['cache-control']).toBe(NO_STORE);
        expect(res.headers['x-request-id']).toBeDefined();
    });

    it('answers malformed JSON with 400 VALIDATION_FAILED in the envelope, not a 500', async () => {
        const res = await post('{"padding": ');
        expect(res.status).toBe(HttpStatus.BAD_REQUEST);
        expect((res.body as ErrorEnvelope).error).toMatchObject({
            code: ErrorCode.VALIDATION_FAILED,
        });
    });
});
