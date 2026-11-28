import { setTimeout as sleep } from 'node:timers/promises';
import {
    Controller,
    Get,
    NotFoundException,
    ParseIntPipe,
    Query,
} from '@nestjs/common';
import { EtagContext } from '../../src/common/cache/etag-context.js';
import { CacheClass } from '../../src/common/decorators/cache-class.decorator.js';
import {
    articleEtag,
    catalogueEtag,
    manifestEtag,
} from '../../src/lib/etag.js';

export const CACHE_PROBE_PATH = 'cache-probe';

const UPDATED_AT = new Date('2026-11-28T10:00:00.000Z');

/**
 * Test-only routes, one per cache class. The ETag is set after an await, the
 * way a service does it after reading the database. Real routes would do
 * this in their service, not in the controller.
 */
@Controller(CACHE_PROBE_PATH)
export class CacheProbeController {
    constructor(private readonly etag: EtagContext) {}

    @Get('catalogue')
    @CacheClass('catalogue')
    async catalogue(
        @Query('v', new ParseIntPipe({ optional: true })) rulesVersion = 1,
    ) {
        await sleep(1);
        this.etag.set(
            catalogueEtag({
                rulesVersion,
                modelUpdatedAt: UPDATED_AT,
                trimUpdatedAt: UPDATED_AT,
            }),
        );
        return { rulesVersion };
    }

    @Get('manifest')
    @CacheClass('manifest')
    async manifest() {
        await sleep(1);
        this.etag.set(manifestEtag({ model: 'gt', version: '2027.01.3' }));
        return { version: '2027.01.3' };
    }

    @Get('build')
    @CacheClass('build')
    build() {
        return { outdated: false };
    }

    @Get('journal')
    @CacheClass('journal')
    async journal() {
        await sleep(1);
        this.etag.set(articleEtag({ id: 'a1', updatedAt: UPDATED_AT }));
        return { slug: 'drawing-the-gt' };
    }

    @Get('missing')
    @CacheClass('catalogue')
    missing(): never {
        throw new NotFoundException();
    }
}
