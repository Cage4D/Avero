import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CLOCK, type Clock } from '../../../common/clock/clock.js';
import {
    invalidCursor,
    validationFailed,
} from '../../../common/errors/validation.js';
import { BuildRepo } from '../../../common/repos/build.repo.js';
import { NO_RULES_VERSION } from '../../../common/enums/catalogue.js';
import {
    POPULAR_DEFAULT_DAYS,
    POPULAR_MAX_WINDOW_DAYS,
    WINDOW_ORDER_MESSAGE,
    WINDOW_TOO_LONG_MESSAGE,
} from '../../../common/enums/build-analytics.js';
import {
    cursorKey,
    decodeCursor,
    encodeCursor,
    InvalidCursorError,
    type CursorPosition,
} from '../../../lib/cursor.js';
import {
    dateOnly,
    daysBetween,
    resolveWindow,
    utcDate,
} from '../../../lib/date-window.js';
import { summarisePopularOptions } from '../../../lib/popular-options.js';
import { toBuildResponse } from '../builds/build-response.mapper.js';
import {
    adminBuildSelect,
    type AdminBuildPageDto,
    type ListAdminBuildsQueryDto,
    type PopularOptionsDto,
    type PopularOptionsQueryDto,
} from './dto/index.js';

const optionalDate = (date?: string) =>
    date === undefined ? undefined : utcDate(date);

/** S-07 admin list (E-19) and S-21 build analytics (E-20). Read only. */
@Injectable()
export class AdminBuildsService {
    private readonly cursorKey: Buffer;

    constructor(
        private readonly buildRepo: BuildRepo,
        config: ConfigService,
        @Inject(CLOCK) private readonly clock: Clock,
    ) {
        this.cursorKey = cursorKey(
            config.getOrThrow<string>('JWT_PRIVATE_KEY'),
        );
    }

    /** E-19: newest first, keyset-paged on (createdAt, id); no default window. */
    async list(query: ListAdminBuildsQueryDto): Promise<AdminBuildPageDto> {
        const from = optionalDate(query.from);
        const to = optionalDate(query.to);
        if (from && to) this.assertOrdered(from, to);
        const after =
            query.cursor === undefined ? undefined : this.decode(query.cursor);

        const [rows, current] = await Promise.all([
            this.buildRepo.listForAdmin({
                where: {
                    ...(query.trim && { trim: { code: query.trim } }),
                    createdAt: { gte: from, lt: to },
                    ...(after && {
                        OR: [
                            { createdAt: { lt: after.at } },
                            { createdAt: after.at, id: { lt: after.id } },
                        ],
                    }),
                },
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                take: query.limit + 1,
                select: adminBuildSelect,
            }),
            this.buildRepo.currentRulesVersion(),
        ]);
        const page = rows.slice(0, query.limit);
        const last = page.at(-1);
        return {
            items: page.map((row) => ({
                ...toBuildResponse(row, current ?? NO_RULES_VERSION),
                enquiryCount: row._count.enquiries,
            })),
            nextCursor:
                rows.length > query.limit && last
                    ? encodeCursor(
                          { at: last.createdAt, id: last.id },
                          this.cursorKey,
                      )
                    : null,
        };
    }

    /** E-20 (S-21): top options per category over `[from, to)`, default the last 30 days. */
    async popularOptions(
        query: PopularOptionsQueryDto,
    ): Promise<PopularOptionsDto> {
        const window = resolveWindow(
            { from: optionalDate(query.from), to: optionalDate(query.to) },
            this.clock.now(),
            POPULAR_DEFAULT_DAYS,
        );
        this.assertOrdered(window.from, window.to);
        if (daysBetween(window) > POPULAR_MAX_WINDOW_DAYS) {
            throw validationFailed([
                {
                    path: 'to',
                    rule: 'maxWindow',
                    message: WINDOW_TOO_LONG_MESSAGE,
                },
            ]);
        }

        const rows = await this.buildRepo.countPopularOptions({
            ...window,
            categories: query.categories,
            top: query.top,
        });
        return {
            from: dateOnly(window.from),
            to: dateOnly(window.to),
            ...summarisePopularOptions(rows, query.categories),
        };
    }

    private assertOrdered(from: Date, to: Date): void {
        if (from >= to) {
            throw validationFailed([
                {
                    path: 'from',
                    rule: 'isBeforeTo',
                    message: WINDOW_ORDER_MESSAGE,
                },
            ]);
        }
    }

    private decode(raw: string): CursorPosition {
        try {
            return decodeCursor(raw, this.cursorKey);
        } catch (error) {
            if (error instanceof InvalidCursorError) throw invalidCursor();
            throw error;
        }
    }
}
