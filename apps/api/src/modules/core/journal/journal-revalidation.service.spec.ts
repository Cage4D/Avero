import type { ArticleRepo } from '../../../common/repos/article.repo.js';
import {
    JournalRevalidationService,
    type RevalidatedArticle,
} from './journal-revalidation.service.js';
import type { RevalidationClient } from './revalidation.client.js';

const NOW = new Date('2027-03-01T08:00:00.000Z');
const PAST = new Date('2027-02-01T08:00:00.000Z');
const EDITED = new Date('2027-02-20T10:00:00.000Z');

/** The first argument of a mock's first call, typed for assertions. */
const firstArg = <T>(fn: jest.Mock): T => (fn.mock.calls[0] as [T])[0];

const article = (
    overrides: Partial<RevalidatedArticle> = {},
): RevalidatedArticle => ({
    id: 'a1',
    slug: 'drawing-the-gt',
    title: 'Drawing the GT',
    excerpt: 'Line.',
    category: 'design',
    coverImageUrl: 'https://cdn.avero.example/c.jpg',
    authorName: 'Lena',
    body: { type: 'doc', content: [] },
    metaTitle: null,
    metaDescription: null,
    ogImageUrl: null,
    status: 'published',
    publishedAt: PAST,
    updatedAt: EDITED,
    ...overrides,
});

const setup = (sent = true) => {
    const repo = {
        markRevalidated: jest.fn().mockResolvedValue(true),
        publishDue: jest.fn().mockResolvedValue(1),
        findUnrevalidated: jest.fn().mockResolvedValue([]),
    };
    const client = { send: jest.fn().mockResolvedValue(sent) };
    const service = new JournalRevalidationService(
        repo as unknown as ArticleRepo,
        client as unknown as RevalidationClient,
        { now: () => NOW },
    );
    return { service, repo, client };
};

describe('JournalRevalidationService.afterWrite (S-14)', () => {
    it('sends I-08 and records revalidatedAt against the written updatedAt', async () => {
        const { service, repo, client } = setup();
        await expect(service.afterWrite(null, article())).resolves.toEqual(NOW);
        expect(client.send).toHaveBeenCalledWith({
            tags: ['journal', 'article:drawing-the-gt'],
            paths: ['/journal', '/journal/drawing-the-gt'],
        });
        expect(repo.markRevalidated).toHaveBeenCalledWith('a1', EDITED, NOW);
    });

    it('sends nothing for a hidden article', async () => {
        const { service, client } = setup();
        await expect(
            service.afterWrite(null, article({ status: 'draft' })),
        ).resolves.toBeNull();
        expect(client.send).not.toHaveBeenCalled();
    });

    it('leaves revalidatedAt behind when the webhook fails (Q-CA-07)', async () => {
        const { service, repo } = setup(false);
        await expect(service.afterWrite(null, article())).resolves.toBeNull();
        expect(repo.markRevalidated).not.toHaveBeenCalled();
    });

    it('records nothing on delete', async () => {
        const { service, repo, client } = setup();
        await expect(service.afterWrite(article(), null)).resolves.toBeNull();
        expect(client.send).toHaveBeenCalled();
        expect(repo.markRevalidated).not.toHaveBeenCalled();
    });

    it('returns null when a concurrent edit moved the row on', async () => {
        const { service, repo } = setup();
        repo.markRevalidated.mockResolvedValue(false);
        await expect(service.afterWrite(null, article())).resolves.toBeNull();
    });

    it('never fails the committed write when recording fails (ruling 5)', async () => {
        const { service, repo } = setup();
        repo.markRevalidated.mockRejectedValue(new Error('db down'));
        await expect(service.afterWrite(null, article())).resolves.toBeNull();
    });
});

describe('JournalRevalidationService.publishDue (E-38 body)', () => {
    const stale = [
        { id: 'a1', slug: 'one', updatedAt: EDITED },
        { id: 'a2', slug: 'two', updatedAt: EDITED },
    ];

    it('publishes due articles and stops when nothing is stale', async () => {
        const { service, repo, client } = setup();
        await expect(service.publishDue(NOW)).resolves.toEqual({
            published: 1,
            revalidated: 0,
            failed: 0,
        });
        expect(repo.publishDue).toHaveBeenCalledWith(NOW);
        expect(client.send).not.toHaveBeenCalled();
    });

    it('revalidates every stale visible article in one request', async () => {
        const { service, repo, client } = setup();
        repo.findUnrevalidated.mockResolvedValue(stale);
        repo.markRevalidated
            .mockResolvedValueOnce(true)
            .mockResolvedValueOnce(false);
        await expect(service.publishDue(NOW)).resolves.toEqual({
            published: 1,
            revalidated: 1,
            failed: 1,
        });
        expect(client.send).toHaveBeenCalledTimes(1);
        expect(firstArg<{ tags: string[] }>(client.send).tags).toEqual([
            'journal',
            'article:one',
            'article:two',
        ]);
    });

    it('counts everything as failed when the webhook fails', async () => {
        const { service, repo } = setup(false);
        repo.findUnrevalidated.mockResolvedValue(stale);
        await expect(service.publishDue(NOW)).resolves.toEqual({
            published: 1,
            revalidated: 0,
            failed: 2,
        });
        expect(repo.markRevalidated).not.toHaveBeenCalled();
    });
});
