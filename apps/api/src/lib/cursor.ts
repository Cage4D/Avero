import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto';
import { CURSOR_ID_MAX_LENGTH, CURSOR_KEY_INFO } from '../common/enums/page.js';

/** A keyset position: a timestamp sort key plus the id that breaks ties. */
export interface CursorPosition {
    at: Date;
    id: string;
}

/** Any cursor that is malformed, forged or tampered with; callers answer VALIDATION_FAILED. */
export class InvalidCursorError extends Error {
    constructor() {
        super('Invalid cursor');
        this.name = InvalidCursorError.name;
    }
}

const SEPARATOR = '|';
const PARTS = 3;
const KEY_BYTES = 32;
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** HMAC key for cursors, derived from an existing secret so no new env var is needed. */
export const cursorKey = (secret: string): Buffer =>
    Buffer.from(
        hkdfSync('sha256', secret, Buffer.alloc(0), CURSOR_KEY_INFO, KEY_BYTES),
    );

const sign = (payload: string, key: Buffer): Buffer =>
    createHmac('sha256', key).update(payload).digest();

const validId = (id: string): boolean =>
    id.length > 0 &&
    id.length <= CURSOR_ID_MAX_LENGTH &&
    !id.includes(SEPARATOR);

/** Opaque, signed cursor: base64url of `<at ISO>|<id>|<HMAC-SHA256 tag>`. */
export const encodeCursor = (position: CursorPosition, key: Buffer): string => {
    if (!validId(position.id)) throw new InvalidCursorError();
    const payload = `${position.at.toISOString()}${SEPARATOR}${position.id}`;
    const tag = sign(payload, key).toString('base64url');
    return Buffer.from(`${payload}${SEPARATOR}${tag}`).toString('base64url');
};

/** The position inside `raw`, or `InvalidCursorError` if anything about it is off. */
export const decodeCursor = (raw: string, key: Buffer): CursorPosition => {
    const parts = Buffer.from(raw, 'base64url')
        .toString('utf8')
        .split(SEPARATOR);
    if (parts.length !== PARTS) throw new InvalidCursorError();
    const [at, id, tag] = parts;
    const expected = sign(`${at}${SEPARATOR}${id}`, key);
    const given = Buffer.from(tag, 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected))
        throw new InvalidCursorError();
    const instant = new Date(at);
    if (
        !ISO_INSTANT.test(at) ||
        Number.isNaN(instant.getTime()) ||
        !validId(id)
    )
        throw new InvalidCursorError();
    return { at: instant, id };
};

/** A keyset position on an integer sort key (e.g. `sortOrder`) plus the tie-breaking id. */
export interface RankPosition {
    rank: number;
    id: string;
}

const RANK_PREFIX = '#';
const RANK = /^#-?\d{1,15}$/;

/** Like `encodeCursor`, for an integer key. Rank cursors never decode as time cursors, nor the reverse. */
export const encodeRankCursor = (
    position: RankPosition,
    key: Buffer,
): string => {
    if (!validId(position.id) || !Number.isSafeInteger(position.rank))
        throw new InvalidCursorError();
    const payload = `${RANK_PREFIX}${position.rank}${SEPARATOR}${position.id}`;
    const tag = sign(payload, key).toString('base64url');
    return Buffer.from(`${payload}${SEPARATOR}${tag}`).toString('base64url');
};

export const decodeRankCursor = (raw: string, key: Buffer): RankPosition => {
    const parts = Buffer.from(raw, 'base64url')
        .toString('utf8')
        .split(SEPARATOR);
    if (parts.length !== PARTS) throw new InvalidCursorError();
    const [rank, id, tag] = parts;
    const expected = sign(`${rank}${SEPARATOR}${id}`, key);
    const given = Buffer.from(tag, 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected))
        throw new InvalidCursorError();
    if (!RANK.test(rank) || !validId(id)) throw new InvalidCursorError();
    return { rank: Number(rank.slice(RANK_PREFIX.length)), id };
};
