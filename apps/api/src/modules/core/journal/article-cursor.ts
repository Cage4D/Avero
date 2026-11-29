import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { invalidCursor } from '../../../common/errors/validation.js';
import {
    cursorKey,
    decodeCursor,
    encodeCursor,
    InvalidCursorError,
    type CursorPosition,
} from '../../../lib/cursor.js';

/** Signed keyset cursors for E-06 and E-21 (Phase 4 §1 paging). */
@Injectable()
export class ArticleCursor {
    private readonly key: Buffer;

    constructor(config: ConfigService) {
        this.key = cursorKey(config.getOrThrow<string>('JWT_PRIVATE_KEY'));
    }

    /** A tampered or malformed cursor is VALIDATION_FAILED. */
    decode(raw: string | undefined): CursorPosition | undefined {
        if (raw === undefined) return undefined;
        try {
            return decodeCursor(raw, this.key);
        } catch (error) {
            if (error instanceof InvalidCursorError) throw invalidCursor();
            throw error;
        }
    }

    /**
     * Cuts the `limit + 1` rows a list fetched to `limit`, and signs the last
     * row's position when there is more to read.
     */
    page<R extends { id: string }>(
        rows: readonly R[],
        limit: number,
        sortKey: (row: R) => Date,
    ): { rows: R[]; nextCursor: string | null } {
        const page = rows.slice(0, limit);
        const last = page.at(-1);
        return {
            rows: page,
            nextCursor:
                rows.length > limit && last
                    ? encodeCursor({ at: sortKey(last), id: last.id }, this.key)
                    : null,
        };
    }
}
