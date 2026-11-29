import { createHash } from 'node:crypto';
import { isEmail } from 'class-validator';

type HeaderValue = string | string[] | undefined;

/**
 * The client IP from the platform's trusted header, or undefined when the
 * header is absent or empty. A client-supplied header such as X-Forwarded-For
 * is never consulted unless it is the configured one.
 */
export const trustedIp = (
    headers: Readonly<Record<string, HeaderValue>>,
    header: string,
): string | undefined => {
    const raw = headers[header];
    return (Array.isArray(raw) ? raw[0] : raw)?.trim() || undefined;
};

/**
 * Rate-limit key for the email in a request body: lower-cased, trimmed and
 * hashed, so raw addresses never reach the store. Undefined when the body has
 * no valid email; such a request counts against its IP only.
 */
export const emailSubjectKey = (body: unknown): string | undefined => {
    if (typeof body !== 'object' || body === null || !('email' in body)) {
        return undefined;
    }
    const { email } = body;
    if (typeof email !== 'string') return undefined;
    const normalised = email.trim().toLowerCase();
    if (!isEmail(normalised)) return undefined;
    return `email:${createHash('sha256').update(normalised).digest('hex')}`;
};

/** Rate-limit key for the authenticated admin (S-19 ADMIN subject, E-26, E-33). */
export const adminSubjectKey = (adminId: string): string => `admin:${adminId}`;
