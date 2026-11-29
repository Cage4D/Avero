import type { IncomingHttpHeaders } from 'node:http';
import {
    REQUEST_FAILED_MESSAGE,
    REQUEST_SERVED_MESSAGE,
} from '../common/enums/observability.js';
import { trustedIp } from './rate-limit-subjects.js';

/** Express 5 wildcard segment: only catch-alls (Nest's not-found handler) use one. */
const WILDCARD = '*';
const CLIENT_ERROR = 400;
const SERVER_ERROR = 500;

/**
 * The matched route pattern (`/api/v1/models/:code`) that Express 5 sets on
 * `req.route`, or null when no route matched: a rejection by middleware
 * before routing, or a 404 from Nest's catch-all (`/api/v1{/*splat}`).
 * Never the raw URL, so ids and queries stay out.
 */
export const routeOf = (req: object): string | null => {
    if (!('route' in req)) return null;
    const { route } = req;
    if (typeof route !== 'object' || route === null || !('path' in route)) {
        return null;
    }
    const { path } = route;
    return typeof path === 'string' && !path.includes(WILDCARD) ? path : null;
};

/**
 * The client IP the rate limiter counts: the configured trusted header, else
 * the socket address. A client-supplied header is never read unless it is the
 * configured one.
 */
export const clientIp = (
    headers: IncomingHttpHeaders,
    socketAddress: string | undefined,
    trustedHeader: string | undefined,
): string | undefined =>
    (trustedHeader ? trustedIp(headers, trustedHeader) : undefined) ??
    socketAddress;

/** Whole milliseconds from pino-http's `responseTime`, or null if absent. */
export const durationOf = (fields: unknown): number | null => {
    if (typeof fields !== 'object' || fields === null) return null;
    if (!('responseTime' in fields)) return null;
    const { responseTime } = fields;
    return typeof responseTime === 'number' ? Math.round(responseTime) : null;
};

export const accessLevel = (
    status: number,
    failed: boolean,
): 'info' | 'warn' | 'error' => {
    if (failed || status >= SERVER_ERROR) return 'error';
    return status >= CLIENT_ERROR ? 'warn' : 'info';
};

export const accessMessage = (status: number): string =>
    status >= CLIENT_ERROR ? REQUEST_FAILED_MESSAGE : REQUEST_SERVED_MESSAGE;
