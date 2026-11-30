import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { HttpStatus } from '@nestjs/common';
import request from 'supertest';
import { ADMIN_AUTH_ROUTE } from '../../src/common/enums/auth.js';
import { ENQUIRIES_ROUTE } from '../../src/common/enums/enquiries.js';
import { REQUEST_ID_HEADER_LOWER } from '../../src/common/enums/observability.js';
import { hashIp, logHashKey } from '../../src/lib/log-redact.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import {
    ERROR_PROBE_PATH,
    ErrorProbeController,
} from './error-probe.controller.js';

type Line = Record<string, unknown>;

const PROBE = `/${API_PREFIX}/${ERROR_PROBE_PATH}`;
const ORIGIN = 'http://localhost:3000';
const CLIENT_IP = '203.0.113.7';
const EMAIL = 'editor@example.com';
const PASSWORD = 'not-the-password-1';
const TOKEN = 'secret-bearer-token';
const ACCESS_KEYS = [
    'durationMs',
    'ipHash',
    'level',
    'method',
    'msg',
    'requestId',
    'route',
    'status',
    'time',
];
/** Just over the 1 MB JSON limit (Q-IV-12). */
const OVER_LIMIT = 1024 * 1024 + 1;
const WAIT_MS = 1_000;
const POLL_MS = 10;
const BOOT_TIMEOUT_MS = 30_000;

/**
 * Q-OB-01 / Q-OB-02 / Q-PV-04 on the real pino-http options, written to an
 * in-memory stream. Each request carries its own id and the test waits for
 * that id's line, so nothing depends on line order or timing.
 */
