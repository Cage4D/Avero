import { createRefreshToken, hashRefreshToken } from './session-token.js';

describe('session tokens', () => {
    it('creates distinct 256-bit base64url tokens', () => {
        const a = createRefreshToken();
        const b = createRefreshToken();
        expect(a).not.toBe(b);
        expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
        expect(Buffer.from(a, 'base64url')).toHaveLength(32);
    });

    it('hashes deterministically to SHA-256 hex', () => {
        const token = createRefreshToken();
        expect(hashRefreshToken(token)).toBe(hashRefreshToken(token));
        expect(hashRefreshToken(token)).toMatch(/^[0-9a-f]{64}$/);
        expect(hashRefreshToken(token)).not.toBe(
            hashRefreshToken(createRefreshToken()),
        );
    });
});
