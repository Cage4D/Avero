import type { ConfigService } from '@nestjs/config';
import { ARTICLES } from '../../../../prisma/journal.seed.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { ArticleContentPolicy } from './article-content.policy.js';

const CDN = 'cdn.avero.example';
const COVER = `https://${CDN}/journal/cover.jpg`;
const EMPTY_DOC = { type: 'doc', content: [] };

const withHost = (cdnHost: string | undefined) =>
    new ArticleContentPolicy({
        get: () => cdnHost,
    } as unknown as ConfigService);
const policy = () => withHost(CDN);

const fieldsOf = (fn: () => unknown) => {
    try {
        fn();
    } catch (error) {
        expect(error).toBeInstanceOf(AppException);
        const app = error as AppException;
        expect(app.code).toBe(ErrorCode.VALIDATION_FAILED);
        return app.details?.fields;
    }
    throw new Error('expected VALIDATION_FAILED');
};

describe('ArticleContentPolicy', () => {
    it.each(ARTICLES.map((article) => [article.slug, article.body]))(
        'accepts the seeded article %s unchanged (BR-27 compatibility)',
        (_, body) => {
            expect(
                policy().checkCreate({ body, coverImageUrl: COVER }),
            ).toEqual(body);
        },
    );

    it('returns the cleaned body, dropping unknown attributes', () => {
        const body = {
            type: 'doc',
            content: [
                { type: 'paragraph', attrs: { style: 'x' }, content: [] },
            ],
        };
        expect(policy().checkCreate({ body })).toEqual({
            type: 'doc',
            content: [{ type: 'paragraph', content: [] }],
        });
    });

    it('leaves an untouched body undefined on update', () => {
        expect(policy().checkUpdate({})).toBe(undefined);
    });

    it('requires cover and OG images on the CDN (D-10)', () => {
        expect(
            fieldsOf(() =>
                policy().checkUpdate({
                    coverImageUrl: 'https://elsewhere.example/a.jpg',
                    ogImageUrl: 'http://cdn.avero.example/og.jpg',
                }),
            ),
        ).toEqual([
            expect.objectContaining({
                path: 'coverImageUrl',
                rule: 'isCdnUrl',
            }),
            expect.objectContaining({ path: 'ogImageUrl', rule: 'isCdnUrl' }),
        ]);
    });

    it('accepts a null OG image (falls back to the cover)', () => {
        expect(
            policy().checkUpdate({ coverImageUrl: COVER, ogImageUrl: null }),
        ).toBe(undefined);
    });

    it('reports image and body issues together', () => {
        const fields = fieldsOf(() =>
            policy().checkCreate({
                body: { type: 'doc', content: [{ type: 'script' }] },
                coverImageUrl: 'https://elsewhere.example/a.jpg',
            }),
        );
        expect(fields).toEqual([
            expect.objectContaining({ path: 'coverImageUrl' }),
            expect.objectContaining({ rule: 'allowedNode' }),
        ]);
    });

    it('rejects every image when CDN_HOST is unset', () => {
        expect(
            fieldsOf(() =>
                withHost(undefined).checkCreate({
                    body: EMPTY_DOC,
                    coverImageUrl: COVER,
                }),
            ),
        ).toEqual([expect.objectContaining({ path: 'coverImageUrl' })]);
    });

    it('treats a missing body on create as VALIDATION_FAILED', () => {
        expect(
            fieldsOf(() => policy().checkCreate({ body: undefined })),
        ).toEqual([
            expect.objectContaining({ path: 'body', rule: 'isDefined' }),
        ]);
    });
});
