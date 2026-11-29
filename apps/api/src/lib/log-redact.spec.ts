import { createHash } from 'node:crypto';
import { hashIp, logHashKey, maskEmail } from './log-redact.js';

const KEY = logHashKey('server-secret');

describe('log redaction', () => {
    it.each([
        ['ada@example.com', 'a***@example.com'],
        ['x@avero.example', 'x***@avero.example'],
        ['no-at-sign', '***'],
        ['@example.com', '***'],
    ])('masks %s as %s', (email, masked) => {
        expect(maskEmail(email)).toBe(masked);
    });

    it('hashes an IP to a stable 16-character keyed prefix', () => {
        expect(hashIp('203.0.113.7', KEY)).toBe(hashIp('203.0.113.7', KEY));
        expect(hashIp('203.0.113.7', KEY)).toMatch(/^[0-9a-f]{16}$/);
        expect(hashIp('203.0.113.7', KEY)).not.toBe(
            hashIp('203.0.113.8', KEY),
        );
        expect(hashIp(undefined, KEY)).toBe('unknown');
    });

    it('cannot be reproduced without the key (no plain SHA-256 of the IP)', () => {
        const plain = createHash('sha256')
            .update('203.0.113.7')
            .digest('hex')
            .slice(0, 16);
        expect(hashIp('203.0.113.7', KEY)).not.toBe(plain);
        expect(hashIp('203.0.113.7', logHashKey('other-secret'))).not.toBe(
            hashIp('203.0.113.7', KEY),
        );
    });

    it('derives a 32-byte key distinct from the secret', () => {
        expect(KEY).toHaveLength(32);
        expect(KEY.toString()).not.toContain('server-secret');
    });
});
