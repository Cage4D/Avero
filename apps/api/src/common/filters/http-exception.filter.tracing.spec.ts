import { HttpStatus, Logger, NotFoundException } from '@nestjs/common';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { SpanStatusCode, trace } from '@opentelemetry/api';
import { recordSpans } from '../../../test/fixtures/spans.js';
import {
    REQUEST_ID_ATTRIBUTE,
    REQUEST_ID_HEADER_LOWER,
} from '../enums/observability.js';
import { RepoError } from '../errors/repo.error.js';
import { HttpExceptionFilter } from './http-exception.filter.js';

/** Runs the filter inside an active request span, as the HTTP instrumentation does. */
const catchInSpan = (exception: unknown) => {
    const res = {
        setHeader: jest.fn().mockReturnThis(),
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
    };
    const req = { headers: { [REQUEST_ID_HEADER_LOWER]: 'req-9f2c' } };
    trace.getTracer('test').startActiveSpan('POST /api/v1/x', (span) => {
        new HttpExceptionFilter().catch(
            exception,
            new ExecutionContextHost([req, res]),
        );
        span.end();
    });
};

describe('HttpExceptionFilter error tracking (I-13, Q-OB-03)', () => {
    const recorder = recordSpans();

    beforeEach(() => {
        jest.spyOn(Logger.prototype, 'error').mockImplementation();
    });

    afterEach(() => {
        jest.restoreAllMocks();
        recorder.reset();
    });

    afterAll(() => recorder.stop());

    it('records a 5xx with its request id, the error and its cause, never the response body', () => {
        catchInSpan(
            new RepoError(
                'Failed to create enquiry',
                HttpStatus.INTERNAL_SERVER_ERROR,
                new Error('connection reset'),
            ),
        );
        const [span] = recorder.spans();
        expect(span.attributes[REQUEST_ID_ATTRIBUTE]).toBe('req-9f2c');
        expect(span.status.code).toBe(SpanStatusCode.ERROR);
        expect(
            span.events.map((e) => e.attributes?.['exception.message']),
        ).toEqual(['Failed to create enquiry', 'connection reset']);
    });

    it('records a non-HTTP error the same way', () => {
        catchInSpan(new TypeError('undefined is not a function'));
        const [span] = recorder.spans();
        expect(span.attributes[REQUEST_ID_ATTRIBUTE]).toBe('req-9f2c');
        expect(span.events[0].attributes?.['exception.type']).toBe(
            'TypeError',
        );
    });

    it('leaves a 4xx span alone', () => {
        catchInSpan(new NotFoundException());
        const [span] = recorder.spans();
        expect(span.events).toEqual([]);
        expect(span.attributes[REQUEST_ID_ATTRIBUTE]).toBeUndefined();
        expect(span.status.code).toBe(SpanStatusCode.UNSET);
    });
});
