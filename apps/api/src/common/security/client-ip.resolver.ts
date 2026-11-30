import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { clientIp } from '../../lib/request-log.js';

/**
 * The visitor IP from the one source the rate limiter (S-19) and the access
 * log (I-13) use: the platform's trusted header (`TRUSTED_IP_HEADER`), else
 * the socket address. Never `req.ip`, which behind a proxy without
 * `trust proxy` is the proxy. Used transiently for Turnstile's `remoteip`, the
 * hashed log lines and the admin session record.
 */
@Injectable()
export class ClientIpResolver {
    private readonly header?: string;

    constructor(config: ConfigService) {
        this.header = config.get<string>('TRUSTED_IP_HEADER')?.toLowerCase();
    }

    resolve(req: Request): string | undefined {
        return clientIp(req.headers, req.socket.remoteAddress, this.header);
    }
}
