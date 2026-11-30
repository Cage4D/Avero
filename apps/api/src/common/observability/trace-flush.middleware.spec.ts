import { EventEmitter } from 'node:events';
import type { Request, Response } from 'express';
import { waitUntil } from '@vercel/functions';
import { flushTraces, isTracing, startTracing } from './tracing.js';
import { traceFlushMiddleware } from './trace-flush.middleware.js';

jest.mock('@vercel/functions', () => ({ waitUntil: jest.fn() }));
jest.mock('./tracing.js', () => ({
    ...jest.requireActual<object>('./tracing.js'),
    isTracing: jest.fn(),
    flushTraces: jest.fn().mockResolvedValue(undefined),
}));

const run = () => {
    const res = new EventEmitter();
    const next = jest.fn();
    traceFlushMiddleware({} as Request, res as unknown as Response, next);
    return { res, next };
};

describe('trace flush per request (I-13)', () => {
    afterEach(() => jest.clearAllMocks());

    it('keeps the function alive until the spans are flushed after the response', async () => {
        jest.mocked(isTracing).mockReturnValue(true);
        const { res, next } = run();
        expect(next).toHaveBeenCalled();
        expect(waitUntil).toHaveBeenCalledTimes(1);
        expect(flushTraces).not.toHaveBeenCalled();

        res.emit('close');
        const [[pending]] = jest.mocked(waitUntil).mock.calls;
        await pending;
        expect(flushTraces).toHaveBeenCalledTimes(1);
    });

    it('does nothing when tracing is off', () => {
        jest.mocked(isTracing).mockReturnValue(false);
        const { next } = run();
        expect(next).toHaveBeenCalled();
        expect(waitUntil).not.toHaveBeenCalled();
    });
});

describe('tracing without an endpoint (I-13, local and test)', () => {
    const saved = process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT;

    afterAll(() => {
        process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT = saved;
    });

    it('starts nothing, registers no crash monitor and exports nothing', async () => {
        delete process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT;
        const real = jest.requireActual<typeof import('./tracing.js')>(
            './tracing.js',
        );
        const monitors = process.listenerCount('uncaughtExceptionMonitor');
        const stop = startTracing();
        expect(real.isTracing()).toBe(false);
        expect(process.listenerCount('uncaughtExceptionMonitor')).toBe(
            monitors,
        );
        await expect(real.flushTraces()).resolves.toBeUndefined();
        await expect(stop()).resolves.toBeUndefined();
    });
});
