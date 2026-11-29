import { HttpStatus } from '@nestjs/common';
import { Prisma } from '../../../../generated/prisma/client.js';
import {
    ArticleCategory,
    ArticleStatus,
} from '../../../../generated/prisma/enums.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    RECORD_NOT_FOUND,
    UNIQUE_VIOLATION,
} from '../../../common/enums/prisma.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { RepoError } from '../../../common/errors/repo.error.js';
import type { ArticleRepo } from '../../../common/repos/article.repo.js';
import type { ArticleContentPolicy } from './article-content.policy.js';
import { ArticleEditorService } from './article-editor.service.js';
import type { CreateArticleDto, UpdateArticleDto } from './dto/index.js';
import type { JournalRevalidationService } from './journal-revalidation.service.js';

const NOW = new Date('2027-03-01T08:00:00.000Z');
const PAST = new Date('2027-02-01T08:00:00.000Z');
const FUTURE = new Date('2027-04-01T08:00:00.000Z');
const EDITED = new Date('2027-02-20T10:00:00.000Z');
const USER = { id: 'admin1', role: 'admin', sessionId: 's1' } as const;
const BODY = { type: 'doc', content: [] };

/** The first argument of a mock's first call, typed for assertions. */
const firstArg = <T>(fn: jest.Mock): T => (fn.mock.calls[0] as [T])[0];

const stored = (overrides: object = {}) => ({
    id: 'a1',
    slug: 'drawing-the-gt',
    title: 'Drawing the GT',
    excerpt: 'Line.',
    category: ArticleCategory.design,
    coverImageUrl: 'https://cdn.avero.example/c.jpg',
    authorName: 'Lena',
    status: ArticleStatus.published,
    publishedAt: PAST,
    updatedAt: EDITED,
    body: BODY,
    metaTitle: null,
    metaDescription: null,
    ogImageUrl: null,
    revalidatedAt: null,
    createdById: 'admin1',
    updatedById: 'admin1',
    createdAt: PAST,
    ...overrides,
});

const prismaError = (code: string) =>
    new RepoError(
        'Failed',
        HttpStatus.INTERNAL_SERVER_ERROR,
        new Prisma.PrismaClientKnownRequestError('x', {
            code,
            clientVersion: 'test',
        }),
    );

const createDto = (overrides: object = {}): CreateArticleDto => ({
    slug: 'drawing-the-gt',
    title: 'Drawing the GT',
    excerpt: 'Line.',
    category: ArticleCategory.design,
    coverImageUrl: 'https://cdn.avero.example/c.jpg',
    authorName: 'Lena',
    body: BODY,
    ...overrides,
});

const setup = (existing: unknown = stored()) => {
    const repo = {
        create: jest.fn().mockResolvedValue(stored()),
        update: jest.fn().mockResolvedValue(stored({ title: 'New' })),
        delete: jest.fn().mockResolvedValue({ id: 'a1' }),
        findUnique: jest.fn().mockResolvedValue(existing),
    };
    const content = {
        checkCreate: jest.fn().mockReturnValue(BODY),
        checkUpdate: jest.fn().mockReturnValue(undefined),
    };
    const revalidation = { afterWrite: jest.fn().mockResolvedValue(null) };
    const service = new ArticleEditorService(
        repo as unknown as ArticleRepo,
        content as unknown as ArticleContentPolicy,
        revalidation as unknown as JournalRevalidationService,
        { now: () => NOW },
    );
    return { service, repo, revalidation };
};

const rejectsWith = async (promise: Promise<unknown>, code: ErrorCode) => {
    await expect(promise).rejects.toBeInstanceOf(AppException);
    await promise.catch((error: AppException) => expect(error.code).toBe(code));
};

describe('ArticleEditorService.create (E-23)', () => {
    it('stores the cleaned body, lifecycle state and author', async () => {
        const { service, repo } = setup();
        await service.create(createDto({ status: 'published' }), USER);
        expect(firstArg<{ data: object }>(repo.create).data).toMatchObject({
            body: BODY,
            status: 'published',
            publishedAt: NOW,
            createdById: 'admin1',
            updatedById: 'admin1',
        });
    });

    it('defaults to draft when status is null', async () => {
        const { service, repo } = setup();
        await service.create(createDto({ status: null }), USER);
        expect(
            firstArg<{ data: { status: string } }>(repo.create).data.status,
        ).toBe('draft');
    });

    it('refuses a scheduled article dated in the past (ruling 3)', async () => {
        const { service, repo } = setup();
        await rejectsWith(
            service.create(
                createDto({ status: 'scheduled', publishedAt: PAST }),
                USER,
            ),
            ErrorCode.INVALID_STATUS_TRANSITION,
        );
        expect(repo.create).not.toHaveBeenCalled();
    });

    it('maps a duplicate slug to SLUG_TAKEN', async () => {
        const { service, repo } = setup();
        repo.create.mockRejectedValue(prismaError(UNIQUE_VIOLATION));
        await rejectsWith(
            service.create(createDto(), USER),
            ErrorCode.SLUG_TAKEN,
        );
    });

    it('revalidates and returns the recorded revalidatedAt', async () => {
        const { service, revalidation } = setup();
        revalidation.afterWrite.mockResolvedValue(NOW);
        const result = await service.create(createDto(), USER);
        expect(revalidation.afterWrite).toHaveBeenCalledWith(null, stored());
        expect(result.revalidatedAt).toEqual(NOW);
    });
});

