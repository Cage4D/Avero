import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import {
    CRON_PUBLISH_PATH,
    CRON_RETENTION_PATH,
    CRON_ROUTE,
} from '../../../common/enums/jobs.js';
import { CronSecretGuard } from '../../../common/security/index.js';
import { JobsService } from './jobs.service.js';

/**
 * Vercel Cron targets (Phase 4 §11). `GET` because the scheduler calls with
 * `GET`; no cache class, so `no-store`; excluded from the public OpenAPI
 * document.
 */
@ApiExcludeController()
@Controller(CRON_ROUTE)
@UseGuards(CronSecretGuard)
export class CronController {
    constructor(private readonly jobs: JobsService) {}

    @Get(CRON_RETENTION_PATH)
    retention() {
        return this.jobs.runRetention();
    }

    @Get(CRON_PUBLISH_PATH)
    publish() {
        return this.jobs.publishDueArticles();
    }
}
