import { Inject, Injectable } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../common/clock/clock.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import {
    ARTICLE_CHANGED,
    ARTICLE_NOT_FOUND,
    ARTICLE_SLUG_TAKEN,
} from '../../../common/enums/journal.js';
import { RECORD_NOT_FOUND } from '../../../common/enums/prisma.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { toAppException } from '../../../common/errors/error-map.js';
import { RepoError } from '../../../common/errors/repo.error.js';
import { ArticleRepo } from '../../../common/repos/article.repo.js';
import type { AuthUser } from '../../../common/security/index.js';
import {
    nextArticleState,
    type ArticleState,
    type RequestedState,
} from '../../../lib/article-lifecycle.js';
import { ArticleContentPolicy } from './article-content.policy.js';
import { rejectNulls } from './article-nulls.js';
import {
    adminArticleSelect,
    type AdminArticleDto,
    type CreateArticleDto,
    type UpdateArticleDto,
} from './dto/index.js';
import { JournalRevalidationService } from './journal-revalidation.service.js';

const SLUG_TAKEN = { code: ErrorCode.SLUG_TAKEN, message: ARTICLE_SLUG_TAKEN };

const notFound = () =>
    new AppException(ErrorCode.ARTICLE_NOT_FOUND, ARTICLE_NOT_FOUND);
const changed = () => new AppException(ErrorCode.CONFLICT, ARTICLE_CHANGED);

/** S-12 writes (E-23–E-25), each followed by S-14 revalidation. */
@Injectable()
export class ArticleEditorService {
    constructor(
        private readonly articleRepo: ArticleRepo,
        private readonly content: ArticleContentPolicy,
        private readonly revalidation: JournalRevalidationService,
        @Inject(CLOCK) private readonly clock: Clock,
    ) {}

    /** E-23. A visible new article is revalidated before the response. */
    async create(
        dto: CreateArticleDto,
        user: AuthUser,
    ): Promise<AdminArticleDto> {
        const body = this.content.checkCreate(dto);
        const state = this.lifecycle(null, dto);
        const article = await this.articleRepo
            .create({
                data: {
                    ...dto,
                    ...state,
                    body,
                    createdById: user.id,
                    updatedById: user.id,
                },
                select: adminArticleSelect,
            })
            .catch((error: unknown) => {
                throw toAppException(error, { unique: SLUG_TAKEN });
            });
        return this.withRevalidation(null, article);
    }

    /** E-24, under an optimistic lock on `expectedUpdatedAt`. */
    async update(
        id: string,
        { expectedUpdatedAt, ...dto }: UpdateArticleDto,
        user: AuthUser,
    ): Promise<AdminArticleDto> {
        rejectNulls(dto);
        const before = await this.articleRepo.findUnique({
            where: { id },
            select: adminArticleSelect,
        });
        if (!before) throw notFound();
        if (before.updatedAt.getTime() !== expectedUpdatedAt.getTime())
            throw changed();

        const body = this.content.checkUpdate(dto);
        const state = this.lifecycle(before, dto);
        const article = await this.articleRepo
            .update({
                where: { id, updatedAt: expectedUpdatedAt },
                data: { ...dto, ...state, body, updatedById: user.id },
                select: adminArticleSelect,
            })
            .catch((error: unknown) => this.lockFailure(id, error));
        return this.withRevalidation(before, article);
    }

    /** E-25. Revalidates when the article was visible. */
    async remove(id: string): Promise<void> {
        const before = await this.articleRepo.findUnique({
            where: { id },
            select: adminArticleSelect,
        });
        if (!before) throw notFound();
        await this.articleRepo
            .delete({ where: { id }, select: { id: true } })
            .catch((error: unknown) => {
                throw toAppException(error, {
                    notFound: {
                        code: ErrorCode.ARTICLE_NOT_FOUND,
                        message: ARTICLE_NOT_FOUND,
                    },
                });
            });
        await this.revalidation.afterWrite(before, null);
    }

    /** Rulings 3 and 7; a refused change is INVALID_STATUS_TRANSITION (422). */
    private lifecycle(
        current: ArticleState | null,
        { status, publishedAt }: RequestedState,
    ): ArticleState {
        const outcome = nextArticleState(
            current,
            // `@IsOptional()` admits null; on E-23 a null status means the default.
            { status: status ?? undefined, publishedAt },
            this.clock.now(),
        );
        if (!outcome.ok) {
            throw new AppException(
                ErrorCode.INVALID_STATUS_TRANSITION,
                outcome.message,
            );
        }
        return outcome.state;
    }

    private async withRevalidation(
        before: AdminArticleDto | null,
        after: AdminArticleDto,
    ): Promise<AdminArticleDto> {
        const revalidatedAt = await this.revalidation.afterWrite(before, after);
        return revalidatedAt ? { ...after, revalidatedAt } : after;
    }

    /** The lock missed: the article is gone, or someone saved first. */
    private async lockFailure(id: string, error: unknown): Promise<never> {
        if (
            error instanceof RepoError &&
            error.hasPrismaCode(RECORD_NOT_FOUND)
        ) {
            const exists = await this.articleRepo.findUnique({
                where: { id },
                select: { id: true },
            });
            throw exists ? changed() : notFound();
        }
        throw toAppException(error, { unique: SLUG_TAKEN });
    }
}
