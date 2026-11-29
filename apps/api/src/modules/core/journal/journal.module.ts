import { Module } from '@nestjs/common';
import { CLOCK, systemClock } from '../../../common/clock/clock.js';
import { AdminArticlesController } from './admin-articles.controller.js';
import { AdminArticlesService } from './admin-articles.service.js';
import { ArticleContentPolicy } from './article-content.policy.js';
import { ArticleCursor } from './article-cursor.js';
import { ArticleEditorService } from './article-editor.service.js';
import { ArticlesController } from './articles.controller.js';
import { ArticlesService } from './articles.service.js';
import { JournalRevalidationService } from './journal-revalidation.service.js';
import { RevalidationClient } from './revalidation.client.js';

/** S-11, S-12, S-14. Exports the revalidation service for E-38's cron route. */
@Module({
    controllers: [ArticlesController, AdminArticlesController],
    providers: [
        ArticlesService,
        AdminArticlesService,
        ArticleEditorService,
        ArticleContentPolicy,
        ArticleCursor,
        JournalRevalidationService,
        RevalidationClient,
        { provide: CLOCK, useValue: systemClock },
    ],
    exports: [JournalRevalidationService],
})
export class JournalModule {}
