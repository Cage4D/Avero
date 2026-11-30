import { SpanStatusCode, trace } from '@opentelemetry/api';
import { recordSpans } from '../../../test/fixtures/spans.js';
import {
    AlertSpan,
    CRASH_ORIGIN_ATTRIBUTE,
    CRASH_SPAN,
    REQUEST_ID_ATTRIBUTE,
} from '../enums/observability.js';
import {
    recordAlertSpan,
    recordCrash,
    recordRequestError,
} from './span-errors.js';

describe('span errors and alert spans (I-13)', () => {
    const recorder = recordSpans();
    const tracer = trace.getTracer('test');

    afterEach(() => recorder.reset());
    afterAll(() => recorder.stop());

    it('records a 5xx on the active span with its request id, ERROR status and stack (Q-OB-03)', () => {
        tracer.startActiveSpan('GET /boom', (span) => {
            recordRequestError(new TypeError('boom'), 'req-123');
            span.end();
        });
        const [span] = recorder.spans();
        expect(span.attributes[REQUEST_ID_ATTRIBUTE]).toBe('req-123');
        expect(span.status).toEqual({
            code: SpanStatusCode.ERROR,
            message: 'boom',
        });
        expect(span.events[0].attributes).toMatchObject({
            'exception.type': 'TypeError',
            'exception.message': 'boom',
            'exception.stacktrace': expect.stringContaining('TypeError: boom'),
        });
    });

    it('records a thrown non-Error without its value', () => {
        tracer.startActiveSpan('GET /odd', (span) => {
            recordRequestError({ password: 'secret' }, undefined);
            span.end();
        });
        const [span] = recorder.spans();
        expect(span.attributes[REQUEST_ID_ATTRIBUTE]).toBeUndefined();
        expect(JSON.stringify(span.events)).not.toContain('secret');
        expect(span.status.code).toBe(SpanStatusCode.ERROR);
    });

    it('does nothing when no span is active (tracing off)', () => {
        expect(() => recordRequestError(new Error('x'), 'r')).not.toThrow();
        expect(recorder.spans()).toEqual([]);
    });

    it('records a crash as its own span with the origin', () => {
        recordCrash(new Error('fatal'), 'unhandledRejection');
        const [span] = recorder.spans();
        expect(span.name).toBe(CRASH_SPAN);
        expect(span.attributes[CRASH_ORIGIN_ATTRIBUTE]).toBe(
            'unhandledRejection',
        );
        expect(span.status.code).toBe(SpanStatusCode.ERROR);
    });

    it('records a named alert span under the active request (Q-OB-04)', () => {
        tracer.startActiveSpan('POST /api/v1/admin/assets', (parent) => {
            recordAlertSpan(AlertSpan.ASSET_REGISTRATION_REJECTED, {
                'asset.model': 'gt',
            });
            parent.end();
        });
        const [alert, parent] = recorder.spans();
        expect(alert.name).toBe('alert.asset_registration_rejected');
        expect(alert.attributes).toEqual({ 'asset.model': 'gt' });
        expect(alert.parentSpanContext?.spanId).toBe(
            parent.spanContext().spanId,
        );
    });
});
