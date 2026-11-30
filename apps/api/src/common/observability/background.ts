import { waitUntil } from '@vercel/functions';

/**
 * Work that must finish after the response is sent. On Vercel the function
 * stays alive until the promise settles; elsewhere `waitUntil` does nothing
 * and the promise simply runs on. The task must not reject.
 */
export const runAfterResponse = (task: Promise<unknown>): void => {
    waitUntil(task);
};
