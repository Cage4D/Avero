import { HttpStatus } from '@nestjs/common';
import { put, type PutBlobResult } from '@vercel/blob';
import sharp from 'sharp';
import request, { type Response } from 'supertest';
import {
    ACCESS_COOKIE,
    ADMIN_AUTH_ROUTE,
} from '../../src/common/enums/auth.js';
import { ErrorCode } from '../../src/common/enums/error-codes.js';
import { IMAGE_MAX_BYTES } from '../../src/common/enums/media.js';
import type { ErrorEnvelope } from '../../src/common/errors/app.exception.js';
import { PasswordUtil } from '../../src/lib/password.js';
import { API_PREFIX } from '../../src/openapi.js';
import { bootTestApp, type TestAppContext } from '../apitest.js';
import { SECRETS, imageWithMetadata } from '../fixtures/images.js';

// Only the network call to Vercel Blob is replaced.
jest.mock('@vercel/blob', () => ({
    ...jest.requireActual<object>('@vercel/blob'),
    put: jest.fn(),
}));
const putBlob = jest.mocked(put);

const UPLOAD = `/${API_PREFIX}/admin/media/images`;
const ORIGIN = 'http://localhost:3000';
const SECRET = 'correct-horse-battery';
const BOOT_TIMEOUT_MS = 30_000;
const BLOB_HOST = 'https://store123.public.blob.vercel-storage.com';

const errorOf = (res: Response) => (res.body as ErrorEnvelope).error;
const stored = () => putBlob.mock.calls.at(-1);

describe('E-26 journal image upload (e2e)', () => {
    let ctx: TestAppContext;
    let access: string;

    const upload = (
        bytes: Buffer,
        name: string,
        contentType: string,
        { purpose = 'cover', origin = ORIGIN } = {},
    ) =>
        request(ctx.httpServer)
            .post(UPLOAD)
            .set('Cookie', `${ACCESS_COOKIE}=${access}`)
            .set('Origin', origin)
            .field('purpose', purpose)
            .attach('file', bytes, { filename: name, contentType });

    beforeAll(async () => {
        ctx = await bootTestApp({
            inMemory: true,
            env: { BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_store123_secret' },
        });
        ctx.adminRepo!.seed({
            name: 'Editor',
            email: 'editor@example.com',
            passwordHash: await PasswordUtil.hash(SECRET),
        });
        const res = await request(ctx.httpServer)
            .post(`/${API_PREFIX}/${ADMIN_AUTH_ROUTE}/login`)
            .set('Origin', ORIGIN)
            .send({ email: 'editor@example.com', password: SECRET })
            .expect(HttpStatus.OK);
        const line = (res.headers['set-cookie'] as unknown as string[]).find(
            (c) => c.startsWith(`${ACCESS_COOKIE}=`),
        );
        access = (line ?? '').slice(ACCESS_COOKIE.length + 1).split(';')[0];
    }, BOOT_TIMEOUT_MS);
    afterAll(() => ctx.close());
    beforeEach(() =>
        putBlob.mockImplementation((pathname) =>
            Promise.resolve({
                url: `${BLOB_HOST}/${pathname}`,
            } as PutBlobResult),
        ),
    );
    afterEach(() => putBlob.mockReset());

    it('without a session is 401', async () => {
        const res = await request(ctx.httpServer).post(UPLOAD);
        expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
    });

    it('from a foreign Origin is 403', async () => {
        const png = await imageWithMetadata('png');
        const res = await upload(png, 'a.png', 'image/png', {
            origin: 'https://evil.example',
        });
        expect(res.status).toBe(HttpStatus.FORBIDDEN);
    });

    it('Q-PV-07: a JPEG with GPS is stored with no metadata; 201 { url, width, height }', async () => {
        const res = await upload(
            await imageWithMetadata('jpeg'),
            'IMG_0042.jpg',
            'image/jpeg',
        );
        expect(res.status).toBe(HttpStatus.CREATED);
        const data = (res.body as { data: object }).data;
        expect(data).toEqual({
            url: expect.stringMatching(
                /^https:\/\/store123\.public\.blob\.vercel-storage\.com\/journal\/\d{4}\/\d{2}\/[0-9a-f]{32}\/original\.jpg$/,
            ) as unknown,
            width: 48,
            height: 64,
        });
        const body = stored()![1];
        expect(Buffer.isBuffer(body)).toBe(true);
        const meta = await sharp(body as Buffer).metadata();
        expect([meta.exif, meta.xmp, meta.icc]).toEqual([
            undefined,
            undefined,
            undefined,
        ]);
        expect((body as Buffer).includes(SECRETS.exif)).toBe(false);
    });

    it('Q-IV-10: a PNG renamed .jpg and sent as image/jpeg is stored as PNG', async () => {
        const res = await upload(
            await imageWithMetadata('png'),
            'photo.jpg',
            'image/jpeg',
        );
        expect(res.status).toBe(HttpStatus.CREATED);
        expect(stored()![0]).toMatch(/\/original\.png$/);
        expect(stored()![2]).toMatchObject({ contentType: 'image/png' });
    });

    it('Q-IV-10: a text file renamed .jpg is 415 UNSUPPORTED_MEDIA', async () => {
        const res = await upload(
            Buffer.from('<?php echo 1; ?>'),
            'shell.jpg',
            'image/jpeg',
        );
        expect(res.status).toBe(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        expect(errorOf(res).code).toBe(ErrorCode.UNSUPPORTED_MEDIA);
        expect(putBlob).not.toHaveBeenCalled();
    });

    it('Q-IV-12: 4 MB + 1 byte is 413 PAYLOAD_TOO_LARGE, not stored', async () => {
        const big = Buffer.alloc(IMAGE_MAX_BYTES + 1, 0);
        big.set([0xff, 0xd8, 0xff], 0);
        const res = await upload(big, 'big.jpg', 'image/jpeg');
        expect(res.status).toBe(HttpStatus.PAYLOAD_TOO_LARGE);
        expect(errorOf(res).code).toBe(ErrorCode.PAYLOAD_TOO_LARGE);
        expect(putBlob).not.toHaveBeenCalled();
    });

    it.each([['an unknown purpose', { purpose: 'banner' }]])(
        '%s is 400 VALIDATION_FAILED',
        async (_, options) => {
            const res = await upload(
                await imageWithMetadata('png'),
                'a.png',
                'image/png',
                options,
            );
            expect(res.status).toBe(HttpStatus.BAD_REQUEST);
            expect(errorOf(res).code).toBe(ErrorCode.VALIDATION_FAILED);
        },
    );

    it('no file is 400 VALIDATION_FAILED', async () => {
        const res = await request(ctx.httpServer)
            .post(UPLOAD)
            .set('Cookie', `${ACCESS_COOKIE}=${access}`)
            .set('Origin', ORIGIN)
            .field('purpose', 'cover');
        expect(res.status).toBe(HttpStatus.BAD_REQUEST);
        expect(errorOf(res).code).toBe(ErrorCode.VALIDATION_FAILED);
    });

    it('storage down is 503 SERVICE_UNAVAILABLE', async () => {
        putBlob.mockRejectedValue(new Error('blob down'));
        const res = await upload(
            await imageWithMetadata('webp'),
            'a.webp',
            'image/webp',
        );
        expect(res.status).toBe(HttpStatus.SERVICE_UNAVAILABLE);
        expect(errorOf(res).code).toBe(ErrorCode.SERVICE_UNAVAILABLE);
    });
});
