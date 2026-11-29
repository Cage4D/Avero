import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ConfigService } from '@nestjs/config';
import { isSpanContextValid, trace } from '@opentelemetry/api';
import { stdTimeFunctions } from 'pino';
import type { Options } from 'pino-http';
import { NodeEnv } from '../enums/env.js';
import {
    REQUEST_ID_HEADER,
    REQUEST_ID_HEADER_LOWER,
    REQUEST_LOG_ID_KEY,
} from '../enums/observability.js';
import { hashIp, logHashKey } from '../../lib/log-redact.js';
import {
    accessLevel,
    accessMessage,
    clientIp,
    durationOf,
    routeOf,
} from '../../lib/request-log.js';
import { resolveRequestId } from './request-id.js';

const activeTraceProps = (): Record<string, string> => {
    const spanContext = trace.getActiveSpan()?.spanContext();
    if (!spanContext || !isSpanContextValid(spanContext)) {
        return {};
    }
    return {
        trace_id: spanContext.traceId,
        span_id: spanContext.spanId,
    };
};

/**
 * The access log (I-13, Q-OB-01): one JSON line per request with `time`,
 * `level`, `requestId`, `method`, `route`, `status`, `durationMs` and
 * `ipHash`. pino-http's `req`/`res` objects are dropped, so no URL, query,
 * header, body or email can reach a line; the redact paths stay as defence in
 * depth. `requestId` is bound on every request-scoped line (Q-OB-02).
 */
export const pinoHttpOptions = (config: ConfigService): Options => {
    const env = config.getOrThrow<NodeEnv>('NODE_ENV');
    const key = logHashKey(config.getOrThrow<string>('JWT_PRIVATE_KEY'));
    const trustedHeader = config
        .get<string>('TRUSTED_IP_HEADER')
        ?.toLowerCase();
    const accessLine = (
        req: IncomingMessage,
        res: ServerResponse,
        fields: unknown,
    ) => ({
        method: req.method,
        route: routeOf(req),
        status: res.statusCode,
        durationMs: durationOf(fields),
        ipHash: hashIp(
            clientIp(req.headers, req.socket.remoteAddress, trustedHeader),
            key,
        ),
    });

    return {
        level: env === NodeEnv.TEST ? 'silent' : 'info',
        base: null,
        timestamp: stdTimeFunctions.isoTime,
        formatters: { level: (label) => ({ level: label }) },
        transport:
            env === NodeEnv.DEVELOPMENT
                ? {
                      target: 'pino-pretty',
                      options: { singleLine: true, colorize: true },
                  }
                : undefined,
        genReqId: (req: IncomingMessage, res: ServerResponse) => {
            const id = resolveRequestId(req.headers[REQUEST_ID_HEADER_LOWER]);
            res.setHeader(REQUEST_ID_HEADER, id);
            return id;
        },
        quietReqLogger: true,
        customAttributeKeys: { reqId: REQUEST_LOG_ID_KEY },
        redact: ['req.headers.authorization', 'req.headers.cookie'],
        customProps: () => activeTraceProps(),
        customLogLevel: (_req, res, error) =>
            accessLevel(res.statusCode, error !== undefined),
        customSuccessMessage: (_req, res) => accessMessage(res.statusCode),
        customErrorMessage: (_req, res) => accessMessage(res.statusCode),
        customSuccessObject: accessLine,
        customErrorObject: (req, res, _error, fields) =>
            accessLine(req, res, fields),
        serializers: { req: () => undefined, res: () => undefined },
    };
};
