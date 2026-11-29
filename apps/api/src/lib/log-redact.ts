import { createHmac, hkdfSync } from 'node:crypto';
import {
    IP_HASH_HEX_LENGTH,
    LOG_HASH_KEY_INFO,
    UNKNOWN_IP_HASH,
} from '../common/enums/observability.js';

const KEY_BYTES = 32;

/** `ada@example.com` → `a***@example.com`, for sign-in logs (I-02). */
export const maskEmail = (email: string): string => {
    const at = email.lastIndexOf('@');
    if (at <= 0) return '***';
    return `${email[0]}***${email.slice(at)}`;
};

/** The IP-hash key, derived from a server secret under its own label. */
export const logHashKey = (secret: string): Buffer =>
    Buffer.from(
        hkdfSync(
            'sha256',
            secret,
            Buffer.alloc(0),
            LOG_HASH_KEY_INFO,
            KEY_BYTES,
        ),
    );

/**
 * A short, stable, keyed hash: correlates requests without storing the IP
 * (Phase 3 §9, I-13). Keyed so the 2³² IPv4 space cannot be enumerated
 * without the server's key.
 */
export const hashIp = (ip: string | undefined, key: Buffer): string =>
    ip
        ? createHmac('sha256', key)
              .update(ip)
              .digest('hex')
              .slice(0, IP_HASH_HEX_LENGTH)
        : UNKNOWN_IP_HASH;
