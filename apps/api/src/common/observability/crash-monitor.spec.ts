import { recordSpans } from '../../../test/fixtures/spans.js';
import { CRASH_SPAN } from '../enums/observability.js';
import { installCrashMonitor } from './crash-monitor.js';

describe('crash monitor (I-13, Q-OB-03)', () => {
    const recorder = recordSpans();

    afterAll(() => recorder.stop());

    it('records the crash and flushes, without handling the error', () => {
        const before = {
            exception: process.listenerCount('uncaughtException'),
            rejection: process.listenerCount('unhandledRejection'),
        };
        const flush = jest.fn().mockResolvedValue(undefined);
        const uninstall = installCrashMonitor(flush);

        // Only the monitor is added: Node still prints the error and exits.
        expect(process.listenerCount('uncaughtException')).toBe(
            before.exception,
        );
        expect(process.listenerCount('unhandledRejection')).toBe(
            before.rejection,
        );

        const monitor = process.listeners('uncaughtExceptionMonitor').at(-1);
        monitor?.(new Error('fatal'), 'uncaughtException');
        expect(recorder.spans().map((s) => s.name)).toEqual([CRASH_SPAN]);
        expect(flush).toHaveBeenCalledTimes(1);

        uninstall();
        expect(process.listeners('uncaughtExceptionMonitor')).not.toContain(
            monitor,
        );
    });
});