describe('Request logs (I-13)', () => {
    let ctx: TestAppContext;
    const raw: string[] = [];
    const logs = new Writable({
        write(chunk: Buffer, _encoding, done) {
            raw.push(...chunk.toString().split('\n').filter(Boolean));
            done();
        },
    });
    const parsed = (): Line[] => raw.map((l) => JSON.parse(l) as Line);
    const accessLines = (id: string) =>
        parsed().filter((l) => l.requestId === id && 'status' in l);

    /** Waits for the request's access line, then one more tick for strays. */
    const accessOf = async (id: string): Promise<Line[]> => {
        const until = Date.now() + WAIT_MS;
        while (accessLines(id).length === 0 && Date.now() < until) {
            await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        }
        await new Promise((resolve) => setImmediate(resolve));
        return accessLines(id);
    };
    const rawOf = (id: string) => raw.filter((l) => l.includes(id)).join('\n');

    beforeAll(async () => {
        ctx = await bootTestApp({
            inMemory: true,
            controllers: [ErrorProbeController],
            env: {
                TRUSTED_IP_HEADER: 'x-real-ip',
                TURNSTILE_SECRET_KEY: undefined,
            },
            logs,
        });
    }, BOOT_TIMEOUT_MS);
    afterAll(() => ctx.close());

    const get = (path: string, id = randomUUID()) =>
        request(ctx.httpServer)
            .get(path)
            .set(REQUEST_ID_HEADER_LOWER, id)
            .set('x-real-ip', CLIENT_IP)
            .set('x-forwarded-for', '198.51.100.99');

    it('200: one info line with exactly the I-13 fields and the route pattern, not the URL', async () => {
        const id = randomUUID();
        const itemId = randomUUID();
        const res = await get(`${PROBE}/items/${itemId}?q=private`, id);
        expect(res.status).toBe(HttpStatus.OK);

        const [line, ...extra] = await accessOf(id);
        expect(extra).toEqual([]);
        expect(Object.keys(line).sort()).toEqual(ACCESS_KEYS);
        expect(line).toMatchObject({
            level: 'info',
            requestId: id,
            method: 'GET',
            route: `${PROBE}/items/:id`,
            status: 200,
            msg: 'request served',
        });
        expect(line.time).toEqual(
            expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
        );
        expect(typeof line.durationMs).toBe('number');
        expect(rawOf(id)).not.toContain(itemId);
        expect(rawOf(id)).not.toContain('private');
    });

    it('ipHash is the keyed hash of the trusted header IP, not a spoofable header', async () => {
        const id = randomUUID();
        await get(`${PROBE}/items/${randomUUID()}`, id);
        const [line] = await accessOf(id);
        const key = logHashKey(process.env.JWT_PRIVATE_KEY ?? '');
        expect(line.ipHash).toBe(hashIp(CLIENT_IP, key));
        expect(rawOf(id)).not.toContain(CLIENT_IP);
        expect(rawOf(id)).not.toContain('198.51.100.99');
    });

    it('4xx: a failed login logs a warn line without the body, the email, the token or the cookie', async () => {
        const id = randomUUID();
        const res = await request(ctx.httpServer)
            .post(`/${API_PREFIX}/${ADMIN_AUTH_ROUTE}/login`)
            .set(REQUEST_ID_HEADER_LOWER, id)
            .set('Origin', ORIGIN)
            .set('Authorization', `Bearer ${TOKEN}`)
            .set('Cookie', `session=${TOKEN}`)
            .send({ email: EMAIL, password: PASSWORD });
        expect(res.status).toBe(HttpStatus.UNAUTHORIZED);

        const [line, ...extra] = await accessOf(id);
        expect(extra).toEqual([]);
        expect(Object.keys(line).sort()).toEqual(ACCESS_KEYS);
        expect(line).toMatchObject({
            level: 'warn',
            method: 'POST',
            route: `/${API_PREFIX}/${ADMIN_AUTH_ROUTE}/login`,
            status: 401,
            msg: 'request failed',
        });
        const text = rawOf(id);
        for (const secret of [EMAIL, PASSWORD, TOKEN, 'authorization']) {
            expect(text.toLowerCase()).not.toContain(secret.toLowerCase());
        }
        expect(text).not.toContain('"cookie"');
    });

    it('5xx: one error line; the filter’s own line carries the same requestId', async () => {
        const id = randomUUID();
        const res = await get(`${PROBE}/boom`, id);
        expect(res.status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);

        const [line, ...extra] = await accessOf(id);
        expect(extra).toEqual([]);
        expect(Object.keys(line).sort()).toEqual(ACCESS_KEYS);
        expect(line).toMatchObject({
            level: 'error',
            route: `${PROBE}/boom`,
            status: 500,
        });
        const others = parsed().filter(
            (l) => l.requestId === id && !('status' in l),
        );
        expect(others.length).toBeGreaterThan(0);
    });

    it('a body over the limit still gets its request id and one access line', async () => {
        const id = randomUUID();
        const res = await request(ctx.httpServer)
            .post(`/${API_PREFIX}/${ADMIN_AUTH_ROUTE}/login`)
            .set(REQUEST_ID_HEADER_LOWER, id)
            .set('Origin', ORIGIN)
            .set('Content-Type', 'application/json')
            .send(
                JSON.stringify({
                    email: EMAIL,
                    padding: 'a'.repeat(OVER_LIMIT),
                }),
            );
        expect(res.status).toBe(HttpStatus.PAYLOAD_TOO_LARGE);

        const [line, ...extra] = await accessOf(id);
        expect(extra).toEqual([]);
        expect(line).toMatchObject({ status: 413, level: 'warn', route: null });
        expect(rawOf(id)).not.toContain(EMAIL);
        expect(res.headers[REQUEST_ID_HEADER_LOWER]).toBe(id);
    });

    it('an unmatched request logs route null, never the raw URL', async () => {
        const id = randomUUID();
        const res = await get(`/${API_PREFIX}/nowhere/abc123?token=xyz`, id);
        expect(res.status).toBe(HttpStatus.NOT_FOUND);

        const [line] = await accessOf(id);
        expect(line).toMatchObject({ route: null, status: 404, level: 'warn' });
        expect(rawOf(id)).not.toContain('abc123');
        expect(rawOf(id)).not.toContain('xyz');
    });

    it.each([
        [
            'a failed admin sign-in',
            `/${API_PREFIX}/${ADMIN_AUTH_ROUTE}/login`,
            { email: EMAIL, password: PASSWORD },
            'Admin sign-in failed',
        ],
        [
            'an enquiry caught by the honeypot',
            `/${API_PREFIX}/${ENQUIRIES_ROUTE}`,
            {
                type: 'general',
                name: 'Ana Silva',
                email: 'ana@example.com',
                message: 'Hello',
                consent: true,
                website: 'http://spam.example',
            },
            'Honeypot',
        ],
    ])(
        'one client IP: %s logs the same ipHash as its access line',
        async (_label, path, body, marker) => {
            const id = randomUUID();
            await request(ctx.httpServer)
                .post(path)
                .set(REQUEST_ID_HEADER_LOWER, id)
                .set('Origin', ORIGIN)
                .set('x-real-ip', CLIENT_IP)
                .send(body);
            const [access] = await accessOf(id);
            const service = parsed().find(
                (l) =>
                    l.requestId === id &&
                    typeof l.msg === 'string' &&
                    l.msg.includes(marker),
            );
            expect(String(service?.msg)).toContain(
                `ip=${String(access.ipHash)}`,
            );
            expect(access.ipHash).toBe(
                hashIp(
                    CLIENT_IP,
                    logHashKey(process.env.JWT_PRIVATE_KEY ?? ''),
                ),
            );
        },
    );

    it('Q-OB-02: a generated request id is the one in the header and in the line', async () => {
        const res = await request(ctx.httpServer).get(
            `${PROBE}/items/${randomUUID()}`,
        );
        const header = res.headers[REQUEST_ID_HEADER_LOWER];
        expect(typeof header).toBe('string');
        const lines = await accessOf(String(header));
        expect(lines).toHaveLength(1);
    });
});
