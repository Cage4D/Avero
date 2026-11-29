import { createHash, randomBytes } from 'node:crypto';
import { REFRESH_TOKEN_BYTES } from '../common/enums/auth.js';

/** An opaque 256-bit refresh token, base64url so it is cookie-safe (S-18). */
export const createRefreshToken = (): string =>
    randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');

/** Only this SHA-256 hash is stored (D-15). */
export const hashRefreshToken = (token: string): string =>
    createHash('sha256').update(token).digest('hex');
