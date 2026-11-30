import { recordCrash } from './span-errors.js';

/**
 * I-13 process handler. `uncaughtExceptionMonitor` fires for uncaught
 * exceptions and, since Node 15 turns them into one, unhandled rejections
 * (origin `unhandledRejection`). A monitor only observes: Node still prints
 * the error and exits, so no crash is swallowed. The flush is best effort;
 * the process may exit before the export completes.
 */
export const installCrashMonitor = (
    flush: () => Promise<void>,
): (() => void) => {
    const monitor = (error: Error, origin: string): void => {
        recordCrash(error, origin);
        void flush();
    };
    process.on('uncaughtExceptionMonitor', monitor);
    return () => {
        process.off('uncaughtExceptionMonitor', monitor);
    };
};