describe('ArticleEditorService.update (E-24)', () => {
    const patch = (overrides: object = {}): UpdateArticleDto => ({
        expectedUpdatedAt: EDITED,
        ...overrides,
    });

    it('updates under the lock and revalidates against the old row', async () => {
        const { service, repo, revalidation } = setup();
        await service.update('a1', patch({ title: 'New' }), USER);
        expect(firstArg<object>(repo.update)).toMatchObject({
            where: { id: 'a1', updatedAt: EDITED },
            data: { title: 'New', status: 'published', updatedById: 'admin1' },
        });
        expect(revalidation.afterWrite).toHaveBeenCalledWith(
            stored(),
            stored({ title: 'New' }),
        );
    });

    it('rejects null on a required field', async () => {
        const { service, repo } = setup();
        await rejectsWith(
            service.update('a1', patch({ slug: null }), USER),
            ErrorCode.VALIDATION_FAILED,
        );
        expect(repo.findUnique).not.toHaveBeenCalled();
    });

    it('is ARTICLE_NOT_FOUND for an unknown id', async () => {
        const { service } = setup(null);
        await rejectsWith(
            service.update('a1', patch(), USER),
            ErrorCode.ARTICLE_NOT_FOUND,
        );
    });

    it('is CONFLICT when the editor loaded an older version', async () => {
        const { service, repo } = setup();
        await rejectsWith(
            service.update('a1', patch({ expectedUpdatedAt: PAST }), USER),
            ErrorCode.CONFLICT,
        );
        expect(repo.update).not.toHaveBeenCalled();
    });

    it('is CONFLICT when someone saves between the read and the write', async () => {
        const { service, repo } = setup();
        repo.update.mockRejectedValue(prismaError(RECORD_NOT_FOUND));
        await rejectsWith(
            service.update('a1', patch(), USER),
            ErrorCode.CONFLICT,
        );
    });

    it('is ARTICLE_NOT_FOUND when it was deleted in between', async () => {
        const { service, repo } = setup();
        repo.update.mockRejectedValue(prismaError(RECORD_NOT_FOUND));
        repo.findUnique
            .mockResolvedValueOnce(stored())
            .mockResolvedValueOnce(null);
        await rejectsWith(
            service.update('a1', patch(), USER),
            ErrorCode.ARTICLE_NOT_FOUND,
        );
    });

    it('maps a duplicate slug to SLUG_TAKEN', async () => {
        const { service, repo } = setup();
        repo.update.mockRejectedValue(prismaError(UNIQUE_VIOLATION));
        await rejectsWith(
            service.update('a1', patch({ slug: 'taken' }), USER),
            ErrorCode.SLUG_TAKEN,
        );
    });

    it('refuses published → scheduled (ruling 3)', async () => {
        const { service } = setup();
        await rejectsWith(
            service.update(
                'a1',
                patch({ status: 'scheduled', publishedAt: FUTURE }),
                USER,
            ),
            ErrorCode.INVALID_STATUS_TRANSITION,
        );
    });

    it('keeps publishedAt when unpublishing (ruling 7)', async () => {
        const { service, repo } = setup();
        await service.update('a1', patch({ status: 'draft' }), USER);
        expect(firstArg<{ data: object }>(repo.update).data).toMatchObject({
            status: 'draft',
            publishedAt: PAST,
        });
    });
});

describe('ArticleEditorService.remove (E-25)', () => {
    it('deletes and revalidates against the old row', async () => {
        const { service, repo, revalidation } = setup();
        await service.remove('a1');
        expect(repo.delete).toHaveBeenCalledWith({
            where: { id: 'a1' },
            select: { id: true },
        });
        expect(revalidation.afterWrite).toHaveBeenCalledWith(stored(), null);
    });

    it('is ARTICLE_NOT_FOUND for an unknown id', async () => {
        const { service } = setup(null);
        await rejectsWith(service.remove('a1'), ErrorCode.ARTICLE_NOT_FOUND);
    });

    it('is ARTICLE_NOT_FOUND when deleted concurrently', async () => {
        const { service, repo } = setup();
        repo.delete.mockRejectedValue(prismaError(RECORD_NOT_FOUND));
        await rejectsWith(service.remove('a1'), ErrorCode.ARTICLE_NOT_FOUND);
    });
});
