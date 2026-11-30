import type { NextFunction, Request, Response } from 'express';
import { runAfterResponse } from './background.js';
import { flushTraces, isTracing } from './tracing.js';

/** Resolves once the response has closed and its server span has ended. */
const responseClosed = (res: Response): Promise<void> =>
    new Promise((resolve) => {
        res.once('close', () => setImmediate(resolve));
    });

/**
 * I-13: Vercel may freeze the function as soon as the response is sent, with
 * the request's spans still in the batch. Each request keeps it alive until
 * those spans are flushed. Nothing happens when tracing is off.
 */
export const traceFlushMiddleware = (
    _req: Request,
    res: Response,
    next: NextFunction,
): void => {
    if (isTracing()) runAfterResponse(responseClosed(res).then(flushTraces));
    next();
};
