import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
    TURNSTILE_SECRET_ERRORS,
    TURNSTILE_TIMEOUT_MS,
    TURNSTILE_TOKEN_ERRORS,
    TURNSTILE_VERIFY_URL,
} from '../../../common/enums/enquiries.js';

export type TurnstileOutcome = 'pass' | 'fail' | 'unavailable';

/** The parts of a siteverify reply we act on, read without trusting its shape. */
const readReply = (json: unknown): { success: boolean; codes: string[] } => {
    if (typeof json !== 'object' || json === null) {
        return { success: false, codes: [] };
    }
    const codes =
        'error-codes' in json && Array.isArray(json['error-codes'])
            ? json['error-codes'].filter(
                  (c): c is string => typeof c === 'string',
              )
            : [];
    return { success: 'success' in json && json.success === true, codes };
};

/**
 * I-10: Cloudflare Turnstile siteverify, one attempt, 3 s. Only a definite
 * "bad token" answer is `fail`; a timeout, network error, non-2xx, unreadable
 * reply or provider-side error is `unavailable`, which the caller accepts
 * (provider down → accept and log). Never throws.
 */
@Injectable()
export class TurnstileClient {
    private readonly logger = new Logger(TurnstileClient.name);
    private readonly secret?: string;

    constructor(config: ConfigService) {
        this.secret = config.get<string>('TURNSTILE_SECRET_KEY');
    }

    get enabled(): boolean {
        return this.secret !== undefined;
    }

    async verify(token: string, ip?: string): Promise<TurnstileOutcome> {
        if (!this.secret) return 'pass';
        const body = new URLSearchParams({
            secret: this.secret,
            response: token,
            idempotency_key: randomUUID(),
            ...(ip && { remoteip: ip }),
        });
        let reply: { success: boolean; codes: string[] };
        try {
            const response = await fetch(TURNSTILE_VERIFY_URL, {
                method: 'POST',
                body,
                signal: AbortSignal.timeout(TURNSTILE_TIMEOUT_MS),
            });
            if (!response.ok) {
                return this.unavailable(`HTTP ${response.status}`);
            }
            reply = readReply(await response.json());
        } catch (error) {
            return this.unavailable(
                error instanceof Error ? error.name : 'unknown error',
            );
        }
        if (reply.success) return 'pass';
        const { codes } = reply;
        if (codes.some((c) => TURNSTILE_SECRET_ERRORS.includes(c))) {
            this.logger.error(
                `Turnstile rejected our secret (${codes.join(', ')}); accepting`,
            );
            return 'unavailable';
        }
        if (
            codes.length > 0 &&
            codes.every((c) => TURNSTILE_TOKEN_ERRORS.includes(c))
        ) {
            return 'fail';
        }
        return this.unavailable(`codes ${codes.join(', ') || 'none'}`);
    }

    private unavailable(reason: string): TurnstileOutcome {
        this.logger.warn(`Turnstile unavailable (${reason}); accepting`);
        return 'unavailable';
    }
}
