import { HttpStatus } from '@nestjs/common';
import request from 'supertest';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { PrismaService } from '../../src/common/database/prisma.service.js';
import {
    ACCESS_COOKIE,
    ADMIN_AUTH_ROUTE,
} from '../../src/common/enums/auth.js';
import { TIPTAP_MAX_BYTES } from '../../src/common/enums/journal.js';
import { PasswordUtil } from '../../src/lib/password.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { startSeededPostgres } from './seeded-postgres.js';

const API = `/${API_PREFIX}`;
const ORIGIN = 'http://localhost:3000';
const CDN = 'cdn.avero.example';
const SECRET = 'correct-horse-battery';
const TARGET_BYTES = 150 * 1024;
const PARAGRAPH = 'The GT is drawn in one line from nose to tail. '.repeat(40);

/** A valid TipTap document of roughly `bytes` bytes of JSON. */
const tiptapOf = (bytes: number) => {
    const paragraph = {
        type: 'paragraph',
        content: [{ type: 'text', text: PARAGRAPH }],
    };
    const count = Math.ceil(bytes / JSON.stringify(paragraph).length);
    return {
        type: 'doc',
        content: Array.from({ length: count }, () => paragraph),
    };
};

/** Q-IV-12: a real article above Express's old 100 KB default goes through. */
describe('JSON body limit on a real write (integration, Q-IV-12)', () => {
    let pgContainer: StartedPostgreSqlContainer;
    let ctx: TestAppContext;
    let cookie: string;

    beforeAll(async () => {
        let databaseUrl: string;
        ({ container: pgContainer, databaseUrl } = await startSeededPostgres());
        ctx = await bootTestApp({
            inMemory: false,
            env: { DATABASE_URL: databaseUrl, CDN_HOST: CDN },
        });
        const prisma = ctx.app.get(PrismaService);
        await prisma.adminUser.create({
            data: {
                email: 'editor@example.com',
                name: 'Editor',
                passwordHash: await PasswordUtil.hash(SECRET),
            },
        });
        const res = await request(ctx.httpServer)
            .post(`${API}/${ADMIN_AUTH_ROUTE}/login`)
            .set('Origin', ORIGIN)
            .send({ email: 'editor@example.com', password: SECRET })
            .expect(HttpStatus.OK);
        const lines = res.headers['set-cookie'] as unknown as string[];
        cookie = (
            lines.find((l) => l.startsWith(`${ACCESS_COOKIE}=`)) ?? ''
        ).split(';')[0];
    });

    afterAll(async () => {
        await ctx?.close();
        await pgContainer?.stop();
    });

    it('accepts a 150 KB article body (E-23), which the 100 KB default refused', async () => {
        const body = tiptapOf(TARGET_BYTES);
        const size = Buffer.byteLength(JSON.stringify(body));
        expect(size).toBeGreaterThan(TARGET_BYTES);
        expect(size).toBeLessThan(TIPTAP_MAX_BYTES);

        const res = await request(ctx.httpServer)
            .post(`${API}/admin/articles`)
            .set('Cookie', cookie)
            .set('Origin', ORIGIN)
            .send({
                slug: 'long-read',
                title: 'A long read',
                excerpt: 'Long enough to pass the old default.',
                category: 'engineering',
                coverImageUrl: `https://${CDN}/long-read.jpg`,
                authorName: 'Lena',
                body,
            });
        expect(res.status).toBe(HttpStatus.CREATED);
    });
});
