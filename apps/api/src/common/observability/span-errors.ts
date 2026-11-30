import {
    SpanStatusCode,
    trace,
    type Attributes,
    type Span,
} from '@opentelemetry/api';
import {
    APP_TRACER,
    AlertSpan,
    CRASH_ORIGIN_ATTRIBUTE,
    CRASH_SPAN,
    NON_ERROR_EXCEPTION,
    REQUEST_ID_ATTRIBUTE,
} from '../enums/observability.js';

const tracer = () => trace.getTracer(APP_TRACER);

/**
 * Records type, message and stack (and the cause's) as span exception
 * events and marks the span ERROR. Passing the Error itself means OTel reads
 * only `name`, `message`, `stack` and `code`: never a request body.
 */
export const recordError = (span: Span, error: unknown): void => {
    const err = error instanceof Error ? error : new Error(NON_ERROR_EXCEPTION);
    span.recordException(err);
    if (err.cause instanceof Error) span.recordException(err.cause);
    span.setStatus({ code: SpanStatusCode.ERROR, message: err.message });
};

/** I-13 / Q-OB-03: a 5xx on the active request span, with its request id. */
export const recordRequestError = (
    error: unknown,
    requestId: string | undefined,
): void => {
    const span = trace.getActiveSpan();
    if (!span) return;
    recordError(span, error);
    if (requestId) span.setAttribute(REQUEST_ID_ATTRIBUTE, requestId);
};

/** A `process.crash` span for an uncaught exception or unhandled rejection. */
export const recordCrash = (error: unknown, origin: string): void => {
    const span = tracer().startSpan(CRASH_SPAN, {
        attributes: { [CRASH_ORIGIN_ATTRIBUTE]: origin },
    });
    recordError(span, error);
    span.end();
};

/**
 * One short span per alertable event; Grafana span metrics count them by
 * name (docs/alerts.md). A child of the active request span when there is one.
 */
export const recordAlertSpan = (
    name: AlertSpan,
    attributes: Attributes = {},
): void => {
    tracer().startSpan(name, { attributes }).end();
};
