import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BuildRepo } from '../../../common/repos/build.repo.js';
import {
    EnquiryRepo,
    type EnquiryQueries,
} from '../../../common/repos/enquiry.repo.js';
import { AppException } from '../../../common/errors/app.exception.js';
import { invalidCursor } from '../../../common/errors/validation.js';
import { ErrorCode } from '../../../common/enums/error-codes.js';
import { NO_RULES_VERSION } from '../../../common/enums/catalogue.js';
import {
    ENQUIRY_NOT_FOUND,
    ENQUIRY_STATUS_CONFLICT,
    INVALID_STATUS_TRANSITION,
} from '../../../common/enums/enquiries.js';
import {
    cursorKey,
    decodeCursor,
    encodeCursor,
    InvalidCursorError,
    type CursorPosition,
} from '../../../lib/cursor.js';
import { canTransition } from '../../../lib/enquiry-status.js';
import {
    enquiryDetailSelect,
    enquiryListSelect,
    type EnquiryDetailDto,
    type EnquiryPageDto,
    type ListEnquiriesQueryDto,
    type UpdateEnquiryDto,
} from './dto/index.js';
import { toEnquiryDetail, toEnquiryListItem } from './enquiry.mapper.js';
import { enquiryFilters } from './enquiry-filters.js';

/** S-09 lead management: E-16 list, E-17 detail, E-18 status and notes. */
@Injectable()
export class EnquiryAdminService {
    private readonly cursorKey: Buffer;

    constructor(
        private readonly enquiryRepo: EnquiryRepo,
        private readonly buildRepo: BuildRepo,
        config: ConfigService,
    ) {
        this.cursorKey = cursorKey(
            config.getOrThrow<string>('JWT_PRIVATE_KEY'),
        );
    }

    /** E-16: newest first, keyset-paged on (createdAt, id). */
    async list(query: ListEnquiriesQueryDto): Promise<EnquiryPageDto> {
        const { limit, cursor } = query;
        const after = cursor === undefined ? undefined : this.decode(cursor);
        const rows = await this.enquiryRepo.findMany({
            where: {
                ...enquiryFilters(query),
                ...(after && {
                    OR: [
                        { createdAt: { lt: after.at } },
                        { createdAt: after.at, id: { lt: after.id } },
                    ],
                }),
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: limit + 1,
            select: enquiryListSelect,
        });
        const page = rows.slice(0, limit);
        const last = page.at(-1);
        return {
            items: page.map(toEnquiryListItem),
            nextCursor:
                rows.length > limit && last
                    ? encodeCursor(
                          { at: last.createdAt, id: last.id },
                          this.cursorKey,
                      )
                    : null,
        };
    }

    /** E-17. */
    async findOne(id: string): Promise<EnquiryDetailDto> {
        return this.detail(this.enquiryRepo, id);
    }

    /**
     * E-18, in one transaction: read → `expectedStatus` → transition check →
     * conditional update `WHERE id AND status` (0 rows → CONFLICT) → note.
     */
    async update(
        id: string,
        dto: UpdateEnquiryDto,
        authorId: string,
    ): Promise<EnquiryDetailDto> {
        return this.enquiryRepo.transaction(async (tx) => {
            const current = await tx.findUnique({
                where: { id },
                select: { status: true, type: true },
            });
            if (!current) throw this.notFound();
            if (dto.expectedStatus && dto.expectedStatus !== current.status) {
                throw this.conflict();
            }
            if (dto.status !== undefined) {
                if (!canTransition(current.type, current.status, dto.status)) {
                    throw new AppException(
                        ErrorCode.INVALID_STATUS_TRANSITION,
                        INVALID_STATUS_TRANSITION,
                        { from: current.status, to: dto.status },
                    );
                }
                const { count } = await tx.updateMany({
                    where: { id, status: current.status },
                    data: { status: dto.status },
                });
                if (count === 0) throw this.conflict();
            }
            if (dto.note !== undefined) {
                await tx.createNote({
                    data: { enquiryId: id, authorId, body: dto.note },
                    select: { id: true },
                });
            }
            return this.detail(tx, id);
        });
    }

    private async detail(
        repo: EnquiryQueries,
        id: string,
    ): Promise<EnquiryDetailDto> {
        const row = await repo.findUnique({
            where: { id },
            select: enquiryDetailSelect,
        });
        if (!row) throw this.notFound();
        const current = row.build
            ? await this.buildRepo.currentRulesVersion()
            : null;
        return toEnquiryDetail(row, current ?? NO_RULES_VERSION);
    }

    private decode(raw: string): CursorPosition {
        try {
            return decodeCursor(raw, this.cursorKey);
        } catch (error) {
            if (error instanceof InvalidCursorError) throw invalidCursor();
            throw error;
        }
    }

    private notFound(): AppException {
        return new AppException(ErrorCode.ENQUIRY_NOT_FOUND, ENQUIRY_NOT_FOUND);
    }

    private conflict(): AppException {
        return new AppException(ErrorCode.CONFLICT, ENQUIRY_STATUS_CONFLICT);
    }
}
