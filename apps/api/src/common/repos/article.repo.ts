import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { ArticleStatus } from '../../../generated/prisma/enums.js';
import { RepoError } from '../errors/repo.error.js';
import { PrismaService } from '../database/prisma.service.js';

/** D-10 journal articles (S-11, S-12, S-14). */
@Injectable()
export class ArticleRepo {
    constructor(private readonly prisma: PrismaService) {}

    async findMany<T extends Prisma.ArticleFindManyArgs>(
        params: Prisma.SelectSubset<T, Prisma.ArticleFindManyArgs>,
    ) {
        return this.run('Failed to list articles', () =>
            this.prisma.article.findMany(params),
        );
    }

    async findFirst<T extends Prisma.ArticleFindFirstArgs>(
        params: Prisma.SelectSubset<T, Prisma.ArticleFindFirstArgs>,
    ) {
        return this.run('Failed to find the article', () =>
            this.prisma.article.findFirst(params),
        );
    }

    async findUnique<T extends Prisma.ArticleFindUniqueArgs>(
        params: Prisma.SelectSubset<T, Prisma.ArticleFindUniqueArgs>,
    ) {
        return this.run('Failed to find the article', () =>
            this.prisma.article.findUnique(params),
        );
    }

    async create<T extends Prisma.ArticleCreateArgs>(
        params: Prisma.SelectSubset<T, Prisma.ArticleCreateArgs>,
    ) {
        return this.run('Failed to create the article', () =>
            this.prisma.article.create(params),
        );
    }

    /** Callers put `updatedAt` in `where` for the optimistic lock (E-24). */
    async update<T extends Prisma.ArticleUpdateArgs>(
        params: Prisma.SelectSubset<T, Prisma.ArticleUpdateArgs>,
    ) {
        return this.run('Failed to update the article', () =>
            this.prisma.article.update(params),
        );
    }

    async delete<T extends Prisma.ArticleDeleteArgs>(
        params: Prisma.SelectSubset<T, Prisma.ArticleDeleteArgs>,
    ) {
        return this.run('Failed to delete the article', () =>
            this.prisma.article.delete(params),
        );
    }

    /**
     * Records a revalidation without touching `updatedAt` (ruling 4): the stored
     * value is written back explicitly, and the row is skipped if an edit moved
     * it on meanwhile (that edit triggers its own revalidation).
     */
    async markRevalidated(
        id: string,
        updatedAt: Date,
        at: Date,
    ): Promise<boolean> {
        const { count } = await this.run(
            'Failed to mark the revalidation',
            () =>
                this.prisma.article.updateMany({
                    where: { id, updatedAt },
                    data: { revalidatedAt: at, updatedAt },
                }),
        );
        return count === 1;
    }

    /** E-38 step 1: due scheduled articles become published. Returns the count. */
    async publishDue(now: Date): Promise<number> {
        const { count } = await this.run('Failed to publish due articles', () =>
            this.prisma.article.updateMany({
                where: {
                    status: ArticleStatus.scheduled,
                    publishedAt: { lte: now },
                },
                data: { status: ArticleStatus.published },
            }),
        );
        return count;
    }

    /** E-38 step 2: articles matching `where` whose last change was never revalidated. */
    async findUnrevalidated<S extends Prisma.ArticleSelect>(
        where: Prisma.ArticleWhereInput,
        select: S,
    ) {
        const fields = this.prisma.article.fields;
        return this.run('Failed to list unrevalidated articles', () =>
            this.prisma.article.findMany({
                where: {
                    AND: [
                        where,
                        {
                            OR: [
                                { revalidatedAt: null },
                                { revalidatedAt: { lt: fields.updatedAt } },
                            ],
                        },
                    ],
                },
                select,
            }),
        );
    }

    private async run<T>(failure: string, query: () => Promise<T>): Promise<T> {
        try {
            return await query();
        } catch (error) {
            throw new RepoError(
                failure,
                HttpStatus.INTERNAL_SERVER_ERROR,
                error,
            );
        }
    }
}
