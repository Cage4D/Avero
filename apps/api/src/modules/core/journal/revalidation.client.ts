import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
    REVALIDATE_ATTEMPTS,
    REVALIDATE_TIMEOUT_MS,
} from '../../../common/enums/journal.js';
import type { RevalidationRequest } from '../../../lib/article-revalidation.js';

/**
 * I-08 webhook (ruling 5): runs inside the request, 3 s per attempt, one retry,
 * and never throws, so a frontend outage cannot fail an editor's write. A
 * missed revalidation is picked up by E-38 through `revalidatedAt`.
 */
@Injectable()
export class RevalidationClient {
    private readonly logger = new Logger(RevalidationClient.name);
    private readonly url?: string;
    private readonly secret?: string;

    constructor(config: ConfigService) {
        this.url = config.get<string>('REVALIDATE_URL');
        this.secret = config.get<string>('REVALIDATE_SECRET');
    }

    /** True when the frontend acknowledged the request with a 2xx. */
    async send(request: RevalidationRequest): Promise<boolean> {
        if (!this.url) {
            this.logger.log(
                `REVALIDATE_URL is unset; skipped ${request.tags.join(', ')}`,
            );
            return false;
        }
        for (let attempt = 1; attempt <= REVALIDATE_ATTEMPTS; attempt++) {
            const failure = await this.post(this.url, request);
            if (failure === null) return true;
            this.logger.warn(
                `Revalidation attempt ${attempt} failed (${failure}): ${request.tags.join(', ')}`,
            );
        }
        return false;
    }

    /** Null on success, otherwise a short reason for the log. */
    private async post(
        url: string,
        request: RevalidationRequest,
    ): Promise<string | null> {
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    authorization: `Bearer ${this.secret ?? ''}`,
                },
                body: JSON.stringify(request),
                signal: AbortSignal.timeout(REVALIDATE_TIMEOUT_MS),
            });
            return response.ok ? null : `HTTP ${response.status}`;
        } catch (error) {
            return error instanceof Error ? error.name : 'unknown error';
        }
    }
}
