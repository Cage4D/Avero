import { createHmac } from 'node:crypto';
import {
    cursorKey,
    decodeCursor,
    decodeRankCursor,
    encodeCursor,
    encodeRankCursor,
    InvalidCursorError,
} from './cursor.js';

const KEY = cursorKey('test-secret');
const AT = new Date('2027-03-01T08:00:00.000Z');
const ID = 'cm3x9k2l40000abcd1234efgh';

/** Builds a correctly signed cursor around any payload, to reach the post-signature checks. */
const forge = (at: string, id: string, key = KEY) => {
    const payload = `${at}|${id}`;
    const tag = createHmac('sha256', key).update(payload).digest('base64url');
    return Buffer.from(`${payload}|${tag}`).toString('base64url');
};

const rejects = (raw: string, key = KEY) =>
    expect(() => decodeCursor(raw, key)).toThrow(InvalidCursorError);

describe('cursor', () => {
    it('round-trips a position', () => {
        expect(
            decodeCursor(encodeCursor({ at: AT, id: ID }, KEY), KEY),
        ).toEqual({ at: AT, id: ID });
    });

    it('is opaque: neither the date nor the id shows in the raw string', () => {
        const raw = encodeCursor({ at: AT, id: ID }, KEY);

        expect(raw).not.toContain(ID);
        expect(raw).not.toContain('2027');
        expect(raw).toMatch(/^[A-Za-z0-9_-]+$/);
    });

    it('derives a stable 32-byte key per secret', () => {
        expect(cursorKey('test-secret')).toEqual(KEY);
        expect(cursorKey('other')).not.toEqual(KEY);
        expect(KEY).toHaveLength(32);
    });

    it('rejects a cursor signed with another key', () => {
        rejects(encodeCursor({ at: AT, id: ID }, cursorKey('other')));
    });

    it('rejects a payload edited after signing', () => {
        const raw = Buffer.from(
            encodeCursor({ at: AT, id: ID }, KEY),
            'base64url',
        )
            .toString('utf8')
            .replace(ID, 'cm3x9k2l40000abcd1234zzzz');

        rejects(Buffer.from(raw).toString('base64url'));
    });

    it('rejects a truncated tag, the wrong part count and non-cursor input', () => {
        const raw = encodeCursor({ at: AT, id: ID }, KEY);

        rejects(raw.slice(0, -4));
        rejects(Buffer.from('a|b').toString('base64url'));
        rejects('not a cursor at all!');
        rejects('');
    });

    it('rejects a signed cursor whose date or id is malformed', () => {
        rejects(forge('2027-03-01', ID));
        rejects(forge('2027-13-45T99:00:00.000Z', ID));
        rejects(forge(AT.toISOString(), ''));
        rejects(forge(AT.toISOString(), 'x'.repeat(65)));
    });

    it('refuses to encode an id it could not decode', () => {
        expect(() =>
            encodeCursor({ at: AT, id: 'has|separator' }, KEY),
        ).toThrow(InvalidCursorError);
    });
});

describe('rank cursors (integer sort key)', () => {
    const key = cursorKey('rank-secret');

    it('round-trips an integer rank and id', () => {
        for (const rank of [0, 7, -3, 99_999]) {
            const raw = encodeRankCursor({ rank, id: 'abc' }, key);
            expect(decodeRankCursor(raw, key)).toEqual({ rank, id: 'abc' });
        }
    });

    it('rejects a rank cursor signed with another key', () => {
        const raw = encodeRankCursor({ rank: 1, id: 'a' }, cursorKey('other'));
        expect(() => decodeRankCursor(raw, key)).toThrow(InvalidCursorError);
    });

    it('never confuses rank and time cursors', () => {
        const rank = encodeRankCursor({ rank: 1, id: 'a' }, key);
        const time = encodeCursor({ at: new Date(0), id: 'a' }, key);
        expect(() => decodeCursor(rank, key)).toThrow(InvalidCursorError);
        expect(() => decodeRankCursor(time, key)).toThrow(InvalidCursorError);
    });

    it('refuses to encode a non-integer rank or a bad id', () => {
        expect(() => encodeRankCursor({ rank: 1.5, id: 'a' }, key)).toThrow(
            InvalidCursorError,
        );
        expect(() => encodeRankCursor({ rank: 1, id: 'a|b' }, key)).toThrow(
            InvalidCursorError,
        );
    });

    it('rejects a correctly signed payload whose rank is not an integer', () => {
        const payload = '#1.5|a';
        const tag = createHmac('sha256', key)
            .update(payload)
            .digest('base64url');
        const raw = Buffer.from(`${payload}|${tag}`).toString('base64url');
        expect(() => decodeRankCursor(raw, key)).toThrow(InvalidCursorError);
    });

    it('rejects a malformed payload', () => {
        const bad = Buffer.from('nope').toString('base64url');
        expect(() => decodeRankCursor(bad, key)).toThrow(InvalidCursorError);
    });
});
