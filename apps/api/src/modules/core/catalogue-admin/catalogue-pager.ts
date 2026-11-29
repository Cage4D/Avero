import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { invalidCursor } from '../../../common/errors/validation.js';
import {
    cursorKey,
    decodeCursor,
    decodeRankCursor,
    encodeCursor,
    encodeRankCursor,
    InvalidCursorError,
    type CursorPosition,
    type RankPosition,
} from '../../../lib/cursor.js';

const orInvalid = <T>(decode: () => T): T => {
    try {
        return decode();
    } catch (error) {
        if (error instanceof InvalidCursorError) throw invalidCursor();
        throw error;
    }
};

/** Signed keyset cursors for the E-27–E-32 lists: by rank (`sortOrder`) or by time. */
@Injectable()
export class CataloguePager {
    private readonly key: Buffer;

    constructor(config: ConfigService) {
        this.key = cursorKey(config.getOrThrow<string>('JWT_PRIVATE_KEY'));
    }

    rank(raw: string | undefined): RankPosition | undefined {
        return raw === undefined
            ? undefined
            : orInvalid(() => decodeRankCursor(raw, this.key));
    }

    time(raw: string | undefined): CursorPosition | undefined {
        return raw === undefined
            ? undefined
            : orInvalid(() => decodeCursor(raw, this.key));
    }

    /** Cuts `limit + 1` rows to `limit` and signs the last row's rank. */
    pageByRank<R>(
        rows: readonly R[],
        limit: number,
        position: (row: R) => RankPosition,
    ): { rows: R[]; nextCursor: string | null } {
        return this.cut(rows, limit, (row) =>
            encodeRankCursor(position(row), this.key),
        );
    }

    pageByTime<R>(
        rows: readonly R[],
        limit: number,
        position: (row: R) => CursorPosition,
    ): { rows: R[]; nextCursor: string | null } {
        return this.cut(rows, limit, (row) =>
            encodeCursor(position(row), this.key),
        );
    }

    private cut<R>(
        rows: readonly R[],
        limit: number,
        sign: (row: R) => string,
    ): { rows: R[]; nextCursor: string | null } {
        const page = rows.slice(0, limit);
        const last = page.at(-1);
        return {
            rows: page,
            nextCursor: rows.length > limit && last ? sign(last) : null,
        };
    }
}
