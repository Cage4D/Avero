import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { hashIp, logHashKey } from '../../lib/log-redact.js';

/**
 * The keyed IP hash for service log lines, with the same key as the access
 * log, so one client gives one `ipHash` everywhere (I-13, Q-PV-04).
 */
@Injectable()
export class LogHasher {
    private readonly key: Buffer;

    constructor(config: ConfigService) {
        this.key = logHashKey(config.getOrThrow<string>('JWT_PRIVATE_KEY'));
    }

    ip(ip: string | undefined): string {
        return hashIp(ip, this.key);
    }
}
