import { Inject, Injectable, Logger } from '@nestjs/common';
import { CLOCK, type Clock } from '../../../common/clock/clock.js';
import { ArticleRepo } from '../../../common/repos/article.repo.js';
import {
    articleTargets,
    revalidationFor,
    type PublicArticle,
} from '../../../lib/article-revalidation.js';
import { visibleWhere } from './dto/index.js';
import { RevalidationClient } from './revalidation.client.js';

/** A stored article as revalidation needs it. */
export interface RevalidatedArticle extends PublicArticle {
    id: string;
    updatedAt: Date;
}

/** E-38's response (Phase 4): counts of this run. */
export interface PublishDueResult {
    /** Scheduled articles that became published. */
    published: number;
    /** Visible articles revalidated and recorded. */
    revalidated: number;
    /** Visible articles still behind; the next run retries them. */
    failed: number;
}

/**
 * S-14: tells the frontend which journal pages changed (I-08) and records a
 * success in `revalidatedAt`. A failure leaves `revalidatedAt` behind
 * `updatedAt`, which `publishDue` (E-38) treats as still to do (Q-CA-07).
 */
@Injectable()
export class JournalRevalidationService {
    private readonly logger = new Logger(JournalRevalidationService.name);

    constructor(
        private readonly articleRepo: ArticleRepo,
        private readonly client: RevalidationClient,
        @Inject(CLOCK) private readonly clock: Clock,
    ) {}

    /**
     * After E-23 (`before` null), E-24, or E-25 (`after` null). Returns the
     * `revalidatedAt` it recorded, or null. Never throws on webhook failure.
     */
    async afterWrite(
        before: RevalidatedArticle | null,
        after: RevalidatedArticle | null,
    ): Promise<Date | null> {
        const now = this.clock.now();
        const request = revalidationFor(before, after, now);
        if (!request || !(await this.client.send(request)) || !after)
            return null;
        // The write has committed; failing to record this only leaves the
        // article for E-38 to revalidate again.
        try {
            const marked = await this.articleRepo.markRevalidated(
                after.id,
                after.updatedAt,
                now,
            );
            return marked ? now : null;
        } catch (error) {
            this.logger.warn(
                `Could not record the revalidation of ${after.id}: ${String(error)}`,
            );
            return null;
        }
    }

    /**
     * E-38 body, wired by the cron task later: due scheduled articles become
     * published, then every visible article whose last change was not
     * revalidated (including those just published) is sent in one request.
     */
    async publishDue(now: Date): Promise<PublishDueResult> {
        const published = await this.articleRepo.publishDue(now);
        const stale = await this.articleRepo.findUnrevalidated(
            visibleWhere(now),
            { id: true, slug: true, updatedAt: true },
        );
        if (stale.length === 0) return { published, revalidated: 0, failed: 0 };

        const sent = await this.client.send(
            articleTargets(stale.map((article) => article.slug)),
        );
        if (!sent) return { published, revalidated: 0, failed: stale.length };

        const marked = await Promise.all(
            stale.map((article) =>
                this.articleRepo.markRevalidated(
                    article.id,
                    article.updatedAt,
                    now,
                ),
            ),
        );
        const revalidated = marked.filter(Boolean).length;
        return { published, revalidated, failed: stale.length - revalidated };
    }
}
